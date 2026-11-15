import type { LifecycleAction } from "../eelog/lifecycle.js";
import type { MissionSummary } from "../shared/missions.js";

// 状態機械（D11）の返す要求を、書き込み口 PUT・DELETE /api/eelog/recruitment（D10）へ端末の鍵つきで送る。
// 送信に失敗しても送り直しはしない。listed の間は状態機械が60秒ごとに再書き込みを返すので、次の再書き込みが送り直しになる（D11）

export const EELOG_RECRUITMENT_PATH = "/api/eelog/recruitment";

// 配信者の印を添えるヘッダ（D123。書き込み口の STREAMER_TOKEN_HEADER と同じ名前）
export const STREAMER_TOKEN_HEADER = "X-Ikimasu-Streamer";

// 書き込み口が印を受け付けないときの誤りの名前（D120・D123）
export const INVALID_STREAMER_TOKEN = "invalid_streamer_token";

// 401 の本文として読む上限。書き込み口の誤りの本文は数十バイト
const ERROR_BODY_LIMIT_BYTES = 1024;

// 1回の送信の待ち時間の上限（AI が決めた仮置き。再書き込みの間隔60秒より十分短くする）
export const SEND_TIMEOUT_MS = 10_000;

export interface SendResult {
  action: LifecycleAction["type"];
  ok: boolean;
  // HTTP の状態コード。届かなかったときは null
  status: number | null;
  // 失敗の理由（画面に出す短い文字列）。成功なら null
  error: string | null;
  at: number;
}

export interface RecruitmentClientOptions {
  serverUrl: string;
  deviceKey: string;
  // 自分の配信URL（D26）。送るたびに読む。空なら null を送る
  streamUrl?: () => string;
  // 募集に添えるひとことコメントとタグ（D31）。送るたびに読む。コメントが空なら null を送る
  comment?: () => string;
  tags?: () => string[];
  // 課題の残りの要約（D83 / R166）。送るたびに読み、区切りのリセットを反映した値を返す。記録が無ければ null を送る
  missions?: () => MissionSummary | null;
  // 配信者の印（D123）。送るたびに読み、空でなければ PUT にヘッダ X-Ikimasu-Streamer で添える
  streamerToken?: () => string;
  // 書き込み口が 401 invalid_streamer_token を返したときに、添えた印を渡して呼ぶ（印を消し、操作画面で知らせる側）。
  // 呼んだ後、同じ本文をヘッダ無しで1回だけ送り直す
  onStreamerTokenRejected?: (token: string) => void;
  fetch?: typeof fetch;
  now?: () => number;
  onResult?: (result: SendResult) => void;
}

export class RecruitmentClient {
  private readonly endpoint: string | null;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  // 要求を送った順に届けるための鎖。put の後の delete が先に届いて募集が残ることを防ぐ
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly options: RecruitmentClientOptions) {
    this.endpoint = options.serverUrl === "" ? null : new URL(EELOG_RECRUITMENT_PATH, options.serverUrl).toString();
    this.fetchImpl = options.fetch ?? fetch;
    this.now = options.now ?? Date.now;
  }

  get configured(): boolean {
    return this.endpoint !== null;
  }

  // 要求を順番待ちに入れる。戻り値は今回の要求を送り終えたときに解決する（reject しない）
  send(actions: LifecycleAction[]): Promise<void> {
    for (const action of actions) {
      // 1段の例外（onResult の先や本文の組み立て）で鎖が止まり、後の要求が送られなくなるのを防ぐ。
      // 受け止めた例外は捨てる。送り直しはしない（D11）。ObsFeedSender の鎖と同じ形
      this.queue = this.queue.then(() => this.sendOne(action)).catch(() => undefined);
    }
    return this.queue;
  }

  private async sendOne(action: LifecycleAction): Promise<void> {
    const result = await this.request(action);
    this.options.onResult?.(result);
  }

  private async request(action: LifecycleAction): Promise<SendResult> {
    const at = this.now();
    if (this.endpoint === null) {
      return { action: action.type, ok: false, status: null, error: "server_url_not_set", at };
    }
    const headers: Record<string, string> = { Authorization: `Bearer ${this.options.deviceKey}` };
    const init: RequestInit = {
      method: action.type === "put" ? "PUT" : "DELETE",
      headers,
      redirect: "error",
    };
    // 配信URLを決める印は PUT にだけ添える（DELETE の口は印を読まない — D120）
    const streamerToken = action.type === "put" ? (this.options.streamerToken?.() ?? "") : "";
    if (streamerToken !== "") headers[STREAMER_TOKEN_HEADER] = streamerToken;
    if (action.type === "put") {
      headers["Content-Type"] = "application/json";
      // 6項目と配信URL（D26）・ひとことコメント・タグ（D31）・課題の残りの要約（D83）の10項目だけを送る（R68）。分隊名簿は含めない。
      // 配信者用の動き（D133・D135）では締め切りの closed を足す（classic の本文には入らない）
      const b = action.body;
      const streamUrl = this.options.streamUrl?.().trim() ?? "";
      const comment = this.options.comment?.().trim() ?? "";
      init.body = JSON.stringify({
        playerId: b.playerId,
        status: b.status,
        missionName: b.missionName,
        nodeName: b.nodeName,
        currentPlayers: b.currentPlayers,
        maxPlayers: b.maxPlayers,
        streamUrl: streamUrl === "" ? null : streamUrl,
        comment: comment === "" ? null : comment,
        tags: [...(this.options.tags?.() ?? [])],
        missions: this.options.missions?.() ?? null,
        ...(b.closed === undefined ? {} : { closed: b.closed }),
      });
    }
    try {
      let res = await this.fetchImpl(this.endpoint, { ...init, signal: AbortSignal.timeout(SEND_TIMEOUT_MS) });
      if (streamerToken !== "" && res.status === 401 && (await errorOf(res)) === INVALID_STREAMER_TOKEN) {
        // 印が期限切れ・ログアウト済み（D123）。印を消してもらい、同じ本文をヘッダ無しで1回だけ送り直す
        this.options.onStreamerTokenRejected?.(streamerToken);
        const withoutToken = { ...headers };
        delete withoutToken[STREAMER_TOKEN_HEADER];
        res = await this.fetchImpl(this.endpoint, { ...init, headers: withoutToken, signal: AbortSignal.timeout(SEND_TIMEOUT_MS) });
      }
      // 応答の本文は使わない。接続を早く手放すため読み捨てる
      await res.arrayBuffer().catch(() => undefined);
      if (res.ok) return { action: action.type, ok: true, status: res.status, error: null, at };
      return { action: action.type, ok: false, status: res.status, error: `http_${res.status}`, at };
    } catch (err) {
      const name = (err as Error).name;
      return { action: action.type, ok: false, status: null, error: name === "TimeoutError" ? "timeout" : "network", at };
    }
  }
}

// 誤りの応答の本文の error を読む。読めない・上限を超える・形が違えば null（本文は読み切る）
async function errorOf(res: Response): Promise<string | null> {
  try {
    const text = await res.text();
    if (text.length > ERROR_BODY_LIMIT_BYTES) return null;
    const body = JSON.parse(text) as unknown;
    return typeof body === "object" && body !== null && typeof (body as { error?: unknown }).error === "string"
      ? (body as { error: string }).error
      : null;
  } catch {
    return null;
  }
}
