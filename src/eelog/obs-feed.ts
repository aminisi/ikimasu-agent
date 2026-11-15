// OBS 表示用の情報（D24）。送る側（ドロップページ・ローカル実行プログラム — D25）、中継のサーバ、OBS 表示ページで共有する型。
// 募集の書き込み口（R27 の6項目）とは別の送り口 PUT /api/obs/feed で送り、分隊の名簿を含む（R56）

import type { MissionSummary } from "../shared/missions.js";
import type { DamageRecord } from "./damage.js";
import type { LifecycleState } from "./lifecycle.js";
import type { EeLogSnapshot } from "./types.js";

export const OBS_PHASES = ["lobby", "in_mission"] as const;
export type ObsPhase = (typeof OBS_PHASES)[number];

// 自分の募集の状態（R29 の3つ）
export const OBS_RECRUITMENT_STATES = ["not_recruiting", "recruiting", "hidden_full"] as const;
export type ObsRecruitmentState = (typeof OBS_RECRUITMENT_STATES)[number];

// 分隊の名簿の件数と、名前・ミッション名・ノード名の文字数の上限（D24）
export const OBS_SQUAD_MEMBERS_MAX = 8;
export const OBS_TEXT_MAX_LENGTH = 200;

// 送る異常ダメージの記録の件数の上限と、送り手が持つ期間（分数の属性の上限60分と同じ — D226）
export const OBS_DAMAGES_MAX = 50;
export const OBS_DAMAGE_KEEP_MS = 60 * 60_000;
// 新しい順に必ず残す件数（件数の属性の上限20件と同じ — D226）
export const OBS_DAMAGE_RECENT_COUNT = 20;

// PUT /api/obs/feed の本文の上限（96 KiB — D228。D24 の 4 KiB を改める）。サーバの受け口（src/server/routes/obs.ts）も同じ値を使う。
// 受け口の検査を通る最大の本文（各欄が上限いっぱい・1文字が JSON で6バイト・damages 50件）でも収まる値
export const OBS_FEED_BODY_MAX_BYTES = 98_304;

export interface ObsFeed {
  // 送るたびに1増やす
  seq: number;
  phase: ObsPhase | null;
  missionName: string | null;
  nodeName: string | null;
  currentPlayers: number;
  maxPlayers: number;
  // 0〜8件、各1〜200文字
  squadMembers: string[];
  recruitmentState: ObsRecruitmentState;
  // 課題の残りの要約（D86）。記録が無ければ null。省略は null と同じ（missions を送らない古い送り手のため）
  missions?: MissionSummary | null;
  // 異常ダメージの記録（検出時刻の古い順 — D226）。省略は [] と同じ（damages を送らない古い送り手のため）
  damages?: DamageRecord[];
}

// PUT /api/obs/feed の本文。これ以外のキーは 400
export interface ObsFeedBody {
  // 表示用の文字列（<nonce>.<mac> — D42）
  viewToken: string;
  feed: ObsFeed;
}

// ここから下は送る側の共有部品（D25）。ドロップページとローカル実行プログラムの両方から使うので、
// Node.js 固有のモジュールもブラウザの DOM も参照しない（D8 の共有モジュールと同じ）

// 表示用の文字列の乱数（nonce）のバイト数（D42）
export const VIEW_TOKEN_NONCE_BYTES = 16;

// 表示用の文字列の形（D42）。nonce（16 バイトの乱数の base64url、22文字）と mac（SHA-256 の base64url、43文字）を . でつなぐ
export const VIEW_TOKEN_PATTERN = /^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/;

// mac のハッシュの入力の前置き（D42）。サーバの照合（src/server/routes/obs.ts）も同じ値を使う
export const VIEW_TOKEN_MAC_CONTEXT = "ikimasu-obs-view-v1";

// 値が変わってから送るまでのまとめの時間（D25。状態機械の CHANGE_BATCH_MS と同じ考え方）
export const OBS_FEED_BATCH_MS = 1_000;

// 変化が無いときの再送の間隔（D25。サーバの保存期間600秒より十分短い）
export const OBS_FEED_REFRESH_MS = 60_000;

// 形（VIEW_TOKEN_PATTERN）だけを確かめる。端末の鍵との照合は isViewToken
export function isViewTokenShape(value: unknown): value is string {
  return typeof value === "string" && VIEW_TOKEN_PATTERN.test(value);
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// mac = base64url(SHA-256("ikimasu-obs-view-v1:" + 端末の鍵 + ":" + nonce))（D42）
export async function viewTokenMac(deviceKey: string, nonce: string): Promise<string> {
  const input = new TextEncoder().encode(`${VIEW_TOKEN_MAC_CONTEXT}:${deviceKey}:${nonce}`);
  return base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", input)));
}

// 形が合い、mac がこの端末の鍵から導いた値と一致するか（D42）。旧形式（43文字）や別の鍵で作った文字列は false
export async function isViewToken(value: unknown, deviceKey: string): Promise<boolean> {
  if (!isViewTokenShape(value)) return false;
  const [nonce, mac] = value.split(".") as [string, string];
  return mac === (await viewTokenMac(deviceKey, nonce));
}

// 新しい nonce で表示用の文字列を作る（D42。「URL を作り直す」— R58 も nonce だけを新しくする）。乱数はテストで差し替えられる
export async function newViewToken(
  deviceKey: string,
  randomBytes: (length: number) => Uint8Array = (length) => crypto.getRandomValues(new Uint8Array(length)),
): Promise<string> {
  const nonce = base64Url(randomBytes(VIEW_TOKEN_NONCE_BYTES));
  return `${nonce}.${await viewTokenMac(deviceKey, nonce)}`;
}

// 状態機械の状態から自分の募集の状態（R29 の3つ）への対応（D25）
const RECRUITMENT_STATE_OF: Record<LifecycleState, ObsRecruitmentState> = {
  idle: "not_recruiting",
  stopped: "not_recruiting",
  listed: "recruiting",
  hidden_full: "hidden_full",
  // 配信者用の動き（D133）の締め切りと非表示は、OBS の状態の値を増やさず「募集していない」として写す
  closed: "not_recruiting",
  hidden: "not_recruiting",
};

function clampText(value: string | null): string | null {
  return value === null ? null : value.slice(0, OBS_TEXT_MAX_LENGTH);
}

function clampCount(value: number, min: number): number {
  return Math.min(OBS_SQUAD_MEMBERS_MAX, Math.max(min, Math.trunc(value)));
}

// EeLogSnapshot と状態機械の状態から送る値を作る（D25）。送り口の上限（D24）に収まるよう、長さと件数を切り詰める
export function toObsFeed(snapshot: EeLogSnapshot, state: LifecycleState, seq: number): ObsFeed {
  return {
    seq,
    phase: snapshot.phase === "unknown" ? null : snapshot.phase,
    missionName: clampText(snapshot.missionName),
    nodeName: clampText(snapshot.nodeName),
    currentPlayers: clampCount(snapshot.currentPlayers, 0),
    maxPlayers: clampCount(snapshot.maxPlayers, 1),
    squadMembers: snapshot.squadMembers
      .filter((name) => name !== "")
      .slice(0, OBS_SQUAD_MEMBERS_MAX)
      .map((name) => name.slice(0, OBS_TEXT_MAX_LENGTH)),
    recruitmentState: RECRUITMENT_STATE_OF[state],
  };
}

// 送り手が持つ記録から送る分を選ぶ（D226）。結果は検出時刻の古い順。
// 1. 検出時刻が nowMs − OBS_DAMAGE_KEEP_MS より前の記録を外す
// 2. 新しい順に OBS_DAMAGE_RECENT_COUNT 件を残す
// 3. それより古い記録は、同じ人（player。null は「不明」の1人）のより新しい記録の中にそれ以上の値が無いものだけを残す
// 4. 合計が OBS_DAMAGES_MAX を超えたら古いものから外す
export function selectDamagesForFeed(records: readonly DamageRecord[], nowMs: number): DamageRecord[] {
  const cutoff = nowMs - OBS_DAMAGE_KEEP_MS;
  // 検出時刻の古い順（同じ時刻は渡された順）
  const recent = records
    .map((record, index) => ({ record, index }))
    .filter(({ record }) => record.atMs >= cutoff)
    .sort((a, b) => a.record.atMs - b.record.atMs || a.index - b.index)
    .map(({ record }) => record);
  const olderEnd = Math.max(0, recent.length - OBS_DAMAGE_RECENT_COUNT);
  // 新しい側から見て、人ごとのこれまでの最大値
  const maxNewer = new Map<string | null, bigint>();
  const kept: DamageRecord[] = [];
  for (let i = recent.length - 1; i >= 0; i--) {
    const record = recent[i]!;
    const value = BigInt(record.damage);
    const newerMax = maxNewer.get(record.player);
    if (i >= olderEnd || newerMax === undefined || newerMax < value) kept.push(record);
    if (newerMax === undefined || newerMax < value) maxNewer.set(record.player, value);
  }
  // kept は新しい順。上限を超えた古い側を外して古い順へ戻す
  return kept.slice(0, OBS_DAMAGES_MAX).reverse();
}

function bodyBytes(body: ObsFeedBody): number {
  return new TextEncoder().encode(JSON.stringify(body)).length;
}

// 本文が送り口の上限（OBS_FEED_BODY_MAX_BYTES）を超えるときは、damages を古いものから外して収める。
// 上限は検査を通る本文なら50件が入る値（D228）なので、外す記録は通常0件で、送り手の切り詰めの誤りで
// 上限を超えたときの安全装置として働く（超えると 413 で名簿や状態まで届かなくなる）。
// damages を全部外しても超える本文はそのまま返す（従来の欄だけで超えるかは送り手の切り詰め — toObsFeed の範囲）
export function fitObsFeedBody(body: ObsFeedBody): ObsFeedBody {
  const damages = body.feed.damages;
  if (damages === undefined || damages.length === 0 || bodyBytes(body) <= OBS_FEED_BODY_MAX_BYTES) return body;
  let drop = 1;
  while (drop < damages.length) {
    const candidate = { ...body, feed: { ...body.feed, damages: damages.slice(drop) } };
    if (bodyBytes(candidate) <= OBS_FEED_BODY_MAX_BYTES) return candidate;
    drop += 1;
  }
  return { ...body, feed: { ...body.feed, damages: [] } };
}

export interface ObsFeedClock {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

// seq を除いた中身。変化の判定に使う
function contentOf(feed: ObsFeed): string {
  const { seq: _seq, ...rest } = feed;
  return JSON.stringify(rest);
}

// 送信の間引き（D25）。値が変わったら1秒まとめて1回、変わらなくても60秒ごとに1回 send を呼ぶ。
// seq は送るたびにこの送信器が1ずつ増やして入れる（update に渡した値の seq は使わない）。
// 送信は1件ずつ順に行う。send の失敗はここでは扱わず（呼び出し側が画面に出す）、次の変化か60秒後の再送で送り直す
export class ObsFeedSender {
  private viewToken: string | null = null;
  private latest: ObsFeed | null = null;
  // 前回送った中身。まだ送っていなければ null
  private lastSent: string | null = null;
  private seq = 0;
  private batchTimer: unknown = undefined;
  private refreshTimer: unknown = undefined;
  private stopped = false;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly send: (body: ObsFeedBody) => Promise<void>,
    private readonly clock: ObsFeedClock,
  ) {}

  // 作り直し。変えたら直ちに1回送る
  setViewToken(token: string): void {
    if (this.stopped || token === this.viewToken) return;
    const first = this.viewToken === null;
    this.viewToken = token;
    if (this.latest === null) return;
    // 最初の設定は、値の変化として1秒まとめに任せる
    if (first) this.scheduleBatch();
    else this.flush();
  }

  update(feed: ObsFeed): void {
    if (this.stopped) return;
    this.latest = feed;
    if (contentOf(feed) === this.lastSent) {
      // 送った値に戻ったら、まとめの待ちを取り消す
      this.cancelBatch();
      return;
    }
    this.scheduleBatch();
  }

  // 読み取りを止めたら呼ぶ。以後は送らない（サーバの行は D24 の600秒で消える）
  stop(): void {
    this.stopped = true;
    this.cancelBatch();
    this.clock.clearTimeout(this.refreshTimer);
    this.refreshTimer = undefined;
  }

  private scheduleBatch(): void {
    if (this.batchTimer !== undefined || this.viewToken === null) return;
    this.batchTimer = this.clock.setTimeout(() => {
      this.batchTimer = undefined;
      this.flush();
    }, OBS_FEED_BATCH_MS);
  }

  private cancelBatch(): void {
    this.clock.clearTimeout(this.batchTimer);
    this.batchTimer = undefined;
  }

  private flush(): void {
    if (this.stopped || this.viewToken === null || this.latest === null) return;
    this.cancelBatch();
    this.clock.clearTimeout(this.refreshTimer);
    this.seq += 1;
    // 本文の上限（D228 の 96 KiB）を超える分の damages は古いものから外す（安全装置。検査を通る本文なら外さない）
    const body = fitObsFeedBody({ viewToken: this.viewToken, feed: { ...this.latest, seq: this.seq } });
    this.lastSent = contentOf(this.latest);
    this.queue = this.queue.then(() => this.send(body)).catch(() => undefined);
    this.refreshTimer = this.clock.setTimeout(() => {
      this.refreshTimer = undefined;
      this.flush();
    }, OBS_FEED_REFRESH_MS);
  }
}
