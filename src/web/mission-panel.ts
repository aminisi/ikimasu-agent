import {
  applyResets,
  isMissionEnabled,
  MISSION_DEFINITIONS,
  newMissionRecord,
  nextBoundary,
  type MissionDefinition,
  type MissionOp,
  type MissionRecord,
} from "../shared/missions.js";
import { messages } from "./messages.ja.js";
import type { MissionStore } from "./mission-store.js";

// 課題の欄（D82）。定義の一覧の順に1課題1行で並べ、行ったかどうかの課題は押すたびに済・未を切り替えるボタン、
// 残り回数の課題は「−」「残り n」「＋」にする（R162）。各行の右端の操作のまとまりの先頭に有効・無効の切り替え「行く」を置く（D88・R173・D102）。記録は引数の保存先にだけ置く。
// ローカル実行プログラムへ束ねて配る（T127）ので、window・localStorage を直接参照せず、引数の保存先と時計だけを使う。
// 描画は DOM API で行い、定義の表示名も textContent で入れる

// 区切りの予約を取り直す最大の間隔（D82）。端末のスリープで時計がずれても、次の予約で直る
export const BOUNDARY_RECHECK_MAX_MS = 60 * 60 * 1000;

export type MissionPanelClock = {
  now(): number;
  // 呼ぶときは clock から切り離して呼ぶ（window.setTimeout をそのまま渡せるように）
  setTimeout: typeof setTimeout;
  clearTimeout: typeof clearTimeout;
};

export type MissionPanel = {
  // 予約と待ち受けを解除する（テストの後始末用）
  stop(): void;
};

type Row = {
  def: MissionDefinition;
  item: HTMLLIElement;
  enable: HTMLButtonElement;
  toggle?: HTMLButtonElement;
  decrease?: HTMLButtonElement;
  remaining?: HTMLSpanElement;
  increase?: HTMLButtonElement;
};

function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(doc: Document, className: string, text: string, label: string): HTMLButtonElement {
  const node = el(doc, "button", className, text);
  node.type = "button";
  node.setAttribute("aria-label", label);
  return node;
}

export function createMissionPanel(root: HTMLElement, store: MissionStore, clock: MissionPanelClock): MissionPanel {
  const doc = root.ownerDocument;
  const { setTimeout: schedule, clearTimeout: cancel } = clock;

  const list = el(doc, "ul", "mission-list");
  const unavailable = el(doc, "p", "mission-unavailable", messages.missionUnavailable);
  unavailable.hidden = true;

  const rows: Row[] = MISSION_DEFINITIONS.map((def) => {
    const item = el(doc, "li", "mission-item");
    item.dataset.mission = def.id;
    // 行は左の表示名と右端の操作のまとまりの2つに分け、まとまりの中は「行く」→ 記録の操作の順に置く（D102）。
    // 「行く」は有効・無効の切り替え（D88）。無効の課題も行として残し、ここから有効に戻す
    const enable = button(doc, "mission-enable", messages.missionEnable, messages.missionEnableLabel(def.label));
    const recordGroup = el(doc, "span", "mission-record");
    const controls = el(doc, "span", "mission-controls");
    controls.append(enable, recordGroup);
    item.append(el(doc, "span", "mission-label", def.label), controls);
    list.append(item);
    if (def.kind === "done") {
      const toggle = button(doc, "mission-done", messages.missionNotDone, messages.missionDoneLabel(def.label));
      recordGroup.append(toggle);
      return { def, item, enable, toggle };
    }
    const decrease = button(doc, "mission-decrease", messages.missionDecreaseMark, messages.missionDecrease(def.label));
    const remaining = el(doc, "span", "mission-remaining");
    const increase = button(doc, "mission-increase", messages.missionIncreaseMark, messages.missionIncrease(def.label));
    recordGroup.append(decrease, remaining, increase);
    return { def, item, enable, decrease, remaining, increase };
  });

  root.append(el(doc, "h2", "mission-heading", messages.missionHeading), list, unavailable);

  let stopped = false;
  // 保存先の記録。無ければ null で、初期値を薄い表示で出す（D82 の Conditions）
  let record: MissionRecord | null = null;
  // 保存先が使えないと分かったら、操作の部品を隠して文言を出す
  let failed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // 操作は順に1件ずつ当てる（保存先が毎回読み直すので、先の操作の結果の上に次の操作を当てる）
  let applying: Promise<void> = Promise.resolve();

  // いまの時刻までの区切りを反映した値を出す。記録は書き換えない（保存は次の操作で行う）
  function render(): void {
    if (stopped) return;
    list.hidden = failed;
    unavailable.hidden = !failed;
    if (failed) return;
    const now = clock.now();
    const shown = record === null ? newMissionRecord(now) : applyResets(record, now);
    list.classList.toggle("mission-initial", record === null);
    for (const row of rows) {
      const { def } = row;
      // 無効の行は止めた値を薄く出し、記録の操作ボタンを使えなくする（D88。共有モジュールの側でも当てない — D87）
      const enabled = isMissionEnabled(shown, def.id);
      row.enable.setAttribute("aria-pressed", String(enabled));
      if (enabled) delete row.item.dataset.disabled;
      else row.item.dataset.disabled = "true";
      if (def.kind === "done") {
        const done = shown.done[def.id] === true;
        row.toggle!.textContent = done ? messages.missionDone : messages.missionNotDone;
        row.toggle!.setAttribute("aria-pressed", String(done));
        row.toggle!.disabled = !enabled;
      } else {
        const count = shown.counts[def.id] ?? def.initial;
        row.remaining!.textContent = messages.missionRemaining(count);
        row.decrease!.disabled = !enabled || count <= 0;
        row.increase!.disabled = !enabled || count >= def.max;
      }
    }
  }

  function fail(): void {
    failed = true;
    render();
  }

  // 操作は先の操作を当て終えた記録を見て決める（続けて押したときに古い表示から決めない）
  function apply(makeOp: () => MissionOp): void {
    applying = applying.then(async () => {
      if (stopped || failed) return;
      try {
        record = await store.apply(makeOp());
      } catch {
        fail();
        return;
      }
      render();
    });
  }

  // 次の毎日の区切り（毎週の区切りも同じ時刻に来る）で描き直す。予約は最大1時間ごとに取り直す
  function scheduleBoundary(): void {
    if (stopped) return;
    if (timer !== undefined) cancel(timer);
    const now = clock.now();
    const delay = Math.min(nextBoundary(now) - now, BOUNDARY_RECHECK_MAX_MS);
    timer = schedule(() => {
      timer = undefined;
      render();
      scheduleBoundary();
    }, delay);
  }

  // 当てる時点の表示（区切りを反映した値）。記録が無ければ初期値（全課題が有効）
  function current(): MissionRecord {
    const now = clock.now();
    return record === null ? newMissionRecord(now) : applyResets(record, now);
  }

  // 行ったかどうかと有効・無効は、当てる時点の表示を反転する
  const listeners = rows.map((row) => {
    const { def } = row;
    const onEnable = () =>
      apply(() => ({ type: "set_enabled", id: def.id, enabled: !isMissionEnabled(current(), def.id) }));
    row.enable.addEventListener("click", onEnable);
    const removeEnable = () => row.enable.removeEventListener("click", onEnable);
    if (def.kind === "done") {
      const onToggle = () => apply(() => ({ type: "set_done", id: def.id, done: current().done[def.id] !== true }));
      row.toggle!.addEventListener("click", onToggle);
      return () => {
        removeEnable();
        row.toggle!.removeEventListener("click", onToggle);
      };
    }
    const onDecrease = () => apply(() => ({ type: "adjust", id: def.id, delta: -1 }));
    const onIncrease = () => apply(() => ({ type: "adjust", id: def.id, delta: 1 }));
    row.decrease!.addEventListener("click", onDecrease);
    row.increase!.addEventListener("click", onIncrease);
    return () => {
      removeEnable();
      row.decrease!.removeEventListener("click", onDecrease);
      row.increase!.removeEventListener("click", onIncrease);
    };
  });

  // 別のタブで記録が変わったら描き直す（D82）
  const unsubscribe = store.subscribe((next) => {
    if (failed) return;
    record = next;
    render();
  });

  render();
  scheduleBoundary();
  // 読み込みも操作と同じ列に並べ、読み込みの前に押された操作の結果を古い記録で上書きしない
  applying = store.load().then(
    (loaded) => {
      record = loaded;
      render();
    },
    () => fail(),
  );

  return {
    stop: () => {
      stopped = true;
      if (timer !== undefined) cancel(timer);
      timer = undefined;
      unsubscribe();
      for (const remove of listeners) remove();
    },
  };
}
