import type { ObsFeedBody } from "../eelog/obs-feed.js";

// OBS 表示用の情報を、募集の書き込み口とは別の送り口 PUT /api/obs/feed（D24）へ端末の鍵つきで送る（D25 / R56）。
// 送り直しはしない。共有の送信器（ObsFeedSender）が次の変化か60秒後に送り直す

export const OBS_FEED_PATH = "/api/obs/feed";

// 1回の送信の待ち時間の上限（募集の書き込みの SEND_TIMEOUT_MS と同じ。再送の間隔60秒より十分短くする）
export const OBS_SEND_TIMEOUT_MS = 10_000;

export interface ObsSendResult {
  ok: boolean;
  // HTTP の状態コード。届かなかったときは null
  status: number | null;
  // 失敗の理由（画面に出す短い文字列）。成功なら null
  error: string | null;
  at: number;
}

export interface ObsClientOptions {
  serverUrl: string;
  deviceKey: string;
  fetch?: typeof fetch;
  now?: () => number;
}

export class ObsClient {
  private readonly endpoint: string | null;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;

  constructor(private readonly options: ObsClientOptions) {
    this.endpoint = options.serverUrl === "" ? null : new URL(OBS_FEED_PATH, options.serverUrl).toString();
    this.fetchImpl = options.fetch ?? fetch;
    this.now = options.now ?? Date.now;
  }

  get configured(): boolean {
    return this.endpoint !== null;
  }

  // OBS 表示 URL（D25）。サーバの URL が無ければ null
  viewUrl(viewToken: string): string | null {
    return this.options.serverUrl === "" ? null : new URL(`/obs/${viewToken}`, this.options.serverUrl).toString();
  }

  // 失敗しても例外にせず、結果を返す
  async send(body: ObsFeedBody): Promise<ObsSendResult> {
    const at = this.now();
    if (this.endpoint === null) return { ok: false, status: null, error: "server_url_not_set", at };
    try {
      const res = await this.fetchImpl(this.endpoint, {
        method: "PUT",
        headers: { Authorization: `Bearer ${this.options.deviceKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(OBS_SEND_TIMEOUT_MS),
        redirect: "error",
      });
      // 応答の本文は使わない。接続を早く手放すため読み捨てる
      await res.arrayBuffer().catch(() => undefined);
      if (res.ok) return { ok: true, status: res.status, error: null, at };
      return { ok: false, status: res.status, error: `http_${res.status}`, at };
    } catch (err) {
      const name = (err as Error).name;
      return { ok: false, status: null, error: name === "TimeoutError" ? "timeout" : "network", at };
    }
  }
}
