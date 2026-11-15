import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { AUTO_START_CONDITIONS } from "../eelog/auto-start.js";
import { DEFAULT_LIFECYCLE_SETTINGS, type LifecycleSettings } from "../eelog/lifecycle.js";
import { isViewToken, newViewToken } from "../eelog/obs-feed.js";
import { MISSION_DEFINITIONS, parseMissionRecord, type MissionOp, type MissionRecord } from "../shared/missions.js";

// ローカル実行プログラムの設定ファイル %APPDATA%\ikimasu_s\agent.json の読み書き（D9）

export interface AgentConfig extends LifecycleSettings {
  // 初回起動時に 32 バイトの乱数を base64url で作る（D10）
  deviceKey: string;
  // 書き込み口のあるサーバの URL。空なら書き込みを送らない
  serverUrl: string;
  // OBS 表示用の文字列（D25 / R55）。端末の鍵から <nonce>.<mac> の形で導く（D42）。初回に作り、「URL を作り直す」で作り直す
  obsViewToken: string;
  // 自分の配信URL（D26）。空なら書き込みの本文で null を送る。空か http・https の URL だけを保存する（D45）。
  // 配信サイトの URL かどうかの検証は書き込み口に任せる
  streamUrl: string;
  // 募集する最大人数（D30）。null なら分隊の上限のまま。状態機械へ渡す EE.log の値の最大人数をこの値で小さくする
  recruitMaxPlayers: number | null;
  // 募集に添えるひとことコメント（D31）。空なら書き込みの本文で null を送る
  comment: string;
  // 募集に添えるタグ（D31）。書き込みの本文でそのまま送る
  tags: string[];
  // 課題の記録（D83）。課題の欄を一度も操作していなければ null。書き込みの本文の missions へはリセットを反映した要約を送る
  missions: MissionRecord | null;
  // ローカル実行プログラムへ受け渡した配信者の印（D123）。空ならログインしていない。端末の鍵と同じ扱いで、ログにも画面にも出さない。
  // 書き込みのヘッダ X-Ikimasu-Streamer に添える
  streamerToken: string;
  // 印を受け取ったときの Twitch のログイン名と表示名（操作画面のログイン中の表示に使う）。印が空なら空
  streamerLogin: string;
  streamerDisplayName: string;
}

// 操作画面の設定欄の値（PUT /api/settings の本文と /events の lifecycle の settings）
export type AgentSettings = LifecycleSettings & { streamUrl: string; recruitMaxPlayers: number | null; comment: string; tags: string[] };

// ひとことコメントとタグの上限（D31。書き込み口の検証 D3 と同じ。文字＝コードポイントで数える）。
// 超えた値を保存すると以後の書き込みがすべて 400 になるので、手元の保存の時点で拒む
export const COMMENT_MAX_LENGTH = 100;
export const MAX_TAGS = 10;
export const TAG_MAX_LENGTH = 20;

// 書き込み口と同じく制御文字を拒む（D3）
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

// 募集する最大人数の範囲（D30。書き込み口の最大人数の検証 D3 と同じ）
export const RECRUIT_MAX_PLAYERS_MIN = 2;
export const RECRUIT_MAX_PLAYERS_MAX = 6;

// 本番の URL はまだ決まっていない（Railway のドメイン未発行）。決まるまでは空にして、鍵を知らない宛先へ送らない
export const DEFAULT_SERVER_URL = "";

// 32 バイトの乱数を base64url（パディング無し）にした43文字。書き込み口の KEY_PATTERN と同じ（D10）
const DEVICE_KEY_PATTERN = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;

export function newDeviceKey(): string {
  return randomBytes(32).toString("base64url");
}

export function isDeviceKey(value: unknown): value is string {
  return typeof value === "string" && DEVICE_KEY_PATTERN.test(value);
}

// 配信者の印は書き込み口のセッションの鍵と同じ形（32 バイトの乱数の base64url — D118・D123）
export function isStreamerToken(value: unknown): value is string {
  return isDeviceKey(value);
}

// ログイン名・表示名の文字数の上限（Twitch は25文字。表示の崩れと設定ファイルの膨らみを防ぐ仮置き）
export const STREAMER_NAME_MAX_LENGTH = 100;

// 配信者のログイン名・表示名として保存してよい値か。1〜100文字・制御文字なし
export function isStreamerName(value: unknown): value is string {
  return typeof value === "string" && value !== "" && Array.from(value).length <= STREAMER_NAME_MAX_LENGTH && !CONTROL_CHARS.test(value);
}

// %APPDATA%\ikimasu_s\agent.json。APPDATA が無い環境（Windows 以外）ではホームの下に置く
export function configPathFromEnv(env: NodeJS.ProcessEnv): string {
  const base = env.APPDATA?.trim() || path.join(env.HOME ?? env.USERPROFILE ?? ".", ".config");
  return path.join(base, "ikimasu_s", "agent.json");
}

// 会話ファイル agent-session.json（D44）。agent.json と同じフォルダ（ユーザーのプロファイルの下）に置く
export function sessionPathFromConfigPath(configFile: string): string {
  return path.join(path.dirname(configFile), "agent-session.json");
}

// 起動中のローカル実行プログラムの待ち受けのポートと起動ごとの合言葉（D44）。2回目の起動が自分のものかを見分けるのに使う
export interface AgentSession {
  port: number;
  token: string;
}

// 合言葉は randomBytes(32) の base64url（43文字。D44）
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function isAgentSession(value: unknown): value is AgentSession {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.port === "number" &&
    Number.isInteger(v.port) &&
    v.port > 0 &&
    v.port <= 65535 &&
    typeof v.token === "string" &&
    SESSION_TOKEN_PATTERN.test(v.token)
  );
}

// 会話ファイルを書く（起動時）。一時ファイルに書いてから置き換え、書きかけを読ませない
export async function writeAgentSession(file: string, session: AgentSession): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify({ port: session.port, token: session.token }) + "\n", { encoding: "utf8", mode: 0o600 });
  await rename(tmp, file);
}

// 会話ファイルを読む。無い・読めない・形が合わなければ null（2回目の起動は「ポートが使用中」で終わる — D44）
export async function readAgentSession(file: string): Promise<AgentSession | null> {
  try {
    const value = JSON.parse(await readFile(file, "utf8")) as unknown;
    return isAgentSession(value) ? { port: value.port, token: value.token } : null;
  } catch {
    return null;
  }
}

// 会話ファイルを消す（終了時）。自分の合言葉が書かれているときだけ消す（ほかの起動が書いたものを消さない）
export async function removeAgentSession(file: string, token: string): Promise<void> {
  const session = await readAgentSession(file);
  if (session === null || session.token !== token) return;
  await rm(file, { force: true });
}

// 書き込み口へ鍵を送ってよい URL か。鍵が平文で流れないよう、http は手元（127.0.0.1 / localhost）だけを許す
export function isAllowedServerUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.username !== "" || url.password !== "") return false;
  if (url.protocol === "https:") return true;
  return url.protocol === "http:" && (url.hostname === "127.0.0.1" || url.hostname === "localhost");
}

// 配信URLとして保存してよい値か。前後の空白を除いて空か、http・https の URL（D45）。
// 操作用の口から javascript: などを保存させて書き込みに載せられないよう、保存の手前で形を限る
export function isStreamUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed === "") return true;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return false;
  }
  return url.protocol === "http:" || url.protocol === "https:";
}

// 課題の欄の操作の本文（POST /api/missions — D83 / D89）。行ったかどうかの切り替え {type:"set_done",id,done}・
// 残り回数の増減 {type:"adjust",id,delta}・課題の有効・無効の切り替え {type:"set_enabled",id,enabled} だけを受け、
// それ以外の項目を含む・種類に合わない操作は null。set_done・adjust は定義に無い識別子も null にする。
// set_enabled は id が文字列なら定義に無い識別子も受け、記録を変えずに返すかどうかは applyMissionOp に任せる（D89 / D87）。
// clear と eelog_read は EE.log の照合の内部の操作（D81）なので、手元の入口からは受けない
export function parseMissionOpBody(value: unknown): Extract<MissionOp, { type: "set_done" | "adjust" | "set_enabled" }> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const keys = Object.keys(v).sort().join(",");
  if (v.type === "set_enabled" && keys === "enabled,id,type" && typeof v.id === "string" && typeof v.enabled === "boolean") {
    return { type: "set_enabled", id: v.id, enabled: v.enabled };
  }
  const def = MISSION_DEFINITIONS.find((d) => d.id === v.id);
  if (def === undefined) return null;
  if (v.type === "set_done" && def.kind === "done" && keys === "done,id,type" && typeof v.done === "boolean") {
    return { type: "set_done", id: def.id, done: v.done };
  }
  if (v.type === "adjust" && def.kind === "count" && keys === "delta,id,type" && (v.delta === 1 || v.delta === -1)) {
    return { type: "adjust", id: def.id, delta: v.delta };
  }
  return null;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}

const KNOWN_CONDITION_IDS = new Set(AUTO_START_CONDITIONS.map((c) => c.id));

// 設定の3項目だけを検査して返す。形が合わなければ null（PUT /api/settings と設定ファイルの読み込みで使う）。
// 配信URLは parseStreamUrl で別に読む
export function parseSettings(value: unknown): LifecycleSettings | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.autoReturn !== "boolean" || typeof v.autoStart !== "boolean") return null;
  if (!isStringArray(v.autoStartConditions)) return null;
  if (!v.autoStartConditions.every((id) => KNOWN_CONDITION_IDS.has(id))) return null;
  return {
    autoReturn: v.autoReturn,
    autoStart: v.autoStart,
    autoStartConditions: [...new Set(v.autoStartConditions)],
  };
}

// PUT /api/settings の本文の配信URL（D26）。項目が無ければ undefined（今の値を変えない）、受ける値（isStreamUrl — D45）なら
// 前後の空白を除いた値、受けない値なら null
export function parseStreamUrl(value: unknown): string | null | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (!("streamUrl" in v)) return undefined;
  return isStreamUrl(v.streamUrl) ? v.streamUrl.trim() : null;
}

// 募集する最大人数として受ける値か。null（分隊の上限のまま）か 2〜6 の整数（D30）
export function isRecruitMaxPlayers(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === "number" && Number.isInteger(value) && value >= RECRUIT_MAX_PLAYERS_MIN && value <= RECRUIT_MAX_PLAYERS_MAX)
  );
}

// PUT /api/settings の本文の募集する最大人数（D30）。項目が無ければ undefined（今の値を変えない）、受ける値ならその値、
// 範囲外・整数でなければ false（null は「分隊の上限のまま」の値なので、不正の印には使えない）
export function parseRecruitMaxPlayers(value: unknown): number | null | undefined | false {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  if (!("recruitMaxPlayers" in v)) return undefined;
  return isRecruitMaxPlayers(v.recruitMaxPlayers) ? v.recruitMaxPlayers : false;
}

// 文字列の文字数（コードポイントで数える。書き込み口と同じ）
function charLength(value: string): number {
  return Array.from(value).length;
}

// ひとことコメントとして受ける値か。前後の空白を除いた後で100文字まで・制御文字なし（D31）
export function isComment(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return charLength(trimmed) <= COMMENT_MAX_LENGTH && !CONTROL_CHARS.test(trimmed);
}

// タグを書き込み口と同じ規則（NFKC と前後の空白の除去 — D23）で揃え、空・重複を除く。
// 10件まで・1件20文字まで・制御文字なしを満たさなければ null（D31）
export function normalizeTags(value: unknown): string[] | null {
  if (!isStringArray(value)) return null;
  const tags: string[] = [];
  for (const raw of value) {
    const tag = raw.normalize("NFKC").trim();
    if (tag === "" || tags.includes(tag)) continue;
    if (charLength(tag) > TAG_MAX_LENGTH || CONTROL_CHARS.test(tag)) return null;
    tags.push(tag);
  }
  return tags.length > MAX_TAGS ? null : tags;
}

// PUT /api/settings の本文のひとことコメント（D31）。項目が無ければ undefined（今の値を変えない）、
// 受ける値なら前後の空白を除いた値、受けない値なら null
export function parseComment(value: unknown): string | null | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (!("comment" in v)) return undefined;
  return isComment(v.comment) ? v.comment.trim() : null;
}

// PUT /api/settings の本文のタグ（D31）。項目が無ければ undefined（今の値を変えない）、受ける値なら揃えた値、受けない値なら null
export function parseTags(value: unknown): string[] | null | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (!("tags" in v)) return undefined;
  return normalizeTags(v.tags);
}

// 表示用の文字列は端末の鍵から導くので（D42）、鍵を受けて作る
async function defaultConfig(deviceKey: string = newDeviceKey()): Promise<AgentConfig> {
  return {
    deviceKey,
    serverUrl: DEFAULT_SERVER_URL,
    obsViewToken: await newViewToken(deviceKey),
    streamUrl: "",
    recruitMaxPlayers: null,
    comment: "",
    tags: [],
    missions: null,
    streamerToken: "",
    streamerLogin: "",
    streamerDisplayName: "",
    ...DEFAULT_LIFECYCLE_SETTINGS,
    autoStartConditions: [...DEFAULT_LIFECYCLE_SETTINGS.autoStartConditions],
  };
}

// 読み込んだ値のうち使えるものを残し、欠けた・壊れた項目を既定値で埋める。鍵・表示用の文字列が使えなければ作り直す。
// 表示用の文字列は、自分の鍵で照合できなければ（旧形式・別の鍵のもの — D42）作り直し、保存してあった値を
// 作り直したことを obsViewTokenRenewed で返す（操作画面で OBS の設定し直しを促す）。
// 課題の記録は parseMissionRecord で読み、読めない値は null にする（他の項目の読み込みは止めない — D83）。読んだ記録には nowMs までの区切りを反映する
async function normalize(value: unknown, nowMs: number): Promise<{ config: AgentConfig; changed: boolean; obsViewTokenRenewed: boolean }> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { config: await defaultConfig(), changed: true, obsViewTokenRenewed: false };
  }
  const v = value as Record<string, unknown>;
  const base = await defaultConfig(isDeviceKey(v.deviceKey) ? v.deviceKey : undefined);
  const keepViewToken = await isViewToken(v.obsViewToken, base.deviceKey);
  // 配信者の印はログイン名・表示名と3つそろって読めたときだけ残す（どれかが壊れていれば、ログインし直してもらう — D123）
  const keepStreamer = isStreamerToken(v.streamerToken) && isStreamerName(v.streamerLogin) && isStreamerName(v.streamerDisplayName);
  const config: AgentConfig = {
    deviceKey: base.deviceKey,
    serverUrl: typeof v.serverUrl === "string" ? v.serverUrl : base.serverUrl,
    obsViewToken: keepViewToken ? (v.obsViewToken as string) : base.obsViewToken,
    streamUrl: isStreamUrl(v.streamUrl) ? v.streamUrl : base.streamUrl,
    recruitMaxPlayers: isRecruitMaxPlayers(v.recruitMaxPlayers) ? v.recruitMaxPlayers : base.recruitMaxPlayers,
    comment: isComment(v.comment) ? v.comment.trim() : base.comment,
    tags: normalizeTags(v.tags) ?? base.tags,
    missions: parseMissionRecord(v.missions, nowMs),
    streamerToken: keepStreamer ? (v.streamerToken as string) : base.streamerToken,
    streamerLogin: keepStreamer ? (v.streamerLogin as string) : base.streamerLogin,
    streamerDisplayName: keepStreamer ? (v.streamerDisplayName as string) : base.streamerDisplayName,
    autoReturn: typeof v.autoReturn === "boolean" ? v.autoReturn : base.autoReturn,
    autoStart: typeof v.autoStart === "boolean" ? v.autoStart : base.autoStart,
    autoStartConditions: base.autoStartConditions,
  };
  const settings = parseSettings({ ...config, autoStartConditions: v.autoStartConditions });
  if (settings !== null) config.autoStartConditions = settings.autoStartConditions;
  return {
    config,
    changed: JSON.stringify(config) !== JSON.stringify(v),
    obsViewTokenRenewed: !keepViewToken && typeof v.obsViewToken === "string" && v.obsViewToken !== "",
  };
}

export async function saveConfig(file: string, config: AgentConfig): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  // 一時ファイルに書いてから置き換え、書きかけの設定ファイルを残さない
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify(config, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
  await rename(tmp, file);
}

export interface LoadedConfig {
  config: AgentConfig;
  // 保存してあった OBS 表示用の文字列を、自分の鍵で照合できず作り直したか（D42）
  obsViewTokenRenewed: boolean;
}

// 設定ファイルを読む。無ければ鍵を作って書く。JSON として読めないファイルは消さずに別名へ退避してから作り直す
export async function loadOrCreateConfig(file: string, now: Date = new Date()): Promise<AgentConfig> {
  return (await loadOrCreateConfigWithStatus(file, now)).config;
}

// loadOrCreateConfig と同じ読み込みで、OBS 表示用の文字列を作り直したかも返す（D42）
export async function loadOrCreateConfigWithStatus(file: string, now: Date = new Date()): Promise<LoadedConfig> {
  let text: string | null;
  try {
    text = await readFile(file, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    text = null;
  }

  let parsed: unknown = undefined;
  if (text !== null) {
    try {
      parsed = JSON.parse(text);
    } catch {
      const stamp = now.toISOString().replace(/[:.]/g, "-");
      await rename(file, `${file}.broken-${stamp}`);
    }
  }

  const { config, changed, obsViewTokenRenewed } = await normalize(parsed, now.getTime());
  if (text === null || changed) await saveConfig(file, config);
  return { config, obsViewTokenRenewed };
}
