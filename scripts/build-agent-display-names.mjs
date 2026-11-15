// ローカル実行プログラムの操作画面へ、ミッション名とノード名の表示名（src/shared/display-names.ts — D185）を配る（D186）。
// 実行: node scripts/build-agent-display-names.mjs（リポジトリの根で。npm run build:agent も最初に実行する）
//
// 束ね方は課題の欄（scripts/build-agent-mission-panel.mjs — D83）と同じ。操作画面の view.js は手書きの JavaScript で TypeScript を読めないので、
// 関数と対応データを esbuild で1つの ES モジュールに束ねた src/agent/public/display-names.js をリポジトリに置く。
// 関数・対応データを変えたら作り直す（src/agent/assets.test.ts が一致を確かめる）
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const DISPLAY_NAMES_ENTRY = "src/shared/display-names.ts";
export const DISPLAY_NAMES_OUTFILE = "src/agent/public/display-names.js";

const BANNER = "// 生成物。編集しない。src/shared/display-names.ts を node scripts/build-agent-display-names.mjs で束ねたもの（D186）";

// 束ねた中身を返す（書き出さない）
export async function bundleDisplayNames() {
  const result = await build({
    absWorkingDir: root,
    entryPoints: [DISPLAY_NAMES_ENTRY],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    charset: "utf8",
    banner: { js: BANNER },
    write: false,
    logLevel: "warning",
  });
  return result.outputFiles[0].text;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync(path.join(root, DISPLAY_NAMES_OUTFILE), await bundleDisplayNames());
  console.log(`built ${DISPLAY_NAMES_OUTFILE}`);
}
