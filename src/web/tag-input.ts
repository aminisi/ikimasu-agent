import { messages } from "./messages.ja.js";

// 候補つきのタグ入力の部品（D23）。入力が300ミリ秒止まったら GET /api/tags?prefix= で候補を取り、「タグ（回数）」の形で出す。
// 候補を押すか Enter でタグを足し、最大10件まで持つ。自分の募集欄（D21）へ組み込むのは T34。
// 描画は DOM API で行い（D1）、タグの文字列は textContent で入れて innerHTML を使わない

export const TAGS_PATH = "/api/tags";

// 候補を取り直すまでの入力待ち（D23。D5 の検索欄と同じ）
export const TAG_SUGGEST_DEBOUNCE_MS = 300;

// タグの文字数の上限と、1件の募集が持てるタグの件数の上限（D3）
export const TAG_MAX_LENGTH = 20;
export const MAX_TAGS = 10;

// 取得口の応答の1件（D23）
export type TagCount = {
  tag: string;
  count: number;
};

type TagsResponse = {
  items: TagCount[];
};

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export type TagInputDeps = {
  fetch: Fetch;
};

export type TagInput = {
  element: HTMLElement;
  // いま持っているタグ（足した順）
  tags: () => string[];
  // 持っているタグを置き換える（修正の画面で前の値を入れるためのもの）
  setTags: (tags: string[]) => void;
  // 入力待ちのタイマーを解除し、以後の候補の応答を捨てる（テストの後始末と画面を閉じるとき用）
  stop: () => void;
};

// サーバと同じ規則（NFKC と前後の空白の除去）で揃える。同じタグを二重に足さないために使う
export function normalizeTag(value: string): string {
  return value.normalize("NFKC").trim();
}

export function buildTagsUrl(prefix?: string): string {
  if (prefix === undefined || prefix === "") return TAGS_PATH;
  return `${TAGS_PATH}?${new URLSearchParams({ prefix }).toString()}`;
}

export function formatTagCount(item: TagCount): string {
  return messages.tagWithCount(item.tag, item.count);
}

// 候補を取る。prefix が無ければ利用回数の上位20件。失敗は例外のまま呼び手へ返す
export async function fetchTagCounts(fetch: Fetch, prefix?: string): Promise<TagCount[]> {
  const response = await fetch(buildTagsUrl(prefix), { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`status ${response.status}`);
  return ((await response.json()) as TagsResponse).items;
}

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

export function createTagInput(doc: Document, deps: TagInputDeps, initialTags: string[] = []): TagInput {
  let current: string[] = [];

  const element = el(doc, "div", "tag-input");

  const list = el(doc, "ul", "tag-list");

  const field = el(doc, "input", "tag-input-field");
  field.type = "text";
  field.maxLength = TAG_MAX_LENGTH;
  field.placeholder = messages.tagInputPlaceholder;
  field.setAttribute("aria-label", messages.tagInput);
  field.autocomplete = "off";

  const candidates = el(doc, "ul", "tag-candidates");
  candidates.setAttribute("aria-label", messages.tagCandidates);
  candidates.hidden = true;

  element.append(list, field, candidates);

  let debounce: ReturnType<typeof setTimeout> | undefined;
  let latest = 0;
  let stopped = false;

  function clearCandidates(): void {
    // 取得中の応答が後から届いても使わない
    latest += 1;
    candidates.replaceChildren();
    candidates.hidden = true;
  }

  function renderTags(): void {
    const items = current.map((tag) => {
      const item = el(doc, "li", "tag-chip");
      item.append(el(doc, "span", "tag", tag));
      const remove = el(doc, "button", "tag-remove", messages.tagRemoveMark);
      remove.type = "button";
      remove.setAttribute("aria-label", messages.tagRemove(tag));
      remove.addEventListener("click", () => {
        current = current.filter((t) => t !== tag);
        renderTags();
        field.focus();
      });
      item.append(remove);
      return item;
    });
    list.replaceChildren(...items);
    field.disabled = current.length >= MAX_TAGS;
  }

  // 空・上限の文字数を超える・既にある・件数の上限に達しているときは足さない
  function addTag(value: string): void {
    const tag = normalizeTag(value);
    if (tag === "" || Array.from(tag).length > TAG_MAX_LENGTH) return;
    if (current.includes(tag) || current.length >= MAX_TAGS) return;
    current = [...current, tag];
    field.value = "";
    clearTimeout(debounce);
    debounce = undefined;
    clearCandidates();
    renderTags();
  }

  function renderCandidates(items: TagCount[]): void {
    const buttons = items
      .filter((item) => !current.includes(item.tag))
      .map((item) => {
        const li = el(doc, "li");
        const button = el(doc, "button", "tag-candidate", formatTagCount(item));
        button.type = "button";
        button.dataset.tag = item.tag;
        button.addEventListener("click", () => {
          addTag(item.tag);
          field.focus();
        });
        li.append(button);
        return li;
      });
    candidates.replaceChildren(...buttons);
    candidates.hidden = buttons.length === 0;
  }

  async function suggest(prefix: string): Promise<void> {
    debounce = undefined;
    const seq = ++latest;
    let items: TagCount[];
    try {
      items = await fetchTagCounts(deps.fetch, prefix);
    } catch {
      // 候補が出せないだけで、入力はそのまま続けられる
      if (seq === latest && !stopped) clearCandidates();
      return;
    }
    // 後から始めた取得があるか、その間に入力が変わって候補を消していれば使わない
    if (seq !== latest || stopped) return;
    renderCandidates(items);
  }

  field.addEventListener("input", () => {
    clearTimeout(debounce);
    debounce = undefined;
    const prefix = normalizeTag(field.value);
    if (prefix === "") {
      clearCandidates();
      return;
    }
    debounce = setTimeout(() => void suggest(prefix), TAG_SUGGEST_DEBOUNCE_MS);
  });

  field.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    // 自分の募集欄の form を送らせない
    event.preventDefault();
    addTag(field.value);
  });

  const setTags = (tags: string[]): void => {
    current = [];
    for (const tag of tags) {
      const normalized = normalizeTag(tag);
      if (normalized !== "" && !current.includes(normalized) && current.length < MAX_TAGS) {
        current.push(normalized);
      }
    }
    renderTags();
  };
  setTags(initialTags);

  return {
    element,
    tags: () => [...current],
    setTags,
    stop: () => {
      stopped = true;
      clearTimeout(debounce);
      debounce = undefined;
    },
  };
}
