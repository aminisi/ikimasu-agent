import { spawn, type ChildProcess } from "node:child_process";
import { isStreamerName, isStreamerToken } from "./config.js";
import { STREAMER_TOKEN_HEADER } from "./recruitment-client.js";

// 操作画面の「配信者としてログインする」「ログアウト」（D123）。
// start → 既定のブラウザで verifyUrl を開く → interval ごとに token → 200 なら印を agent.json に保存する。
// 承認のページは既定のブラウザで開く（Edge のアプリモードの窓には既定のブラウザのログインが届かない — CTX - ローカル実行プログラムへのログインの受け渡し）。
// 受け取りの鍵・合言葉・印はログに出さない

export const AGENT_START_PATH = "/api/auth/agent/start";
export const AGENT_TOKEN_PATH = "/api/auth/agent/token";
export const AGENT_LOGOUT_PATH = "/api/auth/agent/logout";

// 承認のページの経路（verifyUrl はこの経路で、サーバと同じオリジンのものだけを開く）
const VERIFY_PATH = "/auth/agent";

// 合言葉の形（D123: 母音を除いた20文字の4文字-4文字）
const USER_CODE_PATTERN = /^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/;

// 受け取りの鍵の形（32 バイトの乱数の base64url）
const DEVICE_CODE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

// 1回の要求の待ち時間の上限（recruitment-client.ts の SEND_TIMEOUT_MS と同じ考え方の仮置き）
export const LOGIN_REQUEST_TIMEOUT_MS = 10_000;

// slow_down を受けたら以後の間隔を5秒のばす（RFC 8628 §3.5 の MUST。CTX の所見）
export const SLOW_DOWN_STEP_SECONDS = 5;

// サーバが interval・expiresIn を返さないときの既定（D123 の Contract の値）
const DEFAULT_INTERVAL_SECONDS = 5;
const DEFAULT_EXPIRES_IN_SECONDS = 600;

export type StreamerCredentials = { token: string; login: string; displayName: string };

// 操作画面の知らせ。expired は書き込み口が印を受け付けなくなった（期限切れ — D123 の Conditions）、
// timeout は承認されないまま合言葉の期限を過ぎた、failed はサーバへ届かない・想定外の応答
export type StreamerNotice = "expired" | "timeout" | "failed";

// ログインの途中の状態。pending は承認待ちで、操作画面に合言葉（開いたページに打ち込んでもらう — D126）と開いたページの URL を出す
export type StreamerFlow = {
  pending: { userCode: string; verifyUrl: string } | null;
  notice: StreamerNotice | null;
};

// 印の保存先と、途中の状態の受け手（AgentCore）
export interface StreamerLoginHost {
  streamerToken(): string;
  saveStreamerLogin(credentials: StreamerCredentials | null): Promise<void>;
  setStreamerFlow(flow: StreamerFlow): void;
}

export type BeginResult = "started" | "already_pending" | "server_url_not_set" | "failed";

export interface StreamerLoginOptions {
  serverUrl: string;
  host: StreamerLoginHost;
  fetch?: typeof fetch;
  // 既定は openDefaultBrowser
  openBrowser?: (url: string) => void;
  // 試験で時間を進めるためのもの
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  log?: (message: string) => void;
}

type SpawnLike = (command: string, args: string[], options: { detached: boolean; stdio: "ignore" }) => ChildProcess;

// 既定のブラウザで開く。Windows は rundll32.exe url.dll,FileProtocolHandler（クエリ付きの URL が届く — CTX - Microsoft Edge アプリモード #14・#15）、
// それ以外は open / xdg-open。起こしたまま待たない。失敗しても何もしない（操作画面に URL を出している）
export function openDefaultBrowser(url: string, options: { platform?: NodeJS.Platform; spawn?: SpawnLike } = {}): void {
  const platform = options.platform ?? process.platform;
  const spawnFn = options.spawn ?? (spawn as SpawnLike);
  const [command, args] =
    platform === "win32" ? ["rundll32.exe", ["url.dll,FileProtocolHandler", url]] : [platform === "darwin" ? "open" : "xdg-open", [url]];
  try {
    const child = spawnFn(command, args as string[], { detached: true, stdio: "ignore" });
    child.once("error", () => undefined);
    child.unref();
  } catch {
    // 開けなくても、操作画面の URL から開ける
  }
}

// verifyUrl がサーバと同じオリジンの承認のページ（クエリと断片の無い /auth/agent）か。
// 既定のブラウザへ渡す URL をサーバの応答のまま信じない（file: やプログラムのパスを開かせない）。
// 合言葉は URL に入れず、配信者が開いたページに打ち込む（D126）
export function isVerifyUrl(value: unknown, serverUrl: string): value is string {
  if (typeof value !== "string") return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.origin === new URL(serverUrl).origin &&
    url.pathname === VERIFY_PATH &&
    url.username === "" &&
    url.password === "" &&
    url.search === "" &&
    url.hash === ""
  );
}

async function readJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const body = (await res.json()) as unknown;
    return typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function positiveSeconds(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : fallback;
}

export class StreamerLoginController {
  private readonly fetchImpl: typeof fetch;
  private readonly openBrowser: (url: string) => void;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  // 直近の承認待ちの問い合わせ（試験と終了時に待つ）
  private polling: Promise<void> = Promise.resolve();
  // ログインの回の番号。ログアウトで進め、古い回の問い合わせを止める
  private generation = 0;
  // 発行から受け取りまでの途中にある回の番号。無ければ null（二重に始めない）
  private active: number | null = null;

  constructor(private readonly options: StreamerLoginOptions) {
    this.fetchImpl = options.fetch ?? fetch;
    this.openBrowser = options.openBrowser ?? ((url) => openDefaultBrowser(url));
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms).unref()));
    this.now = options.now ?? Date.now;
  }

  get configured(): boolean {
    return this.options.serverUrl !== "";
  }

  // 承認待ちの問い合わせが終わるまで待つ（試験と終了時に使う）
  idle(): Promise<void> {
    return this.polling;
  }

  // 「配信者としてログインする」。合言葉を受け取ってブラウザを開いたら started を返し、承認待ちの問い合わせは後ろで続ける
  async begin(): Promise<BeginResult> {
    if (!this.configured) return "server_url_not_set";
    if (this.active !== null) return "already_pending";
    const gen = ++this.generation;
    this.active = gen;
    const { host } = this.options;
    const fail = (detail: string): BeginResult => {
      this.options.log?.(`配信者のログインを始められませんでした（${detail}）`);
      if (this.active === gen) this.active = null;
      if (this.generation === gen) host.setStreamerFlow({ pending: null, notice: "failed" });
      return "failed";
    };
    let res: Response;
    try {
      res = await this.post(AGENT_START_PATH);
    } catch (err) {
      return fail((err as Error).name);
    }
    const body = res.ok ? await readJson(res) : null;
    if (!res.ok) await res.arrayBuffer().catch(() => undefined);
    const deviceCode = body?.deviceCode;
    const userCode = body?.userCode;
    if (
      body === null ||
      typeof deviceCode !== "string" ||
      !DEVICE_CODE_PATTERN.test(deviceCode) ||
      typeof userCode !== "string" ||
      !USER_CODE_PATTERN.test(userCode) ||
      !isVerifyUrl(body.verifyUrl, this.options.serverUrl)
    ) {
      return fail(String(res.status));
    }
    // 発行を待つ間にログアウトされた
    if (this.generation !== gen) return "failed";
    const verifyUrl = body.verifyUrl as string;
    const intervalSeconds = positiveSeconds(body.interval, DEFAULT_INTERVAL_SECONDS);
    const deadline = this.now() + positiveSeconds(body.expiresIn, DEFAULT_EXPIRES_IN_SECONDS) * 1000;

    host.setStreamerFlow({ pending: { userCode, verifyUrl }, notice: null });
    this.openBrowser(verifyUrl);
    this.polling = this.poll(gen, deviceCode, intervalSeconds, deadline).finally(() => {
      if (this.active === gen) this.active = null;
    });
    return "started";
  }

  // 「ログアウト」。承認待ちをやめ、印があれば POST /api/auth/agent/logout を送ってから agent.json の印を消す（D123 の Conditions）。
  // 送れなくても手元の印は消す（サーバの行は30日の期限で使えなくなる）
  async logout(): Promise<void> {
    const { host } = this.options;
    this.generation += 1;
    this.active = null;
    const token = host.streamerToken();
    if (token !== "" && this.configured) {
      try {
        const res = await this.post(AGENT_LOGOUT_PATH, { [STREAMER_TOKEN_HEADER]: token });
        await res.arrayBuffer().catch(() => undefined);
        if (res.status !== 204) this.options.log?.(`配信者のログアウトをサーバへ送れませんでした（${res.status}）`);
      } catch (err) {
        this.options.log?.(`配信者のログアウトをサーバへ送れませんでした（${(err as Error).name}）`);
      }
    }
    await host.saveStreamerLogin(null);
    host.setStreamerFlow({ pending: null, notice: null });
  }

  private post(path: string, headers: Record<string, string> = {}, body?: unknown): Promise<Response> {
    const init: RequestInit = {
      method: "POST",
      headers: body === undefined ? headers : { ...headers, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(LOGIN_REQUEST_TIMEOUT_MS),
      redirect: "error",
    };
    if (body !== undefined) init.body = JSON.stringify(body);
    return this.fetchImpl(new URL(path, this.options.serverUrl), init);
  }

  // 承認待ちの問い合わせ。interval ごとに token を送り、状態コードではなく本文の error で分ける（RFC 6749 §5.2 の形とも合う）
  private async poll(gen: number, deviceCode: string, intervalSeconds: number, deadline: number): Promise<void> {
    const { host } = this.options;
    const cancelled = () => this.generation !== gen;
    let interval = intervalSeconds;
    for (;;) {
      await this.sleep(interval * 1000);
      if (cancelled()) return;
      if (this.now() > deadline) {
        host.setStreamerFlow({ pending: null, notice: "timeout" });
        return;
      }
      let res: Response;
      try {
        res = await this.post(AGENT_TOKEN_PATH, {}, { deviceCode });
      } catch {
        // 届かないときは期限まで問い合わせ続ける
        continue;
      }
      const body = await readJson(res);
      if (cancelled()) return;
      const error = body?.error;
      if (res.status === 200 && body !== null) {
        const { streamerToken, login, displayName } = body;
        if (isStreamerToken(streamerToken) && isStreamerName(login) && isStreamerName(displayName)) {
          await host.saveStreamerLogin({ token: streamerToken, login, displayName });
          host.setStreamerFlow({ pending: null, notice: null });
          return;
        }
        host.setStreamerFlow({ pending: null, notice: "failed" });
        return;
      }
      if (error === "authorization_pending") continue;
      if (error === "slow_down") {
        interval += SLOW_DOWN_STEP_SECONDS;
        continue;
      }
      if (error === "expired_token") {
        host.setStreamerFlow({ pending: null, notice: "timeout" });
        return;
      }
      // 503 などは期限まで問い合わせ続ける
      this.options.log?.(`配信者のログインの受け取りに失敗しました（${res.status}）`);
    }
  }
}
