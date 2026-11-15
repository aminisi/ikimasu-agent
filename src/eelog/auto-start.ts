import type { EeLogSnapshot } from "./types.js";

// 自動開始の条件（D11）。設定では id で選ぶ。利用者に条件の式を書かせず、名前付きの条件から選ばせる
export interface AutoStartCondition {
  id: string;
  label: string;
  test(s: EeLogSnapshot): boolean;
}

// 自動開始の条件の一覧（差し替え口）。C36 の回答Aで次の1件に確定。後から条件を足せる形のまま置く。
// ミッションのノードを選んだとき（MissionInfo の読み込み）や、ミッション種別で絞る条件は作らない
export const AUTO_START_CONDITIONS: ReadonlyArray<AutoStartCondition> = [
  {
    id: "lobby_with_vacancy",
    label: "ロビーで分隊に空きがあるとき",
    test: (s) => s.phase === "lobby" && s.currentPlayers < s.maxPlayers,
  },
];

// 選んだ id の条件のどれかを満たすか。一覧に無い id は読み飛ばす
export function matchesAutoStart(
  s: EeLogSnapshot,
  ids: readonly string[],
  conditions: ReadonlyArray<AutoStartCondition> = AUTO_START_CONDITIONS,
): boolean {
  return conditions.some((c) => ids.includes(c.id) && c.test(s));
}
