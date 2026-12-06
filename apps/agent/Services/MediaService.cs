using System.Runtime.InteropServices;
using AuraDeck.Core;
using Windows.Media.Control;

namespace AuraDeck.Agent;

public sealed class MediaService(ILogger<MediaService> log) : BackgroundService
{
    private readonly object _artGate = new();
    private GlobalSystemMediaTransportControlsSessionManager? _manager;
    private volatile MediaSnapshot _snapshot = MediaSnapshot.Empty;
    private string _artKey = "";
    private byte[]? _art;
    private string _artMime = "image/jpeg";
    private int _artRev;
    private long _artTriedAt;
    private int _artAttempts;

    public MediaSnapshot Snapshot => _snapshot;

    public (byte[]? Bytes, string Mime, int Rev) Art
    {
        get { lock (_artGate) return (_art, _artMime, _artRev); }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                _manager ??= await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
                await Poll(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception ex)
            {
                log.LogDebug("media: {Msg}", ex.Message);
                SetEmpty();
            }
            try { await Task.Delay(1000, stoppingToken); } catch (OperationCanceledException) { break; }
        }
    }

    public async Task<bool> ControlAsync(string action, long? ms, CancellationToken ct)
    {
        var session = _manager?.GetCurrentSession();
        if (session is null)
        {
            MediaKeys.Tap(action);
            return action == "playpause";
        }
        try
        {
            var ok = action switch
            {
                "playpause" => await session.TryTogglePlayPauseAsync(),
                "next" => await session.TrySkipNextAsync(),
                "prev" => await session.TrySkipPreviousAsync(),
                "seek" when ms is { } position => await session.TryChangePlaybackPositionAsync(TimeSpan.FromMilliseconds(position).Ticks),
                _ => false,
            };
            await Poll(ct);
            return ok;
        }
        catch (Exception ex)
        {
            log.LogDebug("media control: {Msg}", ex.Message);
            return false;
        }
    }

    private async Task Poll(CancellationToken ct)
    {
        var session = _manager!.GetCurrentSession();
        if (session is null) { SetEmpty(); return; }

        var props = await session.TryGetMediaPropertiesAsync();
        var playback = session.GetPlaybackInfo();
        var timeline = session.GetTimelineProperties();
        var playing = playback.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
        var rate = playback.PlaybackRate is double rawRate && rawRate is > 0.1 and < 8 ? rawRate : 1;
        var key = $"{session.SourceAppUserModelId}|{props.Title}|{props.Artist}";
        await UpdateArtAsync(key, props.Thumbnail, ct);

        var durMs = (long)Math.Max(0, (timeline.EndTime - timeline.StartTime).TotalMilliseconds);
        var posMs = (long)Math.Clamp(timeline.Position.TotalMilliseconds, 0, durMs > 0 ? durMs : long.MaxValue);

        int artRev;
        lock (_artGate) artRev = _artRev;

        var app = session.SourceAppUserModelId ?? "";
        _snapshot = new MediaSnapshot(
            Title: props.Title ?? "",
            Artist: props.Artist ?? "",
            Album: props.AlbumTitle ?? "",
            App: app,
            Playing: playing,
            PosMs: posMs,
            DurMs: durMs,
            ArtRev: artRev,
            Rate: rate,
            Kind: MediaClassifier.Kind(app, props.Title, props.Artist, props.AlbumTitle, durMs));
    }

    private async Task UpdateArtAsync(string key, Windows.Storage.Streams.IRandomAccessStreamReference? thumbnail, CancellationToken ct)
    {
        lock (_artGate)
        {
            if (key != _artKey)
            {
                _artKey = key;
                _art = null;
                _artAttempts = 0;
                _artTriedAt = 0;
            }
            if (_art is not null || _artAttempts >= 6) return;
            if (Environment.TickCount64 - _artTriedAt < 2500) return;
            _artTriedAt = Environment.TickCount64;
            _artAttempts++;
        }

        if (thumbnail is null) return;
        try
        {
            using var stream = await thumbnail.OpenReadAsync();
            if (stream.Size > 8 * 1024 * 1024) return;
            using var buffer = new MemoryStream();
            await stream.AsStreamForRead().CopyToAsync(buffer, ct);
            if (buffer.Length == 0) return;
            var bytes = buffer.ToArray();
            var mime = string.IsNullOrWhiteSpace(stream.ContentType) ? "image/png" : stream.ContentType;
            lock (_artGate)
            {
                _art = bytes;
                _artMime = mime;
                _artRev++;
            }
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex) { log.LogDebug("cover art: {Msg}", ex.Message); }
    }

    private void SetEmpty()
    {
        _snapshot = MediaSnapshot.Empty;
        lock (_artGate)
        {
            if (_art is null) return;
            _art = null;
            _artKey = "";
            _artRev++;
        }
    }
}

internal static class MediaKeys
{
    private const byte MediaNext = 0xB0;
    private const byte MediaPrev = 0xB1;
    private const byte MediaPlayPause = 0xB3;
    private const uint KeyUp = 0x0002;

    public static void Tap(string action)
    {
        var key = action switch { "next" => MediaNext, "prev" => MediaPrev, _ => MediaPlayPause };
        try
        {
            keybd_event(key, 0, 0, UIntPtr.Zero);
            keybd_event(key, 0, KeyUp, UIntPtr.Zero);
        }
        catch { /* not fatal: the panel shows the control failed */ }
    }

    [DllImport("user32.dll")]
    private static extern void keybd_event(byte virtualKey, byte scanCode, uint flags, UIntPtr extraInfo);
}