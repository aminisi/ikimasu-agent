// ローカル実行プログラムの操作画面へ、ドロップページの OBS 表示のテンプレートの編集欄（src/web/obs-template-panel.ts — D95）と、
// その中の自分の公開の区画・「公開テンプレートを探す」区画（src/web/obs-template-gallery.ts — D100）を配る。
// 実行: node scripts/build-agent-obs-template-panel.mjs（リポジトリの根で。npm run build:agent も最初に実行する）
//
// 束ね方は課題の欄（scripts/build-agent-mission-panel.mjs — D83）と同じ。部品は TypeScript で許可一覧と名前の検査
// （src/shared/obs-template.ts）・ライブ表示の文書（src/web/obs-template-render.ts — D97）・文言（messages.ja.ts）も import するので、
// esbuild で1つの ES モジュールに束ねた src/agent/public/obs-template-panel.js をリポジトリに置く。
// 部品・許可一覧・課題の定義・文言を変えたら作り直す（src/agent/assets.test.ts が一致を確かめる）
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const OBS_TEMPLATE_PANEL_ENTRY = "src/web/obs-template-panel.ts";
export const OBS_TEMPLATE_PANEL_OUTFILE = "src/agent/public/obs-template-panel.js";

const BANNER = "// 生成物。編集しない。src/web/obs-template-panel.ts を node scripts/build-agent-obs-template-panel.mjs で束ねたもの（D95・D100）";

// 束ねた中身を返す（書き出さない）
export async function bundleObsTemplatePanel() {
  const result = await build({
    absWorkingDir: root,
    entryPoints: [OBS_TEMPLATE_PANEL_ENTRY],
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
  writeFileSync(path.join(root, OBS_TEMPLATE_PANEL_OUTFILE), await bundleObsTemplatePanel());
  console.log(`built ${OBS_TEMPLATE_PANEL_OUTFILE}`);
}
