// タグの候補をサーバの取得口 GET /api/tags（D23）から取り、操作画面のタグ欄へ中継する（D31 / R53）。
// 読み取りだけなので端末の鍵（D10）は付けず、サーバへ渡すのは入力中の prefix だけにする（R68 の項目を増やさない）

export const TAGS_PATH = "/api/tags";

// 1回の取得の待ち時間の上限（D31。入力中の候補なので、書き込みの SEND_TIMEOUT_MS より短くする。AI が決めた仮置き）
export const TAG_RELAY_TIMEOUT_MS = 3_000;

// 候補の件数の上限（D23 の取得口が prefix つきで返す件数と同じ）
export const MAX_TAG_CANDIDATES = 10;

// 候補の1件（サーバの GET /api/tags の応答と同じ形）
export interface TagCandidate {
  tag: string;
  count: number;
}

export interface TagClientOptions {
  serverUrl: string;
  fetch?: typeof fetch;
  // テストで短くする
  timeoutMs?: number;
}

function isTagCandidate(value: unknown): value is TagCandidate {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.tag === "string" && typeof v.count === "number" && Number.isInteger(v.count);
}

export class TagClient {
  private readonly endpoint: string | null;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: TagClientOptions) {
    this.endpoint = options.serverUrl === "" ? null : new URL(TAGS_PATH, options.serverUrl).toString();
    this.fetchImpl = options.fetch ?? fetch;
  }

  // 候補を取る。サーバの URL が無い・届かない・時間切れ・200 以外・形が違うときは空にする（D31。候補が出ないだけで入力は続けられる）。
  // 順番はサーバの応答のまま。各要素は tag と count だけにする
  async candidates(prefix: string): Promise<TagCandidate[]> {
    if (this.endpoint === null) return [];
    const url = new URL(this.endpoint);
    url.searchParams.set("prefix", prefix);
    try {
      const res = await this.fetchImpl(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(this.options.timeoutMs ?? TAG_RELAY_TIMEOUT_MS),
        redirect: "error",
      });
      if (res.status !== 200) {
        await res.arrayBuffer().catch(() => undefined);
        return [];
      }
      const body = (await res.json()) as unknown;
      if (typeof body !== "object" || body === null || !Array.isArray((body as { items?: unknown }).items)) return [];
      return ((body as { items: unknown[] }).items)
        .filter(isTagCandidate)
        .slice(0, MAX_TAG_CANDIDATES)
        .map((item) => ({ tag: item.tag, count: item.count }));
    } catch {
      return [];
    }
  }
}
