namespace AuraDeck.Core;

public sealed class WeatherConfig
{
    public string City { get; set; } = "Shanghai";
    public double Lat { get; set; } = 31.2304;
    public double Lon { get; set; } = 121.4737;
    /// <summary>"celsius" or "fahrenheit"; the agent always fetches °C and the panel converts.</summary>
    public string Unit { get; set; } = "celsius";
}

public sealed class ShortcutConfig
{
    public string Id { get; set; } = "";
    public string Label { get; set; } = "";
    public string Icon { get; set; } = "sparkles";
    /// <summary>media | builtin | app | url</summary>
    public string Kind { get; set; } = "media";
    /// <summary>media: playpause|next|prev · builtin: screenshot|lock</summary>
    public string Action { get; set; } = "";
    /// <summary>app: executable path · url: http(s) address</summary>
    public string Target { get; set; } = "";
    public List<string> Args { get; set; } = [];
}

public sealed class SceneTrigger
{
    /// <summary>Only "process" in Phase 1.</summary>
    public string Type { get; set; } = "process";
    /// <summary>Process names or executable names (with or without .exe), case-insensitive.</summary>
    public List<string> Match { get; set; } = [];
    /// <summary>Match only while one of the trigger processes owns a fullscreen foreground window.</summary>
    public bool FullscreenOnly { get; set; }
    /// <summary>"HH:mm" window start; an empty side disables the time gate. Overnight ranges are allowed.</summary>
    public string TimeStart { get; set; } = "";
    /// <summary>"HH:mm" window end; an empty side disables the time gate.</summary>
    public string TimeEnd { get; set; } = "";
    /// <summary>Power-source gate: "" (any) · "ac" · "battery".</summary>
    public string Power { get; set; } = "";
}

public sealed class SceneAction
{
    /// <summary>navigate | toast | volume | media | brightness</summary>
    public string Type { get; set; } = "navigate";
    /// <summary>navigate: page name · media: playpause | next | prev</summary>
    public string Target { get; set; } = "";
    public string Message { get; set; } = "";
    /// <summary>volume/brightness: 0–100</summary>
    public int? Value { get; set; }
}

public sealed class SceneConfig
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Icon { get; set; } = "boxes";
    public string Accent { get; set; } = "#3186FF";
    public bool Enabled { get; set; } = true;
    public SceneTrigger Trigger { get; set; } = new();
    public List<SceneAction> Actions { get; set; } = [];
    /// <summary>Game space: snapshot the system volume on enter and restore it on leave.</summary>
    public bool RestoreVolume { get; set; }
    public int CooldownSec { get; set; } = 60;
}

public sealed class AuraConfig
{
    public string Version { get; set; } = "0.1.0";
    /// <summary>Killing processes is destructive, so it stays off until the user turns it on.</summary>
    public bool AllowProcessKill { get; set; }
    /// <summary>LRCLIB lookup for the media page; on by default, switchable in Studio.</summary>
    public bool LyricsEnabled { get; set; } = true;
    /// <summary>Microphone commands through the installed Windows speech recognizer; off by default.</summary>
    public bool VoiceEnabled { get; set; }
    /// <summary>Pairing token required for non-loopback (LAN) requests; generated on first run.</summary>
    public string NetworkToken { get; set; } = "";
    /// <summary>Open the receiver app and the USB tunnel when a phone is plugged in.</summary>
    public bool UsbAutoLaunch { get; set; } = true;
    /// <summary>adb executable for the USB auto launch; empty means auto-detect.</summary>
    public string AdbPath { get; set; } = "";
    public WeatherConfig Weather { get; set; } = new();
    public List<ShortcutConfig> Shortcuts { get; set; } = [];
    public List<SceneConfig> Scenes { get; set; } = [];

    public static AuraConfig CreateDefault() => new()
    {
        Shortcuts =
        [
            new() { Id = "media-playpause", Label = "播放 / 暂停", Icon = "play", Kind = "media", Action = "playpause" },
            new() { Id = "media-next", Label = "下一首", Icon = "skip-forward", Kind = "media", Action = "next" },
            new() { Id = "media-prev", Label = "上一首", Icon = "skip-back", Kind = "media", Action = "prev" },
            new() { Id = "screenshot", Label = "区域截图", Icon = "scan", Kind = "builtin", Action = "screenshot" },
        ],
        Scenes =
        [
            new()
            {
                Id = "music-immersion", Name = "音乐沉浸", Icon = "music", Accent = "#00D2FF",
                Trigger = new SceneTrigger { Match = ["cloudmusic.exe", "NetEaseCloudMusic.exe", "Spotify.exe"] },
                Actions = [new SceneAction { Type = "navigate", Target = "media" }, new SceneAction { Type = "toast", Message = "音乐已启动 · 进入沉浸模式" }],
            },
            new()
            {
                Id = "game-space", Name = "游戏空间", Icon = "gamepad-2", Accent = "#8B5CF6", Enabled = false,
                Trigger = new SceneTrigger { Match = ["steam.exe", "steamwebhelper.exe"] },
                Actions = [new SceneAction { Type = "navigate", Target = "monitor" }],
            },
        ],
    };

    private static readonly HashSet<string> ShortcutKinds = ["media", "builtin", "app", "url"];
    private static readonly HashSet<string> MediaActions = ["playpause", "next", "prev"];
    private static readonly HashSet<string> BuiltinActions = ["screenshot", "lock"];
    private static readonly HashSet<string> SceneNavTargets = ["home", "monitor", "media", "scenes", "studio"];

    /// <summary>Fixes anything a hand-edited config can get wrong; never throws.</summary>
    public static AuraConfig Normalize(AuraConfig? raw)
    {
        var cfg = raw ?? new AuraConfig();
        cfg.Version = string.IsNullOrWhiteSpace(cfg.Version) ? "0.1.0" : cfg.Version.Trim();
        cfg.NetworkToken = (cfg.NetworkToken ?? "").Trim();
        if (cfg.NetworkToken.Length > 128) cfg.NetworkToken = cfg.NetworkToken[..128];
        cfg.AdbPath = (cfg.AdbPath ?? "").Trim();

        cfg.Weather ??= new WeatherConfig();
        cfg.Weather.Lat = double.IsFinite(cfg.Weather.Lat) ? Math.Clamp(cfg.Weather.Lat, -90, 90) : 31.2304;
        cfg.Weather.Lon = double.IsFinite(cfg.Weather.Lon) ? Math.Clamp(cfg.Weather.Lon, -180, 180) : 121.4737;
        cfg.Weather.Unit = string.Equals(cfg.Weather.Unit, "fahrenheit", StringComparison.OrdinalIgnoreCase) ? "fahrenheit" : "celsius";
        cfg.Weather.City = string.IsNullOrWhiteSpace(cfg.Weather.City) ? "Shanghai" : cfg.Weather.City.Trim()[..Math.Min(40, cfg.Weather.City.Trim().Length)];

        var seenShortcuts = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var seenScenes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        cfg.Shortcuts = (cfg.Shortcuts ?? [])
            .Where(s => s is not null)
            .Select(s =>
            {
                s.Id = Slug(s.Id, "shortcut");
                s.Label = string.IsNullOrWhiteSpace(s.Label) ? s.Id : s.Label.Trim();
                s.Icon = string.IsNullOrWhiteSpace(s.Icon) ? "sparkles" : s.Icon.Trim();
                s.Kind = ShortcutKinds.Contains(s.Kind) ? s.Kind : "media";
                s.Action = (s.Action ?? "").Trim().ToLowerInvariant();
                s.Target = (s.Target ?? "").Trim();
                s.Args ??= [];
                if (s.Kind == "media" && !MediaActions.Contains(s.Action)) s.Action = "playpause";
                if (s.Kind == "builtin" && !BuiltinActions.Contains(s.Action)) s.Action = "screenshot";
                return s;
            })
            .Where(s => s.Kind != "app" || File.Exists(s.Target))
            .Where(s => s.Kind != "url" || (s.Target.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || s.Target.StartsWith("https://", StringComparison.OrdinalIgnoreCase)))
            .Where(s => seenShortcuts.Add(s.Id))
            .Take(24)
            .ToList();

        cfg.Scenes = (cfg.Scenes ?? [])
            .Where(s => s is not null)
            .Select(s =>
            {
                s.Id = Slug(s.Id, "scene");
                s.Name = string.IsNullOrWhiteSpace(s.Name) ? s.Id : s.Name.Trim();
                s.Icon = string.IsNullOrWhiteSpace(s.Icon) ? "boxes" : s.Icon.Trim();
                s.Accent = NormalizeHex(s.Accent);
                s.Trigger ??= new SceneTrigger();
                s.Trigger.Type = "process";
                s.Trigger.Match = (s.Trigger.Match ?? [])
                    .Select(NormalizeProcess)
                    .Where(n => n.Length > 0)
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .Take(16)
                    .ToList();
                // Scene 2.0 gates: old configs keep the defaults (off / no window / any power).
                s.Trigger.TimeStart = SceneSchedule.NormalizeTime(s.Trigger.TimeStart);
                s.Trigger.TimeEnd = SceneSchedule.NormalizeTime(s.Trigger.TimeEnd);
                s.Trigger.Power = SceneSchedule.NormalizePower(s.Trigger.Power);
                s.Actions = (s.Actions ?? [])
                    .Where(a => a is not null)
                    .Select(a =>
                    {
                        a.Type = (a.Type ?? "").Trim().ToLowerInvariant();
                        a.Target = (a.Target ?? "").Trim().ToLowerInvariant();
                        a.Message = (a.Message ?? "").Trim();
                        switch (a.Type)
                        {
                            case "toast":
                                a.Target = "";
                                break;
                            case "volume":
                                a.Value = Math.Clamp(a.Value ?? 50, 0, 100);
                                a.Target = "";
                                break;
                            case "brightness":
                                a.Value = Math.Clamp(a.Value ?? 80, 0, 100);
                                a.Target = "";
                                break;
                            case "media":
                                if (!MediaActions.Contains(a.Target)) a.Target = "playpause";
                                break;
                            default:
                                a.Type = "navigate";
                                if (!SceneNavTargets.Contains(a.Target)) a.Target = "home";
                                break;
                        }
                        return a;
                    })
                    .Take(6)
                    .ToList();
                s.CooldownSec = Math.Clamp(s.CooldownSec, 5, 3600);
                return s;
            })
            .Where(s => seenScenes.Add(s.Id) && s.Trigger.Match.Count > 0)
            .Take(16)
            .ToList();

        return cfg;
    }

    public static string NormalizeProcess(string? name)
    {
        var n = (name ?? "").Trim().ToLowerInvariant();
        if (n.Length == 0) return "";
        if (n.Contains('/') || n.Contains('\\')) n = Path.GetFileName(n).ToLowerInvariant();
        return n.EndsWith(".exe", StringComparison.Ordinal) ? n : n + ".exe";
    }

    private static string Slug(string? value, string fallback)
    {
        var raw = (value ?? "").Trim().ToLowerInvariant();
        var chars = raw.Select(c => char.IsLetterOrDigit(c) || c is '-' or '_' ? c : '-').ToArray();
        var slug = new string(chars).Trim('-');
        while (slug.Contains("--", StringComparison.Ordinal)) slug = slug.Replace("--", "-", StringComparison.Ordinal);
        return slug.Length == 0 ? fallback + "-" + Guid.NewGuid().ToString("n")[..6] : slug[..Math.Min(40, slug.Length)];
    }

    private static string NormalizeHex(string? value)
    {
        var v = (value ?? "").Trim();
        if (v.Length == 7 && v[0] == '#' && v.Skip(1).All(Uri.IsHexDigit)) return v.ToUpperInvariant();
        return "#3186FF";
    }
}