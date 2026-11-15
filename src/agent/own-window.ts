import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getAsset } from "node:sea";
import { agentVersion, isSeaRuntime } from "./assets.js";
import { openControlWindow } from "./main.js";

// 独自の窓の版（D33 / R70）。exe の assets から窓のプログラム ikimasu-window.exe と部品を取り出して起こし、
// 起こせなければ D29 の openControlWindow（Edge のアプリモード → 既定のブラウザ）で開く。
// 実測は CTX - WebView2（T51 のスパイク spikes/webview2-window/launcher.cjs）

// exe の assets に入れる窓のプログラムのファイル（キー = 取り出したあとのファイル名）
export const WINDOW_HOST_FILES = [
  "ikimasu-window.exe",
  "Microsoft.Web.WebView2.Core.dll",
  "Microsoft.Web.WebView2.WinForms.dll",
  "WebView2Loader.dll",
] as const;

// ready を待つ時間（D33 の Metrics。実測は初回 0.7〜3.4 秒・2回目 0.6 秒 — CTX - WebView2 #7）
export const READY_TIMEOUT_MS = 10_000;

// 窓の大きさ（D33 の Metrics。D29 の CONTROL_WINDOW_SIZE と同じ値）
export const OWN_WINDOW_WIDTH = 560;
export const OWN_WINDOW_HEIGHT = 820;

export type AgentVariant = "edge" | "window";
export type OwnWindowResult = "own-window" | "fallback";

// esbuild の define で版ごとに置き換わる（T54）。tsc で変換したとき・未定義のときは Edge 版
declare const AGENT_VARIANT: string | undefined;

export function agentVariant(): AgentVariant {
  return typeof AGENT_VARIANT === "string" && AGENT_VARIANT === "window" ? "window" : "edge";
}

// 取り出し先 %LOCALAPPDATA%\ikimasu_s\window\<版>\ と窓のデータの置き場所 %LOCALAPPDATA%\ikimasu_s\webview2\。
// LOCALAPPDATA が無いか空白だけなら null（空のまま join すると今いるフォルダからの相対パスになるため）
export function ownWindowDirs(env: NodeJS.ProcessEnv, version: string): { extractDir: string; userDataDir: string } | null {
  const base = env.LOCALAPPDATA;
  if (base === undefined || base.trim() === "") return null;
  return {
    extractDir: path.win32.join(base, "ikimasu_s", "window", version),
    userDataDir: path.win32.join(base, "ikimasu_s", "webview2"),
  };
}

// 開発時（node で直接起動）の窓のプログラムの置き場所。dist/agent/ から起動したときも src/window-host/bin/ を使う
export function defaultHostDevDir(): string {
  const candidates = [new URL("../window-host/bin/", import.meta.url), new URL("../../src/window-host/bin/", import.meta.url)];
  const found = candidates.map((u) => fileURLToPath(u)).find((dir) => existsSync(dir));
  return found ?? fileURLToPath(candidates[0]!);
}

type SpawnLike = (
  command: string,
  args: string[],
  options: { detached: boolean; stdio: ["ignore", "pipe", "ignore"] },
) => ChildProcess;

export interface OpenOwnWindowOptions {
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  // 取り出し先のフォルダ名。既定は agentVersion()
  version?: string;
  log?: (message: string) => void;
  // 既定 READY_TIMEOUT_MS
  readyTimeoutMs?: number;
  // 起こせなかったときの開き方。既定は D29 の openControlWindow
  openControlWindow?: (url: string) => void;
  // テストで差し替える
  isSea?: () => boolean;
  getAsset?: (key: string) => ArrayBuffer;
  // 書かれているファイルの中身。無いか読めなければ undefined（D236）
  readExisting?: (file: string) => Uint8Array | undefined;
  writeFile?: (file: string, data: Uint8Array) => void;
  mkdir?: (dir: string) => void;
  hostDevDir?: () => string;
  spawn?: SpawnLike;
}

function readExistingFile(file: string): Uint8Array | undefined {
  try {
    return statSync(file).isFile() ? readFileSync(file) : undefined;
  } catch {
    return undefined;
  }
}

// assets から extractDir へ書き出す。中身が assets とバイト単位で一致するファイルがそろっていれば書き出さない（D33 / D236）。
// 1つでも無い・読めない・違うときは4ファイルすべてを書き直す。書き出したファイル名を返す
export function extractHostFiles(
  extractDir: string,
  options: Pick<OpenOwnWindowOptions, "getAsset" | "readExisting" | "writeFile" | "mkdir"> = {},
): string[] {
  const read = options.getAsset ?? ((key: string) => getAsset(key));
  const readExisting = options.readExisting ?? readExistingFile;
  const write = options.writeFile ?? ((file: string, data: Uint8Array) => writeFileSync(file, data));
  const mkdir = options.mkdir ?? ((dir: string) => void mkdirSync(dir, { recursive: true }));

  const assets = WINDOW_HOST_FILES.map((name) => ({ name, data: new Uint8Array(read(name)) }));
  const complete = assets.every(({ name, data }) => {
    const current = readExisting(path.win32.join(extractDir, name));
    return current !== undefined && Buffer.from(data).equals(Buffer.from(current));
  });
  if (complete) return [];
  mkdir(extractDir);
  for (const { name, data } of assets) write(path.win32.join(extractDir, name), data);
  return assets.map(({ name }) => name);
}

type ReadyResult = { ok: true } | { ok: false; reason: string };

// 標準出力に "ready" の1行が来るのを待つ。error・ready より前の終了・時間切れでは失敗
function waitForReady(child: ChildProcess, timeoutMs: number): Promise<ReadyResult> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: ReadyResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => finish({ ok: false, reason: `${timeoutMs / 1000} 秒以内に表示されませんでした` }), timeoutMs);
    let buf = "";
    child.stdout?.on("data", (chunk: Buffer | string) => {
      buf += chunk.toString();
      let i: number;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line === "ready") finish({ ok: true });
      }
    });
    // on にしておく（待ち終えたあとの error も受け止めて、投げさせない）
    child.on("error", (err) => finish({ ok: false, reason: `起動できませんでした（${(err as NodeJS.ErrnoException).code ?? err.message}）` }));
    child.once("exit", (code) =>
      finish({
        ok: false,
        reason: code === 2 ? "WebView2 の実行部品が見つからないか、初期化に失敗しました（終了コード 2）" : `表示する前に終了しました（終了コード ${code}）`,
      }),
    );
  });
}

// 操作画面を独自の窓で開く（D33）。窓のプログラムを起こして ready を待ち、起こせなければ openControlWindow で開く。
// どちらの場合も投げない（開けなくても URL はコンソールに出している）
export async function openOwnWindow(url: string, options: OpenOwnWindowOptions = {}): Promise<OwnWindowResult> {
  const log = options.log ?? ((m: string) => console.log(m));
  const fallback = (reason: string): OwnWindowResult => {
    log(`独自の窓で開けなかったため、Edge か既定のブラウザで開きます: ${reason}`);
    (options.openControlWindow ?? ((u: string) => openControlWindow(u)))(url);
    return "fallback";
  };

  // 窓のプログラムは Windows 用
  if ((options.platform ?? process.platform) !== "win32") return fallback("Windows 以外では使えません");
  const dirs = ownWindowDirs(options.env ?? process.env, options.version ?? agentVersion());
  if (dirs === null) return fallback("LOCALAPPDATA が設定されていません");

  let hostDir: string;
  try {
    if ((options.isSea ?? isSeaRuntime)()) {
      extractHostFiles(dirs.extractDir, options);
      hostDir = dirs.extractDir;
    } else {
      hostDir = (options.hostDevDir ?? defaultHostDevDir)();
    }
  } catch (err) {
    return fallback(`窓のプログラムを取り出せませんでした（${(err as NodeJS.ErrnoException).code ?? (err as Error).message}）`);
  }

  // URL はローカル実行プログラムが組み立てた固定の値だけ（D33 の Conditions）
  const args = [`--url=${url}`, `--user-data-dir=${dirs.userDataDir}`, `--width=${OWN_WINDOW_WIDTH}`, `--height=${OWN_WINDOW_HEIGHT}`];
  const spawnFn = options.spawn ?? (spawn as SpawnLike);
  let child: ChildProcess;
  try {
    child = spawnFn(path.win32.join(hostDir, WINDOW_HOST_FILES[0]), args, { detached: true, stdio: ["ignore", "pipe", "ignore"] });
  } catch (err) {
    return fallback(`起動できませんでした（${(err as NodeJS.ErrnoException).code ?? (err as Error).message}）`);
  }

  const result = await waitForReady(child, options.readyTimeoutMs ?? READY_TIMEOUT_MS);
  // 手を離す。窓を閉じてもローカル実行プログラムは止まらない（D33 の Conditions）。標準出力の読み取りも止めて親を引き留めない
  child.stdout?.destroy();
  child.unref();
  if (result.ok) return "own-window";
  // 時間切れのあとに窓が遅れて出ると、戻り先の窓と2枚になる。待つのをやめた窓のプログラムは止める
  if (child.exitCode === null && child.signalCode === null) {
    try {
      child.kill();
    } catch {
      // 止められなくても戻り先で開く
    }
  }
  return fallback(result.reason);
}
