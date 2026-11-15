# ikimasu-agent

ikimasu_s のローカル実行プログラム（`ikimasu-agent.exe` / `ikimasu-agent-window.exe`）のソースです。

## これは何か

Warframe のマッチングを補助する Web サービス ikimasu_s の、ローカル実行プログラム（Windows 用）を作るのに要るソースだけを収めたリポジトリです。この内容は版 `0.2.0` のものです。

- このリポジトリは、非公開の本体のリポジトリから版ごとに写したものです。版を出すたびに、本体の内容で丸ごと置き換えます
- そのため、このリポジトリを直接直すことはありません。Issue や Pull Request でいただいた変更は、本体へ取り込めません

## 入手

作った exe は Releases のページから入手できます。

https://github.com/aminisi/ikimasu-agent/releases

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
