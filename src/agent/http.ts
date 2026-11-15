import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AssetReader } from "./assets.js";
import { parseComment, parseMissionOpBody, parseRecruitMaxPlayers, parseSettings, parseStreamUrl, parseTags, TAG_MAX_LENGTH } from "./config.js";
import type { AgentCore, AgentEventName, LifecycleEvent, SnapshotEvent } from "./agent.js";
import type { TagCandidate } from "./tag-client.js";
import { SHARED_TEMPLATE_ID_PATTERN, type ObsTemplateClient, type RelayResponse } from "./obs-template-client.js";
import type { StreamerLoginController } from "./streamer-login.js";

// 127.0.0.1:47651 の HTTP（D9）。操作画面 / ・Server-Sent Events /events・操作の入口を出す。
// OBS 表示はサーバ経由の /obs/<表示用の文字列> に移したので、手元の /obs は出さない（D25）

export const AGENT_HOST = "127.0.0.1";
export const AGENT_PORT = 47651;

// GET /api/agent-info が返す固定の文字列。2回目の起動で、ポートを使っているのが自分のローカル実行プログラムかを見分ける（D29）
export const AGENT_APP_NAME = "ikimasu_s-agent";

// GET /api/agent-info?nonce=<乱数> の nonce（D44）。2回目の起動が 16 バイトの乱数を base64url（22文字）で送る
export const AGENT_INFO_NONCE_QUERY = "nonce";
const AGENT_INFO_NONCE_PATTERN = /^[A-Za-z0-9_-]{22}$/;

// 合言葉を知っている証し（D44）。base64url(HMAC-SHA256(合言葉, nonce))。合言葉そのものは応答に出さない
export function agentInfoProof(token: string, nonce: string): string {
  return createHmac("sha256", token).update(nonce, "utf8").digest("base64url");
}

// /events の無通信時の空送信（コメント行）の間隔（D9）
export const SSE_HEARTBEAT_MS = 15_000;

// /events を同時に開ける数（AI が決めた仮置き。操作画面のいくつかで足りる。開きっぱなしの接続でメモリを使い切らない）
export const MAX_SSE_CLIENTS = 32;

// PUT /api/settings の本文の上限（AI が決めた仮置き）。ひとことコメント100文字とタグ10件×20文字（D31）が UTF-8 で入るよう、
// 書き込み口の本文の上限（D31 の BODY_LIMIT_BYTES）と同じ値にする
export const SETTINGS_BODY_LIMIT_BYTES = 4096;

// POST /api/missions の本文の上限（D83 の Metrics）
export const MISSIONS_BODY_LIMIT_BYTES = 1024;

// テンプレートの保存・再検査の本文の上限（D95。サーバの OBS_TEMPLATE_BODY_LIMIT_BYTES — D92 — と同じ）
export const OBS_TEMPLATE_BODY_LIMIT_BYTES = 40_960;

// 公開・採用の本文の上限（D99 の OBS_SHARED_BODY_LIMIT_BYTES と同じ。名前（40コードポイント）を \u の書き方で送っても収まる）
export const OBS_SHARED_BODY_LIMIT_BYTES = 1_024;

// POST /api/visibility の本文の上限（D135。サーバの VISIBILITY_BODY_LIMIT_BYTES — D131 — と同じ）
export const VISIBILITY_BODY_LIMIT_BYTES = 256;

// POST /api/visibility の本文 { "hidden": true | false } の hidden。他の鍵・真偽値でない値・JSON でなければ null
function parseHiddenBody(text: string): boolean | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const keys = Object.keys(value);
  if (keys.length !== 1 || keys[0] !== "hidden") return null;
  const hidden = (value as { hidden: unknown }).hidden;
  return typeof hidden === "boolean" ? hidden : null;
}

// 操作と読み取りの口に添える合言葉（D44）。/api/* はこのヘッダ、/events は EventSource がヘッダを付けられないのでクエリ k で受ける
export const AGENT_TOKEN_HEADER = "x-ikimasu-agent-token";
export const AGENT_TOKEN_QUERY = "k";

// 配る画面のファイル。パスとファイル名・種類。
// tag-input.js は一覧画面の候補つきのタグ入力の部品（src/web/tag-input.ts）を束ねた生成物（D31。scripts/build-agent-tag-input.mjs）、
// mission-panel.js は一覧画面の課題の欄（src/web/mission-panel.ts）を束ねた生成物（D83。scripts/build-agent-mission-panel.mjs）、
// obs-template-panel.js はドロップページのテンプレートの編集欄（src/web/obs-template-panel.ts）を束ねた生成物（D95・D100。
// scripts/build-agent-obs-template-panel.mjs）、
// display-names.js はミッション名とノード名の表示名（src/shared/display-names.ts）を束ねた生成物（D186。scripts/build-agent-display-names.mjs）
const ASSETS = {
  "/": { file: "index.html", type: "text/html; charset=utf-8" },
  "/index.js": { file: "index.js", type: "text/javascript; charset=utf-8" },
  "/view.js": { file: "view.js", type: "text/javascript; charset=utf-8" },
  "/tag-input.js": { file: "tag-input.js", type: "text/javascript; charset=utf-8" },
  "/mission-panel.js": { file: "mission-panel.js", type: "text/javascript; charset=utf-8" },
  "/obs-template-panel.js": { file: "obs-template-panel.js", type: "text/javascript; charset=utf-8" },
  "/display-names.js": { file: "display-names.js", type: "text/javascript; charset=utf-8" },
} as const;

type AssetPath = keyof typeof ASSETS;

export type Assets = Record<AssetPath, string>;

// 配る画面のファイル名の一覧。実行ファイル（D13）では sea-config.json の assets にすべて入れる
export const ASSET_FILES: readonly string[] = Object.values(ASSETS).map((a) => a.file);

// 画面のファイルを読み込む（起動時に1回）。読み方は実行ファイルと開発時で差し替える（assets.ts）
export async function loadAssets(read: AssetReader): Promise<Assets> {
  const entries = await Promise.all((Object.keys(ASSETS) as AssetPath[]).map(async (p) => [p, await read(ASSETS[p].file)] as const));
  return Object.fromEntries(entries) as Assets;
}

// 画面には外部の読み込みを許さない。値は textContent で入れる（D9）ので、スクリプトは自分のファイルだけ
const CONTENT_SECURITY_POLICY =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

export interface AgentHttpOptions {
  core: AgentCore;
  assets: Assets;
  // タグの候補の中継（D31）。失敗は空の候補で返す
  tags: { candidates(prefix: string): Promise<TagCandidate[]> };
  // OBS 表示のテンプレート（D95）とその共有（D100）の中継
  obsTemplate: Pick<
    ObsTemplateClient,
    "template" | "saveTemplate" | "aiCheck" | "list" | "content" | "publish" | "unpublish" | "restore" | "adopt" | "thumbnail"
  >;
  // 配信者のログイン（D123）。「配信者としてログインする」「ログアウト」の口が呼ぶ。省けば両方の口は 503
  streamerLogin?: Pick<StreamerLoginController, "begin" | "logout">;
  // 待ち受けている実際のポート（テストで 0 を指定したときに後から決まる）
  port: () => number;
  // 起動ごとの合言葉（D44）。GET /api/agent-info を除く /api/* と /events で求める
  token: string;
  // 先に待ち受けを始めておいたサーバ（D29: 2回目の起動で agent.json を読む前にポートの使用中を知るため）。無ければ作る
  server?: Server;
}

export interface AgentHttpServer {
  server: Server;
  // /events の全接続へ送る
  publish(event: AgentEventName, data: SnapshotEvent | LifecycleEvent): void;
  // 開いている /events を閉じる（終了時）
  closeEvents(): void;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

// サーバの応答を状態と本文のまま窓へ返す（D95 / D100）
function sendRelay(res: ServerResponse, relayed: RelayResponse): void {
  if (relayed.body === null) {
    res.writeHead(relayed.status, { "Cache-Control": "no-store" });
    res.end();
    return;
  }
  res.writeHead(relayed.status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(relayed.body);
}

type SharedSub = "" | "/adopt" | "/thumbnail";

// 公開テンプレートの :id を持つ経路（D100）。/api/obs/shared/<id>・/api/obs/shared/<id>/adopt・/api/obs/shared/<id>/thumbnail。
// 当たらなければ null。id の形はここでは問わない（形の違う id は呼び出し側が中継せずに 404 にする）
const SHARED_ID_ROUTE = /^\/api\/obs\/shared\/([^/]+)(\/adopt|\/thumbnail)?$/;
function sharedIdRoute(pathname: string): { id: string; sub: SharedSub } | null {
  const m = SHARED_ID_ROUTE.exec(pathname);
  return m === null ? null : { id: m[1], sub: (m[2] ?? "") as SharedSub };
}

// サムネイルの経路か（D100）。img 要素は合言葉のヘッダを付けられないので、合言葉の代わりに Sec-Fetch-Dest を確かめる
function isThumbnailRoute(method: string | undefined, pathname: string): boolean {
  return method === "GET" && sharedIdRoute(pathname)?.sub === "/thumbnail";
}

function sseFrame(event: AgentEventName, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

// 他のサイトからの要求の偽造と DNS の再結合を防ぐ（D9 の Conditions）。
// Host が 127.0.0.1:<ポート> でないもの、Origin が付いていて自分のものでないものを拒む。
// D9 は POST / PUT に求めているが、/events は分隊名簿を流すので GET にも同じ検査をかける。
// 他のサイトの <script src> などは Origin を付けずに GET するので、ブラウザが付ける Sec-Fetch-Site でも拒む
// （/events の接続の枠を埋められないようにする。URL を直接開いたときは none、自分のページからは same-origin）
function isAllowedRequest(req: IncomingMessage, port: number): boolean {
  const self = `${AGENT_HOST}:${port}`;
  if ((req.headers.host ?? "").toLowerCase() !== self) return false;
  const site = req.headers["sec-fetch-site"];
  if (site !== undefined && site !== "same-origin" && site !== "none") return false;
  const origin = req.headers.origin;
  return origin === undefined || origin === `http://${self}`;
}

// 合言葉が起動ごとの値と一致するか（D44）。一定時間で比べ、長さが違えば不一致
function isTokenMatch(given: string | null | undefined, expected: string): boolean {
  if (typeof given !== "string") return false;
  const a = Buffer.from(given, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

// 合言葉を求める口か（D44）。画面のファイル・/favicon.ico・GET /api/agent-info（2回目の起動の見分け — D29）・
// サムネイル（img 要素が読む — D100）は求めない
function requiresToken(method: string | undefined, pathname: string): boolean {
  if (pathname === "/events") return true;
  if (!pathname.startsWith("/api/")) return false;
  if (isThumbnailRoute(method, pathname)) return false;
  return !(method === "GET" && pathname === "/api/agent-info");
}

// 本文を上限まで読む。超えたら null
async function readBody(req: IncomingMessage, limit: number): Promise<string | null> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = chunk as Buffer;
    total += buf.length;
    if (total > limit) return null;
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

// JSON の本文を上限まで読む。Content-Type が JSON でなければ 415、上限を超えたら 413 を返して null
async function readJsonBody(req: IncomingMessage, res: ServerResponse, limit: number): Promise<string | null> {
  if (!(req.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) {
    sendJson(res, 415, { error: "unsupported_media_type" });
    return null;
  }
  const text = await readBody(req, limit);
  if (text === null) sendJson(res, 413, { error: "body_too_large" });
  return text;
}

export function createAgentHttpServer(options: AgentHttpOptions): AgentHttpServer {
  const { core, assets } = options;
  const clients = new Set<ServerResponse>();

  function openEvents(req: IncomingMessage, res: ServerResponse): void {
    if (clients.size >= MAX_SSE_CLIENTS) {
      sendJson(res, 503, { error: "too_many_connections" });
      return;
    }
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
    });
    // 開いた時点の値を先に送る
    res.write(sseFrame("snapshot", core.currentSnapshotEvent()));
    res.write(sseFrame("lifecycle", core.currentLifecycleEvent()));
    clients.add(res);
    const heartbeat = setInterval(() => res.write(": ping\n\n"), SSE_HEARTBEAT_MS);
    const close = () => {
      clearInterval(heartbeat);
      clients.delete(res);
    };
    req.on("close", close);
    res.on("error", close);
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (!isAllowedRequest(req, options.port())) {
      sendJson(res, 403, { error: "forbidden" });
      return;
    }
    const url = new URL(req.url ?? "/", `http://${AGENT_HOST}`);
    const route = `${req.method} ${url.pathname}`;

    // 合言葉の検査（D44）。Host・Origin・Sec-Fetch-Site の検査（上の isAllowedRequest）の後に行う
    if (requiresToken(req.method, url.pathname)) {
      const header = req.headers[AGENT_TOKEN_HEADER];
      const given = url.pathname === "/events" ? url.searchParams.get(AGENT_TOKEN_QUERY) : Array.isArray(header) ? undefined : header;
      if (!isTokenMatch(given, options.token)) {
        sendJson(res, 401, { error: "unauthorized" });
        return;
      }
    }

    if (req.method === "GET" && url.pathname in ASSETS) {
      const p = url.pathname as AssetPath;
      res.writeHead(200, {
        "Content-Type": ASSETS[p].type,
        "Cache-Control": "no-store",
        "Content-Security-Policy": CONTENT_SECURITY_POLICY,
      });
      res.end(assets[p]);
      return;
    }

    const shared = sharedIdRoute(url.pathname);
    if (shared !== null) {
      await handleShared(req, res, shared);
      return;
    }

    switch (route) {
      case "GET /events":
        openEvents(req, res);
        return;
      case "GET /api/tags": {
        // タグの候補の中継（D31 / R53）。prefix は 1〜20文字（コードポイント）。Host・Origin の検査は上の isAllowedRequest で済んでいる
        const prefix = url.searchParams.get("prefix");
        const length = prefix === null ? 0 : Array.from(prefix).length;
        if (prefix === null || length < 1 || length > TAG_MAX_LENGTH) {
          sendJson(res, 400, { error: "invalid_query" });
          return;
        }
        sendJson(res, 200, { items: await options.tags.candidates(prefix) });
        return;
      }
      case "GET /api/agent-info": {
        // 2回目の起動の見分け（D29）。読み取りだけ。Host などの検査は上の isAllowedRequest で他の GET と同じに済んでいる。
        // nonce があれば合言葉で作った proof を添える（D44）。形の違う nonce は 400
        const nonce = url.searchParams.get(AGENT_INFO_NONCE_QUERY);
        if (nonce === null) {
          sendJson(res, 200, { app: AGENT_APP_NAME });
          return;
        }
        if (!AGENT_INFO_NONCE_PATTERN.test(nonce)) {
          sendJson(res, 400, { error: "invalid_query" });
          return;
        }
        sendJson(res, 200, { app: AGENT_APP_NAME, proof: agentInfoProof(options.token, nonce) });
        return;
      }
      case "GET /favicon.ico":
        // アイコンは持たない。ブラウザの自動の要求に 404 を出さない
        res.writeHead(204, { "Cache-Control": "no-store" });
        res.end();
        return;
      case "POST /api/start":
        await core.start();
        sendJson(res, 200, core.currentLifecycleEvent());
        return;
      case "POST /api/stop":
        await core.stop();
        sendJson(res, 200, core.currentLifecycleEvent());
        return;
      case "POST /api/close":
        // 「募集停止」（D135）。streamer の掲載中でなければ何もせず、今の状態を返す
        await core.close();
        sendJson(res, 200, core.currentLifecycleEvent());
        return;
      case "POST /api/reopen":
        // 「募集を再開する」（D135）
        await core.reopen();
        sendJson(res, 200, core.currentLifecycleEvent());
        return;
      case "POST /api/visibility": {
        // 「一覧に表示しない」「一覧に表示する」（D135）。本文は { "hidden": true | false } だけを受ける
        const text = await readJsonBody(req, res, VISIBILITY_BODY_LIMIT_BYTES);
        if (text === null) return;
        const hidden = parseHiddenBody(text);
        if (hidden === null) {
          sendJson(res, 400, { error: "invalid_body" });
          return;
        }
        if ((await core.setHidden(hidden)) === "failed") {
          sendJson(res, 502, { error: "visibility_failed" });
          return;
        }
        sendJson(res, 200, core.currentLifecycleEvent());
        return;
      }
      case "POST /api/streamer/login": {
        // 「配信者としてログインする」（D123）。合言葉を受け取って既定のブラウザを開いたら、承認待ちの状態を返す。
        // 承認待ちの問い合わせは後ろで続き、結果は /events の lifecycle の streamer で届く
        if (options.streamerLogin === undefined) {
          sendJson(res, 503, { error: "streamer_login_unavailable" });
          return;
        }
        const result = await options.streamerLogin.begin();
        if (result === "server_url_not_set") {
          sendJson(res, 409, { error: "server_url_not_set" });
          return;
        }
        if (result === "failed") {
          sendJson(res, 502, { error: "streamer_login_failed" });
          return;
        }
        sendJson(res, 200, core.currentLifecycleEvent());
        return;
      }
      case "POST /api/streamer/logout":
        // 「ログアウト」（D123）。サーバへ送ってから agent.json の印を消す
        if (options.streamerLogin === undefined) {
          sendJson(res, 503, { error: "streamer_login_unavailable" });
          return;
        }
        await options.streamerLogin.logout();
        sendJson(res, 200, core.currentLifecycleEvent());
        return;
      case "POST /api/obs/regenerate":
        // 「URL を作り直す」（D25 / R58）。Host・Origin の検査は上の isAllowedRequest で済んでいる
        await core.regenerateObsViewToken();
        sendJson(res, 200, core.currentLifecycleEvent());
        return;
      case "PUT /api/settings": {
        if (!(req.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) {
          sendJson(res, 415, { error: "unsupported_media_type" });
          return;
        }
        const text = await readBody(req, SETTINGS_BODY_LIMIT_BYTES);
        if (text === null) {
          sendJson(res, 413, { error: "body_too_large" });
          return;
        }
        let value: unknown;
        try {
          value = JSON.parse(text);
        } catch {
          value = null;
        }
        const settings = parseSettings(value);
        const streamUrl = parseStreamUrl(value);
        const recruitMaxPlayers = parseRecruitMaxPlayers(value);
        const comment = parseComment(value);
        const tags = parseTags(value);
        if (settings === null || streamUrl === null || recruitMaxPlayers === false || comment === null || tags === null) {
          sendJson(res, 400, { error: "invalid_settings" });
          return;
        }
        await core.updateSettings({ ...settings, streamUrl, recruitMaxPlayers, comment, tags });
        sendJson(res, 200, core.currentLifecycleEvent());
        return;
      }
      case "GET /api/obs/template":
        // 今のテンプレートの中継（D95）
        sendRelay(res, await options.obsTemplate.template());
        return;
      case "PUT /api/obs/template": {
        // 保存の中継（D95）。本文の viewToken は中継の側で agent.json の今の値に置き換える
        const text = await readJsonBody(req, res, OBS_TEMPLATE_BODY_LIMIT_BYTES);
        if (text === null) return;
        const relayed = options.obsTemplate.saveTemplate(text);
        if (relayed === null) {
          sendJson(res, 400, { error: "invalid_body" });
          return;
        }
        sendRelay(res, await relayed);
        return;
      }
      case "POST /api/obs/template/ai-check": {
        // AI で再検査の中継（D95）。Content-Type と大きさは PUT と同じに確かめ、本文はサーバへ送らない
        const text = await readJsonBody(req, res, OBS_TEMPLATE_BODY_LIMIT_BYTES);
        if (text === null) return;
        sendRelay(res, await options.obsTemplate.aiCheck());
        return;
      }
      case "GET /api/obs/shared":
        // 公開テンプレートの一覧の中継（D100）。before の問い合わせだけを渡す
        sendRelay(res, await options.obsTemplate.list(url.searchParams.get("before")));
        return;
      case "POST /api/obs/template/publish": {
        // 公開の中継（D100）。本文（{ name }）は変えずに送る
        const text = await readJsonBody(req, res, OBS_SHARED_BODY_LIMIT_BYTES);
        if (text === null) return;
        sendRelay(res, await options.obsTemplate.publish(text));
        return;
      }
      case "DELETE /api/obs/template/publish":
        // 取り下げの中継（D100）
        sendRelay(res, await options.obsTemplate.unpublish());
        return;
      case "POST /api/obs/template/restore":
        // 採用前に戻すの中継（D100）
        sendRelay(res, await options.obsTemplate.restore());
        return;
      case "POST /api/missions": {
        // 課題の欄の操作（D83 / D89）。set_done・adjust・set_enabled だけを受け、当てた記録（区切りのリセットを反映した値）を返す。
        // Host・Origin の検査は上の isAllowedRequest で済んでいる（D9）
        if (!(req.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) {
          sendJson(res, 415, { error: "unsupported_media_type" });
          return;
        }
        const text = await readBody(req, MISSIONS_BODY_LIMIT_BYTES);
        if (text === null) {
          sendJson(res, 413, { error: "body_too_large" });
          return;
        }
        let value: unknown;
        try {
          value = JSON.parse(text);
        } catch {
          value = null;
        }
        const op = parseMissionOpBody(value);
        if (op === null) {
          sendJson(res, 400, { error: "invalid_body" });
          return;
        }
        sendJson(res, 200, await core.applyMission(op));
        return;
      }
    }
    sendJson(res, 404, { error: "not_found" });
  }

  // 公開テンプレートの :id を持つ経路の中継（D100）。id の形が合わない要求はサーバへ送らずに 404
  async function handleShared(req: IncomingMessage, res: ServerResponse, shared: { id: string; sub: SharedSub }): Promise<void> {
    const route = `${req.method} ${shared.sub}`;
    if (!SHARED_TEMPLATE_ID_PATTERN.test(shared.id) || (route !== "GET " && route !== "POST /adopt" && route !== "GET /thumbnail")) {
      sendJson(res, 404, { error: "not_found" });
      return;
    }
    if (route === "GET ") {
      sendRelay(res, await options.obsTemplate.content(shared.id));
      return;
    }
    if (route === "POST /adopt") {
      // 本文の viewToken は中継の側で agent.json の今の値に置き換える（D100）
      const text = await readJsonBody(req, res, OBS_SHARED_BODY_LIMIT_BYTES);
      if (text === null) return;
      const relayed = options.obsTemplate.adopt(shared.id, text);
      if (relayed === null) {
        sendJson(res, 400, { error: "invalid_body" });
        return;
      }
      sendRelay(res, await relayed);
      return;
    }
    // サムネイル（D100）。Host・Origin・Sec-Fetch-Site は上の isAllowedRequest で済んでいる。img 要素からの要求だけを受ける
    if (req.headers["sec-fetch-dest"] !== "image") {
      sendJson(res, 403, { error: "forbidden" });
      return;
    }
    const png = await options.obsTemplate.thumbnail(shared.id);
    if (png === null) {
      sendJson(res, 404, { error: "not_found" });
      return;
    }
    res.writeHead(200, { "Content-Type": "image/png", "Content-Length": png.length, "Cache-Control": "no-store" });
    res.end(png);
  }

  const server = options.server ?? createServer();
  server.on("request", (req: IncomingMessage, res: ServerResponse) => {
    handle(req, res).catch((err: unknown) => {
      console.error("要求の処理に失敗しました", err);
      if (!res.headersSent) sendJson(res, 500, { error: "internal_error" });
      else res.end();
    });
  });

  return {
    server,
    publish(event, data) {
      const frame = sseFrame(event, data);
      for (const res of clients) res.write(frame);
    },
    closeEvents() {
      for (const res of clients) res.end();
      clients.clear();
    },
  };
}
