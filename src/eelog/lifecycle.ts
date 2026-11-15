import { matchesAutoStart } from "./auto-start.js";
import { toRecruitmentBody } from "./parser.js";
import type { EeLogRecruitmentBody, EeLogSnapshot } from "./types.js";

// EE.log 経路の募集の掲載を決める状態機械（D11）。入力から送るべき要求だけを返し、送信も時刻の読み取りもしない。
// 要求の送信と失敗時の扱いは呼び出し側が持つ（ローカル実行プログラムとドロップページで送り方が違うため）

// classic は今の動き（D11）、streamer はログインのある配信者用の動き（D133）
export type LifecycleMode = "classic" | "streamer";

// classic は idle・listed・hidden_full・stopped だけを使う。streamer は idle・listed・closed・hidden だけを使う
export type LifecycleState = "idle" | "listed" | "hidden_full" | "stopped" | "closed" | "hidden";

export interface LifecycleSettings {
  // 満員で外した募集を空きが出たときに戻す（R23）
  autoReturn: boolean;
  // 選んだ条件を満たしたら募集を始める（R25）
  autoStart: boolean;
  // AUTO_START_CONDITIONS の id
  autoStartConditions: string[];
}

export const DEFAULT_LIFECYCLE_SETTINGS: Readonly<LifecycleSettings> = {
  autoReturn: true,
  autoStart: false,
  autoStartConditions: ["lobby_with_vacancy"],
};

export type LifecycleInput =
  | { type: "snapshot"; snapshot: EeLogSnapshot; now: number }
  // classic だけが使う
  | { type: "start"; now: number }
  // classic の「止める」。streamer ではページを閉じるときの取り下げに使う
  | { type: "stop"; now: number }
  // 1秒ごと
  | { type: "tick"; now: number }
  // ここから streamer だけが使う。classic では無視して [] を返す
  | { type: "live"; live: boolean; now: number }
  | { type: "close"; now: number }
  | { type: "reopen"; now: number }
  | { type: "hide"; now: number }
  | { type: "show"; now: number };

export type LifecycleAction = { type: "put"; body: EeLogRecruitmentBody } | { type: "delete" };

// 期限切れを防ぐ再書き込みの間隔（C38 の回答Aで確定。ログインの無い募集の期限 120 秒の半分。ログインのある募集の期限は 300 秒だが、間隔は同じ — D180）
export const REFRESH_INTERVAL_MS = 60_000;

// 6項目の変化をまとめる時間（AI が決めた仮置き）。最初の変化からこの時間が経ったら最新の値で1回だけ put する
export const CHANGE_BATCH_MS = 1_000;

function isFull(s: EeLogSnapshot): boolean {
  return s.currentPlayers >= s.maxPlayers;
}

function bodyOf(s: EeLogSnapshot): EeLogRecruitmentBody {
  return toRecruitmentBody(s, s.phase === "in_mission" ? "in_mission" : "recruiting");
}

function sameBody(a: EeLogRecruitmentBody, b: EeLogRecruitmentBody): boolean {
  return (
    a.playerId === b.playerId &&
    a.status === b.status &&
    a.missionName === b.missionName &&
    a.nodeName === b.nodeName &&
    a.currentPlayers === b.currentPlayers &&
    a.maxPlayers === b.maxPlayers &&
    a.closed === b.closed
  );
}

function copySettings(settings: LifecycleSettings): LifecycleSettings {
  return { ...settings, autoStartConditions: [...settings.autoStartConditions] };
}

export class Lifecycle {
  private current: LifecycleState = "idle";
  private settings: LifecycleSettings;
  private readonly mode: LifecycleMode;
  // streamer だけが使う。最後に受けた live の値
  private isLive = false;
  private latest: EeLogSnapshot | null = null;
  // listed の間だけ持つ。前回の put の内容と時刻
  private lastPutBody: EeLogRecruitmentBody | null = null;
  private lastPutAt: number | null = null;
  // 前回の put から6項目が変わり始めた時刻。まとめの待ち中でなければ null
  private changedSince: number | null = null;

  constructor(settings: LifecycleSettings, mode: LifecycleMode = "classic") {
    this.settings = copySettings(settings);
    this.mode = mode;
  }

  state(): LifecycleState {
    return this.current;
  }

  updateSettings(settings: LifecycleSettings): void {
    this.settings = copySettings(settings);
  }

  handle(input: LifecycleInput): LifecycleAction[] {
    if (this.mode === "streamer") return this.handleStreamer(input);
    switch (input.type) {
      case "snapshot":
        this.latest = input.snapshot;
        return this.onSnapshot(input.snapshot, input.now);
      case "start":
        return this.onStart(input.now);
      case "stop":
        return this.onStop();
      case "tick":
        return this.dueActions(input.now);
      case "live":
      case "close":
      case "reopen":
      case "hide":
      case "show":
        return [];
    }
  }

  // streamer の移り方（D133 の表）。settings は読まず、満員でも外さない
  private handleStreamer(input: LifecycleInput): LifecycleAction[] {
    switch (input.type) {
      case "snapshot":
        this.latest = input.snapshot;
        if (this.current === "idle") return this.enterStreamerListed(input.now);
        if (this.current === "hidden") return [];
        return this.onSnapshotChange(input.snapshot, input.now);
      case "live":
        this.isLive = input.live;
        if (this.current === "hidden") return [];
        if (this.current === "idle") return this.enterStreamerListed(input.now);
        // 締め切りは解ける（次にライブになったら募集中で掲載し直す）
        if (!input.live) return this.withdraw("idle");
        return this.dueActions(input.now);
      case "close":
        if (this.current !== "listed" || this.latest === null) return [];
        this.current = "closed";
        return [this.put(this.latest, input.now)];
      case "reopen":
        if (this.current !== "closed" || this.latest === null) return [];
        this.current = "listed";
        return [this.put(this.latest, input.now)];
      case "hide":
        if (this.current === "hidden") return [];
        if (this.current === "idle") {
          this.current = "hidden";
          return [];
        }
        return this.withdraw("hidden");
      case "show":
        if (this.current !== "hidden") return [];
        this.current = "idle";
        return this.enterStreamerListed(input.now);
      case "stop":
        if (this.current !== "listed" && this.current !== "closed") return [];
        return this.withdraw("idle");
      case "tick":
        return this.dueActions(input.now);
      case "start":
        return [];
    }
  }

  // streamer の idle から、ライブで EE.log を読めていれば掲載を始める
  private enterStreamerListed(now: number): LifecycleAction[] {
    if (!this.isLive || this.latest === null) return [];
    this.enterListed();
    return [this.put(this.latest, now)];
  }

  // streamer の listed・closed を取り下げる
  private withdraw(next: LifecycleState): LifecycleAction[] {
    this.leaveListed(next);
    return [{ type: "delete" }];
  }

  // 掲載中の snapshot。前回の put から変わり始めた時刻を覚え、まとめの時間が経ったら put する
  private onSnapshotChange(s: EeLogSnapshot, now: number): LifecycleAction[] {
    if (this.lastPutBody !== null && sameBody(this.bodyOf(s), this.lastPutBody)) this.changedSince = null;
    else if (this.changedSince === null) this.changedSince = now;
    return this.dueActions(now);
  }

  private onStart(now: number): LifecycleAction[] {
    if (this.current !== "idle" && this.current !== "stopped") return this.dueActions(now);
    // まだ EE.log を読めていなければ掲載だけ始め、最初の snapshot の変化として put する
    if (this.latest === null) {
      this.enterListed();
      return [];
    }
    return this.enter(this.latest, now);
  }

  private onStop(): LifecycleAction[] {
    const wasListed = this.current === "listed";
    this.leaveListed("stopped");
    return wasListed ? [{ type: "delete" }] : [];
  }

  private onSnapshot(s: EeLogSnapshot, now: number): LifecycleAction[] {
    switch (this.current) {
      case "idle":
        if (this.settings.autoStart && matchesAutoStart(s, this.settings.autoStartConditions)) {
          return this.enter(s, now);
        }
        return [];
      case "listed":
        if (isFull(s)) {
          this.leaveListed("hidden_full");
          return [{ type: "delete" }];
        }
        return this.onSnapshotChange(s, now);
      case "hidden_full":
        if (isFull(s)) return [];
        if (this.settings.autoReturn) {
          this.enterListed();
          return [this.put(s, now)];
        }
        this.current = "idle";
        return [];
      case "stopped":
        // start か、プログラム・ページの開き直しで idle に戻るまで自動開始を受けない
        return [];
      case "closed":
      case "hidden":
        // streamer だけの状態。classic では入らない
        return [];
    }
  }

  // idle / stopped から掲載を始める。満員なら一覧に出さずに待つ
  private enter(s: EeLogSnapshot, now: number): LifecycleAction[] {
    if (isFull(s)) {
      this.current = "hidden_full";
      return [];
    }
    this.enterListed();
    return [this.put(s, now)];
  }

  // listed（streamer は closed も）の間の時間の経過による put（変化のまとめ・期限切れを防ぐ再書き込み）
  private dueActions(now: number): LifecycleAction[] {
    if ((this.current !== "listed" && this.current !== "closed") || this.latest === null) return [];
    if (this.changedSince !== null && now - this.changedSince >= CHANGE_BATCH_MS) return [this.put(this.latest, now)];
    if (this.lastPutAt !== null && now - this.lastPutAt >= REFRESH_INTERVAL_MS) return [this.put(this.latest, now)];
    return [];
  }

  // streamer は締め切りを本文の closed で必ず送る（classic は入れない）
  private bodyOf(s: EeLogSnapshot): EeLogRecruitmentBody {
    const body = bodyOf(s);
    return this.mode === "streamer" ? { ...body, closed: this.current === "closed" } : body;
  }

  private put(s: EeLogSnapshot, now: number): LifecycleAction {
    const body = this.bodyOf(s);
    this.lastPutBody = body;
    this.lastPutAt = now;
    this.changedSince = null;
    return { type: "put", body };
  }

  private enterListed(): void {
    this.current = "listed";
    this.lastPutBody = null;
    this.lastPutAt = null;
    this.changedSince = null;
  }

  private leaveListed(next: LifecycleState): void {
    this.current = next;
    this.lastPutBody = null;
    this.lastPutAt = null;
    this.changedSince = null;
  }
}
