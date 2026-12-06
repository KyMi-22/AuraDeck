using System.Text.Json;
using AuraDeck.Core;

namespace AuraDeck.Agent;

/// <summary>
/// LRCLIB lookups for the track Windows is playing. The phone sends no text: the agent already owns
/// the media snapshot, so only the agent talks to lrclib.net, and only while the setting is on.
/// </summary>
public sealed class LyricsService(HttpClient http, ConfigStore config, ILogger<LyricsService> log)
{
    private readonly object _gate = new();
    private readonly Dictionary<string, (LyricsPayload Payload, long Until)> _cache = new();

    public async Task<LyricsPayload> GetAsync(MediaSnapshot? media, CancellationToken ct)
    {
        if (!config.Get().LyricsEnabled) return LyricsPayload.Off;
        if (media is null || string.IsNullOrWhiteSpace(media.Title)) return LyricsPayload.Idle;

        var title = media.Title.Trim();
        var artist = (media.Artist ?? "").Trim();
        var album = (media.Album ?? "").Trim();
        var seconds = media.DurMs > 0 ? (int)Math.Round(media.DurMs / 1000.0) : 0;
        var key = $"{title}|{artist}|{album}|{seconds}";

        lock (_gate)
        {
            if (_cache.TryGetValue(key, out var hit) && hit.Until > Environment.TickCount64)
                return hit.Payload;
        }

        var payload = await FetchAsync(title, artist, album, seconds, ct);
        lock (_gate)
        {
            var ttl = payload.Status == "ok" ? TimeSpan.FromHours(6) : TimeSpan.FromMinutes(30);
            _cache[key] = (payload, Environment.TickCount64 + (long)ttl.TotalMilliseconds);
            if (_cache.Count > 100)
            {
                var now = Environment.TickCount64;
                foreach (var stale in _cache.Where(kv => kv.Value.Until <= now).Select(kv => kv.Key).ToList())
                    _cache.Remove(stale);
                while (_cache.Count > 100)
                    _cache.Remove(_cache.OrderBy(kv => kv.Value.Until).First().Key);
            }
        }
        return payload;
    }

    private async Task<LyricsPayload> FetchAsync(string title, string artist, string album, int seconds, CancellationToken ct)
    {
        try
        {
            var query = $"track_name={Uri.EscapeDataString(title)}&artist_name={Uri.EscapeDataString(artist)}";
            if (album.Length > 0) query += $"&album_name={Uri.EscapeDataString(album)}";
            if (seconds > 0) query += $"&duration={seconds}";

            using var response = await http.GetAsync("https://lrclib.net/api/get?" + query, ct);
            if (response.StatusCode == System.Net.HttpStatusCode.NotFound)
                return await SearchAsync(title, artist, ct);
            if (!response.IsSuccessStatusCode)
            {
                log.LogDebug("lyrics: HTTP {Status}", (int)response.StatusCode);
                return LyricsPayload.Error;
            }

            using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
            return FromResult(doc.RootElement, title, artist);
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex)
        {
            log.LogDebug("lyrics: {Msg}", ex.Message);
            return LyricsPayload.Error;
        }
    }

    private async Task<LyricsPayload> SearchAsync(string title, string artist, CancellationToken ct)
    {
        try
        {
            var url = "https://lrclib.net/api/search?track_name=" + Uri.EscapeDataString(title);
            if (artist.Length > 0) url += "&artist_name=" + Uri.EscapeDataString(artist);
            using var response = await http.GetAsync(url, ct);
            if (!response.IsSuccessStatusCode) return LyricsPayload.NotFound;
            using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
            if (doc.RootElement.ValueKind != JsonValueKind.Array) return LyricsPayload.NotFound;
            foreach (var item in doc.RootElement.EnumerateArray())
            {
                var payload = FromResult(item, title, artist);
                if (payload.Status == "ok") return payload;
            }
            return LyricsPayload.NotFound;
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex)
        {
            log.LogDebug("lyrics search: {Msg}", ex.Message);
            return LyricsPayload.NotFound;
        }
    }

    private static LyricsPayload FromResult(JsonElement item, string fallbackTitle, string fallbackArtist) =>
        LrcLibParser.FromElement(item, fallbackTitle, fallbackArtist);
}