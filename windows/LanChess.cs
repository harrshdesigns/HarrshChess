// The Windows app: starts the bundled server, opens the game in a window and waits in the tray.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.Sockets;
using System.Threading;
using System.Windows.Forms;

static class LanChess
{
    static string url;

    [STAThread]
    static void Main()
    {
        string dir = AppDomain.CurrentDomain.BaseDirectory;
        string port = Environment.GetEnvironmentVariable("PORT") ?? "3000";
        url = "http://localhost:" + port;

        bool first;
        using (new Mutex(true, "LanChess-" + port, out first))
        {
            // Already running (this app or start-chess.bat): just show the game.
            if (!first || Listening(int.Parse(port))) { Open(); return; }

            string node = Path.Combine(dir, "runtime", "node.exe");
            if (!File.Exists(node) || !File.Exists(Path.Combine(dir, "dist", "server.mjs")))
            {
                MessageBox.Show("Keep LanChess.exe in its folder, next to \"runtime\" and \"dist\". Unzip the whole download first.", "LAN Chess");
                return;
            }
            var start = new ProcessStartInfo(node, "dist\\server.mjs") { WorkingDirectory = dir, UseShellExecute = false, CreateNoWindow = true };
            using (var server = Process.Start(start))
            {
                for (int i = 0; i < 100 && !server.HasExited && !Listening(int.Parse(port)); i++) Thread.Sleep(100);
                if (server.HasExited)
                {
                    MessageBox.Show("The server could not start. Run start-chess.bat to see why.", "LAN Chess");
                    return;
                }
                Open();
                Application.EnableVisualStyles();
                var menu = new ContextMenu(new[] {
                    new MenuItem("Open LAN Chess", delegate { Open(); }),
                    new MenuItem("Quit", delegate { Application.Exit(); }),
                });
                using (var tray = new NotifyIcon { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath), Text = "LAN Chess", ContextMenu = menu, Visible = true })
                {
                    tray.DoubleClick += delegate { Open(); };
                    tray.ShowBalloonTip(4000, "LAN Chess is running", "Right-click this icon to quit.", ToolTipIcon.None);
                    Application.Run();
                }
                if (!server.HasExited) server.Kill();
            }
        }
    }

    static bool Listening(int port)
    {
        try { using (new TcpClient("127.0.0.1", port)) return true; }
        catch (SocketException) { return false; }
    }

    /** An app window in Edge where there is one, else the default browser. */
    static void Open()
    {
        if (Environment.GetEnvironmentVariable("NOBROWSER") == "1") return;
        try { Process.Start("msedge.exe", "--app=" + url + "/?app=windows"); }
        catch (Exception) { Process.Start(url); }
    }
}
