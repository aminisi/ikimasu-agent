# 窓のプログラム ikimasu-window.exe（D33）

独自の窓の版のローカル実行プログラム（R70・R71）が操作画面を開くための、URL を受けて WebView2 で開くだけの窓のプログラムです。.NET Framework 4.8・WinForms・NuGet の `Microsoft.Web.WebView2` 1.0.4258.31。作りは T51 のスパイク（`spikes/webview2-window/host/`）を写したもので、実測の結果は Vault の `Contexts/CTX - WebView2` にあります。

| ファイル | 役割 |
|---|---|
| `ikimasu-window.csproj` | プロジェクト（`net48`・x64・WinExe。WebView2 の部品の版を固定） |
| `Program.cs` | 引数の読み取り・URL の検査・WebView2 の初期化・`ready` の出力・開いてよい先の制限・終了コード |
| `app.manifest` | 表示の拡大率に合わせて描く（`PerMonitorV2`） |
| `check.mjs` | 約束の確認用のスクリプト（下の「確かめ方」） |
| `check.test.ts` | `npm test` から `check.mjs` の引数の検査を動かすテスト（下の「確かめ方」） |

## 約束（D33 の Contract）

```text
ikimasu-window.exe --url=<http://127.0.0.1:47651/ で始まる URL> --user-data-dir=<フォルダ> [--width=560] [--height=820]
```

- 窓の題名は `ikimasu_s`。WinForms の窓1枚に WebView2 を全面に置き、URL を開く
- 開いてよい先は `http://127.0.0.1:47651/` の下だけ。それ以外への移動・新しい窓は止め、http / https なら既定のブラウザで開く（標準出力に `external: <URL>`）。枠（iframe）の中の外への移動は止めるだけで、既定のブラウザへは渡さない（標準出力に `blocked-frame: <URL>`。中身の無い枠の `about:blank`・`about:srcdoc` は通す）
  - 移動を止めるだけでは、許していない先への要求そのものは外へ出る（CTX - WebView2 #14）。そのため、窓の中から出るすべての要求（ページ・枠・画像・`fetch` など）を `WebResourceRequested` で受け、`http://127.0.0.1:47651/` の下でない先には中身の無い応答（403）を返して、要求を外へ出さない（T59。CTX - WebView2 #15）。既定のブラウザへ渡す動き（`external:`）と `blocked-frame:` は変わらない
- 終了コード: 0 = 窓を閉じた / 1 = 引数の誤り（窓を開かない） / 2 = WebView2 の実行部品が見つからない・初期化に失敗した
- WebView2 の初期化が済んで窓が表示されたら、標準出力に `ready` の1行を出す（標準出力は UTF-8・BOM なし。ほかに `runtime: <版>`・`error: <理由>` の行を出す）
- `--width` / `--height` は CSS ピクセル（表示の拡大率 100% での大きさ。既定 560×820）。窓ができてから、その窓のある画面の拡大率で直す
- 窓のデータの置き場所は `--user-data-dir` だけ（Edge のプロファイルを使わない）。OS のアカウントでのシングルサインオンは既定の false のまま

## 作り方

要る道具: **dotnet の SDK**（T51 の実測は 7.0.101。SDK 形式の `.csproj` で `net48` を作れる版なら足りる見込み）。Visual Studio と .NET Framework 4.8 Developer Pack は要らない（参照アセンブリは NuGet の `Microsoft.NETFramework.ReferenceAssemblies` から取る）。初回は NuGet から部品を取るのでネットにつながっている必要がある。

リポジトリのルートで:

```bash
dotnet build src/window-host -c Release
```

`src/window-host/bin/` に `ikimasu-window.exe`・`Microsoft.Web.WebView2.Core.dll`・`Microsoft.Web.WebView2.WinForms.dll`・`WebView2Loader.dll` ができる（ほかに使わない `Microsoft.Web.WebView2.Wpf.dll`・`ikimasu-window.exe.config`・`runtimes/` もできる）。exe の assets に入れるのは D33 の `WINDOW_HOST_FILES` の4ファイルだけ。`bin/`・`obj/` はリポジトリに入れない（`.gitignore`）。

## 確かめ方

### npm test での引数の検査（T58）

`npm test` は `src/window-host/check.test.ts` から `node src/window-host/check.mjs`（`--live` なし。窓は開かない）を動かし、終了コードが 0・JSON の `ok` が `true`・引数の検査 15 件が全件 `ok` であることを確かめる。exe の状態と dotnet の有無で次のように扱う（exe が `Program.cs`・`ikimasu-window.csproj`・`app.manifest` より古いかは、ファイルの更新日時で比べる）:

| exe（`src/window-host/bin/ikimasu-window.exe`）の状態 | dotnet あり | dotnet なし |
|---|---|---|
| 無い | `dotnet build src/window-host -c Release` で作ってから確かめる | 飛ばす（skipped） |
| 3つの元ファイルのどれかより古い | 作り直してから確かめる | 飛ばす（skipped） |
| 3つより新しい | 作らずに確かめる | 作らずに確かめる |

- dotnet の有無は `dotnet --version` が終了コード 0 で終わるかで決める。Windows 以外では飛ばす
- dotnet build が失敗したとき（ビルドの後も exe が古いままのときも）はテストを失敗にし、失敗の文面に dotnet build の出力の末尾 30 行（コンパイルエラーの行を含む）を載せる
- ビルドしたかどうかはテストの出力の `dotnet build を動かす（…）`・`dotnet build で exe を作った` / `dotnet build は動かさなかった（…）` の行で分かる（vitest の `minimal` の表示（AI のエージェントの中で動かしたときの既定）では、通ったテストの出力は出ない。`--reporter=default` を付けると出る）
- 待ち時間はビルドが 300 秒・確認が 240 秒（check.mjs は1件につき最大 10 秒待つ）
- `--live` は npm test に入れない（使用者の画面に窓が開き、既定のブラウザにタブが2つ開くため）。下のとおり手で動かす

### 手で動かす

リポジトリのルートで（先に「作り方」で作っておく）:

```bash
node src/window-host/check.mjs            # 引数の検査だけ（窓は開かない）
node src/window-host/check.mjs --live     # 窓を開いて確かめる（127.0.0.1:47651 を使うローカル実行プログラムは止めておく）
```

- 引数の検査: `--url` が無い・値が無い・空・`http://127.0.0.1:47651/` で始まらない（外の URL・https・ほかのポート・`localhost`・末尾の `/` が無い など）・`--user-data-dir` が無い・知らない引数・`--width` が数でない、の 14 通りで、`ready` を出さず、窓も現れず、終了コード 1 で終わることを確かめる。あわせて、WebView2 の実行部品が見つからないとき（このプロセスだけ環境変数 `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER` を存在しないフォルダに向ける。PC の設定は変えない）に終了コード 2 で終わることを確かめる
- `--live`: `127.0.0.1:47651` で小さなページを出して窓のプログラムを起こし、`ready`（10 秒以内）・窓の題名 `ikimasu_s`・ページの中の外へのリンク（同じ窓・`target="_blank"`）が窓の中では移動せず `external:` を出して既定のブラウザへ渡ること・枠（iframe）の中の外への移動が `blocked-frame:` で止まること・閉じると終了コード 0 になることを確かめる。窓のデータの置き場所は `%TEMP%\ikimasu-window-check-*` に新しく作る
  - 外へのリンクと枠の行き先は、`check.mjs` が `127.0.0.1` の別の空いているポートで出す、実行ごとに一意の URL（`http://127.0.0.1:<ポート>/<乱数>/same`・`/blank`・`/frame`）にする。窓のプログラムから見ると `127.0.0.1:47651` の外なので既定のブラウザへ渡る。**既定のブラウザに「確認用のページ」のタブが2つ開く**（閉じてかまわない）
  - 既定のブラウザが `/same` と `/blank` の両方を読みに来たときだけ `browserOpened: true`（前に開いたタブでは当たらない）。枠の `/frame` へはどこからも要求が来ないこと（`frameNotRequested: true`）も確かめる
  - 窓が自分で外の URL を読みに行った要求は `browserOpened` に数えない。見分けには、`127.0.0.1:47651` のページで渡す実行ごとの Cookie を使う（Cookie はポートを区別しないので窓の要求には付き、既定のブラウザは別のプロファイルなので付かない。既定のブラウザが Edge でも同じ）。窓が読みに行った回数は `windowRequested` に、来た要求の全件は `outsideRequests`（`fromWindow`・`secFetchDest`・`referer`・`userAgent`）に出す
  - `--external <URL>` を付けると、外へのリンクと枠にその URL を使う（今までの確かめ方）。このときは `browserOpened`・`frameNotRequested` を `null`（判定しない）にする

結果は JSON で出し、その後に合否の一言を出す。読むのは最後の数行だけでよい:

```text
引数の検査: OK
ready（10 秒以内）: OK
窓の題名 ikimasu_s: OK
外へのリンクで窓の中が移動しない: OK
外へのリンクを既定のブラウザへ渡す（external:）: OK
既定のブラウザが一意の URL を読みに来た: OK
枠の中の外への移動を止める（blocked-frame:）: OK
枠の URL へ要求が来ない: OK
閉じると終了コード 0: OK
全体（終了コードの元）: OK
T52-3 OK
```

- `T52-3` は外へのリンクの確認（窓の中で移動しない・`external:` を出す・既定のブラウザにタブが開く）の合否。外れたら `T52-3 NG <理由>` になる。`--live` を付けないときは出ない
- どれかが外れたら（`全体` が `NG`）終了コード 1。`NG` の行の名前で、JSON のどの項目を見ればよいかが分かる
- 2026-10-13 にこの PC（WebView2 154.0.4258.62・既定のブラウザ Vivaldi）で実行した結果:
  - 直す前（T57。3回）: 3回とも `枠の URL へ要求が来ない: NG`（`全体` が `NG`・`T52-3 OK`）。枠の `/frame` へ窓から要求が1件届き（`secFetchDest: iframe`・`fromWindow: true`）、同じ窓のリンク `/same` にも窓から1件届いた（`windowRequested` が `same: 1`・`blank: 0`・`frame: 1`）。`blocked-frame:` は出ていて枠の中には表示されないが、要求そのものは外へ出ていた
  - `WebResourceRequested` で許していない先への要求を止めた後（T59。3回）: 3回とも全項目が `OK`（`全体` が `OK`・`T52-3 OK`）。`windowRequested` は `same: 0`・`blank: 0`・`frame: 0` で、外の受け口に来たのは既定のブラウザの要求（`/same`・`/blank` と、そのタブの `/favicon.ico`）だけだった。`ready` は 0.6〜1.2 秒

実行部品を実際に外した Windows での終了コード 2 は、使用者の PC が変わるので確かめていない（上の環境変数での再現だけ。CTX - WebView2 #10 と同じ）。
