// The installer (Knightly-Setup.exe) and, copied into the installed folder, the uninstaller.
// Installs for the current user only, so it needs no administrator rights.
//   /quiet        no questions or messages
//   /dir=PATH     install there instead, without shortcuts or an "Installed apps" entry
//   /uninstall    remove the app; saved games in "data" stay
using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Knightly Setup")]
[assembly: AssemblyProduct("Knightly")]

static class Setup
{
    const string Name = "Knightly";
    const string Key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\LanChess";
    static bool quiet;

    static string StartMenu { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), Name + ".lnk"); } }
    static string Desktop { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Name + ".lnk"); } }

    [STAThread]
    static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        quiet = args.Contains("/quiet");
        string custom = args.Where(a => a.StartsWith("/dir=")).Select(a => a.Substring(5)).FirstOrDefault();
        bool uninstall = args.Contains("/uninstall");
        string dir = Path.GetFullPath(custom
            ?? (uninstall ? AppDomain.CurrentDomain.BaseDirectory
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "LanChess")));
        try
        {
            if (uninstall) Uninstall(dir, custom == null);
            else Install(dir, custom == null);
            return 0;
        }
        catch (Exception e)
        {
            if (!quiet) MessageBox.Show("That did not work: " + e.Message, Name);
            return 1;
        }
    }

    /** The app was called "LAN Chess" before. */
    static void RemoveOldShortcuts()
    {
        foreach (string current in new[] { StartMenu, Desktop })
            File.Delete(Path.Combine(Path.GetDirectoryName(current), "LAN Chess.lnk"));
    }

    static bool Ask(string question)
    {
        return quiet || MessageBox.Show(question, Name, MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes;
    }

    static void Install(string dir, bool register)
    {
        if (!Ask("Install Knightly for your user?\n\n" + dir)) return;
        Stop(dir);
        // A clean copy of the program; the saved games beside it are left alone.
        foreach (string part in new[] { "dist", "runtime", "source" })
            if (Directory.Exists(Path.Combine(dir, part))) Directory.Delete(Path.Combine(dir, part), true);
        Directory.CreateDirectory(dir);
        using (var files = new ZipArchive(Assembly.GetExecutingAssembly().GetManifestResourceStream("app.zip")))
            foreach (var entry in files.Entries)
            {
                // Everything in the archive sits under "LanChess/".
                string target = Path.GetFullPath(Path.Combine(dir, entry.FullName.Substring(entry.FullName.IndexOf('/') + 1)));
                if (!target.StartsWith(dir, StringComparison.OrdinalIgnoreCase)) continue;
                if (entry.FullName.EndsWith("/")) { Directory.CreateDirectory(target); continue; }
                Directory.CreateDirectory(Path.GetDirectoryName(target));
                entry.ExtractToFile(target, true);
            }
        string app = Path.Combine(dir, "LanChess.exe");
        string remover = Path.Combine(dir, "uninstall.exe");
        File.Copy(Application.ExecutablePath, remover, true);
        if (register)
        {
            RemoveOldShortcuts();
            Shortcut(StartMenu, app, dir);
            Shortcut(Desktop, app, dir);
            using (var key = Registry.CurrentUser.CreateSubKey(Key))
            {
                key.SetValue("DisplayName", Name);
                key.SetValue("DisplayVersion", Version);
                key.SetValue("Publisher", "harrshdesigns");
                key.SetValue("DisplayIcon", app);
                key.SetValue("InstallLocation", dir);
                key.SetValue("UninstallString", "\"" + remover + "\" /uninstall");
                key.SetValue("NoModify", 1);
                key.SetValue("NoRepair", 1);
            }
        }
        if (!quiet && Ask("Knightly is installed. Open it now?")) Process.Start(new ProcessStartInfo(app) { WorkingDirectory = dir });
    }

    static void Uninstall(string dir, bool registered)
    {
        if (!File.Exists(Path.Combine(dir, "LanChess.exe"))) throw new InvalidOperationException("Knightly is not installed in " + dir);
        if (!Ask("Remove Knightly? Your saved games are kept.")) return;
        Stop(dir);
        foreach (string part in new[] { "dist", "runtime", "source" })
            if (Directory.Exists(Path.Combine(dir, part))) Directory.Delete(Path.Combine(dir, part), true);
        foreach (string file in new[] { "LanChess.exe", "start-chess.bat", "README.md", "LICENSE", "LICENSES.md" })
            File.Delete(Path.Combine(dir, file));
        if (registered)
        {
            File.Delete(StartMenu);
            File.Delete(Desktop);
            RemoveOldShortcuts();
            Registry.CurrentUser.DeleteSubKey(Key, false);
        }
        if (!quiet) MessageBox.Show("Knightly was removed.", Name);
        // A running program cannot delete itself, so this happens a moment after it has closed.
        // rmdir without /s only removes the folder if nothing (such as saved games) is left in it.
        string remover = Path.Combine(dir, "uninstall.exe");
        Process.Start(new ProcessStartInfo("cmd.exe", "/c ping -n 3 127.0.0.1 >nul & del \"" + remover + "\" & rmdir \"" + dir.TrimEnd('\\') + "\"")
        { CreateNoWindow = true, UseShellExecute = false, WorkingDirectory = Path.GetTempPath() });
    }

    /** Closes the copy that is running from this folder, and no other. */
    static void Stop(string dir)
    {
        foreach (var process in Process.GetProcessesByName("LanChess").Concat(Process.GetProcessesByName("node")))
        {
            try
            {
                if (!process.MainModule.FileName.StartsWith(dir.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase)) continue;
                process.Kill();
                process.WaitForExit(5000);
            }
            catch (System.ComponentModel.Win32Exception) { }
            catch (InvalidOperationException) { }
        }
    }

    static string Version { get { return Assembly.GetExecutingAssembly().GetName().Version.ToString(3); } }

    static void Shortcut(string path, string target, string dir)
    {
        object shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        object link = shell.GetType().InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { path });
        link.GetType().InvokeMember("TargetPath", BindingFlags.SetProperty, null, link, new object[] { target });
        link.GetType().InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, link, new object[] { dir });
        link.GetType().InvokeMember("Save", BindingFlags.InvokeMethod, null, link, null);
    }
}
