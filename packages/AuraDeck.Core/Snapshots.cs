namespace AuraDeck.Core;

public sealed record DiskInfo(string Name, double TotalGb, double UsedGb);

public sealed record MediaSnapshot(
    string Title,
    string Artist,
    string Album,
    string App,
    bool Playing,
    long PosMs,
    long DurMs,
    int ArtRev,
    double Rate = 1,
    string Kind = "video")
{
    public static readonly MediaSnapshot Empty = new("", "", "", "", false, 0, 0, 0);
}

public sealed record ProcGroup(
    string Name,
    string Title,
    int Count,
    double Cpu,
    double MemMb,
    bool Locked);

public sealed record WeatherSnapshot(
    double TempC,
    int Code,
    double WindKmh,
    long UpdatedAt,
    string City);

public sealed record ForegroundSnapshot(
    string Process,
    string Title,
    bool Fullscreen)
{
    public static readonly ForegroundSnapshot None = new("", "", false);
}

/// <summary>One scene transition in the in-memory history ring (newest first from the API).</summary>
public sealed record SceneHistoryEntry(
    long Ts,
    string Kind,
    string SceneId,
    string Name,
    string Reason,
    bool Manual);

public sealed record SceneStatus(
    string Id,
    string Name,
    string Icon,
    string Accent,
    bool Enabled,
    IReadOnlyList<string> Processes,
    IReadOnlyList<SceneAction> Actions,
    int CooldownSec,
    bool RestoreVolume = false,
    bool FullscreenOnly = false,
    string TimeStart = "",
    string TimeEnd = "",
    string Power = "");

public sealed record ExtensionManifest(
    string Id,
    string Name,
    string Version,
    string Description,
    string Icon,
    string Entry,
    int Width,
    int Height,
    IReadOnlyList<string> Permissions);