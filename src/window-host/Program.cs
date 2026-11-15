// 窓のプログラム ikimasu-window.exe（D33）。URL を引数で受けて WebView2 で開くだけ。
// 作りは T51 のスパイク（spikes/webview2-window/host/Program.cs）を写し、スパイクだけの --allow-sso を外したもの。
//
//   ikimasu-window.exe --url=<http://127.0.0.1:47651/ で始まる URL> --user-data-dir=<フォルダ> [--width=560] [--height=820]
//
// - 窓の題名は "ikimasu_s"。WinForms の窓1枚に WebView2 を全面に置き、URL を開く
// - 開いてよい先は http://127.0.0.1:47651/ の下だけ。それ以外への移動・新しい窓は止め、http / https なら既定のブラウザで開く
//   （枠（iframe）の中の外への移動は止めるだけで、既定のブラウザへは渡さない）
//   許していない先への要求そのものも WebResourceRequested で止め、外へ出さない（T59）
// - 終了コード: 0 = 窓を閉じた / 1 = 引数の誤り / 2 = WebView2 の実行部品が見つからない・初期化に失敗した
// - WebView2 の初期化が済んで窓が表示されたら、標準出力に "ready" の1行を出す
// - --width / --height は CSS ピクセル（表示の拡大率 100% での大きさ）。窓の外寄せの大きさに当てる（Edge の --window-size と同じ）
// - OS のアカウントでのシングルサインオン（AllowSingleSignOnUsingOSPrimaryAccount）は既定の false のまま（CTX - WebView2 の Best Practices）
using System;
using System.Diagnostics;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace IkimasuWindow
{
    internal static class Program
    {
        internal const string AllowedPrefix = "http://127.0.0.1:47651/";
        internal const string Title = "ikimasu_s";

        internal const int ExitArgs = 1;
        internal const int ExitRuntime = 2;

        internal sealed class Options
        {
            public string Url;
            public string UserDataDir;
            public int Width = 560;
            public int Height = 820;
        }

        // 引数を読む。誤りなら null と理由を返す
        internal static Options Parse(string[] args, out string error)
        {
            var o = new Options();
            error = null;
            foreach (var a in args)
            {
                var eq = a.IndexOf('=');
                var key = eq < 0 ? a : a.Substring(0, eq);
                var value = eq < 0 ? null : a.Substring(eq + 1);
                switch (key)
                {
                    case "--url": o.Url = value; break;
                    case "--user-data-dir": o.UserDataDir = value; break;
                    case "--width": if (!int.TryParse(value, out o.Width) || o.Width < 200) { error = "--width が数でない"; return null; } break;
                    case "--height": if (!int.TryParse(value, out o.Height) || o.Height < 200) { error = "--height が数でない"; return null; } break;
                    default: error = "知らない引数: " + key; return null;
                }
            }
            if (string.IsNullOrEmpty(o.Url) || !IsAllowed(o.Url)) { error = "--url は " + AllowedPrefix + " で始まる URL にする"; return null; }
            if (string.IsNullOrEmpty(o.UserDataDir)) { error = "--user-data-dir が無い"; return null; }
            return o;
        }

        internal static bool IsAllowed(string url)
        {
            return url != null && url.StartsWith(AllowedPrefix, StringComparison.Ordinal);
        }

        // 標準出力は UTF-8（BOM なし）で書く。Console.Out のままだと CP932 になり、Node.js 側で日本語が化けた（T51 の実測）
        private static readonly System.IO.StreamWriter Out = new System.IO.StreamWriter(Console.OpenStandardOutput(), new System.Text.UTF8Encoding(false)) { AutoFlush = true };

        // 起こした側が ready の後に標準出力を閉じても、窓は動き続ける（書けなくても無視する）
        internal static void Say(string line)
        {
            try
            {
                Out.Write(line + "\n");
            }
            catch (Exception) { }
        }

        [STAThread]
        private static int Main(string[] args)
        {
            string error;
            var options = Parse(args, out error);
            if (options == null)
            {
                Say("error: " + error);
                return ExitArgs;
            }
            try
            {
                // 実行部品が無ければ WebView2RuntimeNotFoundException
                Say("runtime: " + CoreWebView2Environment.GetAvailableBrowserVersionString());
            }
            catch (Exception e)
            {
                Say("error: WebView2 の実行部品が見つからない: " + e.GetType().Name);
                return ExitRuntime;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            var form = new HostForm(options);
            Application.Run(form);
            return form.ExitCode;
        }
    }

    internal sealed class HostForm : Form
    {
        private readonly Program.Options _options;
        private readonly WebView2 _view = new WebView2();
        public int ExitCode { get; private set; }

        public HostForm(Program.Options options)
        {
            _options = options;
            Text = Program.Title;
            StartPosition = FormStartPosition.CenterScreen;
            _view.Dock = DockStyle.Fill;
            Controls.Add(_view);
            Shown += async (s, e) =>
            {
                Activate();
                await InitAsync();
            };
        }

        [DllImport("user32.dll")] private static extern uint GetDpiForWindow(IntPtr hwnd);

        // CSS ピクセルを物理ピクセルへ。窓ができてから、その窓のある画面の拡大率で直す
        // （T51 の1回目の計測: コンストラクタの中の DeviceDpi は 96 のままで、150% の画面では 360×510 の CSS ピクセルになった）
        protected override void OnLoad(EventArgs e)
        {
            base.OnLoad(e);
            var scale = GetDpiForWindow(Handle) / 96.0;
            Size = new Size((int)Math.Round(_options.Width * scale), (int)Math.Round(_options.Height * scale));
            CenterToScreen();
        }

        private async Task InitAsync()
        {
            try
            {
                var envOptions = new CoreWebView2EnvironmentOptions
                {
                    AllowSingleSignOnUsingOSPrimaryAccount = false,
                };
                var env = await CoreWebView2Environment.CreateAsync(null, _options.UserDataDir, envOptions);
                await _view.EnsureCoreWebView2Async(env);
            }
            catch (Exception e)
            {
                Program.Say("error: WebView2 の初期化に失敗した: " + e.GetType().Name + ": " + e.Message);
                ExitCode = Program.ExitRuntime;
                Close();
                return;
            }
            var core = _view.CoreWebView2;
            core.NavigationStarting += (s, e) =>
            {
                if (Program.IsAllowed(e.Uri)) return;
                e.Cancel = true;
                OpenExternal(e.Uri);
            };
            // 枠（iframe）の中の移動は NavigationStarting に来ない。外の先は枠の中でも開かせず、既定のブラウザへも渡さない
            // （中身の無い枠の about:blank・about:srcdoc は外から読み込まないので通す）
            core.FrameNavigationStarting += (s, e) =>
            {
                if (Program.IsAllowed(e.Uri) || e.Uri == "about:blank" || e.Uri == "about:srcdoc") return;
                e.Cancel = true;
                Program.Say("blocked-frame: " + e.Uri);
            };
            core.NewWindowRequested += (s, e) =>
            {
                e.Handled = true;
                OpenExternal(e.Uri);
            };
            // 移動を取り消しても、許していない先への要求そのものは外へ出た（枠・同じ窓のリンクで1件ずつ。CTX - WebView2 #14）。
            // 全 URL・全種類の要求を受け、許していない先には中身の無い応答を返して、要求を外へ出さない（T59）
            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All);
            core.WebResourceRequested += (s, e) =>
            {
                if (Program.IsAllowed(e.Request.Uri)) return;
                e.Response = core.Environment.CreateWebResourceResponse(null, 403, "Forbidden", "");
            };
            core.Navigate(_options.Url);
            Program.Say("ready");
        }

        // 許していない先は窓の中で開かない。http / https だけ既定のブラウザへ渡す
        private static void OpenExternal(string uri)
        {
            Uri u;
            if (!Uri.TryCreate(uri, UriKind.Absolute, out u)) return;
            if (u.Scheme != Uri.UriSchemeHttp && u.Scheme != Uri.UriSchemeHttps) return;
            Program.Say("external: " + u.AbsoluteUri);
            try { Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true }); }
            catch (Exception) { }
        }
    }
}
