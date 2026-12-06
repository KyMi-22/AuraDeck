using System.Text.Json;

namespace AuraDeck.Core;

public sealed record LyricsPayload(
    string Status,
    string? Synced,
    string? Plain,
    bool Instrumental,
    string? Title,
    string? Artist)
{
    public static readonly LyricsPayload Off = new("off", null, null, false, null, null);
    public static readonly LyricsPayload Idle = new("idle", null, null, false, null, null);
    public static readonly LyricsPayload NotFound = new("notfound", null, null, false, null, null);
    public static readonly LyricsPayload Error = new("error", null, null, false, null, null);
}

public static class LrcLibParser
{
    /// <summary>Turns one LRCLIB result object into the panel payload; never returns "ok" for empty lyrics.</summary>
    public static LyricsPayload FromElement(JsonElement item, string fallbackTitle, string fallbackArtist)
    {
        var synced = item.TryGetProperty("syncedLyrics", out var s) && s.ValueKind == JsonValueKind.String ? s.GetString() : null;
        var plain = item.TryGetProperty("plainLyrics", out var p) && p.ValueKind == JsonValueKind.String ? p.GetString() : null;
        var instrumental = item.TryGetProperty("instrumental", out var i) && i.ValueKind == JsonValueKind.True;
        var title = item.TryGetProperty("trackName", out var t) && t.ValueKind == JsonValueKind.String ? t.GetString() : fallbackTitle;
        var artist = item.TryGetProperty("artistName", out var a) && a.ValueKind == JsonValueKind.String ? a.GetString() : fallbackArtist;

        if (instrumental) return new LyricsPayload("ok", synced, plain, true, title, artist);
        if (string.IsNullOrWhiteSpace(synced) && string.IsNullOrWhiteSpace(plain)) return LyricsPayload.NotFound;
        return new LyricsPayload("ok", synced, plain, false, title, artist);
    }
}