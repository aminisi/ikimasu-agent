// OBS 表示のテンプレートで許す欄と要素の一覧（D91）。サーバの機械の検査（src/server/obs/template-check.ts）と、
// 表示ページの取り込み（D94）が同じ一覧を使う。実行環境に依存しない定数だけを置く

// data-field の値として許す欄の名前。今の OBS 表示ページ（src/web/obs.html・obs-page.ts）の欄と同じ
export const OBS_TEMPLATE_FIELDS = [
  "notice",
  "info",
  "mission",
  "phase",
  "squad-count",
  "roster",
  "state",
  "missions",
  "mission-list",
  // 異常ダメージの欄（D227）。既定のテンプレートには入れず、使いたい配信者が自分のテンプレートに書く（C665 の回答B）
  "damage",
] as const;

export type ObsTemplateField = (typeof OBS_TEMPLATE_FIELDS)[number];

// ダメージの欄の表示形式（D227）。self-max = 配信者の n 分以内の最大値、squad-max = 分隊の n 分以内の1人1行の最大値、
// self-log = 配信者の直近 n 件、squad-log = 分隊を含むすべての記録の直近 n 件
export const OBS_DAMAGE_MODES = ["self-max", "squad-max", "self-log", "squad-log"] as const;
export type ObsDamageMode = (typeof OBS_DAMAGE_MODES)[number];

// max の2形式の分数と log の2形式の件数の範囲と、属性を省いたときの既定（C663 の回答）。
// 上限は送り手が持つ期間 OBS_DAMAGE_KEEP_MS（60分）と新しい順に残す件数（20件）に揃える（D226）
export const OBS_DAMAGE_MINUTES = { min: 1, max: 60, default: 15 } as const;
export const OBS_DAMAGE_COUNT = { min: 1, max: 20, default: 3 } as const;

// ダメージの欄だけに付けられる属性（D227）
export const OBS_DAMAGE_ATTRIBUTES = ["data-damage-mode", "data-minutes", "data-count"] as const;

export type ObsDamageSettings =
  | { mode: "self-max" | "squad-max"; minutes: number }
  | { mode: "self-log" | "squad-log"; count: number };

// 数の属性の形（先頭0なし・1〜2桁）。範囲は別に照らす
const DAMAGE_NUMBER = /^[1-9][0-9]?$/;

function damageNumber(value: string | undefined, range: { min: number; max: number; default: number }): number | null {
  if (value === undefined) return range.default;
  if (!DAMAGE_NUMBER.test(value)) return null;
  const n = Number(value);
  return n >= range.min && n <= range.max ? n : null;
}

// data-field="damage" の要素の属性（名前 → 値）から設定を読む（D227）。data-field が damage でない、形式が4値に無い、
// max の形式に data-count・log の形式に data-minutes がある、数の形・範囲が合わない、のどれかなら null。
// 保存の検査（src/server/obs/template-check.ts）と表示ページの組み立て直し（src/web/obs-template-render.ts）が同じ関数を使う
export function parseDamageSettings(attrs: Readonly<Record<string, string>>): ObsDamageSettings | null {
  const get = (name: string): string | undefined => (Object.hasOwn(attrs, name) ? attrs[name] : undefined);
  if (get("data-field") !== "damage") return null;
  const mode = get("data-damage-mode");
  if (mode === "self-max" || mode === "squad-max") {
    if (get("data-count") !== undefined) return null;
    const minutes = damageNumber(get("data-minutes"), OBS_DAMAGE_MINUTES);
    return minutes === null ? null : { mode, minutes };
  }
  if (mode === "self-log" || mode === "squad-log") {
    if (get("data-minutes") !== undefined) return null;
    const count = damageNumber(get("data-count"), OBS_DAMAGE_COUNT);
    return count === null ? null : { mode, count };
  }
  return null;
}

// 許す HTML の要素。画像・リンク・スクリプト・フォームに当たる要素は含めない（question-4 の回答B）
export const OBS_TEMPLATE_TAGS = [
  "div",
  "span",
  "p",
  "ul",
  "ol",
  "li",
  "strong",
  "em",
  "b",
  "i",
  "small",
  "br",
  "h1",
  "h2",
  "h3",
] as const;

export type ObsTemplateTag = (typeof OBS_TEMPLATE_TAGS)[number];

export function isObsTemplateField(value: string): value is ObsTemplateField {
  return (OBS_TEMPLATE_FIELDS as readonly string[]).includes(value);
}

export function isObsTemplateTag(value: string): value is ObsTemplateTag {
  return (OBS_TEMPLATE_TAGS as readonly string[]).includes(value);
}

// 公開テンプレートの名前の上限（D99。C339 の回答C）。数え方はコードポイント（Postgres の char_length と同じ）
export const OBS_SHARED_TEMPLATE_NAME_MAX = 40;

const CONTROL_CHARACTER = /\p{Cc}/u;

// 公開テンプレートの名前の検査（D99）。サーバの公開の経路と編集欄の送る前の確かめで同じ関数を使う。
// undefined・null・前後の空白を除いて空なら名前なし。文字列で、前後の空白を除いた値が 40 コードポイント以下かつ
// 制御文字（Unicode の Cc）を含まなければその値。それ以外（文字列でない・41 コードポイント以上・制御文字を含む）は誤り。
// 名前の中身は AI 検査にも人の確認にもかけない（機械の検査は文字数と制御文字だけ）
export function normalizeSharedTemplateName(value: unknown): { ok: true; name: string | null } | { ok: false } {
  if (value === undefined || value === null) return { ok: true, name: null };
  if (typeof value !== "string") return { ok: false };
  const name = value.trim();
  if (name === "") return { ok: true, name: null };
  if ([...name].length > OBS_SHARED_TEMPLATE_NAME_MAX || CONTROL_CHARACTER.test(name)) return { ok: false };
  return { ok: true, name };
}
