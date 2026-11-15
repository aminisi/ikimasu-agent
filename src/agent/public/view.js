// 操作画面の文言と描画（D9）。値はすべて textContent で入れ、innerHTML を使わない。
// 手元の OBS 表示ページはやめ、OBS 表示はサーバ経由にした（D25）
// 試験から ./public/view.js を読むときも解決できるよう、表示名は相対パスで読む（D186）
import { displayMissionName, displayNodeName } from "./display-names.js";

export const TEXT = {
  notFound: "EE.log が見つかりません",
  waiting: "EE.log を読み込んでいます",
  disconnected: "ローカル実行プログラムとの接続が切れています",
  phase: { unknown: "不明", lobby: "ロビー", in_mission: "ミッション中" },
  // 自分の募集の状態は3つで示す（R29。D11 の状態に対応）
  state: {
    idle: "募集していない",
    stopped: "募集していない",
    listed: "募集中",
    hidden_full: "満員で一時的に外した",
  },
  // 配信者用の動き（D135）の状態。文はドロップページの表（D134 の messages.listingLabels・streamerListingIdle）と同じ
  streamerState: {
    idle: "配信が始まると、自動で募集を掲載します",
    listed: "募集を掲載しています",
    closed: "募集を締め切っています（一覧には表示しています）",
    hidden: "一覧に表示していません",
  },
  // 配信者用の動きの idle のうち、EE.log を読み取っていないときとライブと確認できないとき（D182 / R371 / R372）。
  // notLive はドロップページの streamerListingNotLive と同じ文。notReading はドロップを促さない（プログラムは次の周期で確かめ直す — D9）
  streamerIdle: {
    notReading: "EE.log を読み取っていません。EE.log を読み取れるようになると、配信中に募集を掲載します",
    notLive: "配信を確認できていません。確認の対象は、Twitch はカテゴリ Warframe・言語が日本語の配信、YouTube は「Warframe 参加」の検索で見つかる日本語の配信です",
  },
  // 配信者用の動きの切り替えボタン（D135）
  close: { close: "募集停止", reopen: "募集を再開する" },
  visibility: { hide: "一覧に表示しない", show: "一覧に表示する" },
  visibilityFailed: "切り替えられませんでした。もう一度押してください",
  noMission: "（ミッション情報なし）",
  serverNotSet: "サーバの URL が設定されていないため、募集を送れません",
  sendFailed: "募集を送れませんでした",
  settingsFailed: "設定を保存できませんでした",
  // OBS 表示の欄（D25）
  obsServerNotSet: "サーバの URL が設定されていないため、OBS 表示は使えません",
  obsSendFailed: "OBS 表示用の情報をサーバへ送れませんでした。次の更新で送り直します",
  obsNotice: {
    regenerated: "URL を作り直しました。OBS のブラウザソースの URL を差し替えてください",
    // 起動時に agent.json の古い形の文字列を作り直した（D42）
    renewed: "OBS の URL が新しくなりました。OBS に設定し直してください",
    // 送り口が 409・403 を返した。文字列は変えていない（D42）
    rejected: "サーバがこの URL への送信を受け付けませんでした。OBS に設定した URL がこの欄の URL と同じか確かめ、直らなければ「URL を作り直す」を押してください",
  },
  obsRegenerateConfirm: "OBS に登録した URL が使えなくなります。URL を作り直しますか？",
  obsRegenerateFailed: "URL を作り直せませんでした",
  copied: "コピーしました",
  // 配信者のログインの欄（D123）
  streamer: {
    loggedOut: "ログインしていません。ログインすると、募集に自分の Twitch のチャンネルが配信URLとして載ります",
    loggedIn: (displayName, login) => `${displayName}（${login}）としてログインしています`,
    pending: "ブラウザでの承認を待っています",
    // 承認待ちの合言葉に添える（D126: 承認のページは合言葉を打ち込む形）
    pendingGuide: "開いたブラウザの画面にこの合言葉を打ち込んでください",
    serverNotSet: "サーバの URL が設定されていないため、ログインできません",
    notice: {
      expired: "配信者のログインが切れました。もう一度ログインしてください",
      timeout: "承認されないまま合言葉の期限が切れました。もう一度ログインしてください",
      failed: "ログインできませんでした。時間をおいてもう一度ログインしてください",
    },
    loginFailed: "ログインを始められませんでした。時間をおいてもう一度押してください",
    logoutFailed: "ログアウトできませんでした",
  },
  obsCopyManually: "コピーできませんでした。URL の欄の文字列を選んで手でコピーしてください",
};

export function phaseLabel(phase) {
  return TEXT.phase[phase] ?? TEXT.phase.unknown;
}

// mode を持たない lifecycle（印の無い今の動き）は classic として読む
export function stateLabel(state, mode = "classic") {
  if (mode === "streamer") return TEXT.streamerState[state] ?? TEXT.streamerState.idle;
  return TEXT.state[state] ?? TEXT.state.idle;
}

export function missionLabel(snapshot) {
  if (!snapshot) return TEXT.noMission;
  // 空でない値だけを描画の直前で表示名へ変換する。対応が無い値はそのまま出る（D186 / R374〜R376）
  const present = (v) => typeof v === "string" && v !== "";
  const parts = [];
  if (present(snapshot.missionName)) parts.push(displayMissionName(snapshot.missionName));
  if (present(snapshot.nodeName)) parts.push(displayNodeName(snapshot.nodeName));
  return parts.length > 0 ? parts.join(" / ") : TEXT.noMission;
}

export function squadCountLabel(snapshot) {
  if (!snapshot) return "";
  return `${snapshot.currentPlayers} / ${snapshot.maxPlayers}`;
}

// 募集の枠「現在の人数 / 募集する最大人数」（D30）。募集する最大人数は EE.log の最大人数を設定値で小さくした値
export function recruitSlotLabel(snapshot, recruitMaxPlayers) {
  if (!snapshot) return "";
  const max = recruitMaxPlayers == null ? snapshot.maxPlayers : Math.min(snapshot.maxPlayers, recruitMaxPlayers);
  return `${snapshot.currentPlayers} / ${max}`;
}

// 募集の欄の募集の枠。EE.log の値（snapshot）と設定（lifecycle）の両方から作るので、最後に受けた両方を渡す
export function renderRecruitSlot(root, snapshotEvent, lifecycleEvent) {
  const el = root.querySelector('[data-field="recruit-slot"]');
  if (el) el.textContent = recruitSlotLabel(snapshotEvent?.snapshot ?? null, lifecycleEvent?.settings.recruitMaxPlayers ?? null);
}

// 分隊名簿を ul の中へ1人1行で入れ直す
export function renderRoster(list, members) {
  const doc = list.ownerDocument;
  list.replaceChildren(
    ...(members ?? []).map((name) => {
      const li = doc.createElement("li");
      li.textContent = name;
      return li;
    }),
  );
}

// 4種の情報（R29）を data-field の付いた要素へ入れる。root の中の要素だけを書き換える
export function renderSnapshot(root, event) {
  const snapshot = event?.snapshot ?? null;
  const set = (field, text) => {
    const el = root.querySelector(`[data-field="${field}"]`);
    if (el) el.textContent = text;
  };
  set("notice", !event ? TEXT.waiting : event.found ? "" : TEXT.notFound);
  set("mission", missionLabel(snapshot));
  set("phase", snapshot ? phaseLabel(snapshot.phase) : "");
  set("squad-count", squadCountLabel(snapshot));
  const roster = root.querySelector('[data-field="roster"]');
  if (roster) renderRoster(roster, snapshot?.squadMembers);
}

// mode streamer・状態 idle の文言を、読み取りの有無と最後のライブの結果で選ぶ（D182）
function streamerIdleLabel(event) {
  if (!event.reading) return TEXT.streamerIdle.notReading;
  if (event.lastLive === false) return TEXT.streamerIdle.notLive;
  return TEXT.streamerState.idle;
}

export function renderLifecycle(root, event) {
  const el = root.querySelector('[data-field="state"]');
  if (!el) return;
  if (!event) {
    el.textContent = "";
    return;
  }
  el.textContent = event.mode === "streamer" && event.state === "idle" ? streamerIdleLabel(event) : stateLabel(event.state, event.mode);
}

// 配信者用の動き（D135）のボタンの出し分け。mode streamer のときは「募集する」「止める」と自動開始・空きで戻す設定を隠し、
// 「募集停止／募集を再開する」と「一覧に表示しない／一覧に表示する」を出す。押したときの口はボタンの data-action に入れる
// （#close は close・reopen、#visibility は hide・show）。mode classic（印が空）なら今の画面のまま
export function renderMode(root, event) {
  if (!event) return;
  const streamer = event.mode === "streamer";
  const hide = (el, hidden) => {
    if (el) el.hidden = hidden;
  };
  for (const id of ["start", "stop", "conditions"]) hide(root.querySelector(`#${id}`), streamer);
  // チェックボックスは文言の label ごと隠す
  for (const id of ["auto-return", "auto-start"]) {
    const input = root.querySelector(`#${id}`);
    hide(input, streamer);
    hide(input?.closest("label"), streamer);
  }
  const close = root.querySelector("#close");
  if (close) {
    close.hidden = !streamer;
    const action = event.state === "closed" ? "reopen" : "close";
    close.dataset.action = action;
    close.textContent = TEXT.close[action];
    close.disabled = event.state !== "listed" && event.state !== "closed";
  }
  const visibility = root.querySelector("#visibility");
  if (visibility) {
    visibility.hidden = !streamer;
    const action = event.state === "hidden" ? "show" : "hide";
    visibility.dataset.action = action;
    visibility.textContent = TEXT.visibility[action];
  }
}

// 保存した値が前回に欄へ入れた値から変わったか。変わっていれば今回の値を覚えて true を返す。
// 保存ボタンで送る欄（ひとことコメント・タグ — D31）は、保存した値が変わったときだけ書き換え、
// 別の設定の保存や送信の結果で届いた lifecycle で保存前の入力を戻さない
export function takeSavedChange(el, value) {
  const json = JSON.stringify(value);
  if (el.dataset.saved === json) return false;
  el.dataset.saved = json;
  return true;
}

// 設定欄と「募集に添える情報」の欄（操作画面）。自動開始の条件は lifecycle で受けた一覧から作る。
// tagInput は候補つきのタグ入力の部品（D31。/tag-input.js の createTagInput）
export function renderSettings(root, event, tagInput) {
  if (!event) return;
  const autoReturn = root.querySelector("#auto-return");
  const autoStart = root.querySelector("#auto-start");
  const box = root.querySelector("#conditions");
  if (autoReturn) autoReturn.checked = event.settings.autoReturn;
  if (autoStart) autoStart.checked = event.settings.autoStart;
  // 入力中の欄は書き換えない（入れている途中の値が、保存前の値で戻らないように）
  const streamUrl = root.querySelector("#stream-url");
  if (streamUrl && streamUrl.ownerDocument.activeElement !== streamUrl) streamUrl.value = event.settings.streamUrl ?? "";
  // 募集する最大人数（D30）。null は「分隊の上限のまま」の空の値
  const recruitMax = root.querySelector("#recruit-max-players");
  if (recruitMax) recruitMax.value = event.settings.recruitMaxPlayers == null ? "" : String(event.settings.recruitMaxPlayers);
  // ひとことコメントとタグ（D31）
  const comment = root.querySelector("#comment");
  if (comment && takeSavedChange(comment, event.settings.comment ?? "")) comment.value = event.settings.comment ?? "";
  const tags = root.querySelector("#tags");
  if (tags && tagInput && takeSavedChange(tags, event.settings.tags ?? [])) tagInput.setTags(event.settings.tags ?? []);
  if (!box) return;
  const ids = event.conditions.map((c) => c.id).join("\n");
  if (box.dataset.ids !== ids) {
    const doc = box.ownerDocument;
    box.replaceChildren(
      ...event.conditions.map((c) => {
        const label = doc.createElement("label");
        const input = doc.createElement("input");
        input.type = "checkbox";
        input.name = "condition";
        input.value = c.id;
        label.append(input, doc.createTextNode(` ${c.label}`));
        const line = doc.createElement("div");
        line.append(label);
        return line;
      }),
    );
    box.dataset.ids = ids;
  }
  for (const input of box.querySelectorAll('input[name="condition"]')) {
    input.checked = event.settings.autoStartConditions.includes(input.value);
  }
}

// 設定欄と「募集に添える情報」の欄の今の値を PUT /api/settings の本文の形で読む。
// タグは部品が持っている値（D31）。部品が無ければ tags を含めない（今の値を変えない）
export function readSettings(root, tagInput) {
  const settings = {
    autoReturn: root.querySelector("#auto-return").checked,
    autoStart: root.querySelector("#auto-start").checked,
    autoStartConditions: [...root.querySelectorAll('#conditions input[name="condition"]')]
      .filter((input) => input.checked)
      .map((input) => input.value),
    streamUrl: root.querySelector("#stream-url").value.trim(),
    recruitMaxPlayers: readRecruitMaxPlayers(root),
    comment: root.querySelector("#comment").value.trim(),
  };
  if (tagInput) settings.tags = tagInput.tags();
  return settings;
}

function readRecruitMaxPlayers(root) {
  const value = root.querySelector("#recruit-max-players").value;
  return value === "" ? null : Number(value);
}

// 書き込み口への送信の結果（操作画面）。失敗とサーバ未設定だけを出す
export function renderSendResult(root, event) {
  const el = root.querySelector('[data-field="send-result"]');
  if (!el || !event) return;
  if (!event.serverConfigured) el.textContent = TEXT.serverNotSet;
  else if (event.lastSend && !event.lastSend.ok) el.textContent = `${TEXT.sendFailed}（${event.lastSend.error}）`;
  else el.textContent = "";
}

// 配信者のログインの欄（D123・D126）。ログイン中の表示・承認待ちの合言葉と打ち込みの案内・知らせとボタンの出し分け。印そのものは届かない
export function renderStreamer(root, event) {
  if (!event) return;
  const streamer = event.streamer ?? { login: null, displayName: null, pending: null, notice: null };
  const set = (field, text) => {
    const el = root.querySelector(`[data-field="${field}"]`);
    if (el) el.textContent = text;
  };
  const loggedIn = streamer.login !== null;
  const pending = streamer.pending;
  let status;
  if (!event.serverConfigured) status = TEXT.streamer.serverNotSet;
  else if (loggedIn) status = TEXT.streamer.loggedIn(streamer.displayName ?? streamer.login, streamer.login);
  else if (pending) status = TEXT.streamer.pending;
  else status = TEXT.streamer.loggedOut;
  set("streamer-status", status);
  const box = root.querySelector('[data-field="streamer-pending"]');
  if (box) box.hidden = !pending;
  set("streamer-guide", pending ? TEXT.streamer.pendingGuide : "");
  set("streamer-code", pending?.userCode ?? "");
  set("streamer-verify-url", pending?.verifyUrl ?? "");
  set("streamer-notice", streamer.notice ? (TEXT.streamer.notice[streamer.notice] ?? "") : "");
  const login = root.querySelector("#streamer-login");
  if (login) {
    login.hidden = loggedIn;
    login.disabled = !event.serverConfigured || Boolean(pending);
  }
  const logout = root.querySelector("#streamer-logout");
  if (logout) logout.hidden = !loggedIn && !pending;
}

// 起動ごとの合言葉（D44）。窓を開く URL の ?k= で届く
export const AGENT_TOKEN_QUERY = "k";
export const AGENT_TOKEN_HEADER = "X-Ikimasu-Agent-Token";
export const AGENT_TOKEN_STORAGE_KEY = "ikimasu-agent-token";

// アドレスの k を sessionStorage へ移し、history.replaceState でアドレスから消す。
// k が無ければ（再読み込みのあと）sessionStorage から読む。どちらにも無ければ null
// win は location・history・sessionStorage を持つもの（ページでは window）
export function takeAgentToken(win) {
  const url = new URL(win.location.href);
  const token = url.searchParams.get(AGENT_TOKEN_QUERY);
  if (token === null) {
    try {
      return win.sessionStorage.getItem(AGENT_TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  }
  try {
    win.sessionStorage.setItem(AGENT_TOKEN_STORAGE_KEY, token);
  } catch {
    // 置けなくてもこの読み込みのあいだは使える
  }
  url.searchParams.delete(AGENT_TOKEN_QUERY);
  win.history.replaceState(win.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  return token;
}

// fetch の init に合言葉のヘッダを足す。合言葉が無ければそのまま返す
export function withAgentToken(init, token) {
  if (!token) return init;
  const headers = new Headers(init?.headers);
  headers.set(AGENT_TOKEN_HEADER, token);
  return { ...init, headers };
}

// 課題の欄（/mission-panel.js の createMissionPanel — D83）の保存先。記録はローカル実行プログラムの agent.json にあり、
// 読み込みは /events の lifecycle の missions の最新値、操作は POST /api/missions、他からの変化の通知は /events で受ける。
// lifecycle を受けるたびに receive(event.missions) を呼ぶ。最初の lifecycle が届くまで load は待つ。
// fetchImpl は fetch と同じ形のもの（ページでは window.fetch）
export function createAgentMissionStore({ fetch: fetchImpl, token }) {
  let latest = null;
  let received = false;
  let latestJson = "null";
  const waiting = [];
  const listeners = new Set();
  return {
    receive(missions) {
      const value = missions ?? null;
      const json = JSON.stringify(value);
      const first = !received;
      const changed = json !== latestJson;
      latest = value;
      latestJson = json;
      received = true;
      if (first) for (const resolve of waiting.splice(0)) resolve(value);
      else if (changed) for (const listener of listeners) listener(value);
    },
    load() {
      return received ? Promise.resolve(latest) : new Promise((resolve) => waiting.push(resolve));
    },
    // 当てた記録を返す。届かない・2xx でなければ失敗する（欄は保存できない旨の文言に切り替わる）
    async apply(op) {
      const res = await fetchImpl(
        "/api/missions",
        withAgentToken({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(op) }, token),
      );
      if (!res.ok) throw new Error(`http_${res.status}`);
      const record = await res.json();
      latest = record;
      latestJson = JSON.stringify(record);
      return record;
    },
    subscribe(onChange) {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
  };
}

// /events へつなぐ。切れたら EventSource が自動でつなぎ直す。合言葉はクエリ k で送る（EventSource はヘッダを付けられない — D44）
export function connect({ token, onSnapshot, onLifecycle, onConnection }) {
  const source = new EventSource(token ? `/events?${AGENT_TOKEN_QUERY}=${encodeURIComponent(token)}` : "/events");
  source.addEventListener("snapshot", (e) => onSnapshot(JSON.parse(e.data)));
  source.addEventListener("lifecycle", (e) => onLifecycle(JSON.parse(e.data)));
  source.addEventListener("open", () => onConnection?.(true));
  source.addEventListener("error", () => onConnection?.(false));
  return source;
}

// OBS 表示の欄（操作画面 — D25）。URL と、作り直し・送信の失敗の知らせを出す
// OBS 表示の URL の末尾の表示用の文字列（D95 の表: 窓のテンプレートの編集欄の viewToken）。サーバの URL が無ければ null
export function obsViewTokenOf(event) {
  const url = event?.obs?.url;
  if (typeof url !== "string") return null;
  try {
    const token = new URL(url).pathname.split("/").pop();
    return token ? decodeURIComponent(token) : null;
  } catch {
    return null;
  }
}

export function renderObs(root, event) {
  if (!event) return;
  const obs = event.obs;
  const input = root.querySelector("#obs-url");
  if (input) input.value = obs.url ?? "";
  for (const id of ["obs-copy", "obs-regenerate"]) {
    const button = root.querySelector(`#${id}`);
    if (button) button.disabled = obs.url === null;
  }
  const el = root.querySelector('[data-field="obs-result"]');
  if (!el) return;
  if (obs.url === null) el.textContent = TEXT.obsServerNotSet;
  // 409・403 は送り直しで直らないので、送信の失敗ではなく知らせ（rejected）を出す（D42）
  else if (obs.lastSend && !obs.lastSend.ok && obs.lastSend.status !== 409 && obs.lastSend.status !== 403) el.textContent = `${TEXT.obsSendFailed}（${obs.lastSend.error}）`;
  else if (obs.notice) el.textContent = TEXT.obsNotice[obs.notice];
  else el.textContent = "";
}

// 操作画面の窓の大きさ（D29。main.ts の CONTROL_WINDOW_SIZE と同じ値）
export const CONTROL_WINDOW_WIDTH = 560;
export const CONTROL_WINDOW_HEIGHT = 820;

// Edge のアプリモードの窓（display-mode: standalone）で開いたときだけ、窓の大きさを 560×820 にそろえる。
// Edge がすでに動いていると --window-size が効かず、最後に使った窓の大きさで開くため
// （CTX - Microsoft Edge アプリモード #5）。普通のタブでは resizeTo が効かないので呼ばない。
// win は matchMedia と resizeTo を持つもの（ページでは window）。そろえたら true を返す
export function fitControlWindow(win) {
  if (!win.matchMedia("(display-mode: standalone)").matches) return false;
  win.resizeTo(CONTROL_WINDOW_WIDTH, CONTROL_WINDOW_HEIGHT);
  return true;
}
