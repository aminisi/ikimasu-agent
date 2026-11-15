// 生成物。編集しない。src/web/mission-panel.ts を node scripts/build-agent-mission-panel.mjs で束ねたもの（D83）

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
function dailyBoundary(nowMs) {
  return Math.floor(nowMs / DAY_MS) * DAY_MS;
}
function weeklyBoundary(nowMs) {
  return Math.floor((nowMs - FIRST_MONDAY_MS) / WEEK_MS) * WEEK_MS + FIRST_MONDAY_MS;
}
function nextBoundary(nowMs) {
  return dailyBoundary(nowMs) + DAY_MS;
}
function isMissionEnabled(record, id) {
  return !Object.hasOwn(record.enabled, id) || record.enabled[id] !== false;
}
function newMissionRecord(nowMs, defs = MISSION_DEFINITIONS) {
  const done = {};
  const counts = {};
  const enabled = {};
  for (const def of defs) {
    if (def.kind === "done") done[def.id] = false;
    else counts[def.id] = def.initial;
    enabled[def.id] = true;
  }
  return {
    version: 1,
    dailyEpoch: dailyBoundary(nowMs),
    weeklyEpoch: weeklyBoundary(nowMs),
    done,
    counts,
    enabled,
    disabledEpoch: {},
    eelogReadAt: null
  };
}
function applyResets(record, nowMs, defs = MISSION_DEFINITIONS) {
  const daily = dailyBoundary(nowMs);
  const weekly = weeklyBoundary(nowMs);
  const d = Math.floor((daily - record.dailyEpoch) / DAY_MS);
  const w = Math.floor((weekly - record.weeklyEpoch) / WEEK_MS);
  if (d < 1 && w < 1) return record;
  const done = { ...record.done };
  const counts = { ...record.counts };
  for (const def of defs) {
    const passed = def.period === "daily" ? d : w;
    if (passed < 1 || !isMissionEnabled(record, def.id)) continue;
    if (def.kind === "done") {
      if (Object.hasOwn(done, def.id)) done[def.id] = false;
    } else if (Object.hasOwn(counts, def.id)) {
      counts[def.id] = Math.min(def.max, counts[def.id] + def.grantPerPeriod * passed);
    }
  }
  return {
    version: 1,
    dailyEpoch: d >= 1 ? daily : record.dailyEpoch,
    weeklyEpoch: w >= 1 ? weekly : record.weeklyEpoch,
    done,
    counts,
    enabled: record.enabled,
    disabledEpoch: record.disabledEpoch,
    eelogReadAt: record.eelogReadAt
  };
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

// src/web/mission-panel.ts
var BOUNDARY_RECHECK_MAX_MS = 60 * 60 * 1e3;
function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== void 0) node.textContent = text;
  return node;
}
function button(doc, className, text, label) {
  const node = el(doc, "button", className, text);
  node.type = "button";
  node.setAttribute("aria-label", label);
  return node;
}
function createMissionPanel(root, store, clock) {
  const doc = root.ownerDocument;
  const { setTimeout: schedule, clearTimeout: cancel } = clock;
  const list = el(doc, "ul", "mission-list");
  const unavailable = el(doc, "p", "mission-unavailable", messages.missionUnavailable);
  unavailable.hidden = true;
  const rows = MISSION_DEFINITIONS.map((def) => {
    const item = el(doc, "li", "mission-item");
    item.dataset.mission = def.id;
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
  let record = null;
  let failed = false;
  let timer;
  let applying = Promise.resolve();
  function render() {
    if (stopped) return;
    list.hidden = failed;
    unavailable.hidden = !failed;
    if (failed) return;
    const now = clock.now();
    const shown = record === null ? newMissionRecord(now) : applyResets(record, now);
    list.classList.toggle("mission-initial", record === null);
    for (const row of rows) {
      const { def } = row;
      const enabled = isMissionEnabled(shown, def.id);
      row.enable.setAttribute("aria-pressed", String(enabled));
      if (enabled) delete row.item.dataset.disabled;
      else row.item.dataset.disabled = "true";
      if (def.kind === "done") {
        const done = shown.done[def.id] === true;
        row.toggle.textContent = done ? messages.missionDone : messages.missionNotDone;
        row.toggle.setAttribute("aria-pressed", String(done));
        row.toggle.disabled = !enabled;
      } else {
        const count = shown.counts[def.id] ?? def.initial;
        row.remaining.textContent = messages.missionRemaining(count);
        row.decrease.disabled = !enabled || count <= 0;
        row.increase.disabled = !enabled || count >= def.max;
      }
    }
  }
  function fail() {
    failed = true;
    render();
  }
  function apply(makeOp) {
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
  function scheduleBoundary() {
    if (stopped) return;
    if (timer !== void 0) cancel(timer);
    const now = clock.now();
    const delay = Math.min(nextBoundary(now) - now, BOUNDARY_RECHECK_MAX_MS);
    timer = schedule(() => {
      timer = void 0;
      render();
      scheduleBoundary();
    }, delay);
  }
  function current() {
    const now = clock.now();
    return record === null ? newMissionRecord(now) : applyResets(record, now);
  }
  const listeners = rows.map((row) => {
    const { def } = row;
    const onEnable = () => apply(() => ({ type: "set_enabled", id: def.id, enabled: !isMissionEnabled(current(), def.id) }));
    row.enable.addEventListener("click", onEnable);
    const removeEnable = () => row.enable.removeEventListener("click", onEnable);
    if (def.kind === "done") {
      const onToggle = () => apply(() => ({ type: "set_done", id: def.id, done: current().done[def.id] !== true }));
      row.toggle.addEventListener("click", onToggle);
      return () => {
        removeEnable();
        row.toggle.removeEventListener("click", onToggle);
      };
    }
    const onDecrease = () => apply(() => ({ type: "adjust", id: def.id, delta: -1 }));
    const onIncrease = () => apply(() => ({ type: "adjust", id: def.id, delta: 1 }));
    row.decrease.addEventListener("click", onDecrease);
    row.increase.addEventListener("click", onIncrease);
    return () => {
      removeEnable();
      row.decrease.removeEventListener("click", onDecrease);
      row.increase.removeEventListener("click", onIncrease);
    };
  });
  const unsubscribe = store.subscribe((next) => {
    if (failed) return;
    record = next;
    render();
  });
  render();
  scheduleBoundary();
  applying = store.load().then(
    (loaded) => {
      record = loaded;
      render();
    },
    () => fail()
  );
  return {
    stop: () => {
      stopped = true;
      if (timer !== void 0) cancel(timer);
      timer = void 0;
      unsubscribe();
      for (const remove of listeners) remove();
    }
  };
}
export {
  BOUNDARY_RECHECK_MAX_MS,
  createMissionPanel
};
