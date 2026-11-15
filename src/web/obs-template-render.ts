import type { DamageRecord } from "../eelog/damage.js";
import type { ObsFeed } from "../eelog/obs-feed.js";
import { displayMissionName, displayNodeName } from "../shared/display-names.js";
import { MISSION_DEFINITIONS, type MissionDefinition, type MissionSummary } from "../shared/missions.js";
import {
  isObsTemplateField,
  isObsTemplateTag,
  OBS_DAMAGE_ATTRIBUTES,
  parseDamageSettings,
  type ObsDamageSettings,
} from "../shared/obs-template.js";
import { messages } from "./messages.ja.js";

// OBS 表示のテンプレートの組み立て直しと値の入れ方（D97）。表示ページ（obs-page.ts — D94）・ライブ表示・サムネイルの撮影の
// 3か所が同じ関数を使い、許可一覧の解釈をずらさない。DOM の API だけに依存し、fetch・localStorage を使わない。
// 値はすべて textContent で入れ、innerHTML を使わない

// 受け取った値。undefined はまだ何も受け取っていない、null は情報なし（empty）。
// nowMs はダメージの欄（D227）の n 分の窓の基準の時刻（Unix ミリ秒）。省略は Date.now()
export type ViewState = { feed: ObsFeed | null | undefined; connected: boolean; nowMs?: number };

const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";

// 要素の data-field と、ダメージの欄の3つの属性（D227）を、parseDamageSettings に渡す形（名前 → 値）で読む
function damageAttributesOf(element: Element): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const name of ["data-field", ...OBS_DAMAGE_ATTRIBUTES]) {
    const value = element.getAttribute(name);
    if (value !== null) attrs[name] = value;
  }
  return attrs;
}

// 読んだ文書の節を、生きた文書の新しい節として写す。許可一覧（D91 の OBS_TEMPLATE_TAGS）に無い要素は中身ごと捨て、
// 属性は class と、値が OBS_TEMPLATE_FIELDS にある data-field だけを写す。ダメージの欄（D227）の data-damage-mode・data-minutes・
// data-count は、data-field="damage" で parseDamageSettings が設定を読める要素にだけ写す。文字は createTextNode で写し、コメントなどは捨てる
function copyAllowed(source: Node, doc: Document): Node | null {
  if (source.nodeType === source.TEXT_NODE) return doc.createTextNode(source.textContent ?? "");
  if (source.nodeType !== source.ELEMENT_NODE) return null;
  const element = source as Element;
  if (element.namespaceURI !== HTML_NAMESPACE || !isObsTemplateTag(element.localName)) return null;
  const copy = doc.createElement(element.localName);
  const className = element.getAttribute("class");
  if (className !== null) copy.setAttribute("class", className);
  const field = element.getAttribute("data-field");
  if (field !== null && isObsTemplateField(field)) copy.setAttribute("data-field", field);
  if (field === "damage") {
    const attrs = damageAttributesOf(element);
    if (parseDamageSettings(attrs) !== null) {
      for (const name of OBS_DAMAGE_ATTRIBUTES) if (Object.hasOwn(attrs, name)) copy.setAttribute(name, attrs[name]!);
    }
  }
  for (const child of element.childNodes) {
    const copied = copyAllowed(child, doc);
    if (copied !== null) copy.append(copied);
  }
  return copy;
}

// テンプレートの HTML から枠を作る（D94）。DOMParser で読んだ文書のスクリプトは動かず、生きた文書へ innerHTML で入れない
export function buildTemplateView(root: HTMLElement, html: string): void {
  const doc = root.ownerDocument;
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const nodes: Node[] = [];
  for (const child of parsed.body.childNodes) {
    const copied = copyAllowed(child, doc);
    if (copied !== null) nodes.push(copied);
  }
  root.replaceChildren(...nodes);
}

export function missionText(feed: ObsFeed): string {
  // ミッション名とノード名は描画の直前でだけ表示名へ変換する（D186）。中継の値は内部名のまま（R378）
  const present = (v: string | null | undefined): v is string => typeof v === "string" && v !== "";
  const parts = [
    present(feed.missionName) ? displayMissionName(feed.missionName) : null,
    present(feed.nodeName) ? displayNodeName(feed.nodeName) : null,
  ].filter((v) => v !== null);
  return parts.length > 0 ? parts.join(" / ") : messages.obsNoMission;
}

export function phaseText(feed: ObsFeed): string {
  return messages.phaseLabels[feed.phase ?? "unknown"];
}

// 課題の欄の行（D86・R169）。定義の一覧の順に、done にある課題は「✓ <表示名>」、pending にある課題は「□ <表示名>」、
// counts にある課題は「<表示名> 残り <回数>」。どれにも無い課題（無効にした課題・定義に無い識別子）は描かない。
// 要約が null・省略なら何も出さない。届いた要約をそのまま出し、このページの時計でリセットを掛け直さない
export function missionLines(
  summary: MissionSummary | null | undefined,
  defs: ReadonlyArray<MissionDefinition> = MISSION_DEFINITIONS,
): string[] {
  if (summary === null || summary === undefined || typeof summary !== "object") return [];
  // 中継は検査済みの要約を配る（D86）が、形の崩れた値で表示全体を止めないよう、配列・オブジェクトでない欄は空として読む
  const done = new Set(Array.isArray(summary.done) ? summary.done : []);
  const pending = new Set(Array.isArray(summary.pending) ? summary.pending : []);
  const counts = typeof summary.counts === "object" && summary.counts !== null ? summary.counts : {};
  const lines: string[] = [];
  for (const def of defs) {
    if (def.kind === "done") {
      if (done.has(def.id)) lines.push(messages.obsMissionDone(def.label));
      else if (pending.has(def.id)) lines.push(messages.obsMissionPending(def.label));
    } else if (Object.hasOwn(counts, def.id) && Number.isInteger(counts[def.id])) {
      lines.push(messages.missionsRemaining(def.label, counts[def.id]!));
    }
  }
  return lines;
}

// ダメージの欄の1行（D227）。名前つきの値にしておき、将来の LOG1・LOG2（1件ずつの値を取り出す欄）が同じ名前
// （time・player・damage）で damageRows の並びから番号で取り出せるようにする。
// time は表示ページの手元の時刻の2桁の時:分で、max の2形式は null。player は判定できなければ「(不明)」。damage は formatDamageJa の文字
export interface DamageRow {
  time: string | null;
  player: string;
  damage: string;
}

// 10進の数字の並び（先頭0なし — D226 の DamageRecord.damage）の大小。桁数、同じ桁数なら文字の順で比べる
function compareDigits(a: string, b: string): number {
  if (a.length !== b.length) return a.length - b.length;
  return a < b ? -1 : a > b ? 1 : 0;
}

// 4桁ごとの単位（万・億・兆・京・垓）は messages に置く（R15）
const DAMAGE_UNITS = messages.obsDamageUnits;
const DIGITS = /^[0-9]+$/;

// 数字の並びを日本語の桁表記にする（D227。live の _format_damage_japanese と同じ）。
// "1234567890" → "12億3456万7890dmg"、"10000" → "1万0000dmg"、"9999" → "9999dmg"。
// 単位は万・億・兆・京・垓の4桁ずつで、最上位の単位より下は4桁のゼロ埋め。垓を超える分は垓の値として桁数を限らず並べる。
// 数字の並びでない値は、表示を止めないようそのまま「dmg」を付けて出す
export function formatDamageJa(digits: string): string {
  if (!DIGITS.test(digits)) return `${digits}dmg`;
  let rest = digits.replace(/^0+(?=[0-9])/, "");
  // 下から4桁ずつ切る。groups[0] が1の位の4桁、groups[k] が DAMAGE_UNITS[k - 1] の位
  const groups: string[] = [];
  while (rest.length > 4 && groups.length < DAMAGE_UNITS.length) {
    groups.push(rest.slice(-4));
    rest = rest.slice(0, -4);
  }
  if (groups.length === 0) return `${rest}dmg`;
  let text = `${rest}${DAMAGE_UNITS[groups.length - 1]}`;
  for (let k = groups.length - 1; k >= 1; k--) text += `${groups[k]}${DAMAGE_UNITS[k - 1]}`;
  return `${text}${groups[0]}dmg`;
}

// 表示ページの手元の時刻で2桁の時:分（D227。live の strftime("%H:%M") と同じ）
function damageTime(atMs: number): string {
  const d = new Date(atMs);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function damagePlayer(record: DamageRecord): string {
  return record.player ?? messages.obsDamageUnknownPlayer;
}

// 送られた記録（検出時刻の古い順 — D226）から欄の行を作る（D227・R478〜R481）。
// - self-max: self の記録のうち nowMs から minutes 分以内の最大値を1行
// - squad-max: minutes 分以内で、名簿（squadMembers）にいる名前・self・player が null のどれかの記録を、名前（null は「(不明)」）
//   ごとの最大値で1行ずつ作り、大きい順（同じ値は検出の早い順）。名簿にいない名前の記録は出さない
// - self-log: self の記録の新しい順に最大 count 件。squad-log: すべての記録の新しい順に最大 count 件
// ダメージ値の下限では絞らない（下限は検出器の定数1か所 — D225・C662 の回答A）
export function damageRows(
  damages: readonly DamageRecord[],
  squadMembers: readonly string[],
  settings: ObsDamageSettings,
  nowMs: number,
): DamageRow[] {
  // 送られた順を保ったまま検出の早い順にする（送り手は古い順で送るが、崩れていても行の順を決められるように）
  const records = damages
    .map((record, index) => ({ record, index }))
    .sort((a, b) => a.record.atMs - b.record.atMs || a.index - b.index)
    .map(({ record }) => record);

  if ("count" in settings) {
    const picked = settings.mode === "self-log" ? records.filter((r) => r.self) : records;
    return picked
      .slice(-settings.count)
      .reverse()
      .map((r) => ({ time: damageTime(r.atMs), player: damagePlayer(r), damage: formatDamageJa(r.damage) }));
  }

  const since = nowMs - settings.minutes * 60_000;
  const inSquad = (r: DamageRecord) => r.self || r.player === null || squadMembers.includes(r.player);
  // 名前ごとの最大値。古い順に見て「より大きいときだけ置き換える」ので、同じ値は検出の早い記録が残る
  const best = new Map<string | null, DamageRecord>();
  for (const r of records) {
    if (r.atMs < since || r.atMs > nowMs) continue;
    if (settings.mode === "self-max" ? !r.self : !inSquad(r)) continue;
    const key = settings.mode === "self-max" ? "" : r.player;
    const current = best.get(key);
    if (current === undefined || compareDigits(r.damage, current.damage) > 0) best.set(key, r);
  }
  return [...best.values()]
    .sort((a, b) => compareDigits(b.damage, a.damage) || a.atMs - b.atMs)
    .map((r) => ({ time: null, player: damagePlayer(r), damage: formatDamageJa(r.damage) }));
}

// ダメージの欄の行の要素（D227）。<li><span class="damage-time">…</span><span class="damage-player">…</span>
// <span class="damage-value">…</span></li>。time が null の行は damage-time を置かない。文字はすべて textContent で入れる
function damageItem(doc: Document, row: DamageRow): HTMLLIElement {
  const li = doc.createElement("li");
  const span = (className: string, text: string) => {
    const s = doc.createElement("span");
    s.className = className;
    s.textContent = text;
    return s;
  };
  if (row.time !== null) li.append(span("damage-time", row.time));
  li.append(span("damage-player", row.player), span("damage-value", row.damage));
  return li;
}

// 値を枠へ入れる。テンプレート（D94）に無い欄は飛ばす
export function renderObsView(root: HTMLElement, state: ViewState): void {
  const field = (name: string) => root.querySelector<HTMLElement>(`[data-field="${name}"]`);
  const setText = (name: string, text: string) => {
    const node = field(name);
    if (node) node.textContent = text;
  };
  const doc = root.ownerDocument;
  const setItems = (name: string, items: string[]) =>
    field(name)?.replaceChildren(
      ...items.map((item) => {
        const li = doc.createElement("li");
        li.textContent = item;
        return li;
      }),
    );
  const { feed, connected } = state;

  setText(
    "notice",
    !connected ? messages.obsDisconnected : feed === undefined ? messages.obsWaiting : feed === null ? messages.obsNoInfo : "",
  );

  // 情報が無いときは枠ごと隠す。接続が切れても、受け取り済みの値は出したままにする
  const info = field("info");
  if (info) info.hidden = feed === undefined || feed === null;
  if (feed === undefined || feed === null) return;

  setText("mission", missionText(feed));
  setText("phase", phaseText(feed));
  setText("squad-count", messages.obsPlayers(feed.currentPlayers, feed.maxPlayers));
  setText("state", messages.obsRecruitmentLabels[feed.recruitmentState]);
  setItems("roster", feed.squadMembers);

  // 課題の欄（D86）。要約が null・省略、または描く課題が1件も無ければ欄ごと隠す
  const lines = missionLines(feed.missions);
  const missions = field("missions");
  if (missions) missions.hidden = lines.length === 0;
  setItems("mission-list", lines);

  // ダメージの欄（D227）。欄はいくつ置いてもよく、それぞれの属性の形式で行を作る。0行なら欄ごと隠す
  const damages = Array.isArray(feed.damages) ? feed.damages : [];
  const squadMembers = Array.isArray(feed.squadMembers) ? feed.squadMembers : [];
  const nowMs = state.nowMs ?? Date.now();
  for (const node of root.querySelectorAll<HTMLElement>('[data-field="damage"]')) {
    const settings = parseDamageSettings(damageAttributesOf(node));
    const rows = settings === null ? [] : damageRows(damages, squadMembers, settings, nowMs);
    node.replaceChildren(...rows.map((row) => damageItem(doc, row)));
    node.hidden = rows.length === 0;
  }
}

// 見本の時刻（D227）。ダメージの欄の n 分の窓の基準にする固定の値
const SAMPLE_NOW_MS = Date.UTC(2026, 0, 1, 12, 0, 0);

// 見本のゲーム状態（D97）。サムネイルとライブ表示で OBS_TEMPLATE_FIELDS の欄がすべて描かれる値にする。
// 固定値で、乱数・今の時刻を使わない（nowMs も固定）。名前は実在しない文字列にする。notice は接続中・受け取り済みの表示（空）にする
export const OBS_TEMPLATE_SAMPLE_STATE: ViewState = Object.freeze({
  connected: true,
  nowMs: SAMPLE_NOW_MS,
  feed: Object.freeze({
    seq: 1,
    phase: "lobby",
    missionName: messages.obsSampleMissionName,
    nodeName: messages.obsSampleNodeName,
    currentPlayers: 3,
    maxPlayers: 4,
    squadMembers: [1, 2, 3].map((n) => messages.obsSampleMember(n)),
    recruitmentState: "recruiting",
    // 課題の欄に3行（完了・未完了・残り回数）を出す
    missions: { done: ["sortie"], pending: ["netracells"], counts: { icebind: 2 } },
    // ダメージの欄（D227）に、本人（見本の参加者1）・分隊の見本メンバー（見本の参加者2）・不明の記録を1件ずつ。
    // どれも1分以内なので、どの形式・分数・件数でも1行以上になる
    damages: [
      { damage: "1234567890", atMs: SAMPLE_NOW_MS - 50_000, player: messages.obsSampleMember(1), self: true, source: "too_high" },
      { damage: "52000000000", atMs: SAMPLE_NOW_MS - 30_000, player: messages.obsSampleMember(2), self: false, source: "too_high" },
      { damage: "9223372036854775808", atMs: SAMPLE_NOW_MS - 10_000, player: null, self: false, source: "overflow" },
    ],
  } satisfies ObsFeed),
});

// 表示ページの下地の style（D103）。src/web/obs.html にあった規則をそのまま移した。OBS のブラウザソースで背景を透過し（D24。
// ローカル実行プログラムの OBS 表示 D9 の見た目）、課題の欄（D86）とダメージの欄（D227）は hidden 属性で欄ごと隠す。
// 表示ページ（obs-page.ts）とプレビューの文書の両方に入れ、使用者のテンプレートの見た目を両者でずらさない
export const OBS_PAGE_BASE_CSS = [
  "html, body { background: transparent; margin: 0; }",
  "body { font-family: sans-serif; color: #fff; text-shadow: 0 0 3px #000, 0 0 3px #000; padding: 8px; font-size: 20px; }",
  ".row { margin-bottom: 4px; }",
  ".label { opacity: 0.8; margin-right: 0.5em; }",
  "ul { list-style: none; margin: 0; padding: 0 0 0 1em; }",
  '[data-field="notice"]:empty { display: none; }',
  '[data-field="missions"][hidden] { display: none; }',
  '[data-field="damage"][hidden] { display: none; }',
].join("\n");

// 既定のテンプレートの見出しつきの1行
const defaultRow = (label: string, field: string) =>
  `<div class="row"><span class="label">${label}</span><span data-field="${field}"></span></div>`;

// 既定のテンプレート（D103）。テンプレートを保存していないときの表示ページの枠と、編集欄の既定の中身に使う。
// 要素の並びは4種の情報（R29）と課題の欄（D86）。保存の機械の検査（checkObsTemplate）を通る書き方にし、
// list-style・[hidden]・html・body の規則は下地に任せる。HTML コメント・CSS コメントを含めない
export const OBS_TEMPLATE_DEFAULT: Readonly<{ html: string; css: string }> = Object.freeze({
  html: [
    '<div class="row" data-field="notice"></div>',
    '<div data-field="info">',
    defaultRow(messages.obsMission, "mission"),
    defaultRow(messages.obsPhase, "phase"),
    defaultRow(messages.obsSquad, "squad-count"),
    '<ul data-field="roster"></ul>',
    defaultRow(messages.obsRecruitment, "state"),
    `<div class="row" data-field="missions"><span class="label">${messages.obsMissions}</span><ul data-field="mission-list"></ul></div>`,
    "</div>",
  ].join(""),
  css: [
    ".row { margin-bottom: 4px; }",
    ".label { opacity: 0.8; margin-right: 0.5em; }",
    "ul { margin: 0; padding: 0 0 0 1em; }",
    '[data-field="notice"]:empty { display: none; }',
  ].join("\n"),
});

// 見本の文書だけに置く背景（D103）。下地の白い文字が透過の背景では読めないので、ゲーム画面に近い暗い灰色の単色にする
// （C358 の回答A）。表示ページには置かない（OBS では透過のまま — D24）
export const OBS_TEMPLATE_PREVIEW_BACKDROP_CSS = "html { background-color: #3a3a3a; }";

// ライブ表示の iframe とサムネイルの撮影の大きさ（D97）
export const OBS_TEMPLATE_PREVIEW_SIZE = { width: 640, height: 360 } as const;

// 見本の文書の CSP（D97）。表示ページの応答ヘッダ（routes/obs.ts の OBS_PAGE_HELMET — D94）の12指令と同じ並びで、
// script-src だけを 'self' から 'none' にする。frame-ancestors は meta では効かないが、指令の数を表示ページと揃えるために置く
export const OBS_TEMPLATE_PREVIEW_CSP =
  "default-src 'none'; script-src 'none'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'none'; font-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// style 要素の中身は直列化でエスケープされないので、CSS に「</style>」があると読み直したときに要素として抜け出す。
// 「<」を CSS のエスケープ（\3c ）に置き換えて閉じタグを作らせない。文字列・識別子の中では同じ文字として読まれる
function escapeStyleText(css: string): string {
  return css.replace(/</g, "\\3c ");
}

// テンプレートを見本のゲーム状態で描いた文書の文字列を返す（D97）。iframe の srcdoc とサムネイルの撮影の両方に使う。
// 別の文書に表示ページと同じ組み立て直しと値の入れ方を当て、DOM の直列化で書き出すので、テンプレートの文字は要素にならない。
// head は CSP の meta → 下地 → 見本の背景 → テンプレートの順（D103）
export function buildObsTemplatePreviewDocument(doc: Document, template: { html: string; css: string }): string {
  const preview = doc.implementation.createHTMLDocument("");
  const csp = preview.createElement("meta");
  csp.setAttribute("http-equiv", "Content-Security-Policy");
  csp.setAttribute("content", OBS_TEMPLATE_PREVIEW_CSP);
  const styleOf = (attribute: string, css: string) => {
    const style = preview.createElement("style");
    style.setAttribute(attribute, "");
    style.textContent = escapeStyleText(css);
    return style;
  };
  preview.head.prepend(csp);
  preview.head.append(
    styleOf("data-obs-base", OBS_PAGE_BASE_CSS),
    styleOf("data-obs-preview-backdrop", OBS_TEMPLATE_PREVIEW_BACKDROP_CSS),
    styleOf("data-obs-template", template.css),
  );

  const root = preview.createElement("div");
  root.id = "obs-root";
  preview.body.replaceChildren(root);
  buildTemplateView(root, template.html);
  renderObsView(root, OBS_TEMPLATE_SAMPLE_STATE);
  return "<!doctype html>" + preview.documentElement.outerHTML;
}
