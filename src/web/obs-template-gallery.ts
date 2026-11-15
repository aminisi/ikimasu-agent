import { buildObsTemplatePreviewDocument, OBS_TEMPLATE_PREVIEW_SIZE } from "./obs-template-render.js";
import { messages } from "./messages.ja.js";
import type { ObsTemplatePanelDeps } from "./obs-template-panel.js";

// 「公開テンプレートを探す」区画（D100・R189〜R193）。編集欄（obs-template-panel.ts）の中に置き、ボタンで開閉する。
// 独立ページ /templates（templates-page.ts — D145）も同じ部品を開いた状態で使う。
// 一覧はサムネイルの img と名前・公開日時の文字だけで描き、他人の HTML を描かない（R189）。中身（HTML・CSS とライブ表示）は
// 危険を了承した後にだけ取る（R191）。ライブ表示は sandbox="" の iframe の srcdoc に入れ、allow-* を足さない。
// 各項目と中身の欄には公開者の表示名を配信ページへのリンク（新しいタブ）として出す（D147・R281）。
// サーバから来た値（html・css・name・publishedAt・id・publisher）は textarea の value・textContent・setAttribute だけで入れ、innerHTML を使わない

export const OBS_SHARED_PATH = "/api/obs/shared";

// 公開の識別子の形（D99 の SHARED_TEMPLATE_ID_PATTERN と同じ）。img の src と経路に入れる前に確かめる
export const SHARED_TEMPLATE_ID = /^[A-Za-z0-9_-]{22}$/;

// サムネイルの大きさ（D100）
const THUMBNAIL_SIZE = { width: 320, height: 180 } as const;

export type ObsTemplateGalleryDeps = Pick<ObsTemplatePanelDeps, "request" | "viewToken" | "thumbnailSrc"> & {
  // 自分のテンプレート（区画1が持つ GET /api/obs/template の html）があるか。あれば採用の前に上書きの警告を出す
  hasOwnTemplate: () => boolean;
  // 採用が 200 で終わったときに呼ぶ。編集欄が GET /api/obs/template を読み直す
  adopted: () => void;
  // 採用が 200 で終わったときに区画に出す文。省けば messages.obsShared.adopted（編集欄）
  adoptedMessage?: string;
  // true なら開閉のボタンを出さずに最初から開いて一覧を読み込む（独立ページ — D145）。省けば false（編集欄）
  initiallyOpen?: boolean;
  // 表示用の文字列が無い間、採用のボタンの代わりに出す案内のリンクの行き先（独立ページの /eelog — D145・R279）。
  // 省けば採用のボタンを押せなくするだけ（編集欄）
  setupHref?: string;
};

export type ObsTemplateGallery = {
  // 表示用の文字列が変わったときに編集欄が呼ぶ。文字列が無い間は採用のボタンを押せなくする
  viewTokenChanged: () => void;
  // 待ち受けを解除し、以後に届いた応答を捨てる（テストの後始末用）
  stop: () => void;
};

// 公開者（D147）。url は形を確かめた配信ページの URL で、合わなければ null（リンクにせず文字だけ出す）
type SharedPublisher = { displayName: string; url: string | null };

type SharedSummary = { id: string; name: string | null; publishedAt: string; publisher: SharedPublisher | null };

// 公開者の配信ページの URL の形（D147。streamUrlFor と同じ https://www.twitch.tv/<小文字のログイン名>）
const PUBLISHER_URL_PREFIX = "https://www.twitch.tv/";
const PUBLISHER_LOGIN = /^[a-z0-9_]{1,25}$/;

function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(doc: Document, className: string, text: string): HTMLButtonElement {
  const node = el(doc, "button", className, text);
  node.type = "button";
  return node;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function jsonOf(response: Response): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await response.json();
    return isRecord(body) ? body : {};
  } catch {
    return {};
  }
}

// 公開者の形（D147）。表示名が文字でなければ出さない。url は https://www.twitch.tv/ の後がログイン名の形のときだけ使う
function publisherOf(value: unknown): SharedPublisher | null {
  if (!isRecord(value)) return null;
  const { displayName, url } = value;
  if (typeof displayName !== "string" || displayName === "") return null;
  const linked =
    typeof url === "string" && url.startsWith(PUBLISHER_URL_PREFIX) && PUBLISHER_LOGIN.test(url.slice(PUBLISHER_URL_PREFIX.length));
  return { displayName, url: linked ? url : null };
}

// 一覧の項目の形。id の形が合わない項目は捨てる（img の src と経路に入れられない）。公開者の形が合わなくても項目は捨てない
function summaryOf(value: unknown): SharedSummary | null {
  if (!isRecord(value)) return null;
  const { id, name, publishedAt } = value;
  if (typeof id !== "string" || !SHARED_TEMPLATE_ID.test(id) || typeof publishedAt !== "string") return null;
  return { id, name: typeof name === "string" && name !== "" ? name : null, publishedAt, publisher: publisherOf(value.publisher) };
}

// 公開者の表示（D147）。url があれば新しいタブで開くリンク、無ければ同じ文字の span
function publisherNode(doc: Document, publisher: SharedPublisher): HTMLElement {
  const label = messages.sharedGallery.publisher(publisher.displayName);
  if (publisher.url === null) return el(doc, "span", "obs-shared-publisher", label);
  const link = el(doc, "a", "obs-shared-publisher", label);
  link.setAttribute("href", publisher.url);
  link.setAttribute("target", "_blank");
  link.setAttribute("rel", "noopener noreferrer");
  return link;
}

// 公開日時（ISO 8601）を端末の時刻の「YYYY-MM-DD HH:mm」にする。読めなければ受け取った文字のまま（textContent で入れる）
export function publishedAtText(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

export function startObsTemplateGallery(root: HTMLElement, deps: ObsTemplateGalleryDeps): ObsTemplateGallery {
  const doc = root.ownerDocument;
  const m = messages.obsShared;

  const toggle = button(doc, "obs-shared-toggle", m.open);
  toggle.setAttribute("aria-expanded", "false");
  const body = el(doc, "div", "obs-shared-body");
  body.hidden = true;

  // 一覧の上の危険性の警告（R190）
  const warning = el(doc, "p", "obs-shared-warning", m.warning);
  const list = el(doc, "ul", "obs-shared-list");
  const more = button(doc, "obs-shared-more", m.more);
  more.hidden = true;
  const listMessage = el(doc, "p", "obs-shared-list-message");
  listMessage.setAttribute("role", "status");

  // 選んだ項目の区画: 警告と同意 → 中身とライブ表示 → 採用（上書きの警告）
  const detail = el(doc, "div", "obs-shared-detail");
  detail.hidden = true;
  const consentBox = el(doc, "div", "obs-shared-consent");
  const consent = button(doc, "obs-shared-consent-accept", m.consentAccept);
  const consentCancel = button(doc, "obs-shared-consent-cancel", m.cancel);
  const consentActions = el(doc, "div", "obs-shared-actions");
  consentActions.append(consent, consentCancel);
  consentBox.append(el(doc, "p", "obs-shared-consent-warning", m.consentWarning), consentActions);

  const contentBox = el(doc, "div", "obs-shared-content");
  contentBox.hidden = true;
  const sourceField = (className: string, label: string): [HTMLLabelElement, HTMLTextAreaElement] => {
    const input = el(doc, "textarea", className);
    input.readOnly = true;
    input.spellcheck = false;
    input.rows = 6;
    const wrapper = el(doc, "label", "obs-template-field");
    wrapper.append(el(doc, "span", "obs-template-field-label", label), input);
    return [wrapper, input];
  };
  const [htmlLabel, htmlSource] = sourceField("obs-shared-html", messages.obsTemplateHtml);
  const [cssLabel, cssSource] = sourceField("obs-shared-css", messages.obsTemplateCss);
  const previewHolder = el(doc, "div", "obs-shared-preview");
  const adopt = button(doc, "obs-shared-adopt", m.adopt);
  const adoptActions = el(doc, "div", "obs-shared-actions");
  adoptActions.append(adopt);
  // 表示用の文字列が無いブラウザに、採用のボタンの代わりに出す案内（setupHref を渡した置き場だけ）
  let setupLink: HTMLAnchorElement | null = null;
  if (deps.setupHref !== undefined) {
    setupLink = el(doc, "a", "obs-shared-setup", messages.sharedGallerySetupLink);
    setupLink.href = deps.setupHref;
  }
  // 中身の欄の公開者（D147）。中身の応答の publisher から描く
  const contentPublisher = el(doc, "p", "obs-shared-content-publisher");
  contentBox.append(
    contentPublisher,
    htmlLabel,
    cssLabel,
    el(doc, "p", "obs-shared-preview-label", m.preview),
    previewHolder,
    adoptActions,
  );

  const overwriteBox = el(doc, "div", "obs-shared-overwrite");
  overwriteBox.hidden = true;
  const overwrite = button(doc, "obs-shared-overwrite-accept", m.overwriteAccept);
  const overwriteCancel = button(doc, "obs-shared-overwrite-cancel", m.cancel);
  const overwriteActions = el(doc, "div", "obs-shared-actions");
  overwriteActions.append(overwrite, overwriteCancel);
  const overwriteWarning = el(doc, "p", "obs-shared-overwrite-warning", m.overwriteWarning);
  overwriteWarning.setAttribute("role", "alert");
  overwriteBox.append(overwriteWarning, overwriteActions);

  const detailMessage = el(doc, "p", "obs-shared-message");
  detailMessage.setAttribute("role", "status");
  detail.append(consentBox, contentBox, overwriteBox);

  body.append(warning, list, more, listMessage, detail, detailMessage);
  const initiallyOpen = deps.initiallyOpen === true;
  if (initiallyOpen) {
    body.hidden = false;
    root.append(el(doc, "h3", "obs-shared-heading", m.heading), body);
  } else {
    root.append(el(doc, "h3", "obs-shared-heading", m.heading), toggle, body);
  }

  let stopped = false;
  // 一覧の読み込みの番号。開き直し・読み直しより前に始めた読み込みの応答を捨てる
  let listGeneration = 0;
  let next: string | null = null;
  // 選んだ項目と、取った中身があるか。選び直しより前に始めた取得・採用の応答は捨てる
  let selected: SharedSummary | null = null;
  let selection = 0;
  let busy = false;

  function renderButtons(): void {
    // 案内のある置き場で文字列が無ければ、採用のボタンを外して案内のリンクを置く（R279）
    if (setupLink !== null) {
      const ready = deps.viewToken() !== null;
      const shown = ready ? adopt : setupLink;
      if (adoptActions.firstChild !== shown || adoptActions.childElementCount !== 1) adoptActions.replaceChildren(shown);
      if (!ready) overwriteBox.hidden = true;
    }
    consent.disabled = busy;
    adopt.disabled = busy || deps.viewToken() === null;
    overwrite.disabled = busy || deps.viewToken() === null;
    more.disabled = busy;
  }

  function failureText(response: Response | null): string {
    return response?.status === 403 ? messages.obsTemplateRejected : messages.obsTemplateSendFailed;
  }

  function closeDetail(): void {
    selection += 1;
    selected = null;
    busy = false;
    detail.hidden = true;
    contentBox.hidden = true;
    overwriteBox.hidden = true;
    htmlSource.value = "";
    cssSource.value = "";
    contentPublisher.replaceChildren();
    previewHolder.replaceChildren();
    for (const item of list.querySelectorAll("button[aria-pressed]")) item.setAttribute("aria-pressed", "false");
    renderButtons();
  }

  function itemOf(summary: SharedSummary): HTMLLIElement {
    const at = publishedAtText(summary.publishedAt);
    const choose = el(doc, "button", "obs-shared-item");
    choose.type = "button";
    choose.setAttribute("aria-pressed", "false");
    const img = el(doc, "img", "obs-shared-thumbnail");
    img.setAttribute("loading", "lazy");
    img.setAttribute("width", String(THUMBNAIL_SIZE.width));
    img.setAttribute("height", String(THUMBNAIL_SIZE.height));
    img.setAttribute("alt", m.thumbnailAlt(at));
    img.setAttribute("src", deps.thumbnailSrc(summary.id));
    choose.append(img);
    if (summary.name !== null) choose.append(el(doc, "span", "obs-shared-name", summary.name));
    choose.append(el(doc, "span", "obs-shared-published-at", m.publishedAt(at)));
    choose.addEventListener("click", () => {
      if (stopped) return;
      closeDetail();
      selected = summary;
      choose.setAttribute("aria-pressed", "true");
      detailMessage.textContent = "";
      consentBox.hidden = false;
      detail.hidden = false;
    });
    const item = el(doc, "li", "obs-shared-entry");
    item.append(choose);
    // 公開者のリンクはボタンの外に置く（押せる場所を入れ子にしない — D147）
    if (summary.publisher !== null) item.append(publisherNode(doc, summary.publisher));
    return item;
  }

  async function loadList(append: boolean): Promise<void> {
    const generation = ++listGeneration;
    const path = append && next !== null ? (`${OBS_SHARED_PATH}?before=${encodeURIComponent(next)}` as const) : OBS_SHARED_PATH;
    if (!append) {
      list.replaceChildren();
      next = null;
      more.hidden = true;
    }
    listMessage.textContent = m.loading;
    try {
      const response = await deps.request(path, { method: "GET" });
      if (stopped || generation !== listGeneration) return;
      if (!response.ok) throw new Error(`status ${response.status}`);
      const result = await jsonOf(response);
      if (stopped || generation !== listGeneration) return;
      const items = (Array.isArray(result.items) ? result.items : [])
        .map(summaryOf)
        .filter((s): s is SharedSummary => s !== null);
      list.append(...items.map(itemOf));
      next = typeof result.next === "string" ? result.next : null;
      more.hidden = next === null;
      listMessage.textContent = list.childElementCount === 0 ? m.empty : "";
    } catch {
      if (!stopped && generation === listGeneration) listMessage.textContent = m.listFailed;
    }
  }

  // 「危険を了承して中身を見る」の後にだけ中身を取る（R191）
  async function loadContent(): Promise<void> {
    if (selected === null || busy) return;
    const current = selection;
    const id = selected.id;
    busy = true;
    detailMessage.textContent = "";
    renderButtons();
    let response: Response | null = null;
    try {
      response = await deps.request(`${OBS_SHARED_PATH}/${id}`, { method: "GET" });
      if (stopped || current !== selection) return;
      const result = await jsonOf(response);
      if (stopped || current !== selection) return;
      if (response.status === 404) {
        withdrawn();
        return;
      }
      if (!response.ok || typeof result.html !== "string" || typeof result.css !== "string") {
        detailMessage.textContent = m.contentFailed;
        return;
      }
      showContent(result.html, result.css, publisherOf(result.publisher));
    } catch {
      if (!stopped && current === selection) detailMessage.textContent = m.contentFailed;
    } finally {
      if (!stopped && current === selection) {
        busy = false;
        renderButtons();
      }
    }
  }

  function showContent(html: string, css: string, publisher: SharedPublisher | null): void {
    htmlSource.value = html;
    cssSource.value = css;
    contentPublisher.replaceChildren(...(publisher === null ? [] : [publisherNode(doc, publisher)]));
    contentPublisher.hidden = publisher === null;
    // 名前は srcdoc に入れない（D100）。sandbox は空文字のまま（スクリプト・同じオリジン・フォームを許さない）
    const frame = el(doc, "iframe", "obs-shared-frame");
    frame.setAttribute("sandbox", "");
    frame.setAttribute("referrerpolicy", "no-referrer");
    frame.setAttribute("width", String(OBS_TEMPLATE_PREVIEW_SIZE.width));
    frame.setAttribute("height", String(OBS_TEMPLATE_PREVIEW_SIZE.height));
    frame.setAttribute("title", m.preview);
    frame.srcdoc = buildObsTemplatePreviewDocument(doc, { html, css });
    previewHolder.replaceChildren(frame);
    consentBox.hidden = true;
    contentBox.hidden = false;
  }

  // 取り下げられた項目（404）。区画を閉じて一覧を読み直す
  function withdrawn(): void {
    closeDetail();
    detailMessage.textContent = m.withdrawn;
    void loadList(false);
  }

  async function sendAdopt(): Promise<void> {
    const viewToken = deps.viewToken();
    if (selected === null || busy || viewToken === null) return;
    const current = selection;
    const id = selected.id;
    busy = true;
    overwriteBox.hidden = true;
    detailMessage.textContent = "";
    renderButtons();
    let response: Response | null = null;
    try {
      response = await deps.request(`${OBS_SHARED_PATH}/${id}/adopt`, {
        method: "POST",
        body: JSON.stringify({ viewToken }),
      });
      if (stopped || current !== selection) return;
      if (response.ok) {
        detailMessage.textContent = deps.adoptedMessage ?? m.adopted;
        deps.adopted();
      } else if (response.status === 404) {
        withdrawn();
      } else if (response.status === 409) {
        detailMessage.textContent = m.adoptInvalid;
      } else {
        detailMessage.textContent = failureText(response);
      }
    } catch {
      if (!stopped && current === selection) detailMessage.textContent = failureText(null);
    } finally {
      if (!stopped && current === selection) {
        busy = false;
        renderButtons();
      }
    }
  }

  const onToggle = () => {
    const open = body.hidden;
    body.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? m.close : m.open;
    if (open) {
      closeDetail();
      detailMessage.textContent = "";
      void loadList(false);
    }
  };
  const onMore = () => {
    if (next !== null && !busy) void loadList(true);
  };
  const onConsent = () => void loadContent();
  const onCancel = () => closeDetail();
  const onAdopt = () => {
    if (selected === null || busy || deps.viewToken() === null) return;
    // 自分のテンプレートがあるときは、上書きの警告に答えてから送る（R193）
    if (deps.hasOwnTemplate()) {
      overwriteBox.hidden = false;
      return;
    }
    void sendAdopt();
  };
  const onOverwrite = () => void sendAdopt();
  const onOverwriteCancel = () => {
    overwriteBox.hidden = true;
  };

  toggle.addEventListener("click", onToggle);
  more.addEventListener("click", onMore);
  consent.addEventListener("click", onConsent);
  consentCancel.addEventListener("click", onCancel);
  adopt.addEventListener("click", onAdopt);
  overwrite.addEventListener("click", onOverwrite);
  overwriteCancel.addEventListener("click", onOverwriteCancel);

  renderButtons();
  if (initiallyOpen) void loadList(false);

  return {
    viewTokenChanged: () => {
      if (!stopped) renderButtons();
    },
    stop: () => {
      stopped = true;
      toggle.removeEventListener("click", onToggle);
      more.removeEventListener("click", onMore);
      consent.removeEventListener("click", onConsent);
      consentCancel.removeEventListener("click", onCancel);
      adopt.removeEventListener("click", onAdopt);
      overwrite.removeEventListener("click", onOverwrite);
      overwriteCancel.removeEventListener("click", onOverwriteCancel);
    },
  };
}
