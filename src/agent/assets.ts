import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getAsset, isSea } from "node:sea";

// 画面のファイルの読み方と版の表示（D13）。
// 実行ファイル（SEA）では sea-config.json の assets に入れたものを node:sea の getAsset() で読み、
// node での開発時（npm run agent:dev）は src/agent/public/ のファイルから読む

// 1つのファイル名を受けて中身の文字列を返す
export type AssetReader = (file: string) => Promise<string>;

// esbuild の define で package.json の version に置き換わる（scripts/build-agent.mjs）。tsc で変換したときは未定義
declare const AGENT_VERSION: string | undefined;

// 実行ファイル（SEA）の中で動いているか
export function isSeaRuntime(): boolean {
  return isSea();
}

// 実行ファイルに埋め込んだ assets から読む。キーは sea-config.json の assets のキー（= ファイル名）
export function seaAssetReader(): AssetReader {
  return async (file) => getAsset(file, "utf8");
}

export function fileAssetReader(dir: string): AssetReader {
  return (file) => readFile(path.join(dir, file), "utf8");
}

// tsc で dist/agent/ に変換して起動したときも、画面のファイルは src/agent/public/ から読む
export function defaultPublicDir(): string {
  const candidates = [new URL("./public/", import.meta.url), new URL("../../src/agent/public/", import.meta.url)];
  const found = candidates.map((u) => fileURLToPath(u)).find((dir) => existsSync(dir));
  return found ?? fileURLToPath(candidates[0]!);
}

// 既定の読み方。実行ファイルなら埋め込みから、そうでなければファイルから
export function defaultAssetReader(): AssetReader {
  return isSeaRuntime() ? seaAssetReader() : fileAssetReader(defaultPublicDir());
}

// 起動時にコンソールへ出す版（D13）。実行ファイルでは束ねたときの値、開発時はリポジトリの package.json から読む
export function agentVersion(): string {
  if (typeof AGENT_VERSION === "string") return AGENT_VERSION;
  try {
    const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version?: unknown };
    return typeof pkg.version === "string" ? pkg.version : "unknown";
  } catch {
    return "unknown";
  }
}
