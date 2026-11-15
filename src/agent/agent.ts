import { AUTO_START_CONDITIONS } from "../eelog/auto-start.js";
import { EeLogDamageDetector, type DamageRecord } from "../eelog/damage.js";
import { estimateLaunchMs, MissionClearMatcher, missionOpsForRead, type ClearRead } from "../eelog/mission-clear.js";
import { Lifecycle, type LifecycleAction, type LifecycleMode, type LifecycleSettings, type LifecycleState } from "../eelog/lifecycle.js";
import { newViewToken, ObsFeedSender, selectDamagesForFeed, toObsFeed, type ObsFeedBody } from "../eelog/obs-feed.js";
import type { EeLogSnapshot } from "../eelog/types.js";
import {
  applyMissionOp,
  applyResets,
  newMissionRecord,
  toMissionSummary,
  type MissionOp,
  type MissionRecord,
  type MissionSummary,
} from "../shared/missions.js";
import { saveConfig, type AgentConfig, type AgentSettings } from "./config.js";
import type { EeLogWatcher } from "./file-source.js";
import type { ObsClient, ObsSendResult } from "./obs-client.js";
import type { ObsTemplateClient } from "./obs-template-client.js";
import type { RecruitmentClient, SendResult } from "./recruitment-client.js";
import { LIVE_POLL_INTERVAL_MS, type StreamClient } from "./stream-client.js";
import type { StreamerCredentials, StreamerFlow, StreamerLoginHost } from "./streamer-login.js";

// ローカル実行プログラムの中心。EE.log の読み取り結果を状態機械（D11）へ渡し、返った要求を書き込み口へ送り、
// 画面へ配る値（Server-Sent Events の snapshot / lifecycle — D9）を持つ。
// EE.log を読んでいる間は、OBS 表示用の情報（名簿を含む）を共有の送信器（D25）で OBS 用の送り口へ送る

// /events の snapshot。分隊名簿を含むので手元の画面にだけ出す（D9 / R27）
export interface SnapshotEvent {
  // EE.log を開けたか。false なら操作画面に「EE.log が見つかりません」を出す
  found: boolean;
  // まだ一度も読めていなければ null
  snapshot: EeLogSnapshot | null;
}

// /events の lifecycle
export interface LifecycleEvent {
  // 状態機械の動き（D135）。配信者の印があれば streamer。画面が「募集する」「止める」と「募集停止」「一覧に表示しない」の出し分けに使う
  mode: LifecycleMode;
  state: LifecycleState;
  // EE.log を開けたか（SnapshotEvent の found）。配信者用の idle の文言の出し分けに使う（D182）
  reading: boolean;
  // 最後に受けたライブの結果。まだ受けていなければ null。失敗・503 live_unknown では変えず、mode の切り替えで null に戻す（D182）
  lastLive: boolean | null;
  // 設定欄の値。状態機械の設定に、自分の配信URL（D26）と募集する最大人数（D30）、ひとことコメントとタグ（D31）を加えたもの
  settings: AgentSettings;
  // 操作画面の設定欄に出す自動開始の条件の一覧（D11）
  conditions: { id: string; label: string }[];
  // 書き込み口の URL が設定されているか
  serverConfigured: boolean;
  // 直近の送信の結果。まだ送っていなければ null
  lastSend: SendResult | null;
  obs: ObsEvent;
  // 課題の記録（D83）。今の時刻までの区切りのリセットを反映した値。課題の欄を一度も操作していなければ null。
  // 区切りを過ぎると1秒ごとの tick で値が変わり、配り直す
  missions: MissionRecord | null;
  // 配信者のログイン（D123）。印そのものは画面へ出さない
  streamer: StreamerEvent;
}

// 操作画面の配信者のログインの欄（D123）
export interface StreamerEvent {
  // ログイン中の Twitch のログイン名と表示名。ログインしていなければ null
  login: string | null;
  displayName: string | null;
  // 承認待ちなら合言葉と開いたページの URL
  pending: StreamerFlow["pending"];
  notice: StreamerFlow["notice"];
}

// 操作画面の OBS 表示の欄（D25）
export interface ObsEvent {
  // OBS 表示 URL。サーバの URL が設定されていなければ null
  url: string | null;
  // 操作画面の OBS 表示の欄に出す知らせ。操作画面の「URL を作り直す」なら regenerated、
  // 起動時に agent.json の文字列を自分の鍵で照合できず作り直したなら renewed（D42）、
  // 送り口が 409・403 を返したなら rejected（作り直さず、URL の確認を促す — D42）
  notice: "regenerated" | "renewed" | "rejected" | null;
  // 直近の送信の結果。まだ送っていなければ null
  lastSend: ObsSendResult | null;
}

export type AgentEventName = "snapshot" | "lifecycle";

// 状態機械へ渡す EE.log の値（D30）。最大人数を募集する最大人数で小さくし、書き込みの最大人数と満員の判定の両方に使わせる。
// 設定値が EE.log の最大人数以上なら元の値のまま（枠を広げない）。画面（/events の snapshot）と OBS 用の情報には元の値を使う
export function forLifecycle(s: EeLogSnapshot, recruitMaxPlayers: number | null): EeLogSnapshot {
  if (recruitMaxPlayers === null || recruitMaxPlayers >= s.maxPlayers) return s;
  return { ...s, maxPlayers: recruitMaxPlayers };
}

export interface AgentCoreOptions {
  watcher: EeLogWatcher;
  client: RecruitmentClient;
  obsClient: ObsClient;
  // OBS 表示のテンプレートの結び付け直し（D95）。省けば送らない
  obsTemplate?: Pick<ObsTemplateClient, "configured" | "bindViewToken">;
  config: AgentConfig;
  configFile: string;
  // agent.json を読んだときに OBS 表示用の文字列を作り直したか（D42）。true なら操作画面に設定し直しを促す
  obsViewTokenRenewed?: boolean;
  now?: () => number;
  // 値が変わったときに呼ぶ（/events への配信をつなぐ）
  publish?: (event: AgentEventName, data: SnapshotEvent | LifecycleEvent) => void;
  // 送信の失敗などをコンソールへ出す
  log?: (message: string) => void;
  // 課題のクリア判定の照合器（D81）。テストで試験用の型を足した定義を渡す。省けば定義の一覧（MISSION_DEFINITIONS）
  clearMatcher?: MissionClearMatcher;
  // 配信者用の動き（D135）のライブと非表示の問い合わせ。省けば印があっても問い合わせない（ライブにならず掲載しない）
  stream?: Pick<StreamClient, "fetchLive" | "fetchVisibility" | "putVisibility">;
  // ライブの問い合わせのタイマー。テストで差し替える。省けば setInterval（unref したもの）
  setInterval?: (callback: () => void, ms: number) => unknown;
  clearInterval?: (handle: unknown) => void;
}

export class AgentCore implements StreamerLoginHost {
  // 印の受け取り・外し・破棄で mode を変えるときに作り直す（D135）
  private lifecycle: Lifecycle;
  private mode: LifecycleMode;
  // 作り直すたびに増やす。作り直す前に送った問い合わせの応答を、新しい状態機械へ渡さないために使う
  private generation = 0;
  // streamer の間だけ持つライブの問い合わせのタイマー
  private liveTimer: unknown = null;
  // 最後に受けたライブの結果（D182）。画面の文言にだけ使い、状態機械へは渡さない
  private lastLive: boolean | null = null;
  private stopped = false;
  private readonly now: () => number;
  private config: AgentConfig;
  private snapshotEvent: SnapshotEvent = { found: false, snapshot: null };
  private lastSend: SendResult | null = null;
  // 前回配った値の JSON。変わったときだけ配る
  private lastPublished: Record<AgentEventName, string> = { snapshot: "", lifecycle: "" };
  // OBS 用の送信器。サーバの URL が無ければ作らない
  private readonly obsSender: ObsFeedSender | null;
  private obsNotice: ObsEvent["notice"] = null;
  private obsLastSend: ObsSendResult | null = null;
  // agent.json の書き換えの順番待ち。設定の保存・URL の作り直し・課題の操作が重なっても、互いの変更を消さない
  private saving: Promise<unknown> = Promise.resolve();
  private readonly clearMatcher: MissionClearMatcher;
  // 異常ダメージの検出器（D225）と、OBS 用の送信器へ渡す手元の記録（D226。検出時刻の古い順）
  private readonly damageDetector = new EeLogDamageDetector();
  private damages: DamageRecord[] = [];
  // 最初の読み込みが末尾に届かず、次の読み込みも最初の読み込みの続きになるか。
  // 続きでないのに最初の読み込みの行が来たら、ファイルの縮小（ゲームの再起動）とみなして検出器を reset する
  private damageInitialContinues = true;
  // 配信者のログインの途中の状態（D123）。印は agent.json に置き、ここには承認待ちと知らせだけを持つ
  private streamerFlow: StreamerFlow = { pending: null, notice: null };

  constructor(private readonly options: AgentCoreOptions) {
    this.config = options.config;
    this.now = options.now ?? Date.now;
    this.clearMatcher = options.clearMatcher ?? new MissionClearMatcher();
    if (options.obsViewTokenRenewed) this.obsNotice = "renewed";
    this.mode = this.modeOfConfig();
    this.lifecycle = new Lifecycle(this.settings(), this.mode);
    this.obsSender = options.obsClient.configured
      ? new ObsFeedSender((body) => this.sendObs(body), {
          now: this.now,
          setTimeout: (callback, ms) => setTimeout(callback, ms).unref(),
          clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout),
        })
      : null;
    this.obsSender?.setViewToken(this.config.obsViewToken);
    // 起動時に作り直した文字列へ、サーバのテンプレートを結び付け直す（D95。窓を開いていなくても外れないように）
    if (options.obsViewTokenRenewed) this.bindObsTemplate();
    if (this.mode === "streamer") this.startStreamer();
  }

  // 印が空でなければ streamer（D135）。印の無いプログラムは今の動きのまま（R261）
  private modeOfConfig(): LifecycleMode {
    return this.config.streamerToken ? "streamer" : "classic";
  }

  // 印の有無が今の mode と食い違っていれば、掲載中なら取り下げてから状態機械を作り直す（D135）。
  // 取り下げは今の状態機械の stop で作る（classic は listed、streamer は listed・closed のときだけ delete を返す）。
  // 最後に読んだ EE.log の値は新しい状態機械へ渡し直す（classic なら「募集する」ですぐに書き込める）
  private switchModeIfNeeded(): Promise<void> {
    const next = this.modeOfConfig();
    if (next === this.mode) return Promise.resolve();
    const withdrawn = this.dispatch(this.lifecycle.handle({ type: "stop", now: this.now() }));
    this.stopStreamer();
    this.generation += 1;
    this.mode = next;
    this.lastLive = null;
    this.lifecycle = new Lifecycle(this.settings(), next);
    const snapshot = this.snapshotEvent.found ? this.snapshotEvent.snapshot : null;
    const resent = snapshot === null ? Promise.resolve() : this.dispatch(this.handleSnapshot(snapshot));
    if (next === "streamer") this.startStreamer();
    return Promise.all([withdrawn, resent]).then(() => undefined);
  }

  // streamer になった時（起動時・印の受け取り時）に、非表示を読んで合わせてからライブを問い合わせ、以後は 60 秒ごとに問い合わせる。
  // 非表示を先に読むのは、非表示の配信者をライブの応答で一度掲載してしまわないため（D133 の Conditions）
  private startStreamer(): void {
    if (this.stopped || this.options.stream === undefined) return;
    const gen = this.generation;
    void this.syncVisibility(gen).then(() => this.pollLive());
    const setIntervalImpl = this.options.setInterval ?? ((callback, ms) => setInterval(callback, ms).unref());
    this.liveTimer = setIntervalImpl(() => void this.pollLive(), LIVE_POLL_INTERVAL_MS);
  }

  // ライブの問い合わせのタイマーを止める（streamer でなくなったとき・終了時）
  private stopStreamer(): void {
    if (this.liveTimer === null) return;
    (this.options.clearInterval ?? ((handle) => clearInterval(handle as NodeJS.Timeout)))(this.liveTimer);
    this.liveTimer = null;
  }

  // 終了時に呼ぶ。以後はライブを問い合わせない
  stopLive(): void {
    this.stopped = true;
    this.stopStreamer();
  }

  private async syncVisibility(gen: number): Promise<void> {
    const token = this.config.streamerToken;
    const result = await this.options.stream!.fetchVisibility(token);
    if (gen !== this.generation) return;
    if (result === "invalid_token") {
      this.streamerTokenRejected(token);
      return;
    }
    // 読めなければ非表示ではないとして続ける（次の「一覧に表示しない」で合わせ直す）
    if (result === "failed") {
      this.options.log?.("一覧に表示しないかどうかを読み出せませんでした");
      return;
    }
    if (result.hidden) await this.dispatch(this.lifecycle.handle({ type: "hide", now: this.now() }));
    this.publishLifecycle();
  }

  // ライブを1回問い合わせて状態機械へ渡す（D135）。失敗では live を渡さない（掲載を取り下げない — R255）。
  // 401 invalid_streamer_token は印を消して classic へ戻す（D123 と同じ）
  async pollLive(): Promise<void> {
    if (this.mode !== "streamer" || this.options.stream === undefined) return;
    const gen = this.generation;
    const token = this.config.streamerToken;
    const result = await this.options.stream.fetchLive(token);
    if (gen !== this.generation) return;
    if (result === "invalid_token") {
      this.streamerTokenRejected(token);
      return;
    }
    if (result === "failed") return;
    this.lastLive = result.live;
    const sent = this.dispatch(this.lifecycle.handle({ type: "live", live: result.live, now: this.now() }));
    this.publishLifecycle();
    await sent;
  }

  settings(): LifecycleSettings {
    return {
      autoReturn: this.config.autoReturn,
      autoStart: this.config.autoStart,
      autoStartConditions: [...this.config.autoStartConditions],
    };
  }

  // 自分の配信URL（D26）。書き込みの本文へ送る直前に読む（状態機械には渡さない）
  streamUrl(): string {
    return this.config.streamUrl;
  }

  // 募集に添えるひとことコメントとタグ（D31）。配信URLと同じく送る直前に読む（状態機械には渡さない）
  comment(): string {
    return this.config.comment;
  }

  tags(): string[] {
    return [...this.config.tags];
  }

  // 書き込みの本文の missions（D83 / R166）。区切りのリセットを反映した要約。記録が無ければ null。送る直前に読む
  missionSummary(): MissionSummary | null {
    const record = this.currentMissions();
    return record === null ? null : toMissionSummary(record);
  }

  private currentMissions(): MissionRecord | null {
    return this.config.missions === null ? null : applyResets(this.config.missions, this.now());
  }

  // 課題の記録の操作の1か所（D83）。手元の POST /api/missions も EE.log の照合の clear・eelog_read もここを通る。
  // 記録が無ければ newMissionRecord から作り、applyMissionOp → agent.json の保存 → /events の順で行う。操作を当てた記録を返す
  async applyMission(op: MissionOp): Promise<MissionRecord> {
    const next = await this.updateConfig((config) => {
      const now = this.now();
      return { ...config, missions: applyMissionOp(config.missions ?? newMissionRecord(now), op, now) };
    });
    this.publishLifecycle();
    return next.missions!;
  }

  // agent.json の書き換えを1件ずつ行う。並んだ順に、その時点の設定から次の設定を作り、保存できたら持ち替える
  private updateConfig(make: (config: AgentConfig) => AgentConfig): Promise<AgentConfig> {
    const run = this.saving.then(async () => {
      const next = make(this.config);
      await saveConfig(this.options.configFile, next);
      this.config = next;
      return next;
    });
    this.saving = run.catch(() => undefined);
    return run;
  }

  // 配信者の印（D123）。書き込みのヘッダへ送る直前に読む。空ならログインしていない
  streamerToken(): string {
    return this.config.streamerToken;
  }

  // 受け取った印とログイン名・表示名を agent.json に書く。null なら消す（ログアウト・印の期限切れ）。
  // 印の有無が変われば、掲載中の募集を取り下げてから状態機械を作り直す（D135）
  async saveStreamerLogin(credentials: StreamerCredentials | null): Promise<void> {
    await this.updateConfig((config) => ({
      ...config,
      streamerToken: credentials?.token ?? "",
      streamerLogin: credentials?.login ?? "",
      streamerDisplayName: credentials?.displayName ?? "",
    }));
    const switched = this.switchModeIfNeeded();
    this.publishLifecycle();
    await switched;
  }

  // ログインの途中の状態（承認待ち・知らせ）を置き換えて配る
  setStreamerFlow(flow: StreamerFlow): void {
    this.streamerFlow = { pending: flow.pending === null ? null : { ...flow.pending }, notice: flow.notice };
    this.publishLifecycle();
  }

  // 書き込み口が印を受け付けなかった（401 invalid_streamer_token — D123）。送った印が今の印のときだけ消し、もう一度のログインを促す。
  // 保存に失敗しても知らせは出す（次の書き込みでもう一度消しに来る）
  streamerTokenRejected(token: string): void {
    if (token === "" || token !== this.config.streamerToken) return;
    this.streamerFlow = { pending: this.streamerFlow.pending, notice: "expired" };
    void this.saveStreamerLogin(null).catch((err: unknown) => {
      this.options.log?.(`配信者の印を消せませんでした: ${(err as Error).message}`);
      this.publishLifecycle();
    });
  }

  // agent.json の今の表示用の文字列（D100: 採用の中継が本文の viewToken をこれに置き換える）
  obsViewToken(): string {
    return this.config.obsViewToken;
  }

  currentSnapshotEvent(): SnapshotEvent {
    return this.snapshotEvent;
  }

  currentLifecycleEvent(): LifecycleEvent {
    return {
      mode: this.mode,
      state: this.lifecycle.state(),
      reading: this.snapshotEvent.found,
      lastLive: this.lastLive,
      settings: {
        ...this.settings(),
        streamUrl: this.config.streamUrl,
        recruitMaxPlayers: this.config.recruitMaxPlayers,
        comment: this.config.comment,
        tags: [...this.config.tags],
      },
      conditions: AUTO_START_CONDITIONS.map((c) => ({ id: c.id, label: c.label })),
      serverConfigured: this.options.client.configured,
      lastSend: this.lastSend,
      obs: {
        url: this.options.obsClient.viewUrl(this.config.obsViewToken),
        notice: this.obsNotice,
        lastSend: this.obsLastSend,
      },
      missions: this.currentMissions(),
      streamer: {
        login: this.config.streamerToken === "" ? null : this.config.streamerLogin,
        displayName: this.config.streamerToken === "" ? null : this.config.streamerDisplayName,
        pending: this.streamerFlow.pending,
        notice: this.streamerFlow.notice,
      },
    };
  }

  // EE.log を1回読み、変化があれば状態機械へ渡す（2秒ごと）
  async poll(): Promise<void> {
    const result = await this.options.watcher.poll();
    this.snapshotEvent = { found: result.found, snapshot: result.found ? result.snapshot : this.snapshotEvent.snapshot };
    this.publish("snapshot", this.snapshotEvent);
    // 照合は解析と同じ行で行い、書き込みの要約へ間に合うよう状態機械へ渡す前に当てる（D81）
    if (result.read !== null) await this.applyClears(result.read);
    if (result.read !== null) this.detectDamages(result.read, result.snapshot.playerId);
    if (result.found) this.dispatch(this.handleSnapshot(result.snapshot));
    this.publishLifecycle();
  }

  // 今回の行を課題のクリアの照合器に渡し、一致した課題の clear と読み取りの時刻の eelog_read を記録へ当てる（D81）。
  // agent.json に保存できなくても読み取りは止めない（次の読み込みで当て直さない — 行は二度と渡されない）
  private async applyClears(read: ClearRead): Promise<void> {
    const ops = missionOpsForRead(this.clearMatcher, read, this.config.missions, this.now());
    try {
      for (const op of ops) await this.applyMission(op);
    } catch (err) {
      this.options.log?.(`課題の記録を保存できませんでした: ${(err as Error).message}`);
    }
  }

  // 今回の行を異常ダメージの検出器に渡し、記録を手元の配列へ足す（D225・D226）。
  // ミッションが始まったら、開始より前の記録を全部消して開始の後の記録だけにする（C664 の回答B）。
  // ファイルの縮小では検出器だけを reset し、配列は消さない（次のミッション開始か60分で消える）
  private detectDamages(read: ClearRead, selfName: string | null): void {
    if (read.existing && !this.damageInitialContinues) this.damageDetector.reset();
    this.damageInitialContinues = read.existing && !read.caughtUp;
    const now = this.now();
    // 最初の読み込みの行の時刻は起動時刻の推定から求める。末尾に届く前の回は推定できないので記録を作らない（D81 と同じ）
    const launchMs = read.existing && read.caughtUp ? estimateLaunchMs(read.lines, read.fileModifiedMs) : null;
    const result = this.damageDetector.feed(read.lines, { launchMs, nowMs: now, selfName, initial: read.existing });
    const kept = result.missionStartIndex === null ? [...this.damages, ...result.records] : result.records.slice(result.missionStartIndex);
    this.damages = selectDamagesForFeed(kept, now);
  }

  // EE.log の値を、募集する最大人数で置き換えてから状態機械へ渡す（D30）
  private handleSnapshot(snapshot: EeLogSnapshot): LifecycleAction[] {
    return this.lifecycle.handle({ type: "snapshot", snapshot: forLifecycle(snapshot, this.config.recruitMaxPlayers), now: this.now() });
  }

  // 1秒ごと（変化のまとめ・再書き込みの時刻の判定 — D11）
  tick(): void {
    this.dispatch(this.lifecycle.handle({ type: "tick", now: this.now() }));
    this.publishLifecycle();
  }

  // 「募集する」
  start(): Promise<void> {
    const sent = this.dispatch(this.lifecycle.handle({ type: "start", now: this.now() }));
    this.publishLifecycle();
    return sent;
  }

  // 「止める」
  stop(): Promise<void> {
    const sent = this.dispatch(this.lifecycle.handle({ type: "stop", now: this.now() }));
    this.publishLifecycle();
    return sent;
  }

  // 「募集停止」（D135。streamer の listed のときだけ締め切りの put を返す。classic では何もしない）
  close(): Promise<void> {
    const sent = this.dispatch(this.lifecycle.handle({ type: "close", now: this.now() }));
    this.publishLifecycle();
    return sent;
  }

  // 「募集を再開する」（D135。streamer の closed のときだけ put を返す）
  reopen(): Promise<void> {
    const sent = this.dispatch(this.lifecycle.handle({ type: "reopen", now: this.now() }));
    this.publishLifecycle();
    return sent;
  }

  // 「一覧に表示しない」「一覧に表示する」（D135）。サーバの印を PUT /api/eelog/visibility で書き、200 の後に hide / show を渡す。
  // サーバに印が付かないまま手元だけ非表示にしない（/eelog と食い違うため — D134）。streamer でなければ送らずに failed
  async setHidden(hidden: boolean): Promise<"ok" | "failed"> {
    if (this.mode !== "streamer" || this.options.stream === undefined) return "failed";
    const gen = this.generation;
    const token = this.config.streamerToken;
    const result = await this.options.stream.putVisibility(token, hidden);
    if (result === "invalid_token") {
      this.streamerTokenRejected(token);
      return "failed";
    }
    if (result === "failed" || gen !== this.generation) return "failed";
    const sent = this.dispatch(this.lifecycle.handle({ type: result.hidden ? "hide" : "show", now: this.now() }));
    this.publishLifecycle();
    await sent;
    return "ok";
  }

  // 設定の保存。agent.json に書いてから状態機械へ渡す（D11 の Conditions）。
  // 配信URLは省けば今の値のまま。変えた値は次の書き込み（変化・60秒ごとの再書き込み）で送る（D26 の Conditions）。
  // 募集する最大人数も省けば今の値のまま。最後に読んだ EE.log の値があれば、置き換えた値で状態機械へ渡し直し、
  // 満員の判定（取り下げ・戻し）と最大人数の変化による書き込みをやり直させる（D30）。
  // ひとことコメントとタグも省けば今の値のまま。配信URLと同じく次の書き込みで送る（D31）
  async updateSettings(
    settings: LifecycleSettings & { streamUrl?: string; recruitMaxPlayers?: number | null; comment?: string; tags?: string[] },
  ): Promise<void> {
    await this.updateConfig((config) => ({
      ...config,
      autoReturn: settings.autoReturn,
      autoStart: settings.autoStart,
      autoStartConditions: [...settings.autoStartConditions],
      streamUrl: settings.streamUrl ?? config.streamUrl,
      recruitMaxPlayers: settings.recruitMaxPlayers === undefined ? config.recruitMaxPlayers : settings.recruitMaxPlayers,
      comment: settings.comment ?? config.comment,
      tags: settings.tags === undefined ? config.tags : [...settings.tags],
    }));
    this.lifecycle.updateSettings(this.settings());
    const snapshot = this.snapshotEvent.snapshot;
    const sent = snapshot === null ? Promise.resolve() : this.dispatch(this.handleSnapshot(snapshot));
    this.publishLifecycle();
    await sent;
  }

  // 「URL を作り直す」（R58）。nonce だけを新しくした文字列（D42）を agent.json に書いてから、直ちに新しい文字列で送る
  async regenerateObsViewToken(): Promise<void> {
    const obsViewToken = await newViewToken(this.config.deviceKey);
    const next = await this.updateConfig((config) => ({ ...config, obsViewToken }));
    this.obsNotice = "regenerated";
    this.obsSender?.setViewToken(next.obsViewToken);
    this.bindObsTemplate();
    this.publishLifecycle();
  }

  // PUT /api/obs/template/view-token を送る（D95）。行が無ければサーバは何もしない（D92）。
  // 失敗は log に1行出し、次の作り直しか次の保存で結び付け直す（待たない）
  private bindObsTemplate(): void {
    const obsTemplate = this.options.obsTemplate;
    if (obsTemplate === undefined || !obsTemplate.configured) return;
    void obsTemplate.bindViewToken(this.config.obsViewToken).then((result) => {
      if (result.status < 200 || result.status >= 300) {
        this.options.log?.(`OBS 表示のテンプレートを新しい URL に結び付けられませんでした（${result.status}）`);
      }
    });
  }

  // 終了時に呼ぶ。以後は OBS 用の送り口へ送らない（サーバの行は D24 の600秒で消える）
  stopObs(): void {
    this.obsSender?.stop();
  }

  private async sendObs(body: ObsFeedBody): Promise<void> {
    const result = await this.options.obsClient.send(body);
    this.obsLastSend = result;
    // 409・403 を受けても黙って作り直さず、URL の確認を促す（D42）。作り直した後に届いた古い応答では知らせない
    if (result.status === 409 || result.status === 403) {
      if (body.viewToken === this.config.obsViewToken) this.obsNotice = "rejected";
    } else if (result.ok && this.obsNotice === "rejected") {
      this.obsNotice = null;
    }
    if (!result.ok) this.options.log?.(`OBS 表示用の情報の送信に失敗しました（${result.error}）`);
    this.publishLifecycle();
  }

  // EE.log を読めている間の値と募集の状態、課題の残りの要約（D86）・異常ダメージの記録（D226）を送信器へ渡す（変化が無ければ送信器が送らない）。
  // 課題の操作・EE.log の clear は applyMission から、区切りのリセットは1秒ごとの tick から、ここを通る
  private updateObs(): void {
    const snapshot = this.snapshotEvent.snapshot;
    if (this.obsSender === null || !this.snapshotEvent.found || snapshot === null) return;
    // 60分を過ぎた記録は、新しい行が無くても1秒ごとの tick で外れる（D226）
    this.damages = selectDamagesForFeed(this.damages, this.now());
    this.obsSender.update({
      ...toObsFeed(snapshot, this.lifecycle.state(), 0),
      missions: this.missionSummary(),
      damages: this.damages,
    });
  }

  private dispatch(actions: LifecycleAction[]): Promise<void> {
    if (actions.length === 0) return Promise.resolve();
    return this.options.client.send(actions);
  }

  // 送信の結果を受け取る（RecruitmentClient の onResult につなぐ）
  recordSend(result: SendResult): void {
    this.lastSend = result;
    if (!result.ok) this.options.log?.(`募集の${result.action === "put" ? "書き込み" : "取り下げ"}に失敗しました（${result.error}）`);
    this.publishLifecycle();
  }

  private publishLifecycle(): void {
    this.updateObs();
    this.publish("lifecycle", this.currentLifecycleEvent());
  }

  private publish(event: AgentEventName, data: SnapshotEvent | LifecycleEvent): void {
    const json = JSON.stringify(data);
    if (json === this.lastPublished[event]) return;
    this.lastPublished[event] = json;
    this.options.publish?.(event, data);
  }
}
