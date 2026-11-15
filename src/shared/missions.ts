// ウィークリー・デイリーの課題の定義・記録・区切りの計算・要約（D80）。
// 一覧画面・ドロップページ・ローカル実行プログラム・サーバの検査・OBS 表示が同じ規則を使う。
// 実行環境に依存しない純関数だけを置き、DOM・localStorage・fs は参照しない（保存は各画面の担当 — D82・D83）

export type MissionPeriod = "daily" | "weekly";

interface MissionDefinitionBase {
  id: string; // 英小文字・数字・_ の1〜32文字。保存と送信に使う。一度使ったら変えない
  label: string; // 画面・一覧・OBS 表示に出す表示名
  period: MissionPeriod;
  clearLogPatterns: readonly RegExp[]; // クリア判定に使う EE.log の行の型（行の本文に test する。g・y フラグは付けない）。0件なら自動のクリアなし
}
export type MissionDefinition =
  | (MissionDefinitionBase & { kind: "done" })
  | (MissionDefinitionBase & { kind: "count"; grantPerPeriod: number; max: number; initial: number });

// 課題の定義の一覧（差し替え口。AUTO_START_CONDITIONS と同じ考え方）。課題を足すときの手順（D189）:
//   1. MISSION_DEFINITIONS に1行足す。
//   2. src/shared/missions.test.ts の定義の一覧の試験に1行足す。
//   3. npm run build:bundles を実行する。
//   4. npm test を実行する。
//   5. ローカル実行プログラムを npm run build:agent で作り直して配布する。
// 課題をやめるときは行を消す（保存済みの値は parseMissionRecord が捨てる）。
// 氷河の縛りの initial（記録を初めて作るときの残り）は C291 の回答Aで 3 に確定。値はこの1か所で変えられる
export const MISSION_DEFINITIONS: ReadonlyArray<MissionDefinition> = [
  { id: "archimedea_deep", label: "深淵アルキメディア", period: "weekly", kind: "done", clearLogPatterns: [] },
  { id: "archimedea_temporal", label: "次元アルキメディア", period: "weekly", kind: "done", clearLogPatterns: [] },
  { id: "netracells", label: "ネットセル", period: "weekly", kind: "done", clearLogPatterns: [] },
  { id: "descendia", label: "ディセンディア", period: "weekly", kind: "done", clearLogPatterns: [] },
  { id: "archon_hunt", label: "アルコンハント", period: "weekly", kind: "done", clearLogPatterns: [] },
  { id: "sortie", label: "ソーティ", period: "daily", kind: "done", clearLogPatterns: [] },
  {
    id: "icebind",
    label: "氷河の縛り",
    period: "weekly",
    kind: "count",
    grantPerPeriod: 3,
    max: 9,
    initial: 3,
    clearLogPatterns: [],
  },
];

// 端末に保存する記録（localStorage・agent.json に JSON で置く）
export interface MissionRecord {
  version: 1;
  dailyEpoch: number; // 反映した最後の毎日の区切り（UTC 0時の epoch ミリ秒）
  weeklyEpoch: number; // 反映した最後の毎週の区切り（月曜 UTC 0時の epoch ミリ秒）
  done: Record<string, boolean>; // kind "done" の課題
  counts: Record<string, number>; // kind "count" の課題
  enabled: Record<string, boolean>; // 定義のすべての課題 → 有効なら true（募集者が行くつもりのある課題）。無効の課題は値を止め、要約に入れない（D87）
  disabledEpoch: Record<string, number>; // 無効の kind "done" の課題 → 無効にしたときのその課題の周期の区切り（dailyEpoch か weeklyEpoch の値 — D87）
  eelogReadAt: number | null; // 最後に EE.log を読み取った時刻（epoch ミリ秒）。読んだことが無ければ null（D81）。サーバへは送らない（R165）
}

// サーバ・OBS 表示へ送る要約（募集の書き込み・OBS 用の送信・一覧の取得口で同じ形）
export interface MissionSummary {
  done: string[]; // 完了の課題の識別子（定義の順）
  pending: string[]; // 未完了の課題の識別子（定義の順）
  counts: Record<string, number>; // 残り回数の課題の識別子 → 残り回数
}

export type MissionOp =
  | { type: "set_done"; id: string; done: boolean }
  | { type: "adjust"; id: string; delta: 1 | -1 }
  | { type: "clear"; id: string } // EE.log のクリア（done は true、count は −1）
  | { type: "set_enabled"; id: string; enabled: boolean } // 課題の有効・無効の切り替え（D87）
  | { type: "eelog_read"; at: number }; // EE.log を読み取った時刻の記録（D81）

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
// epoch 0（1970-01-01）は木曜日なので、最初の月曜日 UTC 0時は 4 日後
const FIRST_MONDAY_MS = 4 * DAY_MS;

// 区切りは日本時間 9時＝UTC 0時。日本には夏時間が無いので Intl のタイムゾーンを使わず UTC の算術で求める（D80 Metrics）

// nowMs 以前で最も新しい UTC 0時（＝日本時間 9時）
export function dailyBoundary(nowMs: number): number {
  return Math.floor(nowMs / DAY_MS) * DAY_MS;
}

// nowMs 以前で最も新しい月曜 UTC 0時（＝月曜 日本時間 9時）
export function weeklyBoundary(nowMs: number): number {
  return Math.floor((nowMs - FIRST_MONDAY_MS) / WEEK_MS) * WEEK_MS + FIRST_MONDAY_MS;
}

// 次の毎日の区切り（画面の再計算の予約に使う）
export function nextBoundary(nowMs: number): number {
  return dailyBoundary(nowMs) + DAY_MS;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clampCount(value: number, max: number): number {
  return Math.min(max, Math.max(0, value));
}

// 課題が有効かどうか。キーが無ければ有効（D87）
export function isMissionEnabled(record: MissionRecord, id: string): boolean {
  return !Object.hasOwn(record.enabled, id) || record.enabled[id] !== false;
}

export function newMissionRecord(
  nowMs: number,
  defs: ReadonlyArray<MissionDefinition> = MISSION_DEFINITIONS,
): MissionRecord {
  const done: Record<string, boolean> = {};
  const counts: Record<string, number> = {};
  const enabled: Record<string, boolean> = {};
  for (const def of defs) {
    if (def.kind === "done") done[def.id] = false;
    else counts[def.id] = def.initial;
    enabled[def.id] = true;
  }
  return {
    version: 1,
    dailyEpoch: dailyBoundary(nowMs),
    weeklyEpoch: weeklyBoundary(nowMs),
    done,
    counts,
    enabled,
    disabledEpoch: {},
    eelogReadAt: null,
  };
}

// その課題の周期で、記録が反映した最後の区切り（有効に戻すときに無効の間に区切りを過ぎたかを比べる物差し — D87 Conditions）
function periodEpoch(record: MissionRecord, def: MissionDefinition): number {
  return def.period === "daily" ? record.dailyEpoch : record.weeklyEpoch;
}

// 保存した値を記録として読む。形の合わない値（version が 1 でない・数値でない回数など）は null。
// 定義に無い識別子のキーは捨て、保存後に定義へ足された課題は done なら false、count なら initial で補う。
// enabled は無い・オブジェクトでない・値が真偽値でないところを有効（true）で補う（enabled より前に保存した記録も読めるように — D87）。
// disabledEpoch は無効の kind "done" の課題の有限の数だけを残し、キーが無ければ区切りを反映した後のその課題の区切りで補う
// （有効に戻したときに未完了へ戻さない側に倒す — D87）。
// eelogReadAt は無い・有限の数でなければ null で補う（eelogReadAt より前に保存した記録も読めるように — D80 の C292）。
// 読んだ記録には今の時刻までの区切りを反映して返す
export function parseMissionRecord(
  value: unknown,
  nowMs: number,
  defs: ReadonlyArray<MissionDefinition> = MISSION_DEFINITIONS,
): MissionRecord | null {
  if (!isPlainObject(value) || value.version !== 1) return null;
  const { dailyEpoch, weeklyEpoch } = value;
  if (!Number.isSafeInteger(dailyEpoch) || !Number.isSafeInteger(weeklyEpoch)) return null;
  if (!isPlainObject(value.done) || !isPlainObject(value.counts)) return null;
  const savedDone = value.done;
  const savedCounts = value.counts;
  const savedEnabled = isPlainObject(value.enabled) ? value.enabled : {};
  const savedDisabledEpoch = isPlainObject(value.disabledEpoch) ? value.disabledEpoch : {};

  const done: Record<string, boolean> = {};
  const counts: Record<string, number> = {};
  const enabled: Record<string, boolean> = {};
  for (const def of defs) {
    const savedFlag = Object.hasOwn(savedEnabled, def.id) ? savedEnabled[def.id] : true;
    enabled[def.id] = typeof savedFlag === "boolean" ? savedFlag : true;
    if (def.kind === "done") {
      const saved = Object.hasOwn(savedDone, def.id) ? savedDone[def.id] : false;
      if (typeof saved !== "boolean") return null;
      done[def.id] = saved;
    } else {
      const saved = Object.hasOwn(savedCounts, def.id) ? savedCounts[def.id] : def.initial;
      if (typeof saved !== "number" || !Number.isInteger(saved)) return null;
      // 上限を下げた定義で読んだときも 0〜max に収める
      counts[def.id] = clampCount(saved, def.max);
    }
  }
  const record: MissionRecord = {
    version: 1,
    dailyEpoch: dailyBoundary(dailyEpoch as number),
    weeklyEpoch: weeklyBoundary(weeklyEpoch as number),
    done,
    counts,
    enabled,
    disabledEpoch: {},
    eelogReadAt: typeof value.eelogReadAt === "number" && Number.isFinite(value.eelogReadAt) ? value.eelogReadAt : null,
  };
  const current = applyResets(record, nowMs, defs);
  const disabledEpoch: Record<string, number> = {};
  for (const def of defs) {
    if (def.kind !== "done" || enabled[def.id]) continue;
    const saved = Object.hasOwn(savedDisabledEpoch, def.id) ? savedDisabledEpoch[def.id] : undefined;
    disabledEpoch[def.id] = typeof saved === "number" && Number.isFinite(saved) ? saved : periodEpoch(current, def);
  }
  return { ...current, disabledEpoch };
}

// 反映した最後の区切りから今までに過ぎた区切りの数だけリセットと加算を反映し、区切りを今の値へ進める。
// 時計が戻って区切りが記録より前になったときは、その周期の記録を変えない（区切りも戻さない — D80 Conditions）。
// 無効の課題はリセットも加算もせず値を止める。区切りは全体で進めるので、有効に戻しても無効の間の区切りはさかのぼって当てない（D87）
export function applyResets(
  record: MissionRecord,
  nowMs: number,
  defs: ReadonlyArray<MissionDefinition> = MISSION_DEFINITIONS,
): MissionRecord {
  const daily = dailyBoundary(nowMs);
  const weekly = weeklyBoundary(nowMs);
  const d = Math.floor((daily - record.dailyEpoch) / DAY_MS);
  const w = Math.floor((weekly - record.weeklyEpoch) / WEEK_MS);
  if (d < 1 && w < 1) return record;

  const done = { ...record.done };
  const counts = { ...record.counts };
  for (const def of defs) {
    const passed = def.period === "daily" ? d : w;
    if (passed < 1 || !isMissionEnabled(record, def.id)) continue;
    if (def.kind === "done") {
      if (Object.hasOwn(done, def.id)) done[def.id] = false;
    } else if (Object.hasOwn(counts, def.id)) {
      counts[def.id] = Math.min(def.max, counts[def.id]! + def.grantPerPeriod * passed);
    }
  }
  return {
    version: 1,
    dailyEpoch: d >= 1 ? daily : record.dailyEpoch,
    weeklyEpoch: w >= 1 ? weekly : record.weeklyEpoch,
    done,
    counts,
    enabled: record.enabled,
    disabledEpoch: record.disabledEpoch,
    eelogReadAt: record.eelogReadAt,
  };
}

// 先に区切りを反映してから操作を当てる。adjust と clear の結果は 0〜max に収める。
// 定義に無い識別子と、種類に合わない操作（count の課題への set_done など）は区切りの反映だけをした記録を返す。
// set_enabled はその課題の enabled を変え、今の値と同じなら区切りの反映だけをした記録を返す。kind "done" の課題は、無効にするときに
// その課題の区切りを disabledEpoch に残し、有効に戻すときに区切りがそれより後なら未完了にする。counts は変えない（止めた値から再開する）。
// 無効の課題への set_done・adjust・clear は区切りの反映だけをした記録を返す（D87）。
// eelog_read は eelogReadAt を max(今の値, at) にし（後退させない）、課題の値は変えない。at が有限の数でなければ区切りの反映だけをした記録を返す（D80）
export function applyMissionOp(
  record: MissionRecord,
  op: MissionOp,
  nowMs: number,
  defs: ReadonlyArray<MissionDefinition> = MISSION_DEFINITIONS,
): MissionRecord {
  const current = applyResets(record, nowMs, defs);
  if (op.type === "eelog_read") {
    if (typeof op.at !== "number" || !Number.isFinite(op.at)) return current;
    if (current.eelogReadAt !== null && current.eelogReadAt >= op.at) return current;
    return { ...current, eelogReadAt: op.at };
  }
  const def = defs.find((d) => d.id === op.id);
  if (def === undefined) return current;

  if (op.type === "set_enabled") {
    if (typeof op.enabled !== "boolean" || isMissionEnabled(current, def.id) === op.enabled) return current;
    const enabled = { ...current.enabled, [def.id]: op.enabled };
    if (def.kind !== "done") return { ...current, enabled };
    const disabledEpoch = { ...current.disabledEpoch };
    if (!op.enabled) {
      disabledEpoch[def.id] = periodEpoch(current, def);
      return { ...current, enabled, disabledEpoch };
    }
    const passed = Object.hasOwn(disabledEpoch, def.id) && periodEpoch(current, def) > disabledEpoch[def.id]!;
    delete disabledEpoch[def.id];
    return { ...current, enabled, disabledEpoch, done: passed ? { ...current.done, [def.id]: false } : current.done };
  }
  if (!isMissionEnabled(current, def.id)) return current;

  if (def.kind === "done") {
    if (op.type === "set_done" && typeof op.done === "boolean") {
      return { ...current, done: { ...current.done, [def.id]: op.done } };
    }
    if (op.type === "clear") {
      return { ...current, done: { ...current.done, [def.id]: true } };
    }
    return current;
  }

  const count = current.counts[def.id] ?? def.initial;
  let next: number;
  if (op.type === "adjust" && (op.delta === 1 || op.delta === -1)) next = count + op.delta;
  else if (op.type === "clear") next = count - 1;
  else return current;
  return { ...current, counts: { ...current.counts, [def.id]: clampCount(next, def.max) } };
}

// サーバ・OBS 表示へ送る要約にする。done・pending は kind "done" の課題、counts は kind "count" の課題だけを定義の順に並べる。
// 無効の課題はどの欄にも入れない（要約に無いことが無効を表す。enabled 自体は送らない — D87）
export function toMissionSummary(
  record: MissionRecord,
  defs: ReadonlyArray<MissionDefinition> = MISSION_DEFINITIONS,
): MissionSummary {
  const summary: MissionSummary = { done: [], pending: [], counts: {} };
  for (const def of defs) {
    if (!isMissionEnabled(record, def.id)) continue;
    if (def.kind === "done") {
      (record.done[def.id] === true ? summary.done : summary.pending).push(def.id);
    } else {
      summary.counts[def.id] = record.counts[def.id] ?? def.initial;
    }
  }
  return summary;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}

// 送られてきた要約を検査して定義の順に並べ直す（サーバの検査で使う）。null は null、形が違えば "invalid"。
// 定義に無い識別子は捨てる（古い・新しいローカル実行プログラムとの食い違いで書き込み全体を断らない）。
// 回数が整数でないか 0〜max の外、done と pending に同じ識別子、種類の違う欄に置かれた識別子は "invalid"
export function normalizeMissionSummary(
  value: unknown,
  defs: ReadonlyArray<MissionDefinition> = MISSION_DEFINITIONS,
): MissionSummary | null | "invalid" {
  if (value === null) return null;
  if (!isPlainObject(value)) return "invalid";
  const { done, pending, counts } = value;
  if (!isStringArray(done) || !isStringArray(pending) || !isPlainObject(counts)) return "invalid";

  const doneIds = new Set(done);
  const pendingIds = new Set(pending);
  const summary: MissionSummary = { done: [], pending: [], counts: {} };
  for (const def of defs) {
    const inDone = doneIds.has(def.id);
    const inPending = pendingIds.has(def.id);
    const inCounts = Object.hasOwn(counts, def.id);
    if (def.kind === "done") {
      if (inCounts || (inDone && inPending)) return "invalid";
      if (inDone) summary.done.push(def.id);
      else if (inPending) summary.pending.push(def.id);
    } else {
      if (inDone || inPending) return "invalid";
      if (!inCounts) continue;
      const n = counts[def.id];
      if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > def.max) return "invalid";
      summary.counts[def.id] = n;
    }
  }
  return summary;
}
