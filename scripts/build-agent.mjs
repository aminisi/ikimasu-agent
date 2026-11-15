// ローカル実行プログラムを Node.js の単一実行ファイル（SEA）にする（D13）。
// 実行: npm run build:agent（Edge 版）/ npm run build:agent-window（独自の窓の版。D34）
//       （リポジトリの根で。sea-config*.json の相対パスは現在のフォルダから解決される）
//
// 手順はスパイク T15（spikes/agent-sea/scripts/build-exe.mjs、Vault の CTX - Node.js SEA）と同じ:
//   0. 画面のタグ入力の部品 src/agent/public/tag-input.js（D31。scripts/build-agent-tag-input.mjs）と
//      課題の欄 src/agent/public/mission-panel.js（D83。scripts/build-agent-mission-panel.mjs）と
//      テンプレートの編集欄 src/agent/public/obs-template-panel.js（D95・D100。scripts/build-agent-obs-template-panel.mjs）と
//      ミッション名とノード名の表示名 src/agent/public/display-names.js（D186。scripts/build-agent-display-names.mjs）を作り直す
//   0'.（独自の窓の版だけ）dotnet build で src/window-host/ の窓のプログラムを作る（D34。T51 のスパイク spikes/webview2-window/build-exe.mjs と同じ）
//   1. esbuild で src/agent/main.ts を1つの CommonJS ファイルに束ねる（SEA の起点は CommonJS の1ファイルだけ）。AGENT_VARIANT に版の名前を埋める
//   2. node --experimental-sea-config <版の設定ファイル> で blob を作る。画面のファイル（独自の窓の版は窓のプログラムの4ファイルも）がここに入る
//   3. 実行中の node.exe（process.execPath）を dist/agent/<版の exe> へ複製する（blob を作った node と同じ本体である必要がある）
//   4. postject で blob を NODE_SEA_BLOB として注入し、sentinel fuse を反転する
// 署名はしない（D13）。注入時の「The signature seems corrupted!」は node.exe の元の署名が無効になったという警告で、失敗ではない。
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { build } from "esbuild";
import { inject } from "postject";
import { bundleDisplayNames, DISPLAY_NAMES_OUTFILE } from "./build-agent-display-names.mjs";
import { bundleMissionPanel, MISSION_PANEL_OUTFILE } from "./build-agent-mission-panel.mjs";
import { bundleObsTemplatePanel, OBS_TEMPLATE_PANEL_OUTFILE } from "./build-agent-obs-template-panel.mjs";
import { bundleTagInput, TAG_INPUT_OUTFILE } from "./build-agent-tag-input.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

// 版ごとの設定ファイル・出力先・大きさの上限（D34）。Edge 版は今までどおり（D13）
const VARIANTS = {
  // D13 の Metrics: 実行ファイルの大きさは 120 MB 以下
  edge: { seaConfig: "sea-config.json", exeName: "ikimasu-agent", maxMb: 120 },
  // D34 の Metrics: 125 MB 以下（D13 の 120 MB に窓のプログラムと部品の 5 MB を足した仮置き）
  window: { seaConfig: "sea-config-window.json", exeName: "ikimasu-agent-window", maxMb: 125 },
};

const { values } = parseArgs({ options: { variant: { type: "string", default: "edge" } } });
const variant = values.variant;
if (!Object.hasOwn(VARIANTS, variant)) {
  console.error(`--variant は edge か window です（指定: ${variant}）`);
  process.exit(1);
}
const { seaConfig, exeName, maxMb } = VARIANTS[variant];

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const config = JSON.parse(readFileSync(seaConfig, "utf8"));
const outDir = path.join(root, "dist", "agent");
const exe = path.join(outDir, process.platform === "win32" ? `${exeName}.exe` : exeName);
const SENTINEL_FUSE = "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2";
const MAX_EXE_BYTES = maxMb * 1024 * 1024;

const t0 = Date.now();
mkdirSync(outDir, { recursive: true });
rmSync(exe, { force: true });

// 0. 画面のタグ入力の部品と課題の欄とテンプレートの編集欄と表示名を作り直す（blob に入れる前に、部品の変更を取り込む）
writeFileSync(TAG_INPUT_OUTFILE, await bundleTagInput());
writeFileSync(MISSION_PANEL_OUTFILE, await bundleMissionPanel());
writeFileSync(OBS_TEMPLATE_PANEL_OUTFILE, await bundleObsTemplatePanel());
writeFileSync(DISPLAY_NAMES_OUTFILE, await bundleDisplayNames());

// 0'. 窓のプログラムを作る。dotnet の SDK が要る（src/window-host/README.md の「作り方」）
if (variant === "window") {
  try {
    execFileSync("dotnet", ["build", "src/window-host", "-c", "Release", "-o", "src/window-host/bin", "--nologo"], { stdio: "inherit" });
  } catch (err) {
    const reason = err.code === "ENOENT" ? "dotnet が見つかりません。dotnet の SDK を入れてください" : `dotnet build が失敗しました（終了コード ${err.status}）`;
    console.error(`窓のプログラムを作れませんでした: ${reason}（src/window-host/README.md の「作り方」）`);
    process.exit(1);
  }
}

// assets に入れるファイルがそろっているか。足りなければ blob を作る前に止める
const missing = Object.values(config.assets).filter((file) => !existsSync(file));
if (missing.length > 0) {
  console.error(`assets に入れるファイルがありません（${seaConfig}）: ${missing.join(", ")}`);
  process.exit(1);
}

// 1. 束ねる。src/agent は ESM（import.meta.url を使う）なので、CommonJS では exe 自身のファイル URL に置き換える
await build({
  entryPoints: ["src/agent/main.ts"],
  outfile: config.main,
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  banner: { js: 'const __agentImportMetaUrl = require("node:url").pathToFileURL(__filename).href;' },
  define: { AGENT_VERSION: JSON.stringify(pkg.version), AGENT_VARIANT: JSON.stringify(variant), "import.meta.url": "__agentImportMetaUrl" },
  logLevel: "warning",
});

// 2. blob を作る
execFileSync(process.execPath, ["--experimental-sea-config", seaConfig], { stdio: "inherit" });

// 3. node 本体を複製する
copyFileSync(process.execPath, exe);

// 4. 注入する
const blob = readFileSync(config.output);
await inject(exe, "NODE_SEA_BLOB", blob, { sentinelFuse: SENTINEL_FUSE });

const size = statSync(exe).size;
const mb = (size / 1024 / 1024).toFixed(1);
console.log(`built ${path.relative(root, exe)} (${mb} MB, version ${pkg.version}, variant ${variant}, node ${process.version}, ${Date.now() - t0} ms)`);
if (size > MAX_EXE_BYTES) {
  console.error(`実行ファイルが ${maxMb} MB を超えています（${variant === "window" ? "D34" : "D13"}）`);
  process.exit(1);
}
