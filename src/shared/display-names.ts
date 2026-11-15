// ノード名とミッション名の内部名を表示名へ変換する（D185）。一覧画面・ドロップページ・ローカル実行プログラム・OBS 表示が同じ規則を使う。
// 実行環境に依存しない純関数だけを置き、DOM・localStorage・fs は参照しない。
// 言語を足すときは、対応データのファイルを足して DisplayNames の値を作るだけで済み、2つの関数の本体は変えない（R377）
import { MISSION_TYPE_NAMES_JA } from "./mission-type-names.ja.js";
import { NODE_NAMES_JA } from "./node-names.ja.js";

export interface DisplayNames {
  nodes: Readonly<Record<string, string>>;
  missionTypes: Readonly<Record<string, string>>;
}

export const DEFAULT_DISPLAY_NAMES: DisplayNames = {
  nodes: NODE_NAMES_JA,
  missionTypes: MISSION_TYPE_NAMES_JA,
};

// 完全一致だけを見る。対応が無い値は受け取った値を返す（R376）。
// Object.hasOwn を使うのは、経路から来た値が constructor のような鍵と重なっても引数の値を返すため
export function displayNodeName(value: string, names: DisplayNames = DEFAULT_DISPLAY_NAMES): string {
  return Object.hasOwn(names.nodes, value) ? names.nodes[value]! : value;
}

export function displayMissionName(value: string, names: DisplayNames = DEFAULT_DISPLAY_NAMES): string {
  return Object.hasOwn(names.missionTypes, value) ? names.missionTypes[value]! : value;
}
