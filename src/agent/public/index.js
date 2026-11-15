import { createMissionPanel } from "/mission-panel.js";
import { startObsTemplatePanel } from "/obs-template-panel.js";
import { createTagInput } from "/tag-input.js";
import { TEXT, connect, createAgentMissionStore, fitControlWindow, obsViewTokenOf, renderLifecycle, renderMode, renderObs, renderRecruitSlot, renderSendResult, renderSettings, renderSnapshot, renderStreamer, readSettings, takeAgentToken, withAgentToken } from "/view.js";

// 操作画面（D9）。「募集する」「止める」と設定の保存・OBS 表示 URL の作り直し（D25）を手元のローカル実行プログラムへ送り、
// 表示は /events で受けた値で書き換える
const root = document.getElementById("app");
const settingsResult = root.querySelector('[data-field="settings-result"]');
const extrasResult = root.querySelector('[data-field="extras-result"]');
const obsResult = root.querySelector('[data-field="obs-result"]');
const obsUrl = root.querySelector("#obs-url");

// Edge のアプリモードの窓で開いたときは、読み込みのたびに窓の大きさを 560×820 にそろえる（D29）
fitControlWindow(window);

// 起動ごとの合言葉（D44）。アドレスの ?k= から読んで消し、以後の要求に付ける
const token = takeAgentToken(window);

async function post(path, init = {}) {
  try {
    const res = await fetch(path, withAgentToken({ method: "POST", ...init }, token));
    return res.ok;
  } catch {
    return false;
  }
}

document.getElementById("start").addEventListener("click", () => post("/api/start"));

// 配信者のログイン（D123）。承認待ち・ログイン中の表示は /events の lifecycle の streamer で届く
const streamerNotice = root.querySelector('[data-field="streamer-notice"]');
document.getElementById("streamer-login").addEventListener("click", async () => {
  if (!(await post("/api/streamer/login"))) streamerNotice.textContent = TEXT.streamer.loginFailed;
});
document.getElementById("streamer-logout").addEventListener("click", async () => {
  if (!(await post("/api/streamer/logout"))) streamerNotice.textContent = TEXT.streamer.logoutFailed;
});
document.getElementById("stop").addEventListener("click", () => post("/api/stop"));

// 配信者用の動き（D135）。どちらの口を呼ぶかは renderMode がボタンの data-action に入れる。結果の状態は /events の lifecycle で届く
const sendResult = root.querySelector('[data-field="send-result"]');
document.getElementById("close").addEventListener("click", (e) => {
  void post(e.currentTarget.dataset.action === "reopen" ? "/api/reopen" : "/api/close");
});
document.getElementById("visibility").addEventListener("click", async (e) => {
  const ok = await post("/api/visibility", {
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ hidden: e.currentTarget.dataset.action !== "show" }),
  });
  if (!ok) sendResult.textContent = TEXT.visibilityFailed;
});

// 確認の後に作り直す。新しい URL は /events の lifecycle で届く
document.getElementById("obs-regenerate").addEventListener("click", async () => {
  if (!window.confirm(TEXT.obsRegenerateConfirm)) return;
  if (!(await post("/api/obs/regenerate"))) obsResult.textContent = TEXT.obsRegenerateFailed;
});

document.getElementById("obs-copy").addEventListener("click", async () => {
  obsUrl.focus();
  obsUrl.select();
  try {
    // 127.0.0.1 は安全な接続とみなされるので navigator.clipboard が使える
    await navigator.clipboard.writeText(obsUrl.value);
    obsResult.textContent = TEXT.copied;
  } catch {
    obsResult.textContent = TEXT.obsCopyManually;
  }
});

// 「募集に添える情報」のタグ欄（D31）。一覧画面と同じ候補つきの部品で、候補は同じ相対の /api/tags（手元の中継）から取る。
// 合言葉のヘッダはここで足す（部品は変えず、一覧画面の動作も変わらない）
const tagInput = createTagInput(document, { fetch: (input, init) => fetch(input, withAgentToken(init, token)) });
document.getElementById("tags").append(tagInput.element);

async function saveSettings(result = settingsResult) {
  const ok = await post("/api/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(readSettings(root, tagInput)),
  });
  result.textContent = ok ? "" : TEXT.settingsFailed;
}

// 配信URLの欄は入力を終えたとき（Enter・欄を離れたとき）の change で保存する。送るのは次の書き込みから（D26）。
// 募集する最大人数（D30）は選んだときに保存する
root.addEventListener("change", (e) => {
  if (e.target instanceof HTMLInputElement && (e.target.type === "checkbox" || e.target.id === "stream-url")) void saveSettings(e.target.id === "stream-url" ? extrasResult : settingsResult);
  if (e.target instanceof HTMLSelectElement && e.target.id === "recruit-max-players") void saveSettings();
});

// ひとことコメントとタグは「保存」で送る。送るのは次の書き込みから（D31）
document.getElementById("extras-save").addEventListener("click", () => void saveSettings(extrasResult));

// 課題の欄（D83）。一覧画面とドロップページと同じ部品で、記録はこのプログラムの agent.json に置く（ブラウザの記録とは別）
const missionStore = createAgentMissionStore({ fetch: (input, init) => fetch(input, init), token });
createMissionPanel(document.getElementById("mission-panel"), missionStore, { now: () => Date.now(), setTimeout, clearTimeout });

// OBS 表示のテンプレートの編集欄（D95・D100）。ドロップページと同じ部品で、送り先は手元の入口（中継が端末の鍵を付ける）、
// 認証は合言葉。表示用の文字列は lifecycle の OBS 表示の URL の末尾。サーバの URL の有無は起動中に変わらないので、
// 最初の lifecycle が届いてから置く（届く前に置くと、保存のボタンが押せないままになることがある）。
// 結び付け直し（viewTokenChanged）は呼ばない（プログラムの側が URL の作り直しの後に行う — D95）
const obsTemplateRoot = document.getElementById("obs-template-panel");
let obsViewToken = null;
let obsTemplatePanel = null;
function startObsTemplate() {
  obsTemplatePanel = startObsTemplatePanel(obsTemplateRoot, {
    request: (path, init) =>
      fetch(path, withAgentToken({ method: init.method, headers: { "Content-Type": "application/json" }, body: init.body }, token)),
    viewToken: () => obsViewToken,
    // サムネイルは手元の入口が中継する（D100 の表）。img 要素は合言葉を付けられないので、入口は Sec-Fetch-Dest で確かめる
    thumbnailSrc: (id) => `/api/obs/shared/${id}/thumbnail`,
  });
}

// 募集の枠は EE.log の値と設定の両方から作るので、最後に受けた値を持つ
let lastSnapshot = null;
let lastLifecycle = null;

renderSnapshot(root, null);
connect({
  token,
  onSnapshot: (event) => {
    lastSnapshot = event;
    renderSnapshot(root, event);
    renderRecruitSlot(root, lastSnapshot, lastLifecycle);
  },
  onLifecycle: (event) => {
    lastLifecycle = event;
    renderLifecycle(root, event);
    renderMode(root, event);
    renderRecruitSlot(root, lastSnapshot, lastLifecycle);
    renderSettings(root, event, tagInput);
    renderSendResult(root, event);
    renderObs(root, event);
    renderStreamer(root, event);
    missionStore.receive(event.missions);
    obsViewToken = obsViewTokenOf(event);
    if (obsTemplatePanel === null) startObsTemplate();
  },
  onConnection: (connected) => {
    root.querySelector('[data-field="connection"]').textContent = connected ? "" : TEXT.disconnected;
  },
});
