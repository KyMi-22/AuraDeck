using System.Diagnostics;
using System.IO.Compression;
using System.Reflection;

namespace AuraDeck.Installer;

/// <summary>
/// Manual installer: unpacks the embedded payload into a folder, optionally adds the
/// gesture model and a desktop shortcut, and can start the tray shell afterwards.
/// </summary>
internal static class Program
{
    internal const string DefaultPath = @"D:\AuraDeck";

    [STAThread]
    private static void Main()
    {
        ApplicationConfiguration.Initialize();
        Application.Run(new InstallerForm());
    }

    internal static void Extract(string resourceName, string target, Action<string> log)
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(resourceName)
            ?? throw new InvalidOperationException($"安装包缺少 {resourceName}，请用 scripts/release.ps1 重新构建");
        using var archive = new ZipArchive(stream, ZipArchiveMode.Read);
        var entries = archive.Entries.Count;
        archive.ExtractToDirectory(target, overwriteFiles: true);
        log($"已解压 {entries} 个条目 → {target}");
    }

    internal static void CreateDesktopShortcut(string targetExe, string workingDirectory, string description)
    {
        var desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
        var link = Path.Combine(desktop, "AuraDeck.lnk");
        var shellType = Type.GetTypeFromProgID("WScript.Shell")
            ?? throw new InvalidOperationException("系统缺少 WScript.Shell，无法创建快捷方式");
        dynamic shell = Activator.CreateInstance(shellType)!;
        dynamic shortcut = shell.CreateShortcut(link);
        shortcut.TargetPath = targetExe;
        shortcut.WorkingDirectory = workingDirectory;
        shortcut.IconLocation = targetExe + ",0";
        shortcut.Description = description;
        shortcut.Save();
    }

    internal static void Start(string exe) => Process.Start(new ProcessStartInfo(exe)
    {
        WorkingDirectory = Path.GetDirectoryName(exe) ?? Environment.CurrentDirectory,
        UseShellExecute = true,
    });
}
