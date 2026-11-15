import type { EeLogRecruitmentBody, EeLogRecruitmentStatus, EeLogSnapshot, Phase } from "./types.js";

// EE.log の行の解析（D8）。先例 warframe_log_connect.py の正規表現と状態の遷移を TypeScript で書き直したもの。
// 移すのはログイン行・分隊名簿（AddSquadMember / RemoveSquadMember を確定の根拠とする）・ロビー／ミッション中の判定・
// MissionInfo の JSON（ノード・ミッション種別）・プレイヤー名の正規化に限り、ダウン／死亡・異常ダメージは移さない

// 最大人数を EE.log から読み取れないときの値（D8。書き込み口の DEFAULT_MAX_PLAYERS と同じ）
export const DEFAULT_MAX_PLAYERS = 4;

// MissionInfo の JSON を集める行数の上限（先例の _MISSION_INFO_MAX_LINES）
export const MISSION_INFO_MAX_LINES = 500;

// MissionInfo の JSON を集める文字数の上限。閉じ括弧が来ないまま大きな行が続いても溜め込まない
export const MISSION_INFO_MAX_CHARS = 256 * 1024;

// 名前として扱う長さの上限。これより長い名前は壊れた行とみなして使わない（書き込み口の playerId の上限は64文字）。
// 長い行で名前の正規化の正規表現が遅くならないようにする意味もある
export const MAX_RAW_NAME_LENGTH = 200;

// "<時刻> <分類> [<重さ>]: <内容>" の先頭を外す。例: "39.054 Net [Info]: AddSquadMember: ..."
// 時刻の部分は数字の並びの分け方が1通りになる形にし、長い数字の並びで遅くならないようにする
const LINE_PREFIX = /^\d+(?:\.\d*)?\s+\w+\s+\[\w+\]:\s*(.*)$/;

const LOGGED_IN = /^Logged in\s+(.+)$/;
// 名前の前後の空白は正規化で外すので、ここでは区切りの空白1つだけを見る（空白の並びで遅くならないようにする）
const ADD_SQUAD_MEMBER = /AddSquadMember: ([^,]+),\s*mm=.*?,\s*squadCount=(\d+)/;
const REMOVE_SQUAD_MEMBER = /RemoveSquadMember: (.+?) has been removed from the squad\s*,\s*squadCount=(\d+)/;
const GAME_RULES = /^Loading game rules:\s*(\S+)/;

const MISSION_GAME_RULES = new Set(["LotusGameRules"]);
const LOBBY_GAME_RULES = new Set([
  "AlternateLotusFrontEndGameRules",
  "LotusHubGameRulesProd",
  "LotusHubGameRulesTown",
]);

// 名前の後ろの内部表現（"PlayerName for cache" など）
const INTERNAL_SUFFIX = /\s+for\s+\w+.*$/i;
// 末尾の絵文字（機種の絵文字 🎮 など）と異体字セレクタ
const TRAILING_EMOJI = /[\u{1F300}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{2600}-\u{27BF}\u{FE0E}\u{FE0F}]+$/u;
// 末尾の私用領域文字（機種コード）。括弧の中は名前に使える可能性があるので外さない
const TRAILING_PRIVATE_USE = /[\u{E000}-\u{F8FF}\u{FFF0}-\u{FFFF}]+$/u;

// プレイヤー名から機種コード・絵文字・内部表現を外す（先例の _normalize_player_name）
export function normalizePlayerName(raw: string): string {
  return raw.replace(INTERNAL_SUFFIX, "").replace(TRAILING_EMOJI, "").replace(TRAILING_PRIVATE_USE, "").trim();
}

// 行から取り出した名前を正規化する。長すぎる・正規化して空になる名前は null
function playerName(raw: string): string | null {
  if (raw.length > MAX_RAW_NAME_LENGTH) return null;
  const name = normalizePlayerName(raw);
  return name === "" ? null : name;
}

// 行頭の経過秒数とログの種別を外した本文。形の合わない行はそのまま返す（課題のクリアの照合と共有 — D81）
export function lineContent(line: string): string {
  const m = LINE_PREFIX.exec(line);
  return m ? m[1]! : line;
}

// 行頭の経過秒数（ゲームの起動からの秒）。形の合わない行は null（D81）
export function lineElapsedSec(line: string): number | null {
  if (!LINE_PREFIX.test(line)) return null;
  const sec = Number.parseFloat(line);
  return Number.isFinite(sec) ? sec : null;
}

// 行の本文（lineContent）からロビー／ミッション中の切り替えを読む。切り替えない行は null。
// 解析器と異常ダメージの検出器のミッション開始（D225）で共有し、判定がずれないようにする
export function phaseOfLine(content: string): "lobby" | "in_mission" | null {
  const rules = GAME_RULES.exec(content);
  if (rules) {
    if (MISSION_GAME_RULES.has(rules[1]!)) return "in_mission";
    if (LOBBY_GAME_RULES.has(rules[1]!)) return "lobby";
    return null;
  }
  // 報酬画面への移行（先例の EndOfMatch によるミッション終了）
  if (content.includes("EndOfMatch")) return "lobby";
  return null;
}

function countChar(text: string, ch: string): number {
  let n = 0;
  for (const c of text) if (c === ch) n++;
  return n;
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

export class EeLogParser {
  private playerId: string | null = null;
  private phase: Phase = "unknown";
  // AddSquadMember / RemoveSquadMember で確定した名簿（追加順）
  private roster: string[] = [];
  private missionName: string | null = null;
  private nodeName: string | null = null;

  private collectingMissionInfo = false;
  private missionInfoBuffer = "";
  private braceCount = 0;
  private missionInfoLines = 0;

  feed(lines: string[]): void {
    for (const line of lines) this.handleLine(line);
  }

  // 毎回新しいオブジェクトを返す
  snapshot(): EeLogSnapshot {
    const squadMembers = this.roster.length > 0 ? [...this.roster] : this.playerId !== null ? [this.playerId] : [];
    return {
      playerId: this.playerId,
      phase: this.phase,
      squadMembers,
      currentPlayers: Math.max(1, squadMembers.length),
      maxPlayers: DEFAULT_MAX_PLAYERS,
      missionName: this.missionName,
      nodeName: this.nodeName,
    };
  }

  // ゲームの再起動（ファイルの縮小）で呼ぶ
  reset(): void {
    this.playerId = null;
    this.phase = "unknown";
    this.roster = [];
    this.missionName = null;
    this.nodeName = null;
    this.resetMissionInfo();
  }

  private handleLine(line: string): void {
    if (this.processMissionInfoLine(line)) return;
    const content = lineContent(line);

    const login = LOGGED_IN.exec(content);
    if (login) {
      const name = playerName(login[1]!);
      if (name !== null) this.playerId = name;
      return;
    }

    const add = ADD_SQUAD_MEMBER.exec(content);
    if (add) {
      const name = playerName(add[1]!);
      if (name !== null) this.addSquadMember(name, Number(add[2]));
      return;
    }

    const remove = REMOVE_SQUAD_MEMBER.exec(content);
    if (remove) {
      const name = playerName(remove[1]!);
      if (name !== null) this.removeSquadMember(name);
      return;
    }

    const phase = phaseOfLine(content);
    if (phase !== null) this.phase = phase;
  }

  private addSquadMember(name: string, squadCount: number): void {
    // 分隊を組み直すと squadCount=1 の追加から名簿が出し直されるので、そこで名簿を作り直す
    if (squadCount === 1) this.roster = [];
    if (!this.roster.includes(name)) this.roster.push(name);
  }

  private removeSquadMember(name: string): void {
    // 先例と同じく自分の退出は名簿から外さない（組み直しの squadCount=1 で作り直される）
    if (name === this.playerId) return;
    let index = this.roster.indexOf(name);
    if (index < 0) {
      const lower = name.toLowerCase();
      index = this.roster.findIndex((member) => member.toLowerCase() === lower);
    }
    if (index >= 0) this.roster.splice(index, 1);
  }

  private resetMissionInfo(): void {
    this.collectingMissionInfo = false;
    this.missionInfoBuffer = "";
    this.braceCount = 0;
    this.missionInfoLines = 0;
  }

  // "... with MissionInfo:" の次の行から、括弧の対応が閉じるまでを JSON として集める（先例の _process_mission_info_line）。
  // 集めている間の行は他の解析に回さない。true ならこの行を MissionInfo の収集で扱った
  private processMissionInfoLine(line: string): boolean {
    if (line.includes("with MissionInfo:")) {
      // 収集中に次の MissionInfo が来たら、前のものを捨てて新しく始める
      this.resetMissionInfo();
      this.collectingMissionInfo = true;
      return true;
    }
    if (!this.collectingMissionInfo) return false;

    this.missionInfoLines++;
    const content = lineContent(line);
    this.missionInfoBuffer += content + "\n";
    if (this.missionInfoLines > MISSION_INFO_MAX_LINES || this.missionInfoBuffer.length > MISSION_INFO_MAX_CHARS) {
      this.resetMissionInfo();
      return false;
    }

    this.braceCount += countChar(content, "{") - countChar(content, "}");
    if (this.braceCount < 0) {
      this.resetMissionInfo();
      return false;
    }
    if (this.braceCount === 0 && this.missionInfoBuffer.includes("{")) {
      this.applyMissionInfo(this.missionInfoBuffer);
      this.resetMissionInfo();
    }
    return true;
  }

  // JSON でないもの（ハブの "info={ key=value }" の形など）は読み飛ばす
  private applyMissionInfo(text: string): void {
    let info: unknown;
    try {
      info = JSON.parse(text);
    } catch {
      return;
    }
    if (typeof info !== "object" || info === null || Array.isArray(info)) return;
    const record = info as Record<string, unknown>;
    this.missionName = nonEmptyString(record["missionType"]);
    this.nodeName = nonEmptyString(record["location"]);
  }
}

// サーバへ送る6項目だけを取り出す（R27）。分隊員の名前と phase は含めない
export function toRecruitmentBody(s: EeLogSnapshot, status: EeLogRecruitmentStatus): EeLogRecruitmentBody {
  return {
    playerId: s.playerId,
    status,
    missionName: s.missionName,
    nodeName: s.nodeName,
    currentPlayers: s.currentPlayers,
    maxPlayers: s.maxPlayers,
  };
}
