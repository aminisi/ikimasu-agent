// ローカル実行プログラムの操作画面へ、一覧画面の候補つきのタグ入力の部品（src/web/tag-input.ts — D23）を配る（D31）。
// 実行: node scripts/build-agent-tag-input.mjs（リポジトリの根で。npm run build:agent も最初に実行する）
//
// 操作画面のファイルは src/agent/public/ の素の JavaScript で、開発時はそのまま読み、実行ファイル（D13）では sea-config.json の
// assets に埋め込む。部品は TypeScript で文言（messages.ja.ts）も import するので、esbuild で1つの ES モジュールに束ねた
// src/agent/public/tag-input.js をリポジトリに置く。部品を変えたら作り直す（src/agent/assets.test.ts が一致を確かめる）
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const TAG_INPUT_ENTRY = "src/web/tag-input.ts";
export const TAG_INPUT_OUTFILE = "src/agent/public/tag-input.js";

const BANNER = "// 生成物。編集しない。src/web/tag-input.ts を node scripts/build-agent-tag-input.mjs で束ねたもの（D31）";

// 束ねた中身を返す（書き出さない）
export async function bundleTagInput() {
  const result = await build({
    absWorkingDir: root,
    entryPoints: [TAG_INPUT_ENTRY],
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
  writeFileSync(path.join(root, TAG_INPUT_OUTFILE), await bundleTagInput());
  console.log(`built ${TAG_INPUT_OUTFILE}`);
}
