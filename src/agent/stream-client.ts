import { INVALID_STREAMER_TOKEN, SEND_TIMEOUT_MS, STREAMER_TOKEN_HEADER } from "./recruitment-client.js";

// 配信者用の動き（D135）の問い合わせ。ライブか（GET /api/eelog/live — D130）と「一覧に表示しない」の印
// （GET・PUT /api/eelog/visibility — D131）を、配信者の印（D123）をヘッダ X-Ikimasu-Streamer に添えて送る。
// 送り直しはしない。ライブは呼び出し側が 60 秒ごとに問い合わせ直し、非表示は押し直してもらう

export const LIVE_PATH = "/api/eelog/live";
export const VISIBILITY_PATH = "/api/eelog/visibility";

// ライブの問い合わせの間隔（D134 の LIVE_POLL_INTERVAL_MS と同じ値）
export const LIVE_POLL_INTERVAL_MS = 60_000;

// 応答の本文として読む上限。どちらの口の本文も数十バイト
const BODY_LIMIT_BYTES = 1024;

// 印を受け付けなかった（401 invalid_streamer_token）なら "invalid_token"。届かない・それ以外の状態・本文の形の違いは "failed"
export type StreamResult<T> = T | "invalid_token" | "failed";

export interface StreamClientOptions {
  serverUrl: string;
  fetch?: typeof fetch;
}

export class StreamClient {
  private readonly base: string | null;
  private readonly fetchImpl: typeof fetch;

  constructor(options: StreamClientOptions) {
    this.base = options.serverUrl === "" ? null : options.serverUrl;
    this.fetchImpl = options.fetch ?? fetch;
  }

  get configured(): boolean {
    return this.base !== null;
  }

  fetchLive(token: string): Promise<StreamResult<{ live: boolean }>> {
    return this.request(LIVE_PATH, token, { method: "GET" }, "live");
  }

  fetchVisibility(token: string): Promise<StreamResult<{ hidden: boolean }>> {
    return this.request(VISIBILITY_PATH, token, { method: "GET" }, "hidden");
  }

  putVisibility(token: string, hidden: boolean): Promise<StreamResult<{ hidden: boolean }>> {
    return this.request(
      VISIBILITY_PATH,
      token,
      { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hidden }) },
      "hidden",
    );
  }

  // 印が空・サーバの URL が無ければ送らずに "failed"（印の無い要求はサーバが配信者を決められない）
  private async request<K extends "live" | "hidden">(
    pathName: string,
    token: string,
    init: { method: string; headers?: Record<string, string>; body?: string },
    key: K,
  ): Promise<StreamResult<Record<K, boolean>>> {
    if (this.base === null || token === "") return "failed";
    try {
      const res = await this.fetchImpl(new URL(pathName, this.base).toString(), {
        method: init.method,
        headers: { ...init.headers, [STREAMER_TOKEN_HEADER]: token },
        body: init.body,
        redirect: "error",
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      const body = await jsonOf(res);
      if (res.status === 401 && errorOf(body) === INVALID_STREAMER_TOKEN) return "invalid_token";
      if (res.status !== 200 || typeof body !== "object" || body === null) return "failed";
      const value = (body as Record<string, unknown>)[key];
      return typeof value === "boolean" ? ({ [key]: value } as Record<K, boolean>) : "failed";
    } catch {
      return "failed";
    }
  }
}

// 本文を JSON として読む。読めない・上限を超えるなら null（本文は読み切る）
async function jsonOf(res: Response): Promise<unknown> {
  try {
    const text = await res.text();
    if (text.length > BODY_LIMIT_BYTES) return null;
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function errorOf(body: unknown): string | null {
  return typeof body === "object" && body !== null && typeof (body as { error?: unknown }).error === "string"
    ? (body as { error: string }).error
    : null;
}
