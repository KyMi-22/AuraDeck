using System.Diagnostics;
using AuraDeck.Core;

namespace AuraDeck.Agent;

public sealed class ShortcutService(ConfigStore config, MediaService media, ILogger<ShortcutService> log)
{
    public async Task<string?> RunAsync(string id, CancellationToken ct)
    {
        var shortcut = config.Get().Shortcuts.FirstOrDefault(s => s.Id.Equals(id, StringComparison.OrdinalIgnoreCase));
        if (shortcut is null) return "unknown shortcut";
        if (ShortcutRules.Validate(shortcut) is { } invalid) return invalid;

        try
        {
            switch (shortcut.Kind)
            {
                case "media":
                    return await media.ControlAsync(shortcut.Action, null, ct) ? null : "media control failed";

                case "builtin":
                    return RunBuiltin(shortcut.Action);

                case "app":
                {
                    var info = new ProcessStartInfo(shortcut.Target)
                    {
                        UseShellExecute = false,
                        WorkingDirectory = Path.GetDirectoryName(shortcut.Target) ?? "",
                    };
                    foreach (var arg in shortcut.Args) info.ArgumentList.Add(arg);
                    Process.Start(info);
                    return null;
                }

                case "url":
                    Process.Start(new ProcessStartInfo(shortcut.Target) { UseShellExecute = true });
                    return null;

                default:
                    return "unknown shortcut kind";
            }
        }
        catch (Exception ex)
        {
            log.LogWarning("shortcut {Id}: {Msg}", shortcut.Id, ex.Message);
            return ex.Message;
        }
    }

    private static string? RunBuiltin(string action)
    {
        var info = action switch
        {
            "screenshot" => new ProcessStartInfo("ms-screenclip:") { UseShellExecute = true },
            "lock" => new ProcessStartInfo("rundll32.exe") { UseShellExecute = false },
            _ => null,
        };
        if (info is null) return "unknown builtin action";
        if (action == "lock") info.ArgumentList.Add("user32.dll,LockWorkStation");
        Process.Start(info);
        return null;
    }
}