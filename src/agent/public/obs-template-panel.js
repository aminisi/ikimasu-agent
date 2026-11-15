// 生成物。編集しない。src/web/obs-template-panel.ts を node scripts/build-agent-obs-template-panel.mjs で束ねたもの（D95・D100）

// src/shared/obs-template.ts
var OBS_TEMPLATE_FIELDS = [
  "notice",
  "info",
  "mission",
  "phase",
  "squad-count",
  "roster",
  "state",
  "missions",
  "mission-list",
  // 異常ダメージの欄（D227）。既定のテンプレートには入れず、使いたい配信者が自分のテンプレートに書く（C665 の回答B）
  "damage"
];
var OBS_DAMAGE_MINUTES = { min: 1, max: 60, default: 15 };
var OBS_DAMAGE_COUNT = { min: 1, max: 20, default: 3 };
var OBS_DAMAGE_ATTRIBUTES = ["data-damage-mode", "data-minutes", "data-count"];
var DAMAGE_NUMBER = /^[1-9][0-9]?$/;
function damageNumber(value, range) {
  if (value === void 0) return range.default;
  if (!DAMAGE_NUMBER.test(value)) return null;
  const n = Number(value);
  return n >= range.min && n <= range.max ? n : null;
}
function parseDamageSettings(attrs) {
  const get = (name) => Object.hasOwn(attrs, name) ? attrs[name] : void 0;
  if (get("data-field") !== "damage") return null;
  const mode = get("data-damage-mode");
  if (mode === "self-max" || mode === "squad-max") {
    if (get("data-count") !== void 0) return null;
    const minutes = damageNumber(get("data-minutes"), OBS_DAMAGE_MINUTES);
    return minutes === null ? null : { mode, minutes };
  }
  if (mode === "self-log" || mode === "squad-log") {
    if (get("data-minutes") !== void 0) return null;
    const count = damageNumber(get("data-count"), OBS_DAMAGE_COUNT);
    return count === null ? null : { mode, count };
  }
  return null;
}
var OBS_TEMPLATE_TAGS = [
  "div",
  "span",
  "p",
  "ul",
  "ol",
  "li",
  "strong",
  "em",
  "b",
  "i",
  "small",
  "br",
  "h1",
  "h2",
  "h3"
];
function isObsTemplateField(value) {
  return OBS_TEMPLATE_FIELDS.includes(value);
}
function isObsTemplateTag(value) {
  return OBS_TEMPLATE_TAGS.includes(value);
}
var OBS_SHARED_TEMPLATE_NAME_MAX = 40;
var CONTROL_CHARACTER = /\p{Cc}/u;
function normalizeSharedTemplateName(value) {
  if (value === void 0 || value === null) return { ok: true, name: null };
  if (typeof value !== "string") return { ok: false };
  const name = value.trim();
  if (name === "") return { ok: true, name: null };
  if ([...name].length > OBS_SHARED_TEMPLATE_NAME_MAX || CONTROL_CHARACTER.test(name)) return { ok: false };
  return { ok: true, name };
}

// src/web/messages.ja.ts
var JUDGE_REJUDGE_NOTICE = "その配信サイトの配信者は次の取り込みで判定し直しになります";
var messages = {
  pageTitle: "Warframe参加型イキマスス",
  heading: "Warframe参加型イキマスス",
  // 見出しの横に添える説明文（D70）。題名・見出し・説明文は参加型に絞った文面（D115）
  headingDescription: "Warframeの参加型一覧です。参加型配信時に内部ログEE.logを分析してゲームの状況をOBSやこのサイトに表示することもできます",
  // 末尾の footer の2つのリンク（D165 / R325）。index.html・eelog.html・templates.html の footer へ各ページのスクリプトが入れる
  privacyLink: "プライバシーポリシー",
  termsLink: "利用規約",
  // 絞り込みの2つのボタン（D5 / D114）
  filterVacancy: "空きあり",
  filterNotInMission: "ミッション中じゃない",
  // タグの利用回数つきの表示と、候補つきのタグ入力の部品（D23）
  tagWithCount: (tag, count) => `${tag}（${count}）`,
  tagInput: "タグ",
  tagInputPlaceholder: "タグを入力して Enter",
  tagCandidates: "タグの候補",
  tagRemove: (tag) => `タグ「${tag}」を外す`,
  tagRemoveMark: "×",
  // 一覧画面の上に固定する自分の募集欄（D21）
  manualHeading: "自分の募集",
  manualOpen: "手動で募集を出す",
  // 見出しの帯から EE.log 連動ページ（ドロップページ）へのリンク。ログインがあれば連携済みの印の有無にかかわらずこの文言（D124）
  manualStreamSettingsLink: "配信設定",
  // 見出しの帯の配信者用の項目を入れた枠つきの箱の先頭の見出しと、その箱の aria-label（D169）。説明文は添えない（C535）
  manualStreamerSection: "配信者向け",
  // ログインが無いときの見出しの帯の、箱を見せるボタンと箱を畳むボタン（D170）
  manualStreamerEnable: "配信者向け機能を有効にする",
  manualStreamerDisable: "配信者向け機能を無効にする",
  // ログインしていないサービスごとのログインの入口。見出しの帯のリンクと EE.log 連動ページのボタンで使う（D157）
  loginTwitch: "Twitch でログイン",
  loginYouTube: "YouTube でログイン",
  // EE.log 連動ページのログイン中のチャンネル（Twitch は表示名、YouTube はチャンネル名 — D157）
  linkedChannel: (service, name) => `${service}: ${name}`,
  // 見出しの帯の「配信設定」の右隣のボタンと、押したときの確認・送れなかったときの知らせ（D124）
  manualLogout: "ログアウト",
  manualLogoutConfirm: "ログアウトしますか？",
  manualLogoutFailed: "ログアウトできませんでした。もう一度押してください",
  manualSubmit: "募集する",
  manualCancel: "取り消す",
  manualPlayerId: "プレイヤーID",
  manualStatus: "状態",
  manualStatusUnselected: "選んでください",
  manualMissionName: "ミッション名",
  manualCurrentPlayers: "現在の人数",
  manualMaxPlayers: "最大人数",
  manualNodeName: "ノード名",
  manualComment: "ひとことコメント",
  manualTags: "タグ",
  manualRequiredMark: "（必須）",
  manualRequired: "プレイヤーID・状態・ミッション名・現在の人数を入力してください",
  manualRemaining: (time) => `残り ${time}`,
  manualExtend: "まだ募集中",
  manualEdit: "修正",
  manualWithdraw: "取り下げる",
  manualExpired: "募集の期限が切れ、一覧から外れました",
  manualRelist: "もう一度募集する",
  manualTitleWarning: "【残り1分】",
  manualSendFailed: "募集をサーバへ送れませんでした。もう一度押してください",
  manualRateLimited: "短い間に送りすぎています。しばらく待ってからもう一度押してください",
  manualLoadFailed: "自分の募集を読み込めませんでした。掲載中なら一覧には出ています",
  manualInvalidField: (label) => `「${label}」の値を受け付けられませんでした。入力を見直してください`,
  // 入口が 400 で返す field ごとの呼び名
  manualFieldLabels: {
    playerId: "プレイヤーID",
    status: "状態",
    missionName: "ミッション名",
    currentPlayers: "現在の人数",
    maxPlayers: "最大人数",
    nodeName: "ノード名",
    streamUrl: "配信URL",
    comment: "ひとことコメント",
    tags: "タグ"
  },
  // 自分の募集欄の下に置く課題の欄（D82）。課題の表示名は定義の一覧（src/shared/missions.ts）の label を使う
  missionHeading: "今週・今日の課題",
  missionDone: "済",
  missionNotDone: "未",
  missionRemaining: (count) => `残り ${count}`,
  missionDecreaseMark: "−",
  missionIncreaseMark: "＋",
  // 課題ごとの有効・無効の切り替え（D88）。有効な課題が募集者の行くつもりのある課題（D87）
  missionEnable: "行く",
  // ボタンの読み上げ名（押した状態は aria-pressed で伝える）
  missionDoneLabel: (label) => `${label}を済にする`,
  missionDecrease: (label) => `${label}の残りを1減らす`,
  missionIncrease: (label) => `${label}の残りを1増やす`,
  missionEnableLabel: (label) => `${label}に行く`,
  missionUnavailable: "このブラウザでは課題の記録を保存できません",
  // ゲームの状態と経路の呼び名（値は取得口の status / source）。ゲームの状態は全経路で共通（D59 / R118）
  statusLabels: {
    recruiting: "待機中",
    in_mission: "ミッション中",
    unknown: "不明"
  },
  // 締め切りの行の状態の欄（ゲームの状態の代わりに出す — D132 / R257）
  statusClosed: "募集締め切り",
  sourceLabels: {
    stream: "配信",
    eelog: "EE.log",
    manual: "手動"
  },
  // 一覧の2つの表の見出しと、表が空のときの文言（D59。上の表の呼び名は D70、見出しは D112 / R214）
  streamTableTitle: "Twitch参加型配信",
  otherTableTitle: "通常の募集",
  streamTableEmpty: "参加型配信はありません",
  otherTableEmpty: "通常の募集はありません",
  // Twitch の表と通常の募集の表の間に置く YouTube の表の見出しと、表が空のときの文言（D154 / R292）。
  // 空のときの文言は Twitch の表と同じにする（D161 / R315）
  youtubeTableTitle: "YouTube参加型配信",
  youtubeTableEmpty: "参加型配信はありません",
  // Twitch と YouTube の表の見出しの右に置く取り込みの間隔と、最終更新の時刻・経過（D159 / R308 / R309 / R310）。
  // 経過は分と秒で出し、60分を超えても時間へ繰り上げない。60秒未満は秒だけで出す（D168 / R330）
  streamCrawlInterval: "（5分ごと更新）",
  youtubeCrawlInterval: "（15分ごと更新）",
  crawlUpdated: (time, elapsed) => `最終更新 ${time}（${elapsed}前）`,
  crawlElapsed: (minutes, seconds) => `${minutes}分${seconds}秒`,
  crawlElapsedSeconds: (seconds) => `${seconds}秒`,
  // 上の表の見出しの右に置く並べ替えのボタン群（D113 / R217）。選ばれている項目のボタンに今の向きの印を添え、
  // 読み上げには「項目名（向き）」を使う（D160 / R314）
  sortGroup: "並べ替え",
  sortKeyLabels: {
    open: "参加可能人数",
    viewers: "視聴者数",
    duration: "配信時間"
  },
  sortOrderMarks: {
    desc: "▼",
    asc: "▲"
  },
  sortOrderNames: {
    desc: "降順",
    asc: "昇順"
  },
  sortKeyAriaLabel: (label, order) => `${label}（${order}）`,
  // 一覧の列の見出し
  // 配信の募集の表の先頭の画像の列（D66）
  columnThumbnail: "画像",
  // YouTube の表の先頭の埋め込みの列（D154）。見出しは Twitch の表の画像の列とそろえる
  columnEmbed: "画像",
  columnStreamer: "配信者名",
  columnPlayerId: "プレイヤーID",
  columnStatus: "ゲームの状態",
  columnMission: "ミッション・ノード",
  columnPlayers: "参加人数",
  columnSource: "経路",
  columnStream: "配信",
  columnComment: "コメント",
  // 上の表（配信の募集）で comment を出す列の見出しと、視聴者数の列の見出し（D110 / R208 / R210）
  columnTitle: "タイトル",
  columnViewers: "視聴者数",
  columnTags: "タグ",
  columnUpdated: "更新",
  columnWis: "wis",
  // 下の表（EE.log と手動の募集）の課題の残りの列（D85）。課題の表示名は定義の一覧（src/shared/missions.ts）の label を使う
  columnMissions: "残りの課題",
  missionsAllDone: "すべて完了",
  missionsSeparator: "・",
  missionsRemaining: (label, count) => `${label} 残り ${count}`,
  // 一覧の1行
  playerIdUnknown: "（不明）",
  players: (current, max) => `${current ?? "?"}／${max}`,
  // 参加人数の呼び名（D59 / R117）と、人数を括弧で添えた表示
  participationLabels: {
    unknown: "不明",
    full: "満員",
    open: "参加可"
  },
  participationWithPlayers: (label, current, max) => `${label}（${current ?? "?"}／${max}）`,
  // 上の表で1つ前の取り込みの書き込みを持つ行の参加人数。前回・今回の人数が空なら「?」（D110 / R212）
  participationWithPrevious: (label, previous, current, max) => `${label}（${previous ?? "?"}→${current ?? "?"}／${max}）`,
  // 視聴者数は3桁ごとに「,」で区切る（D110 / R210）
  viewerCount: (count) => String(count).replace(/\B(?=(\d{3})+(?!\d))/g, ","),
  // 上の表の視聴者数の後ろに添える配信開始からの経過時間。1時間未満は分だけ、日には繰り上げない（D112 / R216）
  streamDuration: (minutes) => minutes < 60 ? `（${minutes}分）` : `（${Math.floor(minutes / 60)}時間${minutes % 60}分）`,
  streamLink: "配信を開く",
  // 配信URLのホストが Twitch のときのリンクの文言と、配信の画像の代替文字（D66 / R125 / R126）
  streamLinkTwitch: "Twitch で開く",
  thumbnailAlt: "Twitch の配信画面",
  // 前回・前々回の画像の代替文字と、拡大の重ね表示の名前（D74）
  thumbnailAltPrevious: "Twitch の配信画面（前回）",
  thumbnailAltBeforePrevious: "Twitch の配信画面（前々回）",
  thumbnailZoomLabel: "拡大した配信画面",
  // YouTube の表の埋め込みの再生画面の名前と、埋め込みを許していない配信の行に置くリンクの文言（D154 / R294 / R295）
  embedTitle: "YouTube の配信の再生画面",
  youtubeOpen: "YouTube で開く",
  // 経路が配信の募集で、サムネイルの読取りから入った値の横に出す印（D19）
  thumbnailEstimate: "サムネイルから推定",
  elapsedSeconds: (seconds) => `${seconds}秒前`,
  elapsedMinutes: (minutes) => `${minutes}分前`,
  elapsedHours: (hours) => `${hours}時間前`,
  loadFailed: "募集一覧を読み込めませんでした。しばらくすると自動で読み込み直します",
  // wis のコピー欄（D6）
  openWis: "wisをコピー",
  wisMessage: "メッセージ",
  copy: "コピー",
  saveDefault: "既定文として保存",
  copied: "コピーしました",
  copyManually: "コピーできませんでした。下の文字列を選んで手でコピーしてください",
  manualCopyField: "コピーする文字列",
  defaultSaved: "既定文を保存しました",
  saveUnavailable: "このブラウザでは既定文を保存できません",
  // サービスの既定文。文面は仮の値で、確定は未解決の質問候補に回している（D6）
  defaultWisMessage: "募集を見ました。参加させてください",
  // ドロップページ /eelog（D12）
  eelogPageTitle: "ikimasu_s EE.log から募集する",
  eelogHeading: "EE.log から募集する",
  // /eelog（配信者用）の見出しとタブの題名（D134 / R251）。/eelog/manual は上の2つのまま
  streamSettingsPageTitle: "ikimasu_s 配信設定",
  streamSettingsHeading: "配信設定",
  // 見出しの帯の右端の募集一覧 / へのリンク（D144 / R277）。eelog.html に同じ文言を静的に書き、/eelog/manual にも出る
  streamSettingsTopLink: "TOP",
  dropHint: "Warframe の EE.log（%LOCALAPPDATA%\\Warframe\\EE.log）をここへドロップしてください",
  readingFile: (name) => `読み取り中: ${name}`,
  currentState: "現在の状態",
  statePlayerId: "プレイヤーID",
  statePhase: "状態",
  statePlayers: "人数",
  stateMission: "ミッション",
  phaseLabels: {
    unknown: "不明",
    lobby: "ロビー",
    in_mission: "ミッション中"
  },
  // 状態機械の状態（D11）の呼び名
  listingLabels: {
    idle: "募集していません",
    listed: "募集を掲載しています",
    hidden_full: "満員のため一覧から外しています。空きが出るのを待っています",
    stopped: "募集を止めました",
    // ここから配信者用の動き（D133・D134）の状態
    closed: "募集を締め切っています（一覧には表示しています）",
    hidden: "一覧に表示していません"
  },
  // 配信者用の動きの idle（ライブでない）の呼び名（D134）
  streamerListingIdle: "配信が始まると、自動で募集を掲載します",
  // 配信者用の動きの idle のうち、EE.log を読み取っていないときとライブと確認できないときの呼び名（D182 / R371 / R372）
  streamerListingNotReading: "EE.log を読み取っていません。EE.log をドロップすると、配信中に募集を掲載します",
  streamerListingNotLive: "配信を確認できていません。確認の対象は、Twitch はカテゴリ Warframe・言語が日本語の配信、YouTube は「Warframe 参加」の検索で見つかる日本語の配信です",
  // 配信者用の画面の操作の欄の2つの切り替えボタン（D134 / R257 / R258 / R260）
  eelogClose: "募集停止",
  eelogReopen: "募集を再開する",
  eelogHide: "一覧に表示しない",
  eelogShow: "一覧に表示する",
  visibilityFailed: "切り替えられませんでした。もう一度押してください",
  startRecruiting: "募集する",
  stopRecruiting: "止める",
  settings: "設定",
  autoReturn: "満員で外れた募集を、空きが出たら一覧へ戻す",
  autoStart: "条件を満たしたら自動で募集を始める",
  // 自動開始の条件（AUTO_START_CONDITIONS の id ごと）
  autoStartConditionLabels: {
    lobby_with_vacancy: "ロビーで分隊に空きがあるとき"
  },
  // /eelog でログインが無いときの入口（D122・D157）。ログインのボタン（loginTwitch・loginYouTube）と、ログインしない人向けのページ /eelog/manual へのリンク
  eelogManualLink: "ログインせずに EE.log で手動の募集を自動で更新する",
  // /eelog でログインがあるとき、自分の配信URLの欄の代わりに出すボタン（D122）。ログイン中の表示は linkedChannel（D157）
  eelogLogout: "ログアウト",
  eelogLogoutFailed: "ログアウトできませんでした。もう一度押してください",
  // ローカル実行プログラムへ渡したログインをまとめて取り消すボタンと結果（D129）
  eelogRevokeAgent: "プログラムへ渡したログインをすべて取り消す",
  eelogRevokeAgentDone: (count) => `ローカル実行プログラムへ渡したログインを ${count} 件取り消しました。プログラムで使うときは、もう一度「配信者としてログインする」を押してください`,
  eelogRevokeAgentFailed: "取り消せませんでした。もう一度押してください",
  // 版 0.1.0 のローカル実行プログラムの入れ替えの知らせ（R271 / D140）。入手先は agentDownloadUrl
  eelogAgentUpdateNotice: "ローカル実行プログラムで配信者としてログインできないときは、起動したときのコンソールの1行目の版を見てください。0.1.0 ならログインできないので、入手先から 0.2.0 に入れ替えてください。",
  sendFailed: "募集をサーバへ送れませんでした。掲載中なら次の更新で送り直します",
  // 読めないときの案内（R18）
  dropFailures: {
    unsupported: "このブラウザはドロップしたファイルを読み続けられません（Chrome または Edge で開いてください）。",
    not_a_file: "ドロップしたものをファイルとして読めませんでした。EE.log のファイルをドロップしてください。",
    security: "ブラウザの制限で EE.log を読めなくなりました。",
    read_failed: "EE.log を読めませんでした。"
  },
  // 読み取りの途中で読めなくなり、読み直している間の案内（D181 / R368）
  readRetrying: "EE.log を読めませんでした。読み直しを続けています。",
  // OBS 表示 URL と作り直し（D25・R58）
  obsHeading: "OBS 表示",
  obsHint: "OBS の「ブラウザ」ソースにこの URL を登録してください。EE.log を読んでいる間、分隊の名簿を含む表示用の情報をサーバへ送ります（最後の送信から10分で消えます）。",
  obsUrlLabel: "OBS 表示 URL",
  obsCopyManually: "コピーできませんでした。URL の欄の文字列を選んで手でコピーしてください",
  obsRegenerate: "URL を作り直す",
  obsRegenerateConfirm: "OBS に登録した URL が使えなくなります。URL を作り直しますか？",
  obsUrlRegenerated: "URL を作り直しました。OBS のブラウザソースの URL を差し替えてください",
  obsUrlTaken: "URL が使えなかったため作り直しました。OBS のブラウザソースの URL を差し替えてください",
  // 保存してあった古い形の文字列を作り直した（D42。ローカル実行プログラムの操作画面と同じ文言）
  obsUrlRenewed: "OBS の URL が新しくなりました。OBS に設定し直してください",
  // 送り口が 403 を返した。文字列は変えていない（D42。ローカル実行プログラムの操作画面の 409・403 と同じ文言）
  obsUrlRejected: "サーバがこの URL への送信を受け付けませんでした。OBS に設定した URL がこの欄の URL と同じか確かめ、直らなければ「URL を作り直す」を押してください",
  // 端末の鍵から文字列を導けないブラウザ（D42）
  obsUnavailable: "このブラウザでは OBS 表示用の URL を作れませんでした",
  obsSendFailed: "OBS 表示用の情報をサーバへ送れませんでした。次の更新で送り直します",
  // OBS 表示のテンプレートの編集欄（D95・R174・R182）。OBS 表示 URL の欄の下に置く
  obsTemplateHeading: "表示のテンプレート",
  obsTemplateHint: "OBS の表示を HTML と CSS で書き換えられます。見え方は OBS の表示で確かめてください（30秒ごとに読み直します）。保存すると AI でも検査します。",
  obsTemplateHtml: "HTML",
  obsTemplateCss: "CSS",
  obsTemplateSave: "保存",
  obsTemplateRecheck: "AI で再検査",
  obsTemplateSaved: "保存しました",
  obsTemplateRechecked: "AI で再検査しました",
  // 「既定に戻す」とプレビュー（D104・R203・R206）。既定に戻すは入力欄を書き換えるだけで保存しない
  obsTemplateResetDefault: "既定に戻す",
  obsTemplateResetDone: "入力欄を既定のテンプレートに戻しました。まだ保存していません",
  obsTemplatePreview: "OBS での見え方（見本のゲーム状態・保存前の入力欄）",
  obsTemplateStatus: (label) => `状態: ${label}`,
  obsTemplateStatusLabels: {
    none: "まだ保存していません",
    unchecked: "未検査",
    ai_safe: "AI 検査済み",
    ai_unsafe: "AI が危険と判定（OBS の表示には使いません）"
  },
  obsTemplateReasons: "AI が危険と判定した理由",
  obsTemplateFields: '使える欄の名前（要素に data-field="名前" と書くと、その要素に値が入ります）',
  obsTemplateFieldLabels: {
    notice: "接続中・接続切れ・情報なしの知らせ",
    info: "情報の全体（情報が無いときは隠れます）",
    mission: "ミッション名とノード名",
    phase: "今の状態（ロビー・ミッション中など）",
    "squad-count": "分隊の人数（例: 2 / 4）",
    roster: "分隊の名簿（ul・ol に1人1行で入ります）",
    state: "募集の状態",
    missions: "課題の欄の全体（課題が無いときは隠れます）",
    "mission-list": "課題の一覧（ul・ol に1件1行で入ります）",
    damage: '異常ダメージの一覧（ul・ol に1件1行で入ります。記録が無いときは隠れます）。既定のテンプレートには入っていないので、自分のテンプレートに書いて使います。data-damage-mode で形式を選びます: self-max（自分の n 分以内の最大値）・squad-max（分隊の各メンバーの n 分以内の最大値）・self-log（自分の直近 n 件）・squad-log（分隊を含む直近 n 件）。max の形式は data-minutes で分数（1〜60、省略時は15）、log の形式は data-count で件数（1〜20、省略時は3）を書きます。例: <ul data-field="damage" data-damage-mode="squad-max" data-minutes="5"></ul>。行の中は class の damage-time（時刻）・damage-player（名前）・damage-value（ダメージ）で見た目を変えられます'
  },
  // 保存の応答の aiCheck（D93）
  obsTemplateAiLimited: "AI で検査できる回数の上限に達したため、AI で検査できませんでした。未検査のまま保存し、OBS の表示には使えます。1時間ほどあとに再検査できます",
  obsTemplateAiFailed: "AI の検査に失敗しました。未検査のまま保存しました。再検査できます",
  // 400 invalid_template（D91・D92）。detail は下の obsTemplateViolations から作る
  obsTemplateInvalid: (detail) => `保存しませんでした。${detail}`,
  obsTemplateViolations: {
    htmlTooLarge: "HTML が長すぎます（16 KiB まで）",
    htmlElement: (name) => `HTML に使えない要素 ${name} があります`,
    htmlAttribute: (name) => `HTML に使えない属性 ${name} があります`,
    // class・data-field は使える属性なので、当たるのは値の形が合わないとき
    htmlAttributeValue: (name) => `HTML の属性 ${name} の値が使えない形です`,
    htmlComment: "HTML のコメントは使えません",
    cssTooLarge: "CSS が長すぎます（16 KiB まで）",
    cssParseError: "CSS を読み取れませんでした。書き方を確かめてください",
    cssAtRule: "CSS に使えない @ の規則（@import など）があります",
    cssProperty: "CSS に使えないプロパティがあります",
    cssFunction: "CSS に外部の読み込み（url など）や使えない関数は使えません",
    cssSelector: "CSS に使えないセレクタがあります",
    other: "テンプレートに使えない書き方があります"
  },
  // 403（表示用の文字列が端末の鍵と合わない — D42）。OBS 表示 URL の欄の obsUrlRejected と同じ扱い
  obsTemplateRejected: "サーバがこの URL のテンプレートを受け付けませんでした。「URL を作り直す」を押してから、もう一度保存してください",
  obsTemplateLoadFailed: "保存したテンプレートを読み込めませんでした。ページを開き直してください",
  obsTemplateSendFailed: "テンプレートをサーバへ送れませんでした。時間をおいてもう一度押してください",
  obsTemplateBindFailed: "作り直した URL にテンプレートを結び付けられませんでした。もう一度保存すると結び付けます",
  // 自分のテンプレートの公開（D100 の区画1・D99・R185・R187・R196）。編集欄の保存のボタンの下に置く
  obsPublish: {
    heading: "自分のテンプレートの公開",
    note: "公開されるのは保存済みの内容です。公開した後に編集しても、公開中のものは変わりません（変えるには公開し直します）",
    nameLabel: "名前（任意・40文字まで）",
    publish: "公開する",
    republish: "公開し直す",
    unpublish: "取り下げる",
    restore: "採用前に戻す",
    published: (at) => `公開中（${at} に公開）`,
    publishedName: (name) => `公開中の名前: ${name}`,
    // unchecked・ai_unsafe・行なしでは公開できない。公開の 404・409 もこの文
    needsAiCheck: "AI 検査を通ったテンプレートだけを公開できます",
    needsRecheck: "AI 検査を通ったテンプレートだけを公開できます。「AI で再検査」をしてください",
    // 送る前の名前の検査（normalizeSharedTemplateName）と、公開の 400
    invalidName: "名前は40文字までで、改行などの制御文字は使えません",
    publishing: "見本の画像を作っています",
    done: (at) => `公開しました（${at}）`,
    // 公開の 401 login_required（D146）。ブラウザではログインの入口（loginLink）を添える
    loginRequired: "公開するには Twitch でログインしてください",
    loginLink: "Twitch でログインする",
    limited: "公開できる回数の上限に達しました。1時間ほどあとに試してください",
    thumbnailFailed: "見本の画像を作れませんでした。公開していません。少しあとに試してください",
    unpublished: "取り下げました",
    restored: "採用前のテンプレートに戻しました",
    noBackup: "戻せる控えがありません"
  },
  // 公開テンプレートを探す区画（D100 の区画2・R189〜R193）。src/web/obs-template-gallery.ts
  obsShared: {
    heading: "公開テンプレートを探す",
    open: "公開テンプレートを探す",
    close: "閉じる",
    // 一覧の上の危険性の警告（R190）
    warning: "公開テンプレートは他の利用者が作ったものです。機械と AI の検査を通っていても安全は保証されません。名前は作者が付けたもので、内容は確かめていません。中身を確かめてから採用してください",
    thumbnailAlt: (at) => `公開テンプレートの見本（${at}）`,
    publishedAt: (at) => `${at} 公開`,
    more: "もっと見る",
    loading: "読み込んでいます",
    empty: "公開テンプレートはまだありません",
    listFailed: "公開テンプレートの一覧を読み込めませんでした。閉じて開き直してください",
    // 項目を選んだときの警告と同意（R191）
    consentWarning: "他の利用者が作った HTML と CSS を表示します。検査を通っていても安全は保証されません",
    consentAccept: "危険を了承して中身を見る",
    cancel: "やめる",
    preview: "見本のゲーム状態で描いた表示",
    contentFailed: "公開テンプレートの中身を読み込めませんでした。もう一度押してください",
    adopt: "このテンプレートを採用する",
    // 採用の前の上書きの警告（R193）
    overwriteWarning: "今のあなたのテンプレートは、このテンプレートで置き換わります。直前の1件だけは「採用前に戻す」で戻せます",
    overwriteAccept: "置き換えて採用する",
    adopted: "採用しました。OBS の表示は30秒以内に切り替わります",
    withdrawn: "このテンプレートは取り下げられました",
    adoptInvalid: "このテンプレートは今の検査の規則に合わないため採用できません"
  },
  // 見出しの帯の認識履歴のページへのリンク。aminisi のセッションにだけ出す（D203・R414）
  manualDevRecognitionLink: "認識履歴",
  // 認識履歴のページ /dev/recognition（D203・R410〜R413）。応答の項目名と値は翻訳せずそのまま出す
  devRecognition: {
    pageTitle: "ikimasu_s 認識履歴",
    heading: "認識履歴",
    loading: "読み込んでいます",
    empty: "読取りの記録はありません。配信中の参加型の配信が無いときと、読取りの形式が single のときは空になります",
    notFound: "認識履歴を読めませんでした。ログインの状態を確かめて、開き直してください",
    unavailable: "認識履歴を読めませんでした。データベースに接続できません。時間をおいて開き直してください",
    loadFailed: "認識履歴を読めませんでした。開き直してください",
    streamerUnknown: "配信者名なし",
    unknownValue: "不明",
    readMeta: (versions, summary) => `文面の版: ${versions}／${summary}`,
    summary: (screen, squad, failed) => `画面: ${screen}／人数: ${squad}／失敗: ${failed ? "あり" : "なし"}`,
    locateHeading: "1段階目（範囲の決定）",
    countHeading: "2段階目（人数の読取り）",
    imageAlt: "読取りに使った配信の画像",
    frameLegend: "実線はモデルが返した範囲、破線は2段階目へ送った範囲です",
    rect: (x, y, width, height) => `x ${x}・y ${y}・幅 ${width}・高さ ${height}`,
    regionCoordinates: (rect) => `モデルが返した範囲: ${rect}`,
    marginCoordinates: (rect) => `送った範囲: ${rect}`,
    noRegion: "範囲なし",
    regionKind: (kind) => `領域の種類: ${kind}`,
    countNotSent: "2段階目へは送っていません",
    imageSizeUnreadable: "失敗の種類: 画像の大きさを読めない",
    failureKind: (kind) => `失敗の種類: ${kind}`,
    rawText: "生の応答の文",
    responseJson: "応答の全体の JSON",
    emptyArray: "なし",
    promptsLink: "プロンプト編集",
    judgePromptsLink: "判定プロンプト編集"
  },
  // プロンプト編集のページ /dev/prompts（D217）。開発者本人だけが開く
  devPrompts: {
    pageTitle: "ikimasu_s プロンプト編集",
    heading: "プロンプト編集",
    recognitionLink: "認識履歴",
    judgePromptsLink: "判定プロンプト編集",
    loading: "読み込んでいます",
    notFound: "プロンプト編集を読めませんでした。ログインの状態を確かめて、開き直してください",
    unavailable: "プロンプト編集を読めませんでした。データベースに接続できません。時間をおいて開き直してください",
    loadFailed: "プロンプト編集を読めませんでした。開き直してください",
    singleModeNotice: "今は単一の形式で読んでいるので、反映しても本番の読取りに使われません",
    editHeading: "文面の編集",
    activeVersion: (version) => `本番の版: ${version}`,
    draftMark: "下書きあり",
    differsFromCodeMark: "コードの既定と違う",
    unsavedMark: "未保存",
    systemLabel: "役割の文",
    userLabel: "依頼の文",
    marginLegend: "余白（切り抜く範囲の外へ広げる大きさ）",
    marginTop: "上",
    marginRight: "右",
    marginBottom: "下",
    marginLeft: "左",
    outputSchema: "応答の形（読み取り専用。変えるときはデプロイします）",
    save: "下書きを保存",
    discard: "下書きを捨てる",
    publish: "本番へ反映",
    saved: (slot) => `${slot} の下書きを保存しました`,
    discarded: (slot) => `${slot} の下書きを捨てました`,
    published: (versions) => `本番へ反映しました: ${versions}`,
    restored: (version) => `戻しました。本番の版は ${version} です`,
    noDrafts: "反映する下書きがありません。先に下書きを保存してください",
    publishConfirm: (slots, unsaved) => [
      "次の欄の下書きを本番へ反映します。",
      ...slots.map((slot) => `・${slot}`),
      ...unsaved.length === 0 ? [] : ["", `保存していない編集は反映されません: ${unsaved.join("、")}`]
    ].join("\n"),
    restoreVersionConfirm: (slot, version) => `${slot} を ${version} の内容へ戻します。本番の読取りがこの内容に変わります。`,
    restoreCodeConfirm: (slot, version) => `${slot} をコードの既定（${version}）へ戻します。本番の読取りがこの内容に変わります。`,
    historyHeading: "履歴",
    restoreCode: "コードの既定へ戻す",
    codeDefaultVersion: (version) => `コードの既定: ${version}`,
    restoreVersion: "この版へ戻す",
    historyEmpty: "反映した版はありません",
    historyPublishedAt: (at) => `反映: ${at}`,
    historyRestoredFrom: (version) => `戻し元: ${version}`,
    invalidField: (slot, field) => {
      const reasons = {
        system: "役割の文が空か、長すぎます（上限 20000 文字）",
        user: "依頼の文が空か、長すぎます（上限 2000 文字）",
        margin: "余白は 0 以上の整数で入れてください"
      };
      return `${slot} の下書きを保存できませんでした。${Object.hasOwn(reasons, field) ? reasons[field] : "入力を受け付けませんでした"}`;
    },
    sessionLost: "操作できませんでした。ログインの状態を確かめて、開き直してください",
    databaseDown: "操作できませんでした。データベースに接続できません。時間をおいてやり直してください",
    operationFailed: "操作できませんでした。やり直してください",
    versionNotFound: "選んだ版が見つかりません。開き直してください",
    reloadFailed: "操作は終わりましたが、画面を読み直せませんでした。開き直してください",
    testHeading: "画像で試す",
    selectedCount: (count, max) => `${count} / ${max}`,
    run: "試す",
    waiting: "読み取っています。全部の画像が終わるまで結果は出ません。最長で約4分かかります",
    imagesEmpty: "試せる画像はありません。画像は期限内の参加型の募集のものだけで、取得から24時間で消えます",
    imagesLoadFailed: "画像の一覧を読めませんでした。開き直してください",
    imageAlt: "試す候補の配信の画像",
    capturedAt: (at) => `取得: ${at}`,
    testInvalid: "選んだ画像を受け付けませんでした。選び直してください",
    testRunning: "別の試験を実行中です。終わってからやり直してください",
    noApiKey: "API キーが無いので読めません",
    testFailed: "試験を実行できませんでした。やり直してください",
    productionHeading: "本番の記録",
    testResultHeading: "試験の結果",
    noRecord: "記録なし",
    imageGone: "画像が消えたので読めませんでした",
    testFailure: (kind) => `読めませんでした。失敗の種類: ${kind}`,
    differsMark: (items) => `本番と違う: ${items.join("・")}`,
    differsScreen: "画面の種類",
    differsSquad: "人数",
    tokenTotal: (input, output) => `使ったトークン数の合計: 入力 ${input}・出力 ${output}`
  },
  // 判定プロンプト編集のページ /dev/judge-prompts（D224）。開発者本人だけが開く
  devJudgePrompts: {
    pageTitle: "ikimasu_s 判定プロンプト編集",
    heading: "判定プロンプト編集",
    recognitionLink: "認識履歴",
    promptsLink: "プロンプト編集",
    loading: "読み込んでいます",
    notFound: "判定プロンプト編集を読めませんでした。ログインの状態を確かめて、開き直してください",
    unavailable: "判定プロンプト編集を読めませんでした。データベースに接続できません。時間をおいて開き直してください",
    loadFailed: "判定プロンプト編集を読めませんでした。開き直してください",
    siteLabels: { twitch: "Twitch", youtube: "YouTube" },
    editHeading: "文面の編集",
    activeVersion: (version) => `本番の版: ${version}`,
    draftMark: "下書きあり",
    differsFromCodeMark: "コードの既定と違う",
    unsavedMark: "未保存",
    systemLabel: "役割の文",
    outputSchema: "応答の形（読み取り専用。変えるときはデプロイします）",
    save: "下書きを保存",
    discard: "下書きを捨てる",
    publish: "本番へ反映",
    saved: (slot) => `${slot} の下書きを保存しました`,
    discarded: (slot) => `${slot} の下書きを捨てました`,
    published: (versions) => `本番へ反映しました: ${versions}`,
    restored: (version) => `戻しました。本番の版は ${version} です`,
    noDrafts: "反映する下書きがありません。先に下書きを保存してください",
    publishConfirm: (slots, unsaved) => [
      "次の欄の下書きを本番へ反映します。",
      ...slots.map((slot) => `・${slot}`),
      "",
      JUDGE_REJUDGE_NOTICE,
      ...unsaved.length === 0 ? [] : ["", `保存していない編集は反映されません: ${unsaved.join("、")}`]
    ].join("\n"),
    restoreVersionConfirm: (slot, version) => `${slot} を ${version} の内容へ戻します。

${JUDGE_REJUDGE_NOTICE}`,
    restoreCodeConfirm: (slot, version) => `${slot} をコードの既定（${version}）へ戻します。

${JUDGE_REJUDGE_NOTICE}`,
    historyHeading: "履歴",
    restoreCode: "コードの既定へ戻す",
    codeDefaultVersion: (version) => `コードの既定: ${version}`,
    restoreVersion: "この版へ戻す",
    historyEmpty: "反映した版はありません",
    historyPublishedAt: (at) => `反映: ${at}`,
    historyRestoredFrom: (version) => `戻し元: ${version}`,
    invalidField: (slot, field) => `${slot} の下書きを保存できませんでした。${field === "system" ? "役割の文が空か、長すぎます（上限 20000 文字）" : "入力を受け付けませんでした"}`,
    sessionLost: "操作できませんでした。ログインの状態を確かめて、開き直してください",
    databaseDown: "操作できませんでした。データベースに接続できません。時間をおいてやり直してください",
    operationFailed: "操作できませんでした。やり直してください",
    versionNotFound: "選んだ版が見つかりません。開き直してください",
    reloadFailed: "操作は終わりましたが、画面を読み直せませんでした。開き直してください",
    testHeading: "配信で試す",
    streamsHeading: "直近の取り込みの配信",
    streamsEmpty: "まだ取り込みの結果がありません。手入力で試せます",
    streamsLoadFailed: "配信の一覧を読めませんでした。手入力で試せます",
    fetchedAt: (site, at) => `${site} の取得: ${at ?? "まだありません"}`,
    selectAll: "すべて選ぶ",
    streamerUnknown: "配信者名なし",
    tagsNone: "タグなし",
    description: "概要",
    manualHeading: "手入力",
    manualSite: "配信サイト",
    manualTitle: "タイトル（空なら試験に含めません）",
    manualTags: "タグ（カンマ区切り）",
    manualDescription: "概要",
    manualFull: (max) => `上限の ${max} 件まで選んでいるので、手入力を足せません。配信の選択を外すと入力できます`,
    selectedCount: (count, max) => `${count} / ${max}`,
    run: "試す",
    waiting: "判定しています。全部の配信が終わるまで結果は出ません。最長で約1分かかります",
    testInvalid: (field) => {
      const reasons = {
        sourceKeys: "選んだ配信を受け付けませんでした。選び直してください",
        "manual.title": "手入力のタイトルが空か、長すぎます（上限 1000 文字）",
        "manual.tags": "手入力のタグが多すぎるか、長すぎます（100 個まで・各 200 文字まで）",
        "manual.description": "手入力の概要が長すぎます（上限 20000 文字）"
      };
      return Object.hasOwn(reasons, field) ? reasons[field] : "入力を受け付けませんでした";
    },
    testRunning: "別の試験を実行中です。終わってからやり直してください",
    noApiKey: "API キーが無いので判定できません",
    testFailed: "試験を実行できませんでした。やり直してください",
    productionHeading: "本番の判定",
    testResultHeading: "試験の結果",
    participatory: (value) => value ? "参加型" : "参加型ではない",
    productionFailed: (kind) => `判定できなかった（${kind}）`,
    productionEelog: "EE.log のため判定なし",
    productionNone: "本番の判定なし",
    version: (version) => `版: ${version}`,
    manualResult: (site) => `手入力（${site}）`,
    differsMark: "本番と違う",
    streamGone: "配信が一覧から消えたので判定できませんでした",
    testFailure: (kind) => `判定できませんでした。失敗の種類: ${kind}`
  },
  // 公開テンプレートの一覧の独立ページ /templates（D145）
  templatesPageTitle: "ikimasu_s 公開テンプレート",
  templatesHeading: "公開テンプレート",
  templatesStreamSettingsLink: "配信設定",
  // 表示用の文字列が無いブラウザに、採用のボタンの代わりに出す案内（R279）
  sharedGallerySetupLink: "採用するには配信設定で OBS 表示 URL を用意してください",
  // 公開テンプレートの公開者（D147・R281）。一覧の項目と中身の欄に、配信ページへのリンクの文字として出す
  sharedGallery: {
    publisher: (displayName) => `公開: ${displayName}`
  },
  // 独立ページで採用が終わったときの知らせ（編集欄の読み直しは無い）
  templatesAdopted: "採用しました。配信設定の編集欄で確かめられます",
  agentGuide: "ローカル実行プログラムを使うと、EE.log を読み続けて募集できます。",
  agentLink: "ローカル実行プログラムの入手先",
  // ローカル実行プログラムの入手先。配布先は T21 の後で決まるので、ここの1か所だけを差し替える
  agentDownloadUrl: "https://github.com/aminisi/ikimasu-agent/releases",
  // OBS 表示ページ /obs/<表示用の文字列>（D24・R29）。ローカル実行プログラムの OBS 表示（D9）の文言を移したもの
  obsPageTitle: "ikimasu_s OBS 表示",
  obsMission: "ミッション",
  obsPhase: "状態",
  obsSquad: "分隊",
  obsRecruitment: "募集",
  obsNoMission: "（ミッション情報なし）",
  obsWaiting: "サーバに接続しています",
  obsNoInfo: "情報なし",
  obsDisconnected: "サーバとの接続が切れています",
  obsPlayers: (current, max) => `${current} / ${max}`,
  // 自分の募集の状態は3つで示す（R29）
  obsRecruitmentLabels: {
    not_recruiting: "募集していない",
    recruiting: "募集中",
    hidden_full: "満員で一時的に外した"
  },
  // 課題の欄（D86・R169）。課題の表示名は定義の一覧（src/shared/missions.ts）の label を使う。残り回数は一覧の missionsRemaining と同じ形
  obsMissions: "課題",
  obsMissionDone: (label) => `✓ ${label}`,
  obsMissionPending: (label) => `□ ${label}`,
  // テンプレートの見本のゲーム状態（D97 の OBS_TEMPLATE_SAMPLE_STATE）。実在しない名前にする
  obsSampleMissionName: "見本のミッション",
  obsSampleNodeName: "見本のノード",
  obsSampleMember: (n) => `見本の参加者${n}`,
  // ダメージの欄（D227）で、出した人を判定できなかった記録の名前（live の表示と同じ）
  obsDamageUnknownPlayer: "(不明)",
  // ダメージ値の4桁ごとの単位（D227。小さい順に 10^4・10^8・10^12・10^16・10^20。live の _format_damage_japanese と同じ）
  obsDamageUnits: ["万", "億", "兆", "京", "垓"]
};

// src/shared/mission-type-names.ja.ts
var MISSION_TYPE_NAMES_JA = {
  MT_EXTERMINATION: "殲滅",
  MT_SURVIVAL: "耐久",
  MT_DEFENSE: "防衛",
  MT_CAPTURE: "捕獲",
  MT_SABOTAGE: "妨害",
  MT_RESCUE: "救出",
  MT_SPY: "潜入",
  MT_MOBILE_DEFENSE: "機動防衛",
  MT_ASSASSINATION: "暗殺",
  MT_EXCAVATION: "発掘",
  MT_INTERCEPTION: "傍受",
  MT_HIVE: "感染巣",
  MT_DECEPTION: "潜入（旧）",
  MT_HIJACK: "ハイジャック",
  MT_RETRIEVAL: "回収",
  MT_DEFECTION: "離脱",
  MT_LANDSCAPE: "オープンワールド",
  MT_PURSUIT: "追跡",
  MT_RUSH: "突撃",
  MT_INTEL: "情報収集",
  MT_ARENA: "アリーナ",
  MT_JUNCTION: "ジャンクション",
  MT_ALCHEMY: "錬金術",
  MT_DISRUPTION: "分裂",
  MT_VOID_FLOOD: "ボイドフラッド",
  MT_VOID_CASCADE: "ボイドカスケード",
  MT_VOID_ARMAGEDDON: "ボイドアルマゲドン",
  MT_RAILJACK: "レールジャック"
};

// src/shared/node-names.ja.ts
var NODE_NAMES_JA = {
  "ClanNode0": "Romula（金星）",
  "ClanNode1": "Malva（金星）",
  "ClanNode2": "Coba（地球）",
  "ClanNode3": "Tikal（地球）",
  "ClanNode4": "Sinai（木星）",
  "ClanNode5": "Cameria（木星）",
  "ClanNode6": "Larzac（エウロパ）",
  "ClanNode7": "Cholistan（エウロパ）",
  "ClanNode8": "Kadesh（火星）",
  "ClanNode9": "Wahiba（火星）",
  "ClanNode10": "Memphis（フォボス）",
  "ClanNode11": "Zeugma（フォボス）",
  "ClanNode12": "Caracol（土星）",
  "ClanNode13": "Piscinas（土星）",
  "ClanNode14": "Amarna（セドナ）",
  "ClanNode15": "Sangeru（セドナ）",
  "ClanNode16": "Ur（天王星）",
  "ClanNode17": "Assur（天王星）",
  "ClanNode18": "Akkad（エリス）",
  "ClanNode19": "Zabala（エリス）",
  "ClanNode20": "Yursa（海王星）",
  "ClanNode21": "Kelashin（海王星）",
  "ClanNode22": "Seimeni（ケレス）",
  "ClanNode23": "Gabii（ケレス）",
  "ClanNode24": "Sechura（冥王星）",
  "ClanNode25": "Hieracon（冥王星）",
  "CrewBattleNode501": "Mordo Cluster（土星）",
  "CrewBattleNode502": "Sover Strait（地球）",
  "CrewBattleNode503": "Bifrost Echo（金星）",
  "CrewBattleNode504": "Arva Vector（海王星）",
  "CrewBattleNode509": "Iota Temple（地球）",
  "CrewBattleNode511": "Beacon Shield Ring（金星）",
  "CrewBattleNode512": "Orvin-Haarc（金星）",
  "CrewBattleNode513": "Vesper Strait（金星）",
  "CrewBattleNode514": "Falling Glory（金星）",
  "CrewBattleNode515": "Luckless Expanse（金星）",
  "CrewBattleNode516": "Nu-gua Mines（海王星）",
  "CrewBattleNode518": "Ogal Cluster（地球）",
  "CrewBattleNode519": "Korm's Belt（地球）",
  "CrewBattleNode521": "Enkidu Ice Drifts（海王星）",
  "CrewBattleNode522": "Bendar Cluster（地球）",
  "CrewBattleNode523": "Mammon's Prospect（海王星）",
  "CrewBattleNode524": "Sovereign Grasp（海王星）",
  "CrewBattleNode525": "Brom Cluster（海王星）",
  "CrewBattleNode526": "Khufu Envoy（冥王星）",
  "CrewBattleNode527": "Seven Sirens（冥王星）",
  "CrewBattleNode528": "Obol Crossing（冥王星）",
  "CrewBattleNode529": "Profit Margin（冥王星）",
  "CrewBattleNode530": "Kasio's Rest（土星）",
  "CrewBattleNode531": "Fenton's Field（冥王星）",
  "CrewBattleNode533": "Nodo Gap（土星）",
  "CrewBattleNode534": "Lupal Pass（土星）",
  "CrewBattleNode535": "Vand Cluster（土星）",
  "CrewBattleNode536": "Peregrine Axis（冥王星）",
  "DeimosHub": "Necralisk（ダイモス）",
  "EarthHUB": "Strata Relay（地球）",
  "ErisHUB": "Kuiper Relay（エリス）",
  "EuropaHUB": "Leonov Relay（エウロパ）",
  "EventNode30": "Ganymede（木星）",
  "EventNode31": "Ganymede（木星）",
  "EventNode32": "Ganymede（木星）",
  "EventNode33": "Ganymede（木星）",
  "MercuryHUB": "Larunda Relay（水星）",
  "PlutoHUB": "Orcus Relay（冥王星）",
  "SaturnHUB": "Kronia Relay（土星）",
  "SettlementNode1": "Roche（フォボス）",
  "SettlementNode2": "Skyresh（フォボス）",
  "SettlementNode3": "Stickney（フォボス）",
  "SettlementNode4": "Drunlo（フォボス）",
  "SettlementNode5": "Grildrig（フォボス）",
  "SettlementNode6": "Limtoc（フォボス）",
  "SettlementNode7": "Hall（フォボス）",
  "SettlementNode8": "Reldresal（フォボス）",
  "SettlementNode9": "Clustril（フォボス）",
  "SettlementNode10": "Kepler（フォボス）",
  "SettlementNode11": "Gulliver（フォボス）",
  "SettlementNode12": "Monolith（フォボス）",
  "SettlementNode13": "D'Arrest（フォボス）",
  "SettlementNode14": "Shklovsky（フォボス）",
  "SettlementNode15": "Sharpless（フォボス）",
  "SettlementNode16": "Wendell（フォボス）",
  "SettlementNode17": "Flimnap（フォボス）",
  "SettlementNode18": "Opik（フォボス）",
  "SettlementNode19": "Todd（フォボス）",
  "SettlementNode20": "Iliad（フォボス）",
  "SolarisUnitedHub1": "Fortuna（金星）",
  "SolNode1": "Galatea（海王星）",
  "SolNode2": "Aphrodite（金星）",
  "SolNode3": "Cordelia（天王星）",
  "SolNode4": "Acheron（冥王星）",
  "SolNode5": "Perdita（天王星）",
  "SolNode6": "Despina（海王星）",
  "SolNode7": "Epimetheus（土星）",
  "SolNode8": "Nix（冥王星）",
  "SolNode9": "Rosalind（天王星）",
  "SolNode10": "Thebe（木星）",
  "SolNode11": "Tharsis（火星）",
  "SolNode12": "Elion（水星）",
  "SolNode13": "Bianca（天王星）",
  "SolNode14": "Ultor（火星）",
  "SolNode15": "Pacific（地球）",
  "SolNode16": "Augustus（火星）",
  "SolNode17": "Proteus（海王星）",
  "SolNode18": "Rhea（土星）",
  "SolNode19": "Enceladus（土星）",
  "SolNode20": "Telesto（土星）",
  "SolNode21": "Narcissus（冥王星）",
  "SolNode22": "Tessera（金星）",
  "SolNode23": "Cytherean（金星）",
  "SolNode24": "Oro（地球）",
  "SolNode25": "Callisto（木星）",
  "SolNode26": "Lith（地球）",
  "SolNode27": "E Prime（地球）",
  "SolNode28": "Terminus（水星）",
  "SolNode29": "Oberon（天王星）",
  "SolNode30": "Olympus（火星）",
  "SolNode31": "Anthe（土星）",
  "SolNode32": "Tethys（土星）",
  "SolNode33": "Ariel（天王星）",
  "SolNode34": "Sycorax（天王星）",
  "SolNode35": "Arcadia（火星）",
  "SolNode36": "Martialis（火星）",
  "SolNode37": "Pallene（土星）",
  "SolNode38": "Minthe（冥王星）",
  "SolNode39": "Everest（地球）",
  "SolNode40": "Prospero（天王星）",
  "SolNode41": "Arval（火星）",
  "SolNode42": "Helene（土星）",
  "SolNode43": "Cerberus（冥王星）",
  "SolNode44": "Mimas（土星）",
  "SolNode45": "Ara（火星）",
  "SolNode46": "Spear（火星）",
  "SolNode47": "Janus（土星）",
  "SolNode48": "Regna（冥王星）",
  "SolNode49": "Larissa（海王星）",
  "SolNode50": "Numa（土星）",
  "SolNode51": "Hades（冥王星）",
  "SolNode52": "Portia（天王星）",
  "SolNode53": "Themisto（木星）",
  "SolNode54": "Silvanus（火星）",
  "SolNode55": "Methone（土星）",
  "SolNode56": "Cypress（冥王星）",
  "SolNode57": "Sao（海王星）",
  "SolNode58": "Hellas（火星）",
  "SolNode59": "Eurasia（地球）",
  "SolNode60": "Caliban（天王星）",
  "SolNode61": "Ishtar（金星）",
  "SolNode62": "Neso（海王星）",
  "SolNode63": "Mantle（地球）",
  "SolNode64": "Umbriel（天王星）",
  "SolNode65": "Gradivus（火星）",
  "SolNode66": "Unda（金星）",
  "SolNode67": "Dione（土星）",
  "SolNode68": "Vallis（火星）",
  "SolNode69": "Ophelia（天王星）",
  "SolNode70": "Cassini（土星）",
  "SolNode71": "Vesper（金星）",
  "SolNode72": "Outer Terminus（冥王星）",
  "SolNode73": "Ananke（木星）",
  "SolNode74": "Carme（木星）",
  "SolNode75": "Cervantes（地球）",
  "SolNode76": "Hydra（冥王星）",
  "SolNode77": "Cupid（天王星）",
  "SolNode78": "Triton（海王星）",
  "SolNode79": "Cambria（地球）",
  "SolNode80": "Phoebe（土星）",
  "SolNode81": "Palus（冥王星）",
  "SolNode82": "Calypso（土星）",
  "SolNode83": "Cressida（天王星）",
  "SolNode84": "Nereid（海王星）",
  "SolNode85": "Gaia（地球）",
  "SolNode86": "Aegaeon（土星）",
  "SolNode87": "Ganymede（木星）",
  "SolNode88": "Adrastea（木星）",
  "SolNode89": "Mariana（地球）",
  "SolNode91": "Iapetus（土星）",
  "SolNode92": "Charon（冥王星）",
  "SolNode93": "Keeler（土星）",
  "SolNode94": "Apollodorus（水星）",
  "SolNode95": "Thalassa（海王星）",
  "SolNode96": "Titan（土星）",
  "SolNode97": "Amalthea（木星）",
  "SolNode98": "Desdemona（天王星）",
  "SolNode99": "War（火星）",
  "SolNode100": "Elara（木星）",
  "SolNode101": "Kiliken（金星）",
  "SolNode102": "Oceanum（冥王星）",
  "SolNode103": "M Prime（水星）",
  "SolNode104": "Fossa（金星）",
  "SolNode105": "Titania（天王星）",
  "SolNode106": "Alator（火星）",
  "SolNode107": "Venera（金星）",
  "SolNode108": "Tolstoj（水星）",
  "SolNode109": "Linea（金星）",
  "SolNode110": "Hyperion（土星）",
  "SolNode111": "Juliet（天王星）",
  "SolNode112": "Setebos（天王星）",
  "SolNode113": "Ares（火星）",
  "SolNode114": "Puck（天王星）",
  "SolNode115": "Quirinus（火星）",
  "SolNode116": "Mab（天王星）",
  "SolNode117": "Naiad（海王星）",
  "SolNode118": "Laomedeia（海王星）",
  "SolNode119": "Caloris（水星）",
  "SolNode120": "Halimede（海王星）",
  "SolNode121": "Carpo（木星）",
  "SolNode122": "Stephano（天王星）",
  "SolNode123": "V Prime（金星）",
  "SolNode124": "Trinculo（天王星）",
  "SolNode125": "Io（木星）",
  "SolNode126": "Metis（木星）",
  "SolNode127": "Psamathe（海王星）",
  "SolNode128": "E Gate（金星）",
  "SolNode129": "オーブ峡谷（金星）",
  "SolNode130": "Lares（水星）",
  "SolNode131": "Pallas（ケレス）",
  "SolNode132": "Bode（ケレス）",
  "SolNode133": "Vedic（ケレス）",
  "SolNode134": "Varro（ケレス）",
  "SolNode135": "Thon（ケレス）",
  "SolNode136": "Olla（ケレス）",
  "SolNode137": "Nuovo（ケレス）",
  "SolNode138": "Ludi（ケレス）",
  "SolNode139": "Lex（ケレス）",
  "SolNode140": "Kiste（ケレス）",
  "SolNode141": "Ker（ケレス）",
  "SolNode142": "Hapke（ケレス）",
  "SolNode143": "Gefion（ケレス）",
  "SolNode144": "Exta（ケレス）",
  "SolNode145": "Egeria（ケレス）",
  "SolNode146": "Draco（ケレス）",
  "SolNode147": "Cinxia（ケレス）",
  "SolNode148": "Cerium（ケレス）",
  "SolNode149": "Casta（ケレス）",
  "SolNode150": "Albedo（ケレス）",
  "SolNode151": "Acanth（エリス）",
  "SolNode152": "Ascar（エリス）",
  "SolNode153": "Brugia（エリス）",
  "SolNode154": "Candiru（エリス）",
  "SolNode155": "Cosis（エリス）",
  "SolNode156": "Cyath（エリス）",
  "SolNode157": "Giardia（エリス）",
  "SolNode158": "Gnathos（エリス）",
  "SolNode159": "Lepis（エリス）",
  "SolNode160": "Histo（エリス）",
  "SolNode161": "Hymeno（エリス）",
  "SolNode162": "Isos（エリス）",
  "SolNode163": "Ixodes（エリス）",
  "SolNode164": "Kala-azar（エリス）",
  "SolNode165": "Sporid（エリス）",
  "SolNode166": "Nimus（エリス）",
  "SolNode167": "Oestrus（エリス）",
  "SolNode168": "Phalan（エリス）",
  "SolNode169": "Psoro（エリス）",
  "SolNode170": "Ranova（エリス）",
  "SolNode171": "Saxis（エリス）",
  "SolNode172": "Xini（エリス）",
  "SolNode173": "Solium（エリス）",
  "SolNode174": "Sparga（エリス）",
  "SolNode175": "Naeglar（エリス）",
  "SolNode176": "Viver（エリス）",
  "SolNode177": "Kappa（セドナ）",
  "SolNode178": "Hyosube（セドナ）",
  "SolNode179": "Jengu（セドナ）",
  "SolNode180": "Undine（セドナ）",
  "SolNode181": "Adaro（セドナ）",
  "SolNode182": "Camenae（セドナ）",
  "SolNode183": "Vodyanoi（セドナ）",
  "SolNode184": "Rusalka（セドナ）",
  "SolNode185": "Berehynia（セドナ）",
  "SolNode186": "Phithale（セドナ）",
  "SolNode187": "Selkie（セドナ）",
  "SolNode188": "Kelpie（セドナ）",
  "SolNode189": "Naga（セドナ）",
  "SolNode190": "Nakki（セドナ）",
  "SolNode191": "Marid（セドナ）",
  "SolNode192": "Tikoloshe（セドナ）",
  "SolNode193": "Merrow（セドナ）",
  "SolNode194": "Ponaturi（セドナ）",
  "SolNode195": "Hydron（セドナ）",
  "SolNode196": "Charybdis（セドナ）",
  "SolNode197": "Graeae（セドナ）",
  "SolNode198": "Scylla（セドナ）",
  "SolNode199": "Yam（セドナ）",
  "SolNode200": "Veles（セドナ）",
  "SolNode201": "Tiamat（セドナ）",
  "SolNode202": "Yemaja（セドナ）",
  "SolNode203": "Abaddon（エウロパ）",
  "SolNode204": "Armaros（エウロパ）",
  "SolNode205": "Baal（エウロパ）",
  "SolNode206": "Eligor（エウロパ）",
  "SolNode207": "Gamygyn（エウロパ）",
  "SolNode208": "Lillith（エウロパ）",
  "SolNode209": "Morax（エウロパ）",
  "SolNode210": "Naamah（エウロパ）",
  "SolNode211": "Ose（エウロパ）",
  "SolNode212": "Paimon（エウロパ）",
  "SolNode213": "Shax（エウロパ）",
  "SolNode214": "Sorath（エウロパ）",
  "SolNode215": "Valac（エウロパ）",
  "SolNode216": "Valefor（エウロパ）",
  "SolNode217": "Orias（エウロパ）",
  "SolNode218": "Zagan（エウロパ）",
  "SolNode219": "Beleth（エウロパ）",
  "SolNode220": "Kokabiel（エウロパ）",
  "SolNode221": "Neruda（水星）",
  "SolNode222": "Eminescu（水星）",
  "SolNode223": "Boethius（水星）",
  "SolNode224": "Odin（水星）",
  "SolNode225": "Suisei（水星）",
  "SolNode226": "Pantheon（水星）",
  "SolNode227": "Verdi（水星）",
  "SolNode228": "エイドロンの草原（地球）",
  "SolNode229": "カンビオン荒地（ダイモス）",
  "SolNode230": "Everview Arc（Zariman）",
  "SolNode231": "Halako Perimeter（Zariman）",
  "SolNode232": "Tuvul Commons（Zariman）",
  "SolNode233": "Oro Works（Zariman）",
  "SolNode234": "Dormizone（Zariman）",
  "SolNode235": "The Greenway（Zariman）",
  "SolNode236": "デュヴィリ・エクスペリエンス（デュヴィリ）",
  "SolNode237": "ローン・ストーリー（デュヴィリ）",
  "SolNode238": "サーキット（デュヴィリ）",
  "SolNode239": "Vesperリレー（金星）",
  "SolNode250": "リコール：ハンフラス（ダーク・リフラクトリー、ダイモス）",
  "SolNode251": "リコール：ダクトリスト（ダーク・リフラクトリー、ダイモス）",
  "SolNode252": "リコール：バンガード（ダーク・リフラクトリー、ダイモス）",
  "SolNode253": "降下（ダーク・リフラクトリー、ダイモス）",
  "SolNode254": "Marieのサンクチュアリから降下（ダーク・リフラクトリー、ダイモス）",
  "SolNode255": "Lyonのサンクチュアリから降下（ダーク・リフラクトリー、ダイモス）",
  "SolNode256": "Roatheの忘却（ダーク・リフラクトリー、ダイモス）",
  "SolNode257": "咎人（ダーク・リフラクトリー、ダイモス）",
  "SolNode300": "Plato（ルア）",
  "SolNode301": "Grimaldi（ルア）",
  "SolNode302": "Tycho（ルア）",
  "SolNode304": "Copernicus（ルア）",
  "SolNode305": "Stöfler（ルア）",
  "SolNode306": "Pavlov（ルア）",
  "SolNode307": "Zeipel（ルア）",
  "SolNode308": "Apollo（ルア）",
  "SolNode309": "Yuvarium（ルア）",
  "SolNode310": "Circulus（ルア）",
  "SolNode400": "Teshub（Void）",
  "SolNode401": "Hepit（Void）",
  "SolNode402": "Taranis（Void）",
  "SolNode403": "Tiwaz（Void）",
  "SolNode404": "Stribog（Void）",
  "SolNode405": "Ani（Void）",
  "SolNode406": "Ukko（Void）",
  "SolNode407": "Oxomoco（Void）",
  "SolNode408": "Belenus（Void）",
  "SolNode409": "Mot（Void）",
  "SolNode410": "Aten（Void）",
  "SolNode411": "Marduk（Void）",
  "SolNode412": "Mithra（Void）",
  "SolNode450": "Tyana Pass（火星）",
  "SolNode451": "Sayaの予言（地球）",
  "SolNode706": "Horend（ダイモス）",
  "SolNode707": "Hyf（ダイモス）",
  "SolNode708": "Phlegyas（ダイモス）",
  "SolNode709": "Dirus（ダイモス）",
  "SolNode710": "Formido（ダイモス）",
  "SolNode711": "Terrorem（ダイモス）",
  "SolNode712": "Magnacidium（ダイモス）",
  "SolNode713": "Exequias（ダイモス）",
  "SolNode714": "Sanctum Anatomica（ダイモス）",
  "SolNode715": "Effervo（ダイモス）",
  "SolNode716": "Nex（ダイモス）",
  "SolNode717": "Persto（ダイモス）",
  "SolNode718": "Cambire（ダイモス）",
  "SolNode719": "Munio（ダイモス）",
  "SolNode720": "Testudo（ダイモス）",
  "SolNode721": "Armatus（ダイモス）",
  "SolNode723": "Brutus（天王星）",
  "SolNode740": "ロパロリスト（木星）",
  "SolNode741": "Koro（クバ要塞）",
  "SolNode742": "Nabuk（クバ要塞）",
  "SolNode743": "Rotuma（クバ要塞）",
  "SolNode744": "Taveuni（クバ要塞）",
  "SolNode745": "Tamu（クバ要塞）",
  "SolNode746": "Dakata（クバ要塞）",
  "SolNode747": "Pago（クバ要塞）",
  "SolNode748": "Garus（クバ要塞）",
  "SolNode850": "レガサイト収穫（ホルバニア）",
  "SolNode851": "ヘルスクラバー：スカルドラ（ホルバニア）",
  "SolNode852": "ヘルスクラバー：テックロット（ホルバニア）",
  "SolNode853": "掃滅：スカルドラ（ホルバニア）",
  "SolNode854": "掃滅：テックロット（ホルバニア）",
  "SolNode855": "フェイスオフ：分隊 vs 分隊（ホルバニア）",
  "SolNode856": "抹殺：H-09 戦車（ホルバニア）",
  "SolNode857": "フェイスオフ：シングル分隊（ホルバニア）",
  "SolNode858": "冬至広場（ホルバニア）",
  "SolNode902": "Montes（金星）",
  "SolNode903": "Erpo（地球）",
  "SolNode904": "Syrtis（火星）",
  "SolNode905": "Galilea（木星）",
  "SolNode906": "Pandora（土星）",
  "SolNode907": "Caelus（天王星）",
  "SolNode908": "Salacia（海王星）",
  "TradeHUB1": "Maroo's Bazaar（火星）",
  "VenusHUB": "Vesper Relay（金星）",
  "ZarimanHub": "Chrysalith（Zariman）"
};

// src/shared/display-names.ts
var DEFAULT_DISPLAY_NAMES = {
  nodes: NODE_NAMES_JA,
  missionTypes: MISSION_TYPE_NAMES_JA
};
function displayNodeName(value, names = DEFAULT_DISPLAY_NAMES) {
  return Object.hasOwn(names.nodes, value) ? names.nodes[value] : value;
}
function displayMissionName(value, names = DEFAULT_DISPLAY_NAMES) {
  return Object.hasOwn(names.missionTypes, value) ? names.missionTypes[value] : value;
}

// src/shared/missions.ts
var MISSION_DEFINITIONS = [
  { id: "archimedea_deep", label: "深淵アルキメディア", period: "weekly", kind: "done", clearLogPatterns: [] },
  { id: "archimedea_temporal", label: "次元アルキメディア", period: "weekly", kind: "done", clearLogPatterns: [] },
  { id: "netracells", label: "ネットセル", period: "weekly", kind: "done", clearLogPatterns: [] },
  { id: "descendia", label: "ディセンディア", period: "weekly", kind: "done", clearLogPatterns: [] },
  { id: "archon_hunt", label: "アルコンハント", period: "weekly", kind: "done", clearLogPatterns: [] },
  { id: "sortie", label: "ソーティ", period: "daily", kind: "done", clearLogPatterns: [] },
  {
    id: "icebind",
    label: "氷河の縛り",
    period: "weekly",
    kind: "count",
    grantPerPeriod: 3,
    max: 9,
    initial: 3,
    clearLogPatterns: []
  }
];
var DAY_MS = 24 * 60 * 60 * 1e3;
var WEEK_MS = 7 * DAY_MS;
var FIRST_MONDAY_MS = 4 * DAY_MS;

// src/web/obs-template-render.ts
var HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
function damageAttributesOf(element) {
  const attrs = {};
  for (const name of ["data-field", ...OBS_DAMAGE_ATTRIBUTES]) {
    const value = element.getAttribute(name);
    if (value !== null) attrs[name] = value;
  }
  return attrs;
}
function copyAllowed(source, doc) {
  if (source.nodeType === source.TEXT_NODE) return doc.createTextNode(source.textContent ?? "");
  if (source.nodeType !== source.ELEMENT_NODE) return null;
  const element = source;
  if (element.namespaceURI !== HTML_NAMESPACE || !isObsTemplateTag(element.localName)) return null;
  const copy = doc.createElement(element.localName);
  const className = element.getAttribute("class");
  if (className !== null) copy.setAttribute("class", className);
  const field = element.getAttribute("data-field");
  if (field !== null && isObsTemplateField(field)) copy.setAttribute("data-field", field);
  if (field === "damage") {
    const attrs = damageAttributesOf(element);
    if (parseDamageSettings(attrs) !== null) {
      for (const name of OBS_DAMAGE_ATTRIBUTES) if (Object.hasOwn(attrs, name)) copy.setAttribute(name, attrs[name]);
    }
  }
  for (const child of element.childNodes) {
    const copied = copyAllowed(child, doc);
    if (copied !== null) copy.append(copied);
  }
  return copy;
}
function buildTemplateView(root, html) {
  const doc = root.ownerDocument;
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const nodes = [];
  for (const child of parsed.body.childNodes) {
    const copied = copyAllowed(child, doc);
    if (copied !== null) nodes.push(copied);
  }
  root.replaceChildren(...nodes);
}
function missionText(feed) {
  const present = (v) => typeof v === "string" && v !== "";
  const parts = [
    present(feed.missionName) ? displayMissionName(feed.missionName) : null,
    present(feed.nodeName) ? displayNodeName(feed.nodeName) : null
  ].filter((v) => v !== null);
  return parts.length > 0 ? parts.join(" / ") : messages.obsNoMission;
}
function phaseText(feed) {
  return messages.phaseLabels[feed.phase ?? "unknown"];
}
function missionLines(summary, defs = MISSION_DEFINITIONS) {
  if (summary === null || summary === void 0 || typeof summary !== "object") return [];
  const done = new Set(Array.isArray(summary.done) ? summary.done : []);
  const pending = new Set(Array.isArray(summary.pending) ? summary.pending : []);
  const counts = typeof summary.counts === "object" && summary.counts !== null ? summary.counts : {};
  const lines = [];
  for (const def of defs) {
    if (def.kind === "done") {
      if (done.has(def.id)) lines.push(messages.obsMissionDone(def.label));
      else if (pending.has(def.id)) lines.push(messages.obsMissionPending(def.label));
    } else if (Object.hasOwn(counts, def.id) && Number.isInteger(counts[def.id])) {
      lines.push(messages.missionsRemaining(def.label, counts[def.id]));
    }
  }
  return lines;
}
function compareDigits(a, b) {
  if (a.length !== b.length) return a.length - b.length;
  return a < b ? -1 : a > b ? 1 : 0;
}
var DAMAGE_UNITS = messages.obsDamageUnits;
var DIGITS = /^[0-9]+$/;
function formatDamageJa(digits) {
  if (!DIGITS.test(digits)) return `${digits}dmg`;
  let rest = digits.replace(/^0+(?=[0-9])/, "");
  const groups = [];
  while (rest.length > 4 && groups.length < DAMAGE_UNITS.length) {
    groups.push(rest.slice(-4));
    rest = rest.slice(0, -4);
  }
  if (groups.length === 0) return `${rest}dmg`;
  let text = `${rest}${DAMAGE_UNITS[groups.length - 1]}`;
  for (let k = groups.length - 1; k >= 1; k--) text += `${groups[k]}${DAMAGE_UNITS[k - 1]}`;
  return `${text}${groups[0]}dmg`;
}
function damageTime(atMs) {
  const d = new Date(atMs);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function damagePlayer(record) {
  return record.player ?? messages.obsDamageUnknownPlayer;
}
function damageRows(damages, squadMembers, settings, nowMs) {
  const records = damages.map((record, index) => ({ record, index })).sort((a, b) => a.record.atMs - b.record.atMs || a.index - b.index).map(({ record }) => record);
  if ("count" in settings) {
    const picked = settings.mode === "self-log" ? records.filter((r) => r.self) : records;
    return picked.slice(-settings.count).reverse().map((r) => ({ time: damageTime(r.atMs), player: damagePlayer(r), damage: formatDamageJa(r.damage) }));
  }
  const since = nowMs - settings.minutes * 6e4;
  const inSquad = (r) => r.self || r.player === null || squadMembers.includes(r.player);
  const best = /* @__PURE__ */ new Map();
  for (const r of records) {
    if (r.atMs < since || r.atMs > nowMs) continue;
    if (settings.mode === "self-max" ? !r.self : !inSquad(r)) continue;
    const key = settings.mode === "self-max" ? "" : r.player;
    const current = best.get(key);
    if (current === void 0 || compareDigits(r.damage, current.damage) > 0) best.set(key, r);
  }
  return [...best.values()].sort((a, b) => compareDigits(b.damage, a.damage) || a.atMs - b.atMs).map((r) => ({ time: null, player: damagePlayer(r), damage: formatDamageJa(r.damage) }));
}
function damageItem(doc, row) {
  const li = doc.createElement("li");
  const span = (className, text) => {
    const s = doc.createElement("span");
    s.className = className;
    s.textContent = text;
    return s;
  };
  if (row.time !== null) li.append(span("damage-time", row.time));
  li.append(span("damage-player", row.player), span("damage-value", row.damage));
  return li;
}
function renderObsView(root, state) {
  const field = (name) => root.querySelector(`[data-field="${name}"]`);
  const setText = (name, text) => {
    const node = field(name);
    if (node) node.textContent = text;
  };
  const doc = root.ownerDocument;
  const setItems = (name, items) => field(name)?.replaceChildren(
    ...items.map((item) => {
      const li = doc.createElement("li");
      li.textContent = item;
      return li;
    })
  );
  const { feed, connected } = state;
  setText(
    "notice",
    !connected ? messages.obsDisconnected : feed === void 0 ? messages.obsWaiting : feed === null ? messages.obsNoInfo : ""
  );
  const info = field("info");
  if (info) info.hidden = feed === void 0 || feed === null;
  if (feed === void 0 || feed === null) return;
  setText("mission", missionText(feed));
  setText("phase", phaseText(feed));
  setText("squad-count", messages.obsPlayers(feed.currentPlayers, feed.maxPlayers));
  setText("state", messages.obsRecruitmentLabels[feed.recruitmentState]);
  setItems("roster", feed.squadMembers);
  const lines = missionLines(feed.missions);
  const missions = field("missions");
  if (missions) missions.hidden = lines.length === 0;
  setItems("mission-list", lines);
  const damages = Array.isArray(feed.damages) ? feed.damages : [];
  const squadMembers = Array.isArray(feed.squadMembers) ? feed.squadMembers : [];
  const nowMs = state.nowMs ?? Date.now();
  for (const node of root.querySelectorAll('[data-field="damage"]')) {
    const settings = parseDamageSettings(damageAttributesOf(node));
    const rows = settings === null ? [] : damageRows(damages, squadMembers, settings, nowMs);
    node.replaceChildren(...rows.map((row) => damageItem(doc, row)));
    node.hidden = rows.length === 0;
  }
}
var SAMPLE_NOW_MS = Date.UTC(2026, 0, 1, 12, 0, 0);
var OBS_TEMPLATE_SAMPLE_STATE = Object.freeze({
  connected: true,
  nowMs: SAMPLE_NOW_MS,
  feed: Object.freeze({
    seq: 1,
    phase: "lobby",
    missionName: messages.obsSampleMissionName,
    nodeName: messages.obsSampleNodeName,
    currentPlayers: 3,
    maxPlayers: 4,
    squadMembers: [1, 2, 3].map((n) => messages.obsSampleMember(n)),
    recruitmentState: "recruiting",
    // 課題の欄に3行（完了・未完了・残り回数）を出す
    missions: { done: ["sortie"], pending: ["netracells"], counts: { icebind: 2 } },
    // ダメージの欄（D227）に、本人（見本の参加者1）・分隊の見本メンバー（見本の参加者2）・不明の記録を1件ずつ。
    // どれも1分以内なので、どの形式・分数・件数でも1行以上になる
    damages: [
      { damage: "1234567890", atMs: SAMPLE_NOW_MS - 5e4, player: messages.obsSampleMember(1), self: true, source: "too_high" },
      { damage: "52000000000", atMs: SAMPLE_NOW_MS - 3e4, player: messages.obsSampleMember(2), self: false, source: "too_high" },
      { damage: "9223372036854775808", atMs: SAMPLE_NOW_MS - 1e4, player: null, self: false, source: "overflow" }
    ]
  })
});
var OBS_PAGE_BASE_CSS = [
  "html, body { background: transparent; margin: 0; }",
  "body { font-family: sans-serif; color: #fff; text-shadow: 0 0 3px #000, 0 0 3px #000; padding: 8px; font-size: 20px; }",
  ".row { margin-bottom: 4px; }",
  ".label { opacity: 0.8; margin-right: 0.5em; }",
  "ul { list-style: none; margin: 0; padding: 0 0 0 1em; }",
  '[data-field="notice"]:empty { display: none; }',
  '[data-field="missions"][hidden] { display: none; }',
  '[data-field="damage"][hidden] { display: none; }'
].join("\n");
var defaultRow = (label, field) => `<div class="row"><span class="label">${label}</span><span data-field="${field}"></span></div>`;
var OBS_TEMPLATE_DEFAULT = Object.freeze({
  html: [
    '<div class="row" data-field="notice"></div>',
    '<div data-field="info">',
    defaultRow(messages.obsMission, "mission"),
    defaultRow(messages.obsPhase, "phase"),
    defaultRow(messages.obsSquad, "squad-count"),
    '<ul data-field="roster"></ul>',
    defaultRow(messages.obsRecruitment, "state"),
    `<div class="row" data-field="missions"><span class="label">${messages.obsMissions}</span><ul data-field="mission-list"></ul></div>`,
    "</div>"
  ].join(""),
  css: [
    ".row { margin-bottom: 4px; }",
    ".label { opacity: 0.8; margin-right: 0.5em; }",
    "ul { margin: 0; padding: 0 0 0 1em; }",
    '[data-field="notice"]:empty { display: none; }'
  ].join("\n")
});
var OBS_TEMPLATE_PREVIEW_BACKDROP_CSS = "html { background-color: #3a3a3a; }";
var OBS_TEMPLATE_PREVIEW_SIZE = { width: 640, height: 360 };
var OBS_TEMPLATE_PREVIEW_CSP = "default-src 'none'; script-src 'none'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'none'; font-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
function escapeStyleText(css) {
  return css.replace(/</g, "\\3c ");
}
function buildObsTemplatePreviewDocument(doc, template) {
  const preview = doc.implementation.createHTMLDocument("");
  const csp = preview.createElement("meta");
  csp.setAttribute("http-equiv", "Content-Security-Policy");
  csp.setAttribute("content", OBS_TEMPLATE_PREVIEW_CSP);
  const styleOf = (attribute, css) => {
    const style = preview.createElement("style");
    style.setAttribute(attribute, "");
    style.textContent = escapeStyleText(css);
    return style;
  };
  preview.head.prepend(csp);
  preview.head.append(
    styleOf("data-obs-base", OBS_PAGE_BASE_CSS),
    styleOf("data-obs-preview-backdrop", OBS_TEMPLATE_PREVIEW_BACKDROP_CSS),
    styleOf("data-obs-template", template.css)
  );
  const root = preview.createElement("div");
  root.id = "obs-root";
  preview.body.replaceChildren(root);
  buildTemplateView(root, template.html);
  renderObsView(root, OBS_TEMPLATE_SAMPLE_STATE);
  return "<!doctype html>" + preview.documentElement.outerHTML;
}

// src/web/obs-template-gallery.ts
var OBS_SHARED_PATH = "/api/obs/shared";
var SHARED_TEMPLATE_ID = /^[A-Za-z0-9_-]{22}$/;
var THUMBNAIL_SIZE = { width: 320, height: 180 };
var PUBLISHER_URL_PREFIX = "https://www.twitch.tv/";
var PUBLISHER_LOGIN = /^[a-z0-9_]{1,25}$/;
function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== void 0) node.textContent = text;
  return node;
}
function button(doc, className, text) {
  const node = el(doc, "button", className, text);
  node.type = "button";
  return node;
}
function isRecord(value) {
  return typeof value === "object" && value !== null;
}
async function jsonOf(response) {
  try {
    const body = await response.json();
    return isRecord(body) ? body : {};
  } catch {
    return {};
  }
}
function publisherOf(value) {
  if (!isRecord(value)) return null;
  const { displayName, url } = value;
  if (typeof displayName !== "string" || displayName === "") return null;
  const linked = typeof url === "string" && url.startsWith(PUBLISHER_URL_PREFIX) && PUBLISHER_LOGIN.test(url.slice(PUBLISHER_URL_PREFIX.length));
  return { displayName, url: linked ? url : null };
}
function summaryOf(value) {
  if (!isRecord(value)) return null;
  const { id, name, publishedAt } = value;
  if (typeof id !== "string" || !SHARED_TEMPLATE_ID.test(id) || typeof publishedAt !== "string") return null;
  return { id, name: typeof name === "string" && name !== "" ? name : null, publishedAt, publisher: publisherOf(value.publisher) };
}
function publisherNode(doc, publisher) {
  const label = messages.sharedGallery.publisher(publisher.displayName);
  if (publisher.url === null) return el(doc, "span", "obs-shared-publisher", label);
  const link = el(doc, "a", "obs-shared-publisher", label);
  link.setAttribute("href", publisher.url);
  link.setAttribute("target", "_blank");
  link.setAttribute("rel", "noopener noreferrer");
  return link;
}
function publishedAtText(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const two = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}
function startObsTemplateGallery(root, deps) {
  const doc = root.ownerDocument;
  const m = messages.obsShared;
  const toggle = button(doc, "obs-shared-toggle", m.open);
  toggle.setAttribute("aria-expanded", "false");
  const body = el(doc, "div", "obs-shared-body");
  body.hidden = true;
  const warning = el(doc, "p", "obs-shared-warning", m.warning);
  const list = el(doc, "ul", "obs-shared-list");
  const more = button(doc, "obs-shared-more", m.more);
  more.hidden = true;
  const listMessage = el(doc, "p", "obs-shared-list-message");
  listMessage.setAttribute("role", "status");
  const detail = el(doc, "div", "obs-shared-detail");
  detail.hidden = true;
  const consentBox = el(doc, "div", "obs-shared-consent");
  const consent = button(doc, "obs-shared-consent-accept", m.consentAccept);
  const consentCancel = button(doc, "obs-shared-consent-cancel", m.cancel);
  const consentActions = el(doc, "div", "obs-shared-actions");
  consentActions.append(consent, consentCancel);
  consentBox.append(el(doc, "p", "obs-shared-consent-warning", m.consentWarning), consentActions);
  const contentBox = el(doc, "div", "obs-shared-content");
  contentBox.hidden = true;
  const sourceField = (className, label) => {
    const input = el(doc, "textarea", className);
    input.readOnly = true;
    input.spellcheck = false;
    input.rows = 6;
    const wrapper = el(doc, "label", "obs-template-field");
    wrapper.append(el(doc, "span", "obs-template-field-label", label), input);
    return [wrapper, input];
  };
  const [htmlLabel, htmlSource] = sourceField("obs-shared-html", messages.obsTemplateHtml);
  const [cssLabel, cssSource] = sourceField("obs-shared-css", messages.obsTemplateCss);
  const previewHolder = el(doc, "div", "obs-shared-preview");
  const adopt = button(doc, "obs-shared-adopt", m.adopt);
  const adoptActions = el(doc, "div", "obs-shared-actions");
  adoptActions.append(adopt);
  let setupLink = null;
  if (deps.setupHref !== void 0) {
    setupLink = el(doc, "a", "obs-shared-setup", messages.sharedGallerySetupLink);
    setupLink.href = deps.setupHref;
  }
  const contentPublisher = el(doc, "p", "obs-shared-content-publisher");
  contentBox.append(
    contentPublisher,
    htmlLabel,
    cssLabel,
    el(doc, "p", "obs-shared-preview-label", m.preview),
    previewHolder,
    adoptActions
  );
  const overwriteBox = el(doc, "div", "obs-shared-overwrite");
  overwriteBox.hidden = true;
  const overwrite = button(doc, "obs-shared-overwrite-accept", m.overwriteAccept);
  const overwriteCancel = button(doc, "obs-shared-overwrite-cancel", m.cancel);
  const overwriteActions = el(doc, "div", "obs-shared-actions");
  overwriteActions.append(overwrite, overwriteCancel);
  const overwriteWarning = el(doc, "p", "obs-shared-overwrite-warning", m.overwriteWarning);
  overwriteWarning.setAttribute("role", "alert");
  overwriteBox.append(overwriteWarning, overwriteActions);
  const detailMessage = el(doc, "p", "obs-shared-message");
  detailMessage.setAttribute("role", "status");
  detail.append(consentBox, contentBox, overwriteBox);
  body.append(warning, list, more, listMessage, detail, detailMessage);
  const initiallyOpen = deps.initiallyOpen === true;
  if (initiallyOpen) {
    body.hidden = false;
    root.append(el(doc, "h3", "obs-shared-heading", m.heading), body);
  } else {
    root.append(el(doc, "h3", "obs-shared-heading", m.heading), toggle, body);
  }
  let stopped = false;
  let listGeneration = 0;
  let next = null;
  let selected = null;
  let selection = 0;
  let busy = false;
  function renderButtons() {
    if (setupLink !== null) {
      const ready = deps.viewToken() !== null;
      const shown = ready ? adopt : setupLink;
      if (adoptActions.firstChild !== shown || adoptActions.childElementCount !== 1) adoptActions.replaceChildren(shown);
      if (!ready) overwriteBox.hidden = true;
    }
    consent.disabled = busy;
    adopt.disabled = busy || deps.viewToken() === null;
    overwrite.disabled = busy || deps.viewToken() === null;
    more.disabled = busy;
  }
  function failureText(response) {
    return response?.status === 403 ? messages.obsTemplateRejected : messages.obsTemplateSendFailed;
  }
  function closeDetail() {
    selection += 1;
    selected = null;
    busy = false;
    detail.hidden = true;
    contentBox.hidden = true;
    overwriteBox.hidden = true;
    htmlSource.value = "";
    cssSource.value = "";
    contentPublisher.replaceChildren();
    previewHolder.replaceChildren();
    for (const item of list.querySelectorAll("button[aria-pressed]")) item.setAttribute("aria-pressed", "false");
    renderButtons();
  }
  function itemOf(summary) {
    const at = publishedAtText(summary.publishedAt);
    const choose = el(doc, "button", "obs-shared-item");
    choose.type = "button";
    choose.setAttribute("aria-pressed", "false");
    const img = el(doc, "img", "obs-shared-thumbnail");
    img.setAttribute("loading", "lazy");
    img.setAttribute("width", String(THUMBNAIL_SIZE.width));
    img.setAttribute("height", String(THUMBNAIL_SIZE.height));
    img.setAttribute("alt", m.thumbnailAlt(at));
    img.setAttribute("src", deps.thumbnailSrc(summary.id));
    choose.append(img);
    if (summary.name !== null) choose.append(el(doc, "span", "obs-shared-name", summary.name));
    choose.append(el(doc, "span", "obs-shared-published-at", m.publishedAt(at)));
    choose.addEventListener("click", () => {
      if (stopped) return;
      closeDetail();
      selected = summary;
      choose.setAttribute("aria-pressed", "true");
      detailMessage.textContent = "";
      consentBox.hidden = false;
      detail.hidden = false;
    });
    const item = el(doc, "li", "obs-shared-entry");
    item.append(choose);
    if (summary.publisher !== null) item.append(publisherNode(doc, summary.publisher));
    return item;
  }
  async function loadList(append) {
    const generation = ++listGeneration;
    const path = append && next !== null ? `${OBS_SHARED_PATH}?before=${encodeURIComponent(next)}` : OBS_SHARED_PATH;
    if (!append) {
      list.replaceChildren();
      next = null;
      more.hidden = true;
    }
    listMessage.textContent = m.loading;
    try {
      const response = await deps.request(path, { method: "GET" });
      if (stopped || generation !== listGeneration) return;
      if (!response.ok) throw new Error(`status ${response.status}`);
      const result = await jsonOf(response);
      if (stopped || generation !== listGeneration) return;
      const items = (Array.isArray(result.items) ? result.items : []).map(summaryOf).filter((s) => s !== null);
      list.append(...items.map(itemOf));
      next = typeof result.next === "string" ? result.next : null;
      more.hidden = next === null;
      listMessage.textContent = list.childElementCount === 0 ? m.empty : "";
    } catch {
      if (!stopped && generation === listGeneration) listMessage.textContent = m.listFailed;
    }
  }
  async function loadContent() {
    if (selected === null || busy) return;
    const current = selection;
    const id = selected.id;
    busy = true;
    detailMessage.textContent = "";
    renderButtons();
    let response = null;
    try {
      response = await deps.request(`${OBS_SHARED_PATH}/${id}`, { method: "GET" });
      if (stopped || current !== selection) return;
      const result = await jsonOf(response);
      if (stopped || current !== selection) return;
      if (response.status === 404) {
        withdrawn();
        return;
      }
      if (!response.ok || typeof result.html !== "string" || typeof result.css !== "string") {
        detailMessage.textContent = m.contentFailed;
        return;
      }
      showContent(result.html, result.css, publisherOf(result.publisher));
    } catch {
      if (!stopped && current === selection) detailMessage.textContent = m.contentFailed;
    } finally {
      if (!stopped && current === selection) {
        busy = false;
        renderButtons();
      }
    }
  }
  function showContent(html, css, publisher) {
    htmlSource.value = html;
    cssSource.value = css;
    contentPublisher.replaceChildren(...publisher === null ? [] : [publisherNode(doc, publisher)]);
    contentPublisher.hidden = publisher === null;
    const frame = el(doc, "iframe", "obs-shared-frame");
    frame.setAttribute("sandbox", "");
    frame.setAttribute("referrerpolicy", "no-referrer");
    frame.setAttribute("width", String(OBS_TEMPLATE_PREVIEW_SIZE.width));
    frame.setAttribute("height", String(OBS_TEMPLATE_PREVIEW_SIZE.height));
    frame.setAttribute("title", m.preview);
    frame.srcdoc = buildObsTemplatePreviewDocument(doc, { html, css });
    previewHolder.replaceChildren(frame);
    consentBox.hidden = true;
    contentBox.hidden = false;
  }
  function withdrawn() {
    closeDetail();
    detailMessage.textContent = m.withdrawn;
    void loadList(false);
  }
  async function sendAdopt() {
    const viewToken = deps.viewToken();
    if (selected === null || busy || viewToken === null) return;
    const current = selection;
    const id = selected.id;
    busy = true;
    overwriteBox.hidden = true;
    detailMessage.textContent = "";
    renderButtons();
    let response = null;
    try {
      response = await deps.request(`${OBS_SHARED_PATH}/${id}/adopt`, {
        method: "POST",
        body: JSON.stringify({ viewToken })
      });
      if (stopped || current !== selection) return;
      if (response.ok) {
        detailMessage.textContent = deps.adoptedMessage ?? m.adopted;
        deps.adopted();
      } else if (response.status === 404) {
        withdrawn();
      } else if (response.status === 409) {
        detailMessage.textContent = m.adoptInvalid;
      } else {
        detailMessage.textContent = failureText(response);
      }
    } catch {
      if (!stopped && current === selection) detailMessage.textContent = failureText(null);
    } finally {
      if (!stopped && current === selection) {
        busy = false;
        renderButtons();
      }
    }
  }
  const onToggle = () => {
    const open = body.hidden;
    body.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? m.close : m.open;
    if (open) {
      closeDetail();
      detailMessage.textContent = "";
      void loadList(false);
    }
  };
  const onMore = () => {
    if (next !== null && !busy) void loadList(true);
  };
  const onConsent = () => void loadContent();
  const onCancel = () => closeDetail();
  const onAdopt = () => {
    if (selected === null || busy || deps.viewToken() === null) return;
    if (deps.hasOwnTemplate()) {
      overwriteBox.hidden = false;
      return;
    }
    void sendAdopt();
  };
  const onOverwrite = () => void sendAdopt();
  const onOverwriteCancel = () => {
    overwriteBox.hidden = true;
  };
  toggle.addEventListener("click", onToggle);
  more.addEventListener("click", onMore);
  consent.addEventListener("click", onConsent);
  consentCancel.addEventListener("click", onCancel);
  adopt.addEventListener("click", onAdopt);
  overwrite.addEventListener("click", onOverwrite);
  overwriteCancel.addEventListener("click", onOverwriteCancel);
  renderButtons();
  if (initiallyOpen) void loadList(false);
  return {
    viewTokenChanged: () => {
      if (!stopped) renderButtons();
    },
    stop: () => {
      stopped = true;
      toggle.removeEventListener("click", onToggle);
      more.removeEventListener("click", onMore);
      consent.removeEventListener("click", onConsent);
      consentCancel.removeEventListener("click", onCancel);
      adopt.removeEventListener("click", onAdopt);
      overwrite.removeEventListener("click", onOverwrite);
      overwriteCancel.removeEventListener("click", onOverwriteCancel);
    }
  };
}

// src/web/obs-template-panel.ts
var OBS_TEMPLATE_PATH = "/api/obs/template";
var OBS_TEMPLATE_VIEW_TOKEN_PATH = "/api/obs/template/view-token";
var OBS_TEMPLATE_AI_CHECK_PATH = "/api/obs/template/ai-check";
var OBS_TEMPLATE_PUBLISH_PATH = "/api/obs/template/publish";
var OBS_TEMPLATE_RESTORE_PATH = "/api/obs/template/restore";
var OBS_TEMPLATE_PREVIEW_DELAY_MS = 300;
var STATUSES = ["unchecked", "ai_safe", "ai_unsafe"];
function el2(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== void 0) node.textContent = text;
  return node;
}
function isRecord2(value) {
  return typeof value === "object" && value !== null;
}
async function jsonOf2(response) {
  try {
    const body = await response.json();
    return isRecord2(body) ? body : {};
  } catch {
    return {};
  }
}
function statusOf(value) {
  return typeof value === "string" && STATUSES.includes(value) ? value : null;
}
function reasonsOf(value) {
  return Array.isArray(value) ? value.filter((r) => typeof r === "string") : [];
}
function publishedOf(value) {
  if (!isRecord2(value)) return null;
  const { id, name, publishedAt } = value;
  if (typeof id !== "string" || !SHARED_TEMPLATE_ID.test(id) || typeof publishedAt !== "string") return null;
  return { id, name: typeof name === "string" && name !== "" ? name : null, publishedAt };
}
function invalidTemplateText(body) {
  const v = messages.obsTemplateViolations;
  const name = typeof body.name === "string" && body.name !== "" ? body.name : null;
  const detail = (() => {
    if (body.field === "html") {
      switch (body.reason) {
        case "too_large":
          return v.htmlTooLarge;
        case "html_element":
          return name === null ? v.other : v.htmlElement(name);
        case "html_attribute":
          if (name === null) return v.other;
          return name === "class" || name === "data-field" ? v.htmlAttributeValue(name) : v.htmlAttribute(name);
        case "html_comment":
          return v.htmlComment;
      }
    }
    if (body.field === "css") {
      switch (body.reason) {
        case "too_large":
          return v.cssTooLarge;
        case "css_parse_error":
          return v.cssParseError;
        case "css_at_rule":
          return v.cssAtRule;
        case "css_property":
          return v.cssProperty;
        case "css_function":
          return v.cssFunction;
        case "css_selector":
          return v.cssSelector;
      }
    }
    return v.other;
  })();
  return messages.obsTemplateInvalid(detail);
}
function startObsTemplatePanel(root, deps) {
  const doc = root.ownerDocument;
  const textarea = (className, label) => {
    const input = el2(doc, "textarea", className);
    input.spellcheck = false;
    input.rows = 8;
    const wrapper = el2(doc, "label", "obs-template-field");
    wrapper.append(el2(doc, "span", "obs-template-field-label", label), input);
    return [wrapper, input];
  };
  const [htmlLabel, html] = textarea("obs-template-html", messages.obsTemplateHtml);
  const [cssLabel, css] = textarea("obs-template-css", messages.obsTemplateCss);
  const save = el2(doc, "button", "obs-template-save", messages.obsTemplateSave);
  save.type = "button";
  const recheck = el2(doc, "button", "obs-template-recheck", messages.obsTemplateRecheck);
  recheck.type = "button";
  recheck.hidden = true;
  const reset = el2(doc, "button", "obs-template-reset", messages.obsTemplateResetDefault);
  reset.type = "button";
  const actions = el2(doc, "div", "obs-template-actions");
  actions.append(save, reset, recheck);
  const frame = el2(doc, "iframe", "obs-template-frame");
  frame.setAttribute("sandbox", "");
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.setAttribute("width", String(OBS_TEMPLATE_PREVIEW_SIZE.width));
  frame.setAttribute("height", String(OBS_TEMPLATE_PREVIEW_SIZE.height));
  frame.setAttribute("title", messages.obsTemplatePreview);
  const previewBox = el2(doc, "div", "obs-template-preview");
  previewBox.append(frame);
  const statusText = el2(doc, "p", "obs-template-status");
  statusText.setAttribute("role", "status");
  const result = el2(doc, "p", "obs-template-result");
  result.setAttribute("role", "status");
  const warning = el2(doc, "p", "obs-template-warning");
  warning.setAttribute("role", "alert");
  const reasonsBox = el2(doc, "div", "obs-template-reasons");
  reasonsBox.hidden = true;
  const reasonsList = el2(doc, "ul", "obs-template-reason-list");
  reasonsBox.append(el2(doc, "p", "obs-template-reasons-heading", messages.obsTemplateReasons), reasonsList);
  const fields = el2(doc, "dl", "obs-template-field-names");
  for (const name of OBS_TEMPLATE_FIELDS) {
    fields.append(el2(doc, "dt", void 0, name), el2(doc, "dd", void 0, messages.obsTemplateFieldLabels[name]));
  }
  const fieldsBox = el2(doc, "div", "obs-template-fields");
  fieldsBox.append(el2(doc, "p", "obs-template-fields-heading", messages.obsTemplateFields), fields);
  const p = messages.obsPublish;
  const publishBox = el2(doc, "div", "obs-publish");
  const publishedText = el2(doc, "p", "obs-publish-published");
  const publishedName = el2(doc, "p", "obs-publish-published-name");
  const nameInput = el2(doc, "input", "obs-publish-name");
  nameInput.type = "text";
  nameInput.spellcheck = false;
  const nameLabel = el2(doc, "label", "obs-publish-name-field");
  nameLabel.append(el2(doc, "span", "obs-publish-name-label", p.nameLabel), nameInput);
  const publish = el2(doc, "button", "obs-publish-submit", p.publish);
  publish.type = "button";
  const unpublish = el2(doc, "button", "obs-publish-withdraw", p.unpublish);
  unpublish.type = "button";
  const restore = el2(doc, "button", "obs-publish-restore", p.restore);
  restore.type = "button";
  const publishActions = el2(doc, "div", "obs-template-actions");
  publishActions.append(publish, unpublish, restore);
  const publishLocked = el2(doc, "p", "obs-publish-locked");
  const publishResult = el2(doc, "p", "obs-publish-result");
  publishResult.setAttribute("role", "status");
  const publishWarning = el2(doc, "p", "obs-publish-warning");
  publishWarning.setAttribute("role", "alert");
  const publishLogin = el2(doc, "a", "obs-publish-login", p.loginLink);
  publishLogin.hidden = true;
  if (deps.loginHref !== void 0) publishLogin.href = deps.loginHref;
  publishBox.append(
    el2(doc, "h4", "obs-publish-heading", p.heading),
    el2(doc, "p", "obs-publish-note", p.note),
    publishedText,
    publishedName,
    nameLabel,
    publishLocked,
    publishActions,
    publishResult,
    publishWarning,
    publishLogin
  );
  const galleryBox = el2(doc, "section", "obs-shared");
  root.append(
    el2(doc, "h3", "obs-template-heading", messages.obsTemplateHeading),
    el2(doc, "p", "obs-template-hint", messages.obsTemplateHint),
    htmlLabel,
    cssLabel,
    actions,
    el2(doc, "p", "obs-template-preview-label", messages.obsTemplatePreview),
    previewBox,
    statusText,
    result,
    warning,
    reasonsBox,
    publishBox,
    fieldsBox,
    galleryBox
  );
  let stopped = false;
  let busy = false;
  let status = null;
  let edited = false;
  let hasOwnTemplate = false;
  let published = null;
  let restorable = false;
  let publishBusy = false;
  let previewTimer;
  let previewDocument = null;
  function render() {
    statusText.textContent = messages.obsTemplateStatus(messages.obsTemplateStatusLabels[status ?? "none"]);
    recheck.hidden = status !== "unchecked";
    save.disabled = busy || deps.viewToken() === null;
    recheck.disabled = busy;
    reset.disabled = busy;
    renderPublish();
  }
  function renderPreview() {
    clearTimeout(previewTimer);
    previewTimer = void 0;
    if (stopped) return;
    const next = buildObsTemplatePreviewDocument(doc, { html: html.value, css: css.value });
    if (next === previewDocument) return;
    previewDocument = next;
    frame.srcdoc = next;
  }
  function schedulePreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(renderPreview, OBS_TEMPLATE_PREVIEW_DELAY_MS);
  }
  function fillInputs(body) {
    if (typeof body.html === "string") {
      html.value = body.html;
      css.value = typeof body.css === "string" ? body.css : "";
    } else {
      html.value = OBS_TEMPLATE_DEFAULT.html;
      css.value = OBS_TEMPLATE_DEFAULT.css;
    }
  }
  function renderPublish() {
    const canPublish = status === "ai_safe";
    publishedText.hidden = published === null;
    publishedText.textContent = published === null ? "" : p.published(publishedAtText(published.publishedAt));
    publishedName.hidden = published?.name == null;
    publishedName.textContent = published?.name == null ? "" : p.publishedName(published.name);
    nameLabel.hidden = !canPublish;
    publish.hidden = !canPublish;
    publish.textContent = published === null ? p.publish : p.republish;
    unpublish.hidden = published === null;
    restore.hidden = !restorable;
    publishLocked.hidden = canPublish;
    publishLocked.textContent = canPublish ? "" : status === "unchecked" ? p.needsRecheck : p.needsAiCheck;
    publish.disabled = publishBusy;
    unpublish.disabled = publishBusy;
    restore.disabled = publishBusy;
  }
  function applyPublishState(body) {
    published = publishedOf(body.published);
    restorable = body.restorable === true;
    nameInput.value = published?.name ?? "";
  }
  function showReasons(reasons) {
    reasonsList.replaceChildren(...reasons.map((reason) => el2(doc, "li", void 0, reason)));
    reasonsBox.hidden = status !== "ai_unsafe" || reasons.length === 0;
  }
  function failureText(response) {
    return response?.status === 403 ? messages.obsTemplateRejected : messages.obsTemplateSendFailed;
  }
  function showChecked(body, done) {
    status = statusOf(body.status);
    showReasons(reasonsOf(body.reasons));
    result.textContent = done;
    warning.textContent = body.aiCheck === "limited" ? messages.obsTemplateAiLimited : body.aiCheck === "failed" ? messages.obsTemplateAiFailed : "";
  }
  async function send(path, init, done) {
    busy = true;
    result.textContent = "";
    render();
    let response = null;
    try {
      response = await deps.request(path, init);
      if (stopped) return;
      const body = await jsonOf2(response);
      if (stopped) return;
      if (response.ok) {
        if (path === OBS_TEMPLATE_PATH) hasOwnTemplate = true;
        showChecked(body, done);
      } else if (response.status === 400 && body.error === "invalid_template") {
        warning.textContent = invalidTemplateText(body);
      } else {
        warning.textContent = failureText(response);
      }
    } catch {
      if (!stopped) warning.textContent = failureText(null);
    } finally {
      if (!stopped) {
        busy = false;
        render();
      }
    }
  }
  async function load(force) {
    try {
      const response = await deps.request(OBS_TEMPLATE_PATH, { method: "GET" });
      if (stopped) return;
      if (!response.ok) throw new Error(`status ${response.status}`);
      const body = await jsonOf2(response);
      if (stopped) return;
      if (!edited || force) {
        fillInputs(body);
        edited = false;
      }
      hasOwnTemplate = typeof body.html === "string";
      status = statusOf(body.status);
      showReasons(reasonsOf(body.reasons));
      applyPublishState(body);
      render();
      renderPreview();
    } catch {
      if (!stopped) warning.textContent = messages.obsTemplateLoadFailed;
    }
  }
  async function sendPublish(path, init, handle) {
    publishBusy = true;
    publishWarning.textContent = "";
    publishLogin.hidden = true;
    render();
    try {
      const response = await deps.request(path, init);
      if (stopped) return;
      const body = await jsonOf2(response);
      if (stopped) return;
      publishResult.textContent = "";
      handle(response, body);
    } catch {
      if (!stopped) {
        publishResult.textContent = "";
        publishWarning.textContent = failureText(null);
      }
    } finally {
      if (!stopped) {
        publishBusy = false;
        render();
      }
    }
  }
  function handlePublished(response, body) {
    const done = response.ok ? publishedOf(body) : null;
    if (done !== null) {
      published = done;
      nameInput.value = done.name ?? "";
      publishResult.textContent = p.done(publishedAtText(done.publishedAt));
      return;
    }
    switch (response.status) {
      case 400:
        publishWarning.textContent = p.invalidName;
        return;
      case 401:
        if (body.error !== "login_required") break;
        publishWarning.textContent = p.loginRequired;
        publishLogin.hidden = deps.loginHref === void 0;
        return;
      case 404:
      case 409:
        publishWarning.textContent = p.needsAiCheck;
        return;
      case 429:
        publishWarning.textContent = p.limited;
        return;
      case 503:
        publishWarning.textContent = p.thumbnailFailed;
        return;
    }
    publishWarning.textContent = failureText(response);
  }
  function handleWithdrawn(response) {
    if (!response.ok) {
      publishWarning.textContent = failureText(response);
      return;
    }
    published = null;
    nameInput.value = "";
    publishResult.textContent = p.unpublished;
  }
  function handleRestored(response, body) {
    if (response.status === 404) {
      restorable = false;
      publishWarning.textContent = p.noBackup;
      return;
    }
    if (!response.ok) {
      publishWarning.textContent = failureText(response);
      return;
    }
    fillInputs(body);
    edited = false;
    hasOwnTemplate = typeof body.html === "string";
    status = statusOf(body.status);
    showReasons(reasonsOf(body.reasons));
    warning.textContent = "";
    restorable = false;
    publishResult.textContent = p.restored;
    renderPreview();
  }
  const onInput = () => {
    edited = true;
    schedulePreview();
  };
  const onReset = () => {
    if (busy) return;
    html.value = OBS_TEMPLATE_DEFAULT.html;
    css.value = OBS_TEMPLATE_DEFAULT.css;
    edited = true;
    result.textContent = messages.obsTemplateResetDone;
    renderPreview();
  };
  const onSave = () => {
    const viewToken = deps.viewToken();
    if (busy || viewToken === null) return;
    void send(
      OBS_TEMPLATE_PATH,
      { method: "PUT", body: JSON.stringify({ viewToken, html: html.value, css: css.value }) },
      messages.obsTemplateSaved
    );
  };
  const onRecheck = () => {
    if (busy || status !== "unchecked") return;
    void send(OBS_TEMPLATE_AI_CHECK_PATH, { method: "POST" }, messages.obsTemplateRechecked);
  };
  const onPublish = () => {
    if (publishBusy || status !== "ai_safe") return;
    const named = normalizeSharedTemplateName(nameInput.value);
    if (!named.ok) {
      publishResult.textContent = "";
      publishWarning.textContent = p.invalidName;
      return;
    }
    void sendPublish(OBS_TEMPLATE_PUBLISH_PATH, { method: "POST", body: JSON.stringify({ name: named.name }) }, handlePublished);
    publishResult.textContent = p.publishing;
  };
  const onUnpublish = () => {
    if (publishBusy || published === null) return;
    publishResult.textContent = "";
    void sendPublish(OBS_TEMPLATE_PUBLISH_PATH, { method: "DELETE" }, (response) => handleWithdrawn(response));
  };
  const onRestore = () => {
    if (publishBusy || !restorable) return;
    publishResult.textContent = "";
    void sendPublish(OBS_TEMPLATE_RESTORE_PATH, { method: "POST" }, handleRestored);
  };
  html.addEventListener("input", onInput);
  css.addEventListener("input", onInput);
  save.addEventListener("click", onSave);
  reset.addEventListener("click", onReset);
  recheck.addEventListener("click", onRecheck);
  publish.addEventListener("click", onPublish);
  unpublish.addEventListener("click", onUnpublish);
  restore.addEventListener("click", onRestore);
  const gallery = startObsTemplateGallery(galleryBox, {
    request: deps.request,
    viewToken: deps.viewToken,
    thumbnailSrc: deps.thumbnailSrc,
    hasOwnTemplate: () => hasOwnTemplate,
    // 採用の 200 の後に GET /api/obs/template を読み直し、入力欄と状態（採用前に戻すを含む）を更新する
    adopted: () => {
      if (!stopped) void load(true);
    }
  });
  render();
  renderPreview();
  void load(false);
  return {
    viewTokenChanged: () => {
      if (stopped) return;
      render();
      gallery.viewTokenChanged();
      const viewToken = deps.viewToken();
      if (viewToken === null) return;
      Promise.resolve().then(() => deps.request(OBS_TEMPLATE_VIEW_TOKEN_PATH, { method: "PUT", body: JSON.stringify({ viewToken }) })).then((response) => {
        if (!response.ok) throw new Error(`status ${response.status}`);
      }).catch(() => {
        if (!stopped) warning.textContent = messages.obsTemplateBindFailed;
      });
    },
    stop: () => {
      stopped = true;
      clearTimeout(previewTimer);
      previewTimer = void 0;
      html.removeEventListener("input", onInput);
      css.removeEventListener("input", onInput);
      save.removeEventListener("click", onSave);
      reset.removeEventListener("click", onReset);
      recheck.removeEventListener("click", onRecheck);
      publish.removeEventListener("click", onPublish);
      unpublish.removeEventListener("click", onUnpublish);
      restore.removeEventListener("click", onRestore);
      gallery.stop();
    }
  };
}
export {
  OBS_TEMPLATE_AI_CHECK_PATH,
  OBS_TEMPLATE_PATH,
  OBS_TEMPLATE_PREVIEW_DELAY_MS,
  OBS_TEMPLATE_PUBLISH_PATH,
  OBS_TEMPLATE_RESTORE_PATH,
  OBS_TEMPLATE_VIEW_TOKEN_PATH,
  invalidTemplateText,
  startObsTemplatePanel
};
