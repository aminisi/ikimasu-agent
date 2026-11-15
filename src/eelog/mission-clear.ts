import { lineContent, lineElapsedSec } from "./parser.js";
import {
  MISSION_DEFINITIONS,
  dailyBoundary,
  weeklyBoundary,
  type MissionDefinition,
  type MissionOp,
  type MissionRecord,
} from "../shared/missions.js";

// EE.log の課題のクリア判定の照合（D81）。ドロップページとローカル実行プログラムが、解析器（EeLogParser）に渡すのと
// 同じ行をここへ渡し、定義の一覧（D80）の clearLogPatterns に一致した課題へ clear の操作を当てる。
// 照合器は状態を持たない。最初の読み込み（読み取りの開始時とファイルの縮小の直後）に既にあった行は、
// 推定した行の時刻が課題の周期の最後の区切り以後で、記録した最後の読み取りの時刻より後の行だけを照らす（C292）

// 最初の読み込み（読み取りの開始時とファイルの縮小の直後）に既にあった行を絞る条件
export interface ExistingLineFilter {
  launchMs: number | null; // ゲームの起動時刻の推定。null なら既にあった行を1行も使わない
  readAtMs: number | null; // 記録にある最後の EE.log の読み取りの時刻（MissionRecord.eelogReadAt）。null なら絞らない
  nowMs: number; // 区切り（dailyBoundary / weeklyBoundary）を求める今の時刻
}

// 起動時刻の推定: ファイルの更新時刻 − 読み込んだ最後の行の経過秒数。どちらかが求められなければ null。
// EE.log はゲームの起動ごとに作り直されるので、ファイルにある行はすべて同じ起動の行として扱う
export function estimateLaunchMs(lines: readonly string[], fileModifiedMs: number | null): number | null {
  if (fileModifiedMs === null || !Number.isFinite(fileModifiedMs)) return null;
  for (let i = lines.length - 1; i >= 0; i--) {
    const sec = lineElapsedSec(lines[i]!);
    if (sec !== null) return fileModifiedMs - sec * 1000;
  }
  return null;
}

function periodBoundary(def: MissionDefinition, nowMs: number): number {
  return def.period === "daily" ? dailyBoundary(nowMs) : weeklyBoundary(nowMs);
}

export class MissionClearMatcher {
  // 型が0件の課題は照らさない（D81 Metrics）
  private readonly defs: ReadonlyArray<MissionDefinition>;

  constructor(defs: ReadonlyArray<MissionDefinition> = MISSION_DEFINITIONS) {
    this.defs = defs.filter((def) => def.clearLogPatterns.length > 0);
  }

  // 行の順に、一致した課題の識別子を返す（1行が複数の課題に一致したら定義の順にすべて。1行で同じ課題は1回）。
  // existing を渡したときは、その条件を満たす行だけを照らす
  feed(lines: readonly string[], existing?: ExistingLineFilter): string[] {
    const ids: string[] = [];
    if (this.defs.length === 0) return ids;
    if (existing !== undefined && existing.launchMs === null) return ids;
    for (const line of lines) {
      let lineMs: number | null = null;
      if (existing !== undefined) {
        // 経過秒数が読めない行は照らさない（前日のクリアの混入を避ける側に倒す）
        const sec = lineElapsedSec(line);
        if (sec === null) continue;
        lineMs = existing.launchMs! + sec * 1000;
        if (existing.readAtMs !== null && lineMs <= existing.readAtMs) continue;
      }
      const content = lineContent(line);
      for (const def of this.defs) {
        if (existing !== undefined && lineMs! < periodBoundary(def, existing.nowMs)) continue;
        if (def.clearLogPatterns.some((pattern) => pattern.test(content))) ids.push(def.id);
      }
    }
    return ids;
  }
}

// 1回の読み込みの照合の入力。ドロップページとローカル実行プログラムで同じ扱いにするため、ここで操作まで決める
export interface ClearRead {
  lines: readonly string[];
  // 最初の読み込みの行か（読み取りの開始時かファイルの縮小の直後から、ファイルの末尾に追いつくまで）
  existing: boolean;
  // ファイルの末尾まで読み終えた回か。最初の読み込みが1回の上限（MAX_POLL_BYTES）を超えて分かれたとき、
  // 末尾に届く前の回は最後の行の経過秒数から起動時刻を推定できないので、既にあった行を照らさない
  caughtUp: boolean;
  // ファイルの更新時刻（ドロップページは File.lastModified、ローカル実行プログラムは fs.stat の mtimeMs）。読めなければ null
  fileModifiedMs: number | null;
}

// 読み込み1回分の記録の操作。一致した課題の clear を行の順に並べ、最後に eelog_read を置く。
// record は操作を当てる前の記録（readAtMs に使う）。行が0件の回と、記録が無く一致も無い回は eelog_read を置かない
// （行の無い回は絞る対象の行が無く、記録の無い端末は clear を当てたことが無いので二重の反映が起きない）
export function missionOpsForRead(
  matcher: MissionClearMatcher,
  read: ClearRead,
  record: MissionRecord | null,
  nowMs: number,
): MissionOp[] {
  const existing: ExistingLineFilter | undefined = read.existing
    ? {
        launchMs: read.caughtUp ? estimateLaunchMs(read.lines, read.fileModifiedMs) : null,
        readAtMs: record?.eelogReadAt ?? null,
        nowMs,
      }
    : undefined;
  const ops: MissionOp[] = matcher.feed(read.lines, existing).map((id) => ({ type: "clear", id }));
  if (read.lines.length > 0 && (record !== null || ops.length > 0)) ops.push({ type: "eelog_read", at: nowMs });
  return ops;
}
