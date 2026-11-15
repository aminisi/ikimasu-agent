import { STREAMER_TOKEN_HEADER } from "./recruitment-client.js";

// OBS 表示のテンプレート（D92）とその共有（D99）の経路を、窓の手元の入口からサーバへ端末の鍵つきで中継する
// （D95・D100 のローカル実行プログラムの側）。窓はサーバへ直接送らず、端末の鍵は agent.json にだけ置いて窓へ渡さない（D9・D44）。
// 形は ObsClient（D25）にそろえる

// 公開テンプレートの識別子の形（D99 の SHARED_TEMPLATE_ID_PATTERN と同じ。16 バイトの乱数の base64url）
export const SHARED_TEMPLATE_ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;

// 1回の中継の待ち時間の上限（D95。公開はサーバで撮影を最大15秒待つ — D98 — ので、その中に収まる）
export const OBS_TEMPLATE_RELAY_TIMEOUT_MS = 30_000;

// サムネイルの PNG の大きさの上限（D100）。これを超える応答は返さない
export const THUMBNAIL_MAX_BYTES = 1_048_576;

// 中継の結果。状態と JSON の本文（文字列のまま）。204 などの本文なしは body が null
export interface RelayResponse {
  status: number;
  body: string | null;
}

export interface ObsTemplateClientOptions {
  serverUrl: string;
  deviceKey: string;
  // agent.json の今の表示用の文字列（採用の本文の viewToken をこれに置き換える — D100）
  viewToken: () => string;
  // 配信者の印（D123）。送るたびに読み、空でなければ公開の中継にヘッダ X-Ikimasu-Streamer で添える（D146）
  streamerToken?: () => string;
  fetch?: typeof fetch;
  // テストで短くする
  timeoutMs?: number;
}

type RelayMethod = "GET" | "PUT" | "POST" | "DELETE";

// 中継できなかったときの応答（D95）
const SERVER_URL_NOT_SET: RelayResponse = { status: 503, body: JSON.stringify({ error: "server_url_not_set" }) };
const TIMEOUT: RelayResponse = { status: 504, body: JSON.stringify({ error: "timeout" }) };
const NETWORK: RelayResponse = { status: 502, body: JSON.stringify({ error: "network" }) };

export class ObsTemplateClient {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(private readonly options: ObsTemplateClientOptions) {
    this.fetchImpl = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? OBS_TEMPLATE_RELAY_TIMEOUT_MS;
  }

  get configured(): boolean {
    return this.options.serverUrl !== "";
  }

  // 今のテンプレート GET /api/obs/template（D95）
  template(): Promise<RelayResponse> {
    return this.relay("GET", "/api/obs/template");
  }

  // 保存 PUT /api/obs/template（D95）。本文の viewToken は agent.json の今の値に置き換えて送る。
  // 本文がオブジェクトの JSON でなければ null（呼び出し側が 400 にする）
  saveTemplate(body: string): Promise<RelayResponse> | null {
    const replaced = this.withViewToken(body);
    return replaced === null ? null : this.relay("PUT", "/api/obs/template", replaced);
  }

  // AI で再検査 POST /api/obs/template/ai-check（D95）。本文は送らない（サーバは本文を読まない）
  aiCheck(): Promise<RelayResponse> {
    return this.relay("POST", "/api/obs/template/ai-check");
  }

  // 結び付け直し PUT /api/obs/template/view-token（D95）。URL の作り直しの後にプログラムの側が、新しい文字列を渡して送る（窓からは受けない）
  bindViewToken(viewToken: string): Promise<RelayResponse> {
    return this.relay("PUT", "/api/obs/template/view-token", JSON.stringify({ viewToken }));
  }

  // 一覧 GET /api/obs/shared。before は形を問わずそのまま渡す（形の検査はサーバの D99 が正）
  list(before: string | null): Promise<RelayResponse> {
    return this.relay("GET", before === null ? "/api/obs/shared" : `/api/obs/shared?${new URLSearchParams({ before }).toString()}`);
  }

  // 中身 GET /api/obs/shared/:id。id の形は呼び出し側（http.ts）で確かめ済み
  content(id: string): Promise<RelayResponse> {
    return this.relay("GET", `/api/obs/shared/${id}`);
  }

  // 公開 POST /api/obs/template/publish。本文（{ name }）は変えずに送る（名前の検査はサーバの D99 が正）。
  // 配信者の印があればヘッダ X-Ikimasu-Streamer を添え、無ければ添えずに送ってサーバの 401 login_required をそのまま返す（D146）
  publish(body: string): Promise<RelayResponse> {
    const streamerToken = this.options.streamerToken?.() ?? "";
    return this.relay("POST", "/api/obs/template/publish", body, streamerToken === "" ? {} : { [STREAMER_TOKEN_HEADER]: streamerToken });
  }

  // 取り下げ DELETE /api/obs/template/publish
  unpublish(): Promise<RelayResponse> {
    return this.relay("DELETE", "/api/obs/template/publish");
  }

  // 採用前に戻す POST /api/obs/template/restore
  restore(): Promise<RelayResponse> {
    return this.relay("POST", "/api/obs/template/restore");
  }

  // 採用 POST /api/obs/shared/:id/adopt。本文の viewToken は agent.json の今の値に置き換えて送る（D100。D95 の PUT と同じ）。
  // 本文がオブジェクトの JSON でなければ null（呼び出し側が 400 にする）
  adopt(id: string, body: string): Promise<RelayResponse> | null {
    const replaced = this.withViewToken(body);
    return replaced === null ? null : this.relay("POST", `/api/obs/shared/${id}/adopt`, replaced);
  }

  // 本文の viewToken を agent.json の今の値に置き換えた JSON。他のキーは残す（不要なキーはサーバが 400 にする）。
  // オブジェクトの JSON でなければ null
  private withViewToken(body: string): string | null {
    let value: unknown;
    try {
      value = JSON.parse(body);
    } catch {
      return null;
    }
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    return JSON.stringify({ ...value, viewToken: this.options.viewToken() });
  }

  // サムネイル GET /api/obs/shared/:id/thumbnail（D100）。サーバの応答が 200・image/png・THUMBNAIL_MAX_BYTES 以下のときだけ
  // 本文のバイト列をそのまま返し、それ以外（届かない・時間切れを含む）は null（呼び出し側が 404 にする）。
  // サーバのサムネイルは鍵なしで読めるが、他の中継とそろえて端末の鍵を付ける
  async thumbnail(id: string): Promise<Buffer | null> {
    if (!this.configured) return null;
    try {
      const res = await this.send("GET", `/api/obs/shared/${id}/thumbnail`);
      const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      const length = Number(res.headers.get("content-length") ?? "0");
      if (res.status !== 200 || type !== "image/png" || length > THUMBNAIL_MAX_BYTES || res.body === null) {
        await res.body?.cancel().catch(() => undefined);
        return null;
      }
      // Content-Length が無い・偽る応答でも上限を超えて読まない
      const chunks: Uint8Array[] = [];
      let total = 0;
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > THUMBNAIL_MAX_BYTES) {
          await reader.cancel().catch(() => undefined);
          return null;
        }
        chunks.push(value);
      }
      return Buffer.concat(chunks);
    } catch {
      return null;
    }
  }

  // 失敗しても例外にせず、窓へ返す状態と本文にする（D95）
  private async relay(method: RelayMethod, path: string, body?: string, extraHeaders: Record<string, string> = {}): Promise<RelayResponse> {
    if (!this.configured) return SERVER_URL_NOT_SET;
    try {
      const res = await this.send(method, path, body, extraHeaders);
      const text = await res.text();
      return { status: res.status, body: text === "" ? null : text };
    } catch (err) {
      return (err as Error).name === "TimeoutError" ? TIMEOUT : NETWORK;
    }
  }

  private send(method: RelayMethod, path: string, body?: string, extraHeaders: Record<string, string> = {}): Promise<Response> {
    // 本文の無い要求に JSON の Content-Type を付けない（Fastify が空の JSON を 400 にする — T151）
    const headers: Record<string, string> = { ...extraHeaders, Authorization: `Bearer ${this.options.deviceKey}` };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    return this.fetchImpl(new URL(path, this.options.serverUrl).toString(), {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(this.timeoutMs),
      redirect: "error",
    });
  }
}
