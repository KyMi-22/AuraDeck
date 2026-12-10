using System.Globalization;

namespace AuraDeck.Core;

public static class SceneSchedule
{
    private static readonly string?[] TimeFormats = ["HH:mm", "H:mm"];

    public static bool TryParseTime(string? value, out TimeOnly time)
    {
        time = default;
        var text = (value ?? "").Trim();
        return text.Length > 0 &&
               TimeOnly.TryParseExact(text, TimeFormats, CultureInfo.InvariantCulture, DateTimeStyles.None, out time);
    }

    /// <summary>Canonical "HH:mm", or "" when the text is not a valid clock time.</summary>
    public static string NormalizeTime(string? value) =>
        TryParseTime(value, out var time) ? time.ToString("HH:mm", CultureInfo.InvariantCulture) : "";

    /// <summary>
    /// Time gate. Either side empty or invalid disables the window and always matches.
    /// Start is inclusive, end exclusive; start == end covers the whole day. A start after
    /// the end is an overnight window (e.g. 22:00–06:00).
    /// </summary>
    public static bool WithinTime(string? start, string? end, DateTime now)
    {
        if (!TryParseTime(start, out var from) || !TryParseTime(end, out var to)) return true;
        if (from == to) return true;
        var at = TimeOnly.FromDateTime(now);
        return from < to
            ? at >= from && at < to
            : at >= from || at < to;
    }

    /// <summary>Allowed gate values only: "" | "ac" | "battery".</summary>
    public static string NormalizePower(string? value)
    {
        var power = (value ?? "").Trim().ToLowerInvariant();
        return power is "ac" or "battery" ? power : "";
    }

    /// <summary>Power gate; an unknown source (null) fails an active gate but passes an empty one.</summary>
    public static bool MatchesPower(string? power, bool? onAc)
    {
        var wanted = NormalizePower(power);
        if (wanted.Length == 0) return true;
        return wanted == "ac" ? onAc == true : onAc == false;
    }
}

public static class SceneMatcher
{
    /// <summary>
    /// Scenes whose process trigger appeared since the previous sample. A process already running when
    /// AuraDeck starts does not fire a scene: only a real start should move the panel.
    /// </summary>
    public static IReadOnlyList<SceneConfig> Started(
        IReadOnlyCollection<string> previous,
        IReadOnlyCollection<string> current,
        IEnumerable<SceneConfig> scenes)
    {
        var before = ToSet(previous);
        var now = ToSet(current);
        var hits = new List<SceneConfig>();
        foreach (var scene in scenes)
        {
            if (!scene.Enabled) continue;
            var match = scene.Trigger?.Match ?? [];
            if (match.Any(name => now.Contains(Normalize(name)) && !before.Contains(Normalize(name))))
                hits.Add(scene);
        }
        return hits;
    }

    /// <summary>True while any configured trigger process is still running.</summary>
    public static bool AnyTriggerRunning(SceneConfig scene, IReadOnlyCollection<string> current)
    {
        var running = ToSet(current);
        return (scene.Trigger?.Match ?? [])
            .Select(Normalize)
            .Any(name => name.Length > 0 && running.Contains(name));
    }

    /// <summary>True when the foreground process name matches one of the trigger names.</summary>
    public static bool MatchesProcess(IEnumerable<string> match, string? processName)
    {
        var process = Normalize(processName);
        return process.Length > 0 && match.Select(Normalize).Any(name => name.Length > 0 && name == process);
    }

    /// <summary>A fullscreen scene matches only while a trigger process owns the fullscreen window.</summary>
    public static bool FullscreenMatch(SceneConfig scene, string? foregroundProcess, bool fullscreen) =>
        scene.Enabled && fullscreen && scene.Trigger?.FullscreenOnly == true &&
        MatchesProcess(scene.Trigger.Match, foregroundProcess);

    public static HashSet<string> ToSet(IEnumerable<string> names) =>
        names.Select(Normalize).Where(n => n.Length > 0).ToHashSet(StringComparer.OrdinalIgnoreCase);

    public static string Normalize(string? name) => AuraConfig.NormalizeProcess(name);
}

public static class ShortcutRules
{
    public static string? Validate(ShortcutConfig shortcut)
    {
        if (string.IsNullOrWhiteSpace(shortcut.Id)) return "id is required";
        return shortcut.Kind switch
        {
            "media" when shortcut.Action is not ("playpause" or "next" or "prev") => "unknown media action",
            "builtin" when shortcut.Action is not ("screenshot" or "lock") => "unknown builtin action",
            "app" when !File.Exists(shortcut.Target) => "app target does not exist",
            "url" when !(shortcut.Target.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || shortcut.Target.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) => "url must start with http(s)://",
            _ => null,
        };
    }
}