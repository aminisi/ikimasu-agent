// ローカル実行プログラムの操作画面へ、一覧画面とドロップページの課題の欄（src/web/mission-panel.ts — D82）を配る（D83）。
// 実行: node scripts/build-agent-mission-panel.mjs（リポジトリの根で。npm run build:agent も最初に実行する）
//
// 束ね方はタグ入力の部品（scripts/build-agent-tag-input.mjs — D31）と同じ。部品は TypeScript で課題の定義（src/shared/missions.ts）と
// 文言（messages.ja.ts）も import するので、esbuild で1つの ES モジュールに束ねた src/agent/public/mission-panel.js をリポジトリに置く。
// 部品・課題の定義・文言を変えたら作り直す（src/agent/assets.test.ts が一致を確かめる）
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const MISSION_PANEL_ENTRY = "src/web/mission-panel.ts";
export const MISSION_PANEL_OUTFILE = "src/agent/public/mission-panel.js";

const BANNER = "// 生成物。編集しない。src/web/mission-panel.ts を node scripts/build-agent-mission-panel.mjs で束ねたもの（D83）";

// 束ねた中身を返す（書き出さない）
export async function bundleMissionPanel() {
  const result = await build({
    absWorkingDir: root,
    entryPoints: [MISSION_PANEL_ENTRY],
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
  writeFileSync(path.join(root, MISSION_PANEL_OUTFILE), await bundleMissionPanel());
  console.log(`built ${MISSION_PANEL_OUTFILE}`);
}
