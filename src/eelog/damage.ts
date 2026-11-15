import { MAX_RAW_NAME_LENGTH, lineContent, lineElapsedSec, normalizePlayerName, phaseOfLine } from "./parser.js";

// EE.log の異常ダメージの検出器（D225 / R476）。ドロップページとローカル実行プログラムが、解析器（EeLogParser）に渡すのと
// 同じ行をここへ渡し、異常ダメージの記録と、渡した行の中でのミッション開始の位置を受け取る。
// 行の形と出した人の推定は、実際の EE.log の実測（CTX - EE.log の異常ダメージの行と攻撃元の推定）と
// その確認の回答（C666 の候補A）に合わせる:
// - 出した人は、（was なしの）異常ダメージの行の「直後」の攻撃元の行で決める（攻撃元の行は後に出る）
// - 「(was: …), after illumination」付きの行は同じ命中の重ねての報告なので記録にしない
// - 数値が文字化けした固定の形は 2^63 の値として記録する
// - ペットの対応は `setting owner Avatar to`、分身のセンチネルは `got creator change` の行で登録する
// - `Damaging dead avatar` の行は名前を表さないので使わない
// Node.js 固有のモジュールもブラウザの DOM も参照しない（D8）

// 「Damage too high」で記録にする下限（live の HIGH_DAMAGE_THRESHOLD）
export const DAMAGE_TOO_HIGH_MIN = 1_000_000_000n;

// 記録にする数字の桁数の上限。これより長い数字の並びは壊れた行として捨てる
export const MAX_DAMAGE_DIGITS = 30;

// 数値の位置に出る文字化けの固定文字列。2^63（9,223,372,036,854,775,808）の各数字 d を「'0' − d」の文字で書いたもの（CTX §1）
export const GARBLED_DAMAGE_TEXT = "-',..-,-).,0-*,(+,,))+,(0(";
// 文字化けの形を記録するときの値（C666 の回答A）
export const GARBLED_DAMAGE_VALUE = "9223372036854775808";

export type DamageSource = "too_high" | "overflow";

export interface DamageRecord {
  // 10進の数字の並び（先頭0なし・1〜30桁）。Number の精度（2^53）を超える値があるので文字列で持つ
  damage: string;
  // 検出時刻（Unix ミリ秒の整数）
  atMs: number;
  // 正規化した名前（normalizePlayerName）。判定できなければ null
  player: string | null;
  // player が Logged in の名前（selfName）と一致すれば true。player が null なら false
  self: boolean;
  source: DamageSource;
}

export interface DamageFeedContext {
  // ゲームの起動時刻の推定（mission-clear.ts の estimateLaunchMs）。null なら行の時刻を求めない
  launchMs: number | null;
  nowMs: number;
  // EeLogSnapshot.playerId
  selfName: string | null;
  // 最初の読み込み（読み取りの開始時とファイルの縮小の直後）なら true
  initial: boolean;
}

export interface DamageFeedResult {
  // 行の順の記録（R476。ミッション開始の前の行の記録も含めてすべて返す）
  records: DamageRecord[];
  // 渡した行の中でミッションが始まったとき、最後の開始の行より後に作った最初の記録の records での位置
  // （開始の後に記録が無ければ records.length）。ミッションが始まらなければ null（C664 の回答B — D226）
  missionStartIndex: number | null;
}

// 本文（lineContent）に照らす行。長い数字の並びや長い名前で遅くならないよう、分け方が1通りになる形か先頭を固定した形にする
const TOO_HIGH = /Damage too high:\s*([\d,]+)/;
const WAS_SUFFIX = "(was:";
const OVERFLOW = /GOT NEGATIVE AMOUNT DAMAGE IN PROCESS TEXT:\s*(-?\d+)/;
// 異常ダメージの行の直後に出る攻撃元の行
const VICTIM_SOURCE = /^Victim: [^,]*, source: (\S+)/;
// オーバーフローの行の直後に出る攻撃元の行
const FROM_SOURCE = /^From source (\S+) and object /;
// アバターとプレイヤー名の対応
const HAS_NEW_PLAYER = /^(\w+Avatar\d+) with ID \d+ \[\d+\] has new player: (.+)$/;
const NEW_AVATAR = /^([^\s:]+)\s*-\s*new avatar:\s*(\w+Avatar\d+)/;
// ペットの対応（`<…> <ペット> setting owner Avatar to <主>` と `<ペット> with ID N setting owner Avatar to <主>`）
const OWNER_AVATAR_MARK = " setting owner Avatar to ";
// 分身のセンチネルの対応。番号の一致する VoidCloneSentinelAvatar<N> を主へ対応させる
const CREATOR_CHANGE = /^LotusSentinelAvatar with ID (\d+) got creator change\. OldCreator: \S+, NewCreator: (\w+Avatar\d+)/;
const AVATAR_ID = /^\w+Avatar\d+$/;

const OVERFLOW_WRAP = 2n ** 32n;

// 行から取り出した名前を正規化する。長すぎる・正規化して空になる名前は null（parser.ts の playerName と同じ扱い）
function playerName(raw: string): string | null {
  if (raw.length > MAX_RAW_NAME_LENGTH) return null;
  const name = normalizePlayerName(raw);
  return name === "" ? null : name;
}

// 数字の並び（カンマ込み）を BigInt にする。数字が無い・桁数の上限を超える並びは null
function parseDigits(text: string): bigint | null {
  const digits = text.replace(/,/g, "");
  if (digits === "" || digits.length > MAX_DAMAGE_DIGITS) return null;
  return BigInt(digits);
}

// 「Damage too high」の値。記録にしない行（was 付き・下限未満・壊れた数字）は null
function tooHighValue(content: string): string | null {
  const at = content.indexOf("Damage too high:");
  if (at < 0) return null;
  if (content.includes(WAS_SUFFIX, at)) return null;
  const rest = content.slice(at + "Damage too high:".length).trim();
  if (rest === GARBLED_DAMAGE_TEXT) return GARBLED_DAMAGE_VALUE;
  const m = TOO_HIGH.exec(content);
  if (!m) return null;
  const value = parseDigits(m[1]!);
  if (value === null || value < DAMAGE_TOO_HIGH_MIN) return null;
  return value.toString();
}

// オーバーフローの値。負なら 2^32 + 値、0以上ならそのまま。桁数の上限を超える・換算して負になる値は null
function overflowValue(content: string): string | null {
  const m = OVERFLOW.exec(content);
  if (!m) return null;
  const raw = m[1]!;
  const negative = raw.startsWith("-");
  const value = parseDigits(negative ? raw.slice(1) : raw);
  if (value === null) return null;
  const wrapped = negative ? OVERFLOW_WRAP - value : value;
  return wrapped < 0n ? null : wrapped.toString();
}

// 攻撃元の行を待っている異常ダメージ
interface PendingDamage {
  damage: string;
  atMs: number;
  source: DamageSource;
  selfName: string | null;
}

export class EeLogDamageDetector {
  // アバター → 名前（has new player・new avatar）
  private readonly players = new Map<string, string>();
  // ペット・分身のアバター → 主のアバター
  private readonly owners = new Map<string, string>();
  // 攻撃元の行を待っている異常ダメージ（呼び出しをまたいで持つ）
  private pending: PendingDamage | null = null;
  private inMission = false;

  // 行の順に記録を返す。アバターの対応・攻撃元を待つ異常ダメージ・ミッション中かどうかは呼び出しをまたいで持つ
  feed(lines: readonly string[], ctx: DamageFeedContext): DamageFeedResult {
    const records: DamageRecord[] = [];
    let missionStartIndex: number | null = null;
    for (const line of lines) {
      const content = lineContent(line);

      if (this.pending !== null) {
        const pending = this.pending;
        this.pending = null;
        const follower = pending.source === "too_high" ? VICTIM_SOURCE.exec(content) : FROM_SOURCE.exec(content);
        if (follower) {
          records.push(this.toRecord(pending, this.resolve(follower[1]!)));
          continue;
        }
        // 直後に攻撃元の行が無ければ、出した人は判定できない
        records.push(this.toRecord(pending, null));
      }

      const phase = phaseOfLine(content);
      if (phase === "in_mission") {
        if (!this.inMission) missionStartIndex = records.length;
        this.inMission = true;
        continue;
      }
      if (phase === "lobby") {
        this.inMission = false;
        continue;
      }

      if (this.registerAvatar(content)) continue;

      const tooHigh = tooHighValue(content);
      const overflow = tooHigh === null ? overflowValue(content) : null;
      const damage = tooHigh ?? overflow;
      if (damage === null) continue;
      const atMs = this.detectedAt(line, ctx);
      if (atMs === null) continue;
      this.pending = { damage, atMs, source: tooHigh !== null ? "too_high" : "overflow", selfName: ctx.selfName };
    }
    return { records, missionStartIndex };
  }

  // ゲームの再起動（ファイルの縮小）で呼ぶ。対応表と攻撃元を待つ異常ダメージを捨て、ミッション中でない状態に戻す
  reset(): void {
    this.players.clear();
    this.owners.clear();
    this.pending = null;
    this.inMission = false;
  }

  // 検出時刻。最初の読み込みで行の時刻を求められない行は null（記録を作らない — D81 と同じ考え方）
  private detectedAt(line: string, ctx: DamageFeedContext): number | null {
    const sec = lineElapsedSec(line);
    if (ctx.launchMs !== null && sec !== null) return Math.round(ctx.launchMs + sec * 1000);
    return ctx.initial ? null : ctx.nowMs;
  }

  private toRecord(pending: PendingDamage, player: string | null): DamageRecord {
    return {
      damage: pending.damage,
      atMs: pending.atMs,
      player,
      self: player !== null && pending.selfName !== null && player === pending.selfName,
      source: pending.source,
    };
  }

  // 攻撃元のアバターを名前へ引く。ペット・分身は主のアバターを経て引く。対応に無ければ null
  private resolve(avatar: string): string | null {
    const direct = this.players.get(avatar);
    if (direct !== undefined) return direct;
    const owner = this.owners.get(avatar);
    return owner !== undefined ? (this.players.get(owner) ?? null) : null;
  }

  // アバターの対応の行なら登録して true
  private registerAvatar(content: string): boolean {
    if (content.includes(" has new player: ")) {
      const m = HAS_NEW_PLAYER.exec(content);
      if (m) {
        this.setPlayer(m[1]!, m[2]!);
        return true;
      }
    }
    if (content.includes("new avatar:")) {
      const m = NEW_AVATAR.exec(content);
      if (m) {
        this.setPlayer(m[2]!, m[1]!);
        return true;
      }
    }
    const ownerAt = content.indexOf(OWNER_AVATAR_MARK);
    if (ownerAt >= 0) {
      const owner = content.slice(ownerAt + OWNER_AVATAR_MARK.length).trim();
      const pet = content.slice(0, ownerAt).split(/\s+/).find((token) => AVATAR_ID.test(token));
      if (pet !== undefined && AVATAR_ID.test(owner)) {
        this.owners.set(pet, owner);
        return true;
      }
    }
    if (content.startsWith("LotusSentinelAvatar with ID ")) {
      const m = CREATOR_CHANGE.exec(content);
      if (m) {
        this.owners.set(`VoidCloneSentinelAvatar${m[1]!}`, m[2]!);
        return true;
      }
    }
    return false;
  }

  // 名前として使えない値（200文字超・正規化で空）は対応を登録しない（そのアバターの記録は player null になる）
  private setPlayer(avatar: string, raw: string): void {
    const name = playerName(raw);
    if (name !== null) this.players.set(avatar, name);
    else this.players.delete(avatar);
  }
}
