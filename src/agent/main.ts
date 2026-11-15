import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { AgentCore } from "./agent.js";
import { agentVersion, defaultAssetReader, fileAssetReader, isSeaRuntime } from "./assets.js";
import {
  configPathFromEnv,
  isAllowedServerUrl,
  loadOrCreateConfigWithStatus,
  readAgentSession,
  removeAgentSession,
  sessionPathFromConfigPath,
  writeAgentSession,
  type AgentSession,
} from "./config.js";
import { EeLogWatcher, FileByteSource, POLL_INTERVAL_MS, eeLogPathFromEnv } from "./file-source.js";
import {
  AGENT_APP_NAME,
  AGENT_HOST,
  AGENT_INFO_NONCE_QUERY,
  AGENT_PORT,
  AGENT_TOKEN_QUERY,
  agentInfoProof,
  createAgentHttpServer,
  loadAssets,
} from "./http.js";
import { ObsClient } from "./obs-client.js";
import { ObsTemplateClient } from "./obs-template-client.js";
import { agentVariant, openOwnWindow, type AgentVariant, type OwnWindowResult } from "./own-window.js";
import { RecruitmentClient } from "./recruitment-client.js";
import { StreamClient } from "./stream-client.js";
import { StreamerLoginController } from "./streamer-login.js";
import { TagClient } from "./tag-client.js";

// ローカル実行プログラムの起動（D9）。`npm run agent:dev` で node から起動する。
// `npm run build:agent` で dist/agent/ikimasu-agent.exe（D13）にしたときも、ここが起点になる

// 状態機械の時間の判定の間隔（D11 の tick）
export const TICK_INTERVAL_MS = 1_000;

export class PortInUseError extends Error {
  constructor(readonly port: number) {
    super(`ポート ${port} が使用中です`);
  }
}

export interface StartAgentOptions {
  env?: NodeJS.ProcessEnv;
  // 既定 47651。テストでは 0（空いている番号）を渡す
  port?: number;
  // 既定は実行ファイルなら埋め込んだ assets、node なら src/agent/public（dist から起動したときも src の下を読む）
  publicDir?: string;
  fetch?: typeof fetch;
  log?: (message: string) => void;
}

export interface RunningAgent {
  // 合言葉付きの操作画面の URL（D44）。窓を開くときと起動時のコンソールの1行だけに使う
  url: string;
  port: number;
  // 起動ごとの合言葉（D44）
  token: string;
  configFile: string;
  eeLogPath: string;
  core: AgentCore;
  close(): Promise<void>;
}

// 待ち受けを始める。ポートが使われていたら PortInUseError（D9）
async function listen(server: Server, port: number): Promise<number> {
  await new Promise<void>((resolve, reject) => {
    const onError = (err: NodeJS.ErrnoException) => {
      reject(err.code === "EADDRINUSE" ? new PortInUseError(port) : err);
    };
    server.once("error", onError);
    // 待ち受けは 127.0.0.1 だけ（D9）
    server.listen(port, AGENT_HOST, () => {
      server.off("error", onError);
      resolve();
    });
  });
  const address = server.address();
  return typeof address === "object" && address !== null ? address.port : port;
}

export async function startAgent(options: StartAgentOptions = {}): Promise<RunningAgent> {
  const env = options.env ?? process.env;
  const log = options.log ?? ((m: string) => console.log(m));

  // 待ち受けを先に始める。2回目の起動（ポート使用中）では agent.json の読み込み・EE.log の読み取りを始めない（D29）。
  // 要求の処理は下で createAgentHttpServer が付ける（それまでに届いた要求は付いた後も応答されない。起動の数十ミリ秒だけ）
  const server = createServer();
  const port = await listen(server, options.port ?? AGENT_PORT);
  try {
    return await startOnServer(server, port, env, log, options);
  } catch (err) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    throw err;
  }
}

async function startOnServer(
  server: Server,
  port: number,
  env: NodeJS.ProcessEnv,
  log: (message: string) => void,
  options: StartAgentOptions,
): Promise<RunningAgent> {
  const configFile = configPathFromEnv(env);
  const { config, obsViewTokenRenewed } = await loadOrCreateConfigWithStatus(configFile);

  // 開発時は環境変数 IKIMASU_SERVER_URL で上書きする（D9）。設定ファイルへは書かない
  const serverUrl = env.IKIMASU_SERVER_URL?.trim() || config.serverUrl;
  if (serverUrl !== "" && !isAllowedServerUrl(serverUrl)) {
    throw new Error("サーバの URL は https か、手元（127.0.0.1 / localhost）の http にしてください");
  }

  const eeLogPath = eeLogPathFromEnv(env);
  const watcher = new EeLogWatcher(new FileByteSource(eeLogPath));
  const assets = await loadAssets(options.publicDir !== undefined ? fileAssetReader(options.publicDir) : defaultAssetReader());

  let core: AgentCore;
  const client = new RecruitmentClient({
    serverUrl,
    deviceKey: config.deviceKey,
    streamUrl: () => core.streamUrl(),
    comment: () => core.comment(),
    tags: () => core.tags(),
    missions: () => core.missionSummary(),
    // 配信者の印（D123）。401 invalid_streamer_token なら印を消して、ヘッダ無しで送り直す
    streamerToken: () => core.streamerToken(),
    onStreamerTokenRejected: (rejected) => core.streamerTokenRejected(rejected),
    fetch: options.fetch,
    onResult: (result) => core.recordSend(result),
  });
  let http: ReturnType<typeof createAgentHttpServer> | undefined;
  const obsClient = new ObsClient({ serverUrl, deviceKey: config.deviceKey, fetch: options.fetch });
  // OBS 表示のテンプレート（D95）とその共有（D100）の中継。端末の鍵はここにだけ渡し、窓へは渡さない（D9・D44）。
  // 表示用の文字列は送る時点の agent.json の値を読む（core を作る前に呼ばれることはない）
  const obsTemplate = new ObsTemplateClient({
    serverUrl,
    deviceKey: config.deviceKey,
    viewToken: () => core.obsViewToken(),
    // 公開の中継に配信者の印を添える（D146）
    streamerToken: () => core.streamerToken(),
    fetch: options.fetch,
  });
  core = new AgentCore({
    watcher,
    client,
    obsClient,
    obsTemplate,
    config,
    configFile,
    obsViewTokenRenewed,
    // 配信者用の動き（D135）のライブと非表示の問い合わせ。印は送るたびに core から渡す
    stream: new StreamClient({ serverUrl, fetch: options.fetch }),
    log,
    publish: (event, data) => http?.publish(event, data),
  });
  const tags = new TagClient({ serverUrl, fetch: options.fetch });
  // 配信者のログイン（D123）。承認のページは既定のブラウザで開く
  const streamerLogin = new StreamerLoginController({ serverUrl, host: core, fetch: options.fetch, log });
  // 起動ごとの合言葉（D44）。プロセスのメモリにだけ置き、窓を開く URL で画面へ渡す
  const token = randomBytes(32).toString("base64url");
  http = createAgentHttpServer({ core, assets, tags, obsTemplate, streamerLogin, port: () => port, token, server });

  // 前回の読み取りが終わってから次を予約する（読み取りが2秒を超えても重ならない）
  let stopped = false;
  let pollTimer: NodeJS.Timeout | undefined;
  // 会話ファイル（D44）。2回目の起動が合言葉で自分のものか見分ける。書けなくても起動は続ける（2回目の起動が「ポートが使用中」で終わるだけ）
  const sessionFile = sessionPathFromConfigPath(configFile);
  try {
    await writeAgentSession(sessionFile, { port, token });
  } catch (err) {
    log(`会話ファイルを書けませんでした（${(err as NodeJS.ErrnoException).code ?? (err as Error).message}）`);
  }

  const pollLoop = async () => {
    try {
      await core.poll();
    } catch (err) {
      log(`EE.log を読めませんでした（${(err as NodeJS.ErrnoException).code ?? (err as Error).message}）`);
    }
    if (!stopped) pollTimer = setTimeout(pollLoop, POLL_INTERVAL_MS);
  };
  await pollLoop();
  const tickTimer = setInterval(() => core.tick(), TICK_INTERVAL_MS);

  return {
    url: controlUrl(port, token),
    port,
    token,
    configFile,
    eeLogPath,
    core,
    async close() {
      stopped = true;
      clearTimeout(pollTimer);
      clearInterval(tickTimer);
      core.stopLive();
      core.stopObs();
      http!.closeEvents();
      await new Promise<void>((resolve) => http!.server.close(() => resolve()));
      await removeAgentSession(sessionFile, token).catch(() => undefined);
    },
  };
}

// 合言葉付きの操作画面の URL（D44）
function controlUrl(port: number, token: string): string {
  return `http://${AGENT_HOST}:${port}/?${AGENT_TOKEN_QUERY}=${token}`;
}

// 操作画面の窓の大きさ（D29。Edge が未起動のときだけ効く — CTX - Microsoft Edge アプリモード #5）
export const CONTROL_WINDOW_SIZE = "560,820";

// Edge を探す順番。最初に存在したものを使う（D29）。
// 環境変数が無い場所は候補にしない（空のまま join すると今いるフォルダからの相対パスになり、そこにある msedge.exe を起こしてしまう）
export function edgeCandidates(env: NodeJS.ProcessEnv): string[] {
  return [env["ProgramFiles(x86)"], env.ProgramFiles, env.LOCALAPPDATA]
    .filter((dir): dir is string => dir !== undefined && dir.trim() !== "")
    .map((dir) => path.win32.join(dir, "Microsoft", "Edge", "Application", "msedge.exe"));
}

type SpawnLike = (command: string, args: string[], options: { detached: boolean; stdio: "ignore" }) => ChildProcess;

export interface OpenControlWindowOptions {
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  // テストで差し替える
  exists?: (file: string) => boolean;
  spawn?: SpawnLike;
}

// 起こしたまま待たない。error が出たら（または spawn が投げたら）onError を1回だけ呼ぶ
function launch(spawnFn: SpawnLike, command: string, args: string[], onError: () => void): void {
  try {
    const child = spawnFn(command, args, { detached: true, stdio: "ignore" });
    child.once("error", onError);
    child.unref();
  } catch {
    onError();
  }
}

// 操作画面を開く（D29）。Windows では Edge のアプリモードの窓で開き、Edge が無いか起動に失敗したら既定のブラウザで開く。
// 既定のブラウザは rundll32.exe url.dll,FileProtocolHandler に渡す。explorer.exe はクエリ付きの URL（合言葉の ?k= — D44）を
// 開かなかった（C169 の回答A。CTX - Microsoft Edge アプリモード #14・#15）。
// 失敗しても起動は続ける（開けなくても URL はコンソールに出している）
export function openControlWindow(url: string, options: OpenControlWindowOptions = {}): void {
  const platform = options.platform ?? process.platform;
  const spawnFn = options.spawn ?? (spawn as SpawnLike);
  if (platform !== "win32") {
    launch(spawnFn, platform === "darwin" ? "open" : "xdg-open", [url], () => undefined);
    return;
  }
  const openDefault = () => launch(spawnFn, "rundll32.exe", ["url.dll,FileProtocolHandler", url], () => undefined);
  const exists = options.exists ?? existsSync;
  const edge = edgeCandidates(options.env ?? process.env).find((file) => exists(file));
  if (edge === undefined) {
    openDefault();
    return;
  }
  launch(spawnFn, edge, [`--app=${url}`, `--window-size=${CONTROL_WINDOW_SIZE}`], openDefault);
}

// 利用者がコンソールの文を読めるよう、Enter を待つ
function waitForEnter(): Promise<void> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.question("Enter キーを押すと終了します。", () => {
      rl.close();
      resolve();
    });
  });
}

// 2回目の起動の見分けの時間切れ（D29 の Metrics）
export const AGENT_INFO_TIMEOUT_MS = 2_000;

// GET /api/agent-info の本文として読む上限。自分の本文は数十バイト。ポートを使っている別のソフトが大きな本文を返しても読み切らない
const AGENT_INFO_BODY_LIMIT_BYTES = 1024;

// 本文を上限まで読む。超えたら null
async function readLimitedText(res: Response, limit: number): Promise<string | null> {
  if (res.body === null) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

// proof が期待した値と一致するか。一定時間で比べ、長さが違えば不一致
function isProofMatch(given: unknown, expected: string): boolean {
  if (typeof given !== "string") return false;
  const a = Buffer.from(given, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

// ポートを使っているのが自分のローカル実行プログラムかを見分ける（D29 / D44）。
// 会話ファイルの合言葉を知っているかを、GET /api/agent-info?nonce=<16バイトの乱数> の proof が
// base64url(HMAC-SHA256(合言葉, nonce)) と一致するかで確かめる。合言葉そのものは送らない。
// 時間切れまでに 200 で app が AGENT_APP_NAME・proof が一致したときだけ true。接続できない・時間切れ・200 以外・本文の違いは false
export async function isRunningAgent(
  url: string,
  session: AgentSession,
  options: { fetch?: typeof fetch; timeoutMs?: number } = {},
): Promise<boolean> {
  const fetchFn = options.fetch ?? fetch;
  const nonce = randomBytes(16).toString("base64url");
  try {
    const target = new URL("api/agent-info", url);
    target.searchParams.set(AGENT_INFO_NONCE_QUERY, nonce);
    const res = await fetchFn(target, {
      signal: AbortSignal.timeout(options.timeoutMs ?? AGENT_INFO_TIMEOUT_MS),
      redirect: "error",
    });
    if (res.status !== 200) {
      await res.body?.cancel();
      return false;
    }
    const text = await readLimitedText(res, AGENT_INFO_BODY_LIMIT_BYTES);
    if (text === null) return false;
    const body = JSON.parse(text) as unknown;
    if (typeof body !== "object" || body === null) return false;
    const { app, proof } = body as { app?: unknown; proof?: unknown };
    return app === AGENT_APP_NAME && isProofMatch(proof, agentInfoProof(session.token, nonce));
  } catch {
    return false;
  }
}

export interface MainOptions {
  env?: NodeJS.ProcessEnv;
  // 既定 47651。テストでは1つ目の起動が待ち受けているポートを渡す
  port?: number;
  // 2回目の起動の見分けとサーバへの要求に使う
  fetch?: typeof fetch;
  openControlWindow?: (url: string) => void;
  exit?: (code: number) => void;
  waitForEnter?: () => Promise<void>;
  log?: (message: string) => void;
  // 既定 AGENT_INFO_TIMEOUT_MS
  agentInfoTimeoutMs?: number;
  // 既定 agentVariant()（AGENT_VARIANT が未定義なら 'edge'）。'window' のときだけ独自の窓で開く（D33）
  variant?: AgentVariant;
  openOwnWindow?: (url: string) => Promise<OwnWindowResult>;
}

// 起動したときのコンソールの1行目。版の名前（edge / window）も出し、配った exe の取り違えを見分けられるようにする（D34）
export function startupMessage(version: string, variant: AgentVariant, url: string): string {
  return `ikimasu_s ローカル実行プログラム ${version}（${variant}）を起動しました: ${url}`;
}

// 起動の本体。テストでは窓を開く処理・終了の処理・Enter の入力待ちを差し替える
export async function main(options: MainOptions = {}): Promise<void> {
  const log = options.log ?? ((m: string) => console.log(m));
  const exit = options.exit ?? ((code: number) => process.exit(code));
  const openEdge = options.openControlWindow ?? ((url: string) => openControlWindow(url));
  const variant = options.variant ?? agentVariant();
  // 独自の窓の版は窓のプログラムを起こし、起こせなければ openEdge で開く（D33）。Edge 版は今までどおり openEdge だけ
  const open: (url: string) => void | Promise<OwnWindowResult> =
    variant === "window"
      ? (options.openOwnWindow ?? ((url: string) => openOwnWindow(url, { log, openControlWindow: openEdge })))
      : openEdge;
  const wait = options.waitForEnter ?? waitForEnter;

  let agent: RunningAgent;
  try {
    agent = await startAgent({ env: options.env, port: options.port, fetch: options.fetch, log });
  } catch (err) {
    if (err instanceof PortInUseError) {
      const url = `http://${AGENT_HOST}:${err.port}/`;
      // 使っているのが自分のローカル実行プログラムなら、合言葉付きの URL で操作画面の窓だけを開いて終わる（D29 / C115 の回答A / D44）。
      // 会話ファイルが無い・別のポートのもの・proof が合わないときは自分のものと見なさない
      const session = await readAgentSession(sessionPathFromConfigPath(configPathFromEnv(options.env ?? process.env)));
      if (
        session !== null &&
        session.port === err.port &&
        (await isRunningAgent(url, session, { fetch: options.fetch, timeoutMs: options.agentInfoTimeoutMs }))
      ) {
        // 独自の窓の版は ready（または戻り先で開く）まで待ってから終わる。先に終わると窓のプログラムの起動を見届けられない
        await open(controlUrl(err.port, session.token));
        // 合言葉はログに出さない（D44 の Conditions。出してよいのは1回目の起動の1行だけ）
        log(`ikimasu_s のローカル実行プログラムはすでに起動しています。操作画面を開きました: ${url}`);
        exit(0);
        return;
      }
      // 別のソフトか見分けられなかったので、操作画面を出さずにコンソールで知らせて終わる（D9）
      log(`ポート ${err.port} が使用中です。ikimasu_s のローカル実行プログラムがすでに起動していないか確かめてください。`);
    } else {
      log(`起動できませんでした: ${(err as Error).message}`);
    }
    await wait();
    exit(1);
    return;
  }

  log(startupMessage(agentVersion(), variant, agent.url));
  // OBS 表示はサーバ経由（D25）。URL は表示用の文字列を含むので、配信に映りやすいコンソールには出さず、操作画面にだけ出す
  log(`OBS 表示: ${agent.core.currentLifecycleEvent().obs.url === null ? "サーバの URL が設定されていないため使えません" : "操作画面に URL を出しています"}`);
  log(`EE.log: ${agent.eeLogPath}`);
  // SIGHUP は Windows でコンソールの窓を閉じたときに届く（約10秒で強制終了される）。閉じる前に会話ファイルを消す（D44）
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(signal, () => {
      agent.close().finally(() => exit(0));
    });
  }
  // 独自の窓の版は ready まで最大 READY_TIMEOUT_MS 待つので、止め方を先に付けてから開く
  await open(agent.url);
}

// 実行ファイル（D13）か、node dist/agent/main.js として起動されたときだけ動く（テストから読み込んだときは動かない）
if (
  isSeaRuntime() ||
  (process.argv[1] !== undefined && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase())
) {
  void main();
}
