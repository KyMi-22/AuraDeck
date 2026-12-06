namespace AuraDeck.Core;

/// <summary>
/// Decides whether the current media session is music or video. The Windows media
/// API only exposes title/artist/album plus the source app, so this is heuristic by
/// nature: known music apps always win, known video apps/browsers default to video
/// unless the metadata clearly reads like a track.
/// </summary>
public static class MediaClassifier
{
    private static readonly string[] MusicApps =
    [
        "spotify", "cloudmusic", "netease", "qqmusic", "kugou", "foobar",
        "tidal", "deezer", "applemusic", "aimp", "musicbee", "zunemusic",
    ];

    private static readonly string[] VideoApps =
    [
        "chrome", "msedge", "edge", "firefox", "bilibili", "potplayer", "vlc",
        "mpc", "mpv", "iqiyi", "qyclient", "youku", "qqlive", "tencentvideo", "egolite",
    ];

    private static readonly string[] VideoKeywords =
    [
        "4k", "1080p", "完整", "剧场版", "电影", "mv", "视频", "哔哩哔哩", "bilibili", "live",
    ];

    private const long LongDurationMs = 15 * 60_000L;

    /// <summary>Returns "music" or "video" for the given session metadata.</summary>
    public static string Kind(string? app, string? title, string? artist, string? album, long durMs)
    {
        var a = (app ?? "").ToLowerInvariant();
        var t = (title ?? "").ToLowerInvariant();
        var ar = (artist ?? "").Trim();
        var al = (album ?? "").Trim();

        var videoTitle = VideoKeywords.Any(k => t.Contains(k, StringComparison.Ordinal));
        var trackLike = ar.Length > 0 && al.Length > 0;

        // 1. Known music apps always count as music.
        if (MusicApps.Any(m => a.Contains(m, StringComparison.Ordinal))) return "music";

        // 2. Known video apps/browsers are video unless the metadata reads like a track.
        if (VideoApps.Any(v => a.Contains(v, StringComparison.Ordinal)))
            return !videoTitle && trackLike ? "music" : "video";

        // 3. Video keywords in the title win next.
        if (videoTitle) return "video";

        // 4. An album plus a short duration looks like a music track.
        if (al.Length > 0 && durMs > 0 && durMs <= LongDurationMs) return "music";

        // 5. Anything longer than 15 minutes is a video (films, live streams, mixes).
        if (durMs > LongDurationMs) return "video";

        // 6. Fallback: artist + album means a tagged track, otherwise assume video.
        return trackLike ? "music" : "video";
    }
}