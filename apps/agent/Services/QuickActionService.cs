using System.Diagnostics;
using System.Text.Json;
using AuraDeck.Core;

namespace AuraDeck.Agent;

/// <summary>
/// Executes the fixed <see cref="QuickActions.Catalog"/> allowlist. Only an action id is
/// accepted from the request; commands, arguments and paths are all hard-coded here.
/// </summary>
public sealed class QuickActionService(VolumeService volume, EventHub hub, ILogger<QuickActionService> log)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public string? Run(string id)
    {
        var action = QuickActions.Find(id);
        if (action is null) return "unknown quick action";

        try
        {
            switch (action.Id)
            {
                case "mute":
                    volume.Set(null, !volume.Read().Muted);
                    return null;
                case "screenshot":
                    StartShell("ms-screenclip:");
                    return null;
                case "terminal":
                    if (ResolveExecutable("wt.exe") is { } wt) StartShell(wt);
                    else StartShell("powershell.exe");
                    return null;
                case "explorer":
                    StartShell("explorer.exe");
                    return null;
                case "browser":
                    if (ResolveExecutable("msedge.exe") is { } edge) StartShell(edge);
                    else StartShell("https://www.bing.com");
                    return null;
                case "calculator":
                    StartShell("calc.exe");
                    return null;
                case "notepad":
                    StartShell("notepad.exe");
                    return null;
                case "lock":
                    StartShell("rundll32.exe", "user32.dll,LockWorkStation");
                    return null;
                case "taskmanager":
                    StartShell("taskmgr.exe");
                    return null;
                case "settings":
                    StartShell("ms-settings:");
                    return null;
                case "downloads":
                    StartShell("explorer.exe", "shell:Downloads");
                    return null;
                case "clearmemory":
                    return ClearMemory();
                default:
                    return "unknown quick action";
            }
        }
        catch (Exception ex)
        {
            log.LogWarning("quick action {Id}: {Msg}", action.Id, ex.Message);
            return ex.Message;
        }
    }

    private string? ClearMemory()
    {
        var result = MemoryCleanService.Clean();
        if (!result.Ok) return result.Error ?? "内存清理失败";
        log.LogInformation("memory clean via {Strategy}: {Details}", result.Strategy, string.Join(", ", result.Details));
        var text = result.FreedMb > 0
            ? $"内存清理完成 · 释放约 {result.FreedMb} MB"
            : "内存清理完成 · 已处于最佳状态";
        hub.Publish("notice", JsonSerializer.Serialize(new { level = "ok", text }, Json));
        return null;
    }

    private static void StartShell(string fileName) => StartShell(fileName, null);

    private static void StartShell(string fileName, string? arguments)
    {
        var info = new ProcessStartInfo(fileName) { UseShellExecute = true };
        if (arguments is not null) info.Arguments = arguments;
        Process.Start(info);
    }

    /// <summary>Finds an exe on PATH or in the usual Windows app locations; null when absent.</summary>
    private static string? ResolveExecutable(string name)
    {
        var candidates = new List<string>();
        var path = Environment.GetEnvironmentVariable("PATH") ?? "";
        foreach (var dir in path.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            candidates.Add(Path.Combine(dir, name));
        candidates.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft", "WindowsApps", name));
        candidates.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft", "Edge", "Application", name));
        candidates.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft", "Edge", "Application", name));
        return candidates.FirstOrDefault(File.Exists);
    }
}