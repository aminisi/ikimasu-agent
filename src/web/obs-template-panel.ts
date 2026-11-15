import { normalizeSharedTemplateName, OBS_TEMPLATE_FIELDS } from "../shared/obs-template.js";
import { messages } from "./messages.ja.js";
import { publishedAtText, SHARED_TEMPLATE_ID, startObsTemplateGallery } from "./obs-template-gallery.js";
import { buildObsTemplatePreviewDocument, OBS_TEMPLATE_DEFAULT, OBS_TEMPLATE_PREVIEW_SIZE } from "./obs-template-render.js";

// OBS 表示のテンプレートの編集欄（D95・R174・R182）。HTML・CSS の入力欄、「保存」と「AI で再検査」、状態・警告・
// AI が危険と判定した理由・使える欄の名前を出す。ドロップページ（eelog-page.ts）の OBS 表示 URL の欄の下に置く。
// ローカル実行プログラムの窓へも束ねて配る予定（D95）なので、window・localStorage・fetch を直接参照せず、引数の送り口だけを使う。
// サーバから来た値（html・css・reasons・name）は textarea の value か textContent で入れ、innerHTML を使わない。
// 自分のテンプレートの公開・取り下げ・採用前に戻す（区画1）と「公開テンプレートを探す」区画（obs-template-gallery.ts）も持つ（D100）
// 自分のテンプレートが無いときは入力欄に既定のテンプレートを入れ、「既定に戻す」と保存前の入力欄のプレビューを持つ（D104）

export const OBS_TEMPLATE_PATH = "/api/obs/template";
export const OBS_TEMPLATE_VIEW_TOKEN_PATH = "/api/obs/template/view-token";
export const OBS_TEMPLATE_AI_CHECK_PATH = "/api/obs/template/ai-check";
export const OBS_TEMPLATE_PUBLISH_PATH = "/api/obs/template/publish";
export const OBS_TEMPLATE_RESTORE_PATH = "/api/obs/template/restore";

// 入力が止まってからプレビューを描き直すまでの待ち（D104・R206）
export const OBS_TEMPLATE_PREVIEW_DELAY_MS = 300;

export type ObsTemplatePath =
  | typeof OBS_TEMPLATE_PATH
  | typeof OBS_TEMPLATE_VIEW_TOKEN_PATH
  | typeof OBS_TEMPLATE_AI_CHECK_PATH
  | typeof OBS_TEMPLATE_PUBLISH_PATH
  | typeof OBS_TEMPLATE_RESTORE_PATH
  | "/api/obs/shared"
  | `/api/obs/shared?before=${string}`
  | `/api/obs/shared/${string}`
  | `/api/obs/shared/${string}/adopt`;

export type ObsTemplatePanelDeps = {
  // 送り先と認証は置き場ごとに違う（D95 の表）。テストで偽物に差し替える
  request: (path: ObsTemplatePath, init: { method: "GET" | "PUT" | "POST" | "DELETE"; body?: string }) => Promise<Response>;
  // 今の表示用の文字列。無ければ null
  viewToken: () => string | null;
  // 公開テンプレートのサムネイルの img の src（D100 の表。置き場ごとに違う）
  thumbnailSrc: (id: string) => string;
  // 公開の 401 login_required の案内に添えるログインの入口（D146）。ブラウザだけが渡し、ローカル実行プログラムの窓は渡さない
  loginHref?: string;
};

export type ObsTemplatePanel = {
  // 表示用の文字列が変わったとき（作り直しを含む）に置き場が呼ぶ。PUT /api/obs/template/view-token を送る
  viewTokenChanged: () => void;
  // 待ち受けを解除し、以後に届いた応答を捨てる（テストの後始末用）
  stop: () => void;
};

// サーバの行の状態（D92）。null はまだ保存していない
type TemplateStatus = "unchecked" | "ai_safe" | "ai_unsafe";

const STATUSES: readonly string[] = ["unchecked", "ai_safe", "ai_unsafe"];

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

function statusOf(value: unknown): TemplateStatus | null {
  return typeof value === "string" && STATUSES.includes(value) ? (value as TemplateStatus) : null;
}

function reasonsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((r): r is string => typeof r === "string") : [];
}

// 公開中の行（GET /api/obs/template の published・公開の 200 — D99）
type Published = { id: string; name: string | null; publishedAt: string };

function publishedOf(value: unknown): Published | null {
  if (!isRecord(value)) return null;
  const { id, name, publishedAt } = value;
  if (typeof id !== "string" || !SHARED_TEMPLATE_ID.test(id) || typeof publishedAt !== "string") return null;
  return { id, name: typeof name === "string" && name !== "" ? name : null, publishedAt };
}

// 400 invalid_template の field・reason・name から文を作る（D91 の違反の種類）
export function invalidTemplateText(body: Record<string, unknown>): string {
  const v = messages.obsTemplateViolations;
  const name = typeof body.name === "string" && body.name !== "" ? body.name : null;
  const detail = (() => {
    if (body.field === "html") {
      switch (body.reason) {
        case "too_large":
          return v.htmlTooLarge;
        case "html_element":
          return name === null ? v.other : v.htmlElement(name);
        case "html_attribute":
          if (name === null) return v.other;
          return name === "class" || name === "data-field" ? v.htmlAttributeValue(name) : v.htmlAttribute(name);
        case "html_comment":
          return v.htmlComment;
      }
    }
    if (body.field === "css") {
      switch (body.reason) {
        case "too_large":
          return v.cssTooLarge;
        case "css_parse_error":
          return v.cssParseError;
        case "css_at_rule":
          return v.cssAtRule;
        case "css_property":
          return v.cssProperty;
        case "css_function":
          return v.cssFunction;
        case "css_selector":
          return v.cssSelector;
      }
    }
    return v.other;
  })();
  return messages.obsTemplateInvalid(detail);
}

export function startObsTemplatePanel(root: HTMLElement, deps: ObsTemplatePanelDeps): ObsTemplatePanel {
  const doc = root.ownerDocument;

  const textarea = (className: string, label: string): [HTMLLabelElement, HTMLTextAreaElement] => {
    const input = el(doc, "textarea", className);
    input.spellcheck = false;
    input.rows = 8;
    const wrapper = el(doc, "label", "obs-template-field");
    wrapper.append(el(doc, "span", "obs-template-field-label", label), input);
    return [wrapper, input];
  };
  const [htmlLabel, html] = textarea("obs-template-html", messages.obsTemplateHtml);
  const [cssLabel, css] = textarea("obs-template-css", messages.obsTemplateCss);

  const save = el(doc, "button", "obs-template-save", messages.obsTemplateSave);
  save.type = "button";
  const recheck = el(doc, "button", "obs-template-recheck", messages.obsTemplateRecheck);
  recheck.type = "button";
  recheck.hidden = true;
  // 入力欄を既定のテンプレートで置き換えるだけで、要求は送らない（D104・R203）
  const reset = el(doc, "button", "obs-template-reset", messages.obsTemplateResetDefault);
  reset.type = "button";
  const actions = el(doc, "div", "obs-template-actions");
  actions.append(save, reset, recheck);

  // 保存前の入力欄のプレビュー（D104・R206）。iframe の作り方は公開テンプレートのライブ表示（obs-template-gallery.ts の showContent）と同じで、
  // sandbox は空文字のまま（スクリプト・同じオリジン・フォームを許さない）。ちらつかないよう1つを使い回す
  const frame = el(doc, "iframe", "obs-template-frame");
  frame.setAttribute("sandbox", "");
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.setAttribute("width", String(OBS_TEMPLATE_PREVIEW_SIZE.width));
  frame.setAttribute("height", String(OBS_TEMPLATE_PREVIEW_SIZE.height));
  frame.setAttribute("title", messages.obsTemplatePreview);
  const previewBox = el(doc, "div", "obs-template-preview");
  previewBox.append(frame);

  const statusText = el(doc, "p", "obs-template-status");
  statusText.setAttribute("role", "status");
  const result = el(doc, "p", "obs-template-result");
  result.setAttribute("role", "status");
  const warning = el(doc, "p", "obs-template-warning");
  warning.setAttribute("role", "alert");

  const reasonsBox = el(doc, "div", "obs-template-reasons");
  reasonsBox.hidden = true;
  const reasonsList = el(doc, "ul", "obs-template-reason-list");
  reasonsBox.append(el(doc, "p", "obs-template-reasons-heading", messages.obsTemplateReasons), reasonsList);

  // 使える欄の名前（D91 の OBS_TEMPLATE_FIELDS）と、それぞれに何が入るか
  const fields = el(doc, "dl", "obs-template-field-names");
  for (const name of OBS_TEMPLATE_FIELDS) {
    fields.append(el(doc, "dt", undefined, name), el(doc, "dd", undefined, messages.obsTemplateFieldLabels[name]));
  }
  const fieldsBox = el(doc, "div", "obs-template-fields");
  fieldsBox.append(el(doc, "p", "obs-template-fields-heading", messages.obsTemplateFields), fields);

  // 区画1「自分のテンプレートの公開」（D100）。保存のボタンの下に置く
  const p = messages.obsPublish;
  const publishBox = el(doc, "div", "obs-publish");
  const publishedText = el(doc, "p", "obs-publish-published");
  const publishedName = el(doc, "p", "obs-publish-published-name");
  const nameInput = el(doc, "input", "obs-publish-name");
  nameInput.type = "text";
  nameInput.spellcheck = false;
  const nameLabel = el(doc, "label", "obs-publish-name-field");
  nameLabel.append(el(doc, "span", "obs-publish-name-label", p.nameLabel), nameInput);
  const publish = el(doc, "button", "obs-publish-submit", p.publish);
  publish.type = "button";
  const unpublish = el(doc, "button", "obs-publish-withdraw", p.unpublish);
  unpublish.type = "button";
  const restore = el(doc, "button", "obs-publish-restore", p.restore);
  restore.type = "button";
  const publishActions = el(doc, "div", "obs-template-actions");
  publishActions.append(publish, unpublish, restore);
  const publishLocked = el(doc, "p", "obs-publish-locked");
  const publishResult = el(doc, "p", "obs-publish-result");
  publishResult.setAttribute("role", "status");
  const publishWarning = el(doc, "p", "obs-publish-warning");
  publishWarning.setAttribute("role", "alert");
  // 公開の 401 login_required のときだけ出すログインの入口（D146。loginHref を渡した置き場だけ）
  const publishLogin = el(doc, "a", "obs-publish-login", p.loginLink);
  publishLogin.hidden = true;
  if (deps.loginHref !== undefined) publishLogin.href = deps.loginHref;
  publishBox.append(
    el(doc, "h4", "obs-publish-heading", p.heading),
    el(doc, "p", "obs-publish-note", p.note),
    publishedText,
    publishedName,
    nameLabel,
    publishLocked,
    publishActions,
    publishResult,
    publishWarning,
    publishLogin,
  );

  // 区画2「公開テンプレートを探す」（D100。obs-template-gallery.ts）
  const galleryBox = el(doc, "section", "obs-shared");

  root.append(
    el(doc, "h3", "obs-template-heading", messages.obsTemplateHeading),
    el(doc, "p", "obs-template-hint", messages.obsTemplateHint),
    htmlLabel,
    cssLabel,
    actions,
    el(doc, "p", "obs-template-preview-label", messages.obsTemplatePreview),
    previewBox,
    statusText,
    result,
    warning,
    reasonsBox,
    publishBox,
    fieldsBox,
    galleryBox,
  );

  let stopped = false;
  // 保存・再検査の応答を待っている間は両方のボタンを押せなくする（AI 検査を二重に呼ばない）
  let busy = false;
  let status: TemplateStatus | null = null;
  // 読み込みが返る前に入力欄を書き換えていたら、読み込んだ値で上書きしない
  let edited = false;
  // サーバに保存済みの自分のテンプレートがあるか（GET の html が null でない・保存の 200 — 採用の上書きの警告に使う）
  let hasOwnTemplate = false;
  let published: Published | null = null;
  let restorable = false;
  // 公開・取り下げ・採用前に戻すの応答を待っている間は区画1のボタンを押せなくする
  let publishBusy = false;
  // プレビューの描き直しの待ちと、最後に入れた srcdoc（同じ文字列なら入れ直さない）
  let previewTimer: ReturnType<typeof setTimeout> | undefined;
  let previewDocument: string | null = null;

  function render(): void {
    statusText.textContent = messages.obsTemplateStatus(messages.obsTemplateStatusLabels[status ?? "none"]);
    recheck.hidden = status !== "unchecked";
    save.disabled = busy || deps.viewToken() === null;
    recheck.disabled = busy;
    reset.disabled = busy;
    renderPublish();
  }

  // 待っている描き直しを取り消し、今の入力欄をすぐ描く（開いたとき・読み込み・既定に戻す・採用前に戻すの後 — D104）
  function renderPreview(): void {
    clearTimeout(previewTimer);
    previewTimer = undefined;
    if (stopped) return;
    const next = buildObsTemplatePreviewDocument(doc, { html: html.value, css: css.value });
    if (next === previewDocument) return;
    previewDocument = next;
    frame.srcdoc = next;
  }

  // 入力のたびに待ちを取り直し、最後の入力から OBS_TEMPLATE_PREVIEW_DELAY_MS たったら描く
  function schedulePreview(): void {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(renderPreview, OBS_TEMPLATE_PREVIEW_DELAY_MS);
  }

  // サーバから来た html・css を入力欄に入れる。html が null（自分のテンプレートが無い）なら既定のテンプレートを入れる（D104・R202）
  function fillInputs(body: Record<string, unknown>): void {
    if (typeof body.html === "string") {
      html.value = body.html;
      css.value = typeof body.css === "string" ? body.css : "";
    } else {
      html.value = OBS_TEMPLATE_DEFAULT.html;
      css.value = OBS_TEMPLATE_DEFAULT.css;
    }
  }

  // 区画1の状態ごとの出し分け（D100）。ai_safe のときだけ名前の入力欄と公開のボタンを出す
  function renderPublish(): void {
    const canPublish = status === "ai_safe";
    publishedText.hidden = published === null;
    publishedText.textContent = published === null ? "" : p.published(publishedAtText(published.publishedAt));
    publishedName.hidden = published?.name == null;
    publishedName.textContent = published?.name == null ? "" : p.publishedName(published.name);
    nameLabel.hidden = !canPublish;
    publish.hidden = !canPublish;
    publish.textContent = published === null ? p.publish : p.republish;
    unpublish.hidden = published === null;
    restore.hidden = !restorable;
    publishLocked.hidden = canPublish;
    publishLocked.textContent = canPublish ? "" : status === "unchecked" ? p.needsRecheck : p.needsAiCheck;
    publish.disabled = publishBusy;
    unpublish.disabled = publishBusy;
    restore.disabled = publishBusy;
  }

  // GET /api/obs/template の published・restorable を入れる。名前の入力欄は公開中の名前を初期値にする（value で入れる）
  function applyPublishState(body: Record<string, unknown>): void {
    published = publishedOf(body.published);
    restorable = body.restorable === true;
    nameInput.value = published?.name ?? "";
  }

  function showReasons(reasons: string[]): void {
    reasonsList.replaceChildren(...reasons.map((reason) => el(doc, "li", undefined, reason)));
    reasonsBox.hidden = status !== "ai_unsafe" || reasons.length === 0;
  }

  // 401・429・その他は送れなかった文、403 は URL の確かめを促す文（OBS 表示 URL の欄の送信と同じ扱い — D95）
  function failureText(response: Response | null): string {
    return response?.status === 403 ? messages.obsTemplateRejected : messages.obsTemplateSendFailed;
  }

  // 保存と再検査の 200 の本文（status・aiCheck・reasons — D93）を出す
  function showChecked(body: Record<string, unknown>, done: string): void {
    status = statusOf(body.status);
    showReasons(reasonsOf(body.reasons));
    result.textContent = done;
    warning.textContent =
      body.aiCheck === "limited" ? messages.obsTemplateAiLimited : body.aiCheck === "failed" ? messages.obsTemplateAiFailed : "";
  }

  async function send(path: ObsTemplatePath, init: { method: "PUT" | "POST"; body?: string }, done: string): Promise<void> {
    busy = true;
    result.textContent = "";
    render();
    let response: Response | null = null;
    try {
      response = await deps.request(path, init);
      if (stopped) return;
      const body = await jsonOf(response);
      if (stopped) return;
      if (response.ok) {
        if (path === OBS_TEMPLATE_PATH) hasOwnTemplate = true;
        showChecked(body, done);
      } else if (response.status === 400 && body.error === "invalid_template") {
        // 保存しなかった。入力欄はそのまま残し、直す場所を示す（D95・R177）
        warning.textContent = invalidTemplateText(body);
      } else {
        warning.textContent = failureText(response);
      }
    } catch {
      if (!stopped) warning.textContent = failureText(null);
    } finally {
      if (!stopped) {
        busy = false;
        render();
      }
    }
  }

  // force は採用の後の読み直し（入力欄を採用したテンプレートで置き換える — D100）
  async function load(force: boolean): Promise<void> {
    try {
      const response = await deps.request(OBS_TEMPLATE_PATH, { method: "GET" });
      if (stopped) return;
      if (!response.ok) throw new Error(`status ${response.status}`);
      const body = await jsonOf(response);
      if (stopped) return;
      if (!edited || force) {
        fillInputs(body);
        edited = false;
      }
      hasOwnTemplate = typeof body.html === "string";
      status = statusOf(body.status);
      showReasons(reasonsOf(body.reasons));
      applyPublishState(body);
      render();
      renderPreview();
    } catch {
      if (!stopped) warning.textContent = messages.obsTemplateLoadFailed;
    }
  }

  // 区画1の要求（公開・取り下げ・採用前に戻す）。応答ごとの扱いは handle が決める
  async function sendPublish(
    path: typeof OBS_TEMPLATE_PUBLISH_PATH | typeof OBS_TEMPLATE_RESTORE_PATH,
    init: { method: "POST" | "DELETE"; body?: string },
    handle: (response: Response, body: Record<string, unknown>) => void,
  ): Promise<void> {
    publishBusy = true;
    publishWarning.textContent = "";
    publishLogin.hidden = true;
    render();
    try {
      const response = await deps.request(path, init);
      if (stopped) return;
      const body = await jsonOf(response);
      if (stopped) return;
      publishResult.textContent = "";
      handle(response, body);
    } catch {
      if (!stopped) {
        publishResult.textContent = "";
        publishWarning.textContent = failureText(null);
      }
    } finally {
      if (!stopped) {
        publishBusy = false;
        render();
      }
    }
  }

  // 公開の応答（D100・D146）: 200 → 公開日時と名前／400 → 名前の文／401 login_required → ログインの案内（ブラウザはログインの入口も）／
  // 404・409 → 公開できない文／429・503 → それぞれの文
  function handlePublished(response: Response, body: Record<string, unknown>): void {
    const done = response.ok ? publishedOf(body) : null;
    if (done !== null) {
      published = done;
      nameInput.value = done.name ?? "";
      publishResult.textContent = p.done(publishedAtText(done.publishedAt));
      return;
    }
    switch (response.status) {
      case 400:
        publishWarning.textContent = p.invalidName;
        return;
      case 401:
        if (body.error !== "login_required") break;
        publishWarning.textContent = p.loginRequired;
        publishLogin.hidden = deps.loginHref === undefined;
        return;
      case 404:
      case 409:
        publishWarning.textContent = p.needsAiCheck;
        return;
      case 429:
        publishWarning.textContent = p.limited;
        return;
      case 503:
        publishWarning.textContent = p.thumbnailFailed;
        return;
    }
    publishWarning.textContent = failureText(response);
  }

  function handleWithdrawn(response: Response): void {
    if (!response.ok) {
      publishWarning.textContent = failureText(response);
      return;
    }
    published = null;
    nameInput.value = "";
    publishResult.textContent = p.unpublished;
  }

  // 採用前に戻すの応答（D100）: 200 → 入力欄と状態を応答で置き換える（控えは消える）／404 → ボタンを消す
  function handleRestored(response: Response, body: Record<string, unknown>): void {
    if (response.status === 404) {
      restorable = false;
      publishWarning.textContent = p.noBackup;
      return;
    }
    if (!response.ok) {
      publishWarning.textContent = failureText(response);
      return;
    }
    fillInputs(body);
    edited = false;
    hasOwnTemplate = typeof body.html === "string";
    status = statusOf(body.status);
    showReasons(reasonsOf(body.reasons));
    warning.textContent = "";
    restorable = false;
    publishResult.textContent = p.restored;
    renderPreview();
  }

  const onInput = () => {
    edited = true;
    schedulePreview();
  };
  const onReset = () => {
    if (busy) return;
    html.value = OBS_TEMPLATE_DEFAULT.html;
    css.value = OBS_TEMPLATE_DEFAULT.css;
    edited = true;
    result.textContent = messages.obsTemplateResetDone;
    renderPreview();
  };
  const onSave = () => {
    const viewToken = deps.viewToken();
    if (busy || viewToken === null) return;
    void send(
      OBS_TEMPLATE_PATH,
      { method: "PUT", body: JSON.stringify({ viewToken, html: html.value, css: css.value }) },
      messages.obsTemplateSaved,
    );
  };
  const onRecheck = () => {
    if (busy || status !== "unchecked") return;
    void send(OBS_TEMPLATE_AI_CHECK_PATH, { method: "POST" }, messages.obsTemplateRechecked);
  };

  const onPublish = () => {
    if (publishBusy || status !== "ai_safe") return;
    // 送る前にサーバと同じ関数で名前を確かめ、誤りなら撮影の待ちに入らない（D99・D100）
    const named = normalizeSharedTemplateName(nameInput.value);
    if (!named.ok) {
      publishResult.textContent = "";
      publishWarning.textContent = p.invalidName;
      return;
    }
    void sendPublish(OBS_TEMPLATE_PUBLISH_PATH, { method: "POST", body: JSON.stringify({ name: named.name }) }, handlePublished);
    // 撮影を待つ間（最大15秒 — D98）の文。sendPublish が同期で前の文を消した後に出す
    publishResult.textContent = p.publishing;
  };
  const onUnpublish = () => {
    if (publishBusy || published === null) return;
    publishResult.textContent = "";
    void sendPublish(OBS_TEMPLATE_PUBLISH_PATH, { method: "DELETE" }, (response) => handleWithdrawn(response));
  };
  const onRestore = () => {
    if (publishBusy || !restorable) return;
    publishResult.textContent = "";
    void sendPublish(OBS_TEMPLATE_RESTORE_PATH, { method: "POST" }, handleRestored);
  };

  html.addEventListener("input", onInput);
  css.addEventListener("input", onInput);
  save.addEventListener("click", onSave);
  reset.addEventListener("click", onReset);
  recheck.addEventListener("click", onRecheck);
  publish.addEventListener("click", onPublish);
  unpublish.addEventListener("click", onUnpublish);
  restore.addEventListener("click", onRestore);

  const gallery = startObsTemplateGallery(galleryBox, {
    request: deps.request,
    viewToken: deps.viewToken,
    thumbnailSrc: deps.thumbnailSrc,
    hasOwnTemplate: () => hasOwnTemplate,
    // 採用の 200 の後に GET /api/obs/template を読み直し、入力欄と状態（採用前に戻すを含む）を更新する
    adopted: () => {
      if (!stopped) void load(true);
    },
  });

  render();
  renderPreview();
  void load(false);

  return {
    viewTokenChanged: () => {
      if (stopped) return;
      render();
      gallery.viewTokenChanged();
      const viewToken = deps.viewToken();
      if (viewToken === null) return;
      // 行が無ければサーバは何もしない（D92）。失敗したら知らせ、次の保存で結び付け直す
      // 送り口が同期で投げても、呼んだ置き場（useViewToken）へ例外を返さない
      Promise.resolve()
        .then(() => deps.request(OBS_TEMPLATE_VIEW_TOKEN_PATH, { method: "PUT", body: JSON.stringify({ viewToken }) }))
        .then((response) => {
          if (!response.ok) throw new Error(`status ${response.status}`);
        })
        .catch(() => {
          if (!stopped) warning.textContent = messages.obsTemplateBindFailed;
        });
    },
    stop: () => {
      stopped = true;
      clearTimeout(previewTimer);
      previewTimer = undefined;
      html.removeEventListener("input", onInput);
      css.removeEventListener("input", onInput);
      save.removeEventListener("click", onSave);
      reset.removeEventListener("click", onReset);
      recheck.removeEventListener("click", onRecheck);
      publish.removeEventListener("click", onPublish);
      unpublish.removeEventListener("click", onUnpublish);
      restore.removeEventListener("click", onRestore);
      gallery.stop();
    },
  };
}
