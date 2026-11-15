# ikimasu-agent

ikimasu_s のローカル実行プログラム（`ikimasu-agent.exe` / `ikimasu-agent-window.exe`）のソースです。

## これは何か

Warframe のマッチングを補助する Web サービス ikimasu_s の、ローカル実行プログラム（Windows 用）を作るのに要るソースだけを収めたリポジトリです。この内容は版 `0.2.1` のものです。

- このリポジトリは、非公開の本体のリポジトリから版ごとに写したものです。版を出すたびに、本体の内容で丸ごと置き換えます
- そのため、このリポジトリを直接直すことはありません。Issue や Pull Request でいただいた変更は、本体へ取り込めません

## 入手

作った exe は Releases のページから入手できます。

https://github.com/aminisi/ikimasu-agent/releases

## 入手した exe の確かめ方

### 初回の実行で出る警告

exe にはコード署名をしていません。そのため、ダウンロードした直後の初回の実行で、SmartScreen の警告（「Windows によって PC が保護されました」という青い画面）が出ます。**「詳細情報」**を押し、続けて出る**「実行」**を押すと実行できます。発行元は「不明な発行元」と表示されます。

### ファイルが壊れていないか（SHA256SUMS.txt と比べる）

PowerShell で、ダウンロードした exe のハッシュを出します（独自の窓の版は `.\ikimasu-agent-window.exe` に読み替えます）:

```powershell
Get-FileHash .\ikimasu-agent.exe
```

出た `Hash` の値を、同じ Release に置いてある `SHA256SUMS.txt` の、同じファイル名の行の値と比べます。一致すれば、Release に置かれたものと同じファイルです。大文字と小文字の違いは無視してかまいません（`Get-FileHash` は大文字で、`SHA256SUMS.txt` は小文字で出ます）。

### このリポジトリのワークフローが作った exe か（出どころの証明）

GitHub CLI（`gh`）を入れて、次を実行します（独自の窓の版は `ikimasu-agent-window.exe` に読み替えます）:

```powershell
gh attestation verify ikimasu-agent.exe -R aminisi/ikimasu-agent
```

検証が通れば、その exe はこのリポジトリの GitHub Actions のワークフローが作ったものです。出どころの証明は、ワークフローに証明を作る手順を入れた版から付いています。それより前の版の exe では、このコマンドは通りません。

## 送る情報

### 送り先

送り先は、操作画面で設定したサーバ URL だけです。サーバ URL が空なら、何も送りません。

### 募集の書き込みで送る項目

募集しているあいだ、次の項目をサーバへ送ります。この PC を見分けるための鍵（`%APPDATA%\ikimasu_s\agent.json` に置くもの）を添えて送ります。分隊の名簿は、この送り先には含めません。

- 自分のプレイヤー名（EE.log のログインの名前）
- 募集の状態
- ミッション名・ノード名
- 人数・上限人数
- 自分の配信 URL（操作画面で入れたとき）
- ひとことコメント・タグ（操作画面で入れたとき）
- 課題の残りの要約
- 締め切りの印（配信者用の動きのとき）

配信者としてログインしているときは、その印も添えます。

### OBS 表示用の情報

サーバ URL を設定していれば、募集していなくても、EE.log を読んでいるあいだは次の項目を送ります。OBS 表示はこの情報をサーバから出します。

- 段階（ロビーか、ミッション中か）
- ミッション名・ノード名
- 人数・上限人数
- 分隊の名簿（分隊の仲間の名前）
- 自分の募集の状態
- 課題の残りの要約
- 異常ダメージの記録（ダメージの値・検出した時刻・誰のダメージか）

この情報は、サーバでは最後の送信から10分で消えます。

### 接続元の IP アドレス

送る本文に IP アドレスは含めません。ただし、通信の性質上、接続元の IP アドレスはサーバに届きます。サーバはそれを、動作の記録と回数制限に使います。接続元の IP アドレスを含む動作の記録は、ホスティング先（Railway）のログの保存期間の7日で消えます。

## 作り方

要るもの:

- Node.js `>=22.12`（作るときだけ。作った exe は Node.js の無い PC で動きます）
- 独自の窓の版（`ikimasu-agent-window.exe`）を作るときだけ、dotnet の SDK（SDK 形式のプロジェクトで .NET Framework 4.8 向けを作れる版）。初回は NuGet から部品を取るので、ネットにつながっている必要があります

このリポジトリの根で実行します:

```bash
npm ci
npm run build:agent          # Edge 版 dist/agent/ikimasu-agent.exe を作る
npm run build:agent-window   # 独自の窓の版 dist/agent/ikimasu-agent-window.exe を作る
```

- 出力は `dist/agent/` にできます
- 手順の中身は `scripts/build-agent.mjs` にあります。esbuild で `src/agent/main.ts` を1つの CommonJS ファイルに束ね、`node --experimental-sea-config` で Node.js の単一実行ファイル（SEA）の blob を作り、実行中の node.exe を複製して postject で blob を注入します
- 独自の窓の版は、最初に `dotnet build` で `src/window-host/` の窓のプログラムを作り、その4ファイルを exe の中に足します
- exe に入る Node.js 本体は、`npm run build:agent` / `npm run build:agent-window` を実行した node と同じ版です
- exe にはコード署名をしません。途中の `warning: The signature seems corrupted!` は、node.exe の元の署名が注入で無効になったという警告で、失敗ではありません

## ライセンス

このリポジトリのソースは MIT ライセンスです。全文は `LICENSE` にあります。

## 同梱する第三者のソフトウェア

作った exe には、次の第三者のソフトウェアが含まれます。ライセンス文の全文は `THIRD_PARTY_NOTICES.md` にあります。

- Node.js — exe の本体（node.exe の複製）。2つの版の両方に含まれます
- WebView2 SDK（Microsoft.Web.WebView2）の DLL 3つ（`Microsoft.Web.WebView2.Core.dll`・`Microsoft.Web.WebView2.WinForms.dll`・`WebView2Loader.dll`） — 独自の窓の版だけに含まれます
