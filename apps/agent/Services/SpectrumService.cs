using System.Text.Json;
using NAudio.CoreAudioApi;
using NAudio.Dsp;
using NAudio.Wave;

namespace AuraDeck.Agent;

/// <summary>
/// Real spectrum for the media page: WASAPI loopback on the default render device,
/// a 1024-sample FFT mapped to 32 log-spaced bands, published over SSE as
/// "spectrum" { ts, bands } at ~15 fps.
///
/// Capture only runs while a panel SSE subscriber exists AND the current media
/// session is a video (music keeps the synthetic panel visual). The audio is
/// processed in memory only and is never written anywhere.
/// </summary>
public sealed class SpectrumService(EventHub hub, MediaService media, ILogger<SpectrumService> log) : BackgroundService
{
    public const int BandCount = 32;
    private const int FftSize = 1024;
    private const int FftLog2 = 10;
    private const int IntervalMs = 66; // ~15 fps

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly Guid IeeeFloatSubFormat = new("00000003-0000-0010-8000-00aa00389b71");

    private readonly object _gate = new();
    private readonly float[] _window = new float[FftSize];
    private readonly Complex[] _fft = new Complex[FftSize];
    private readonly float[] _bands = new float[BandCount];
    private int _windowCount;
    private long _lastAudioAt;
    private long _nextStartAttemptAt;
    private WaveFormat? _format;

    private WasapiRecorder? _recorder;
    private MMDeviceEnumerator? _enumerator;
    private MMDevice? _device;
    private volatile bool _capturing;
    private volatile bool _recordingStopped;
    private bool _noDeviceLogged;
    private volatile string? _latestJson;

    /// <summary>Latest published frame (same JSON shape as the SSE event) or null before the first capture.</summary>
    public string? LatestJson => _latestJson;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                var want = hub.SubscriberCount > 0
                    && string.Equals(media.Snapshot.Kind, "video", StringComparison.OrdinalIgnoreCase);

                if (want) EnsureCapture();
                else StopCapture();
                if (_capturing && _recordingStopped) StopCapture();

                if (_capturing)
                {
                    var bands = SnapshotBands();
                    var json = JsonSerializer.Serialize(new { ts = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), bands }, Json);
                    _latestJson = json;
                    hub.Publish("spectrum", json);
                }
            }
            catch (Exception ex) { log.LogDebug("spectrum: {Msg}", ex.Message); }

            try { await Task.Delay(IntervalMs, stoppingToken); } catch (OperationCanceledException) { break; }
        }
        StopCapture();
    }

    public override Task StopAsync(CancellationToken cancellationToken)
    {
        StopCapture();
        return base.StopAsync(cancellationToken);
    }

    private void EnsureCapture()
    {
        if (_capturing) return;
        if (Environment.TickCount64 < _nextStartAttemptAt) return;
        try
        {
            _enumerator = new MMDeviceEnumerator();
            _device = _enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);

            var recorder = new WasapiRecorderBuilder()
                .WithDevice(_device)
                .WithLoopbackCapture()
                .Build();

            _format = recorder.WaveFormat;
            lock (_gate)
            {
                _windowCount = 0;
                _lastAudioAt = 0;
                Array.Clear(_bands);
                Array.Clear(_window);
            }

            _recordingStopped = false;
            recorder.DataAvailable += OnData;
            recorder.RecordingStopped += OnStopped;
            recorder.StartRecording();
            _recorder = recorder;
            _capturing = true;
            log.LogInformation("spectrum: loopback started ({Rate} Hz, {Channels} ch)", _format.SampleRate, _format.Channels);
        }
        catch (Exception ex)
        {
            _capturing = false;
            _nextStartAttemptAt = Environment.TickCount64 + 5000;
            DisposeDevice();
            if (!_noDeviceLogged)
            {
                _noDeviceLogged = true;
                log.LogWarning("spectrum: no loopback audio device ({Msg}); spectrum stays idle", ex.Message);
            }
        }
    }

    private void StopCapture()
    {
        if (!_capturing && _recorder is null) return;
        _capturing = false;
        var recorder = _recorder;
        _recorder = null;
        if (recorder is not null)
        {
            try { recorder.DataAvailable -= OnData; } catch { /* already torn down */ }
            try { recorder.RecordingStopped -= OnStopped; } catch { /* already torn down */ }
            try { recorder.StopRecording(); } catch { /* device may be gone */ }
            try { recorder.Dispose(); } catch { /* device may be gone */ }
        }
        DisposeDevice();
    }

    private void DisposeDevice()
    {
        try { _device?.Dispose(); } catch { }
        try { _enumerator?.Dispose(); } catch { }
        _device = null;
        _enumerator = null;
    }

    private void OnStopped(object? sender, StoppedEventArgs e)
    {
        _recordingStopped = true;
        if (e.Exception is { } ex) log.LogDebug("spectrum: capture stopped ({Msg})", ex.Message);
    }

    private void OnData(ReadOnlySpan<byte> buffer, AudioClientBufferFlags flags, long devicePosition, long qpcPosition)
    {
        if (!_capturing) return;
        var format = _format;
        if (format is null) return;

        var channels = Math.Max(1, format.Channels);
        var bytesPerSample = Math.Max(1, format.BitsPerSample / 8);
        var frameSize = channels * bytesPerSample;
        var frames = buffer.Length / frameSize;
        if (frames <= 0) return;

        var isFloat = bytesPerSample == 4 && IsFloatFormat(format);
        var isInt = bytesPerSample == 4 && !isFloat;
        var isSilent = (flags & AudioClientBufferFlags.Silent) != 0;

        lock (_gate)
        {
            for (var f = 0; f < frames; f++)
            {
                var offset = f * frameSize;
                var sum = 0f;
                for (var c = 0; c < channels; c++)
                {
                    if (isSilent) continue;
                    var p = offset + c * bytesPerSample;
                    if (isFloat) sum += BitConverter.ToSingle(buffer.Slice(p));
                    else if (bytesPerSample == 2) sum += BitConverter.ToInt16(buffer.Slice(p)) / 32768f;
                    else if (isInt) sum += BitConverter.ToInt32(buffer.Slice(p)) / 2147483648f;
                }
                _window[_windowCount++] = sum / channels;
                if (_windowCount >= FftSize)
                {
                    ComputeBandsLocked(format.SampleRate);
                    _windowCount = 0;
                }
            }
        }
    }

    private static bool IsFloatFormat(WaveFormat format) =>
        format.Encoding == WaveFormatEncoding.IeeeFloat
        || (format is WaveFormatExtensible ext && ext.SubFormat == IeeeFloatSubFormat)
        || (format.Encoding == WaveFormatEncoding.Extensible && format.BitsPerSample == 32);

    private void ComputeBandsLocked(int sampleRate)
    {
        for (var i = 0; i < FftSize; i++)
        {
            _fft[i].X = (float)(_window[i] * FastFourierTransform.HannWindow(i, FftSize));
            _fft[i].Y = 0;
        }
        FastFourierTransform.FFT(true, FftLog2, _fft);

        const double minFreq = 40.0;
        var maxFreq = Math.Min(16000.0, sampleRate / 2.0);
        var ratio = maxFreq / minFreq;
        // NAudio 3's FFT output is normalised by the FFT size, so a bin-centred
        // full-scale sine peaks at ~0.25.
        const double fullScale = 0.25;

        for (var b = 0; b < BandCount; b++)
        {
            var loFreq = minFreq * Math.Pow(ratio, b / (double)BandCount);
            var hiFreq = minFreq * Math.Pow(ratio, (b + 1) / (double)BandCount);
            var loBin = Math.Clamp((int)(loFreq * FftSize / sampleRate), 1, FftSize / 2 - 1);
            var hiBin = Math.Clamp((int)Math.Ceiling(hiFreq * FftSize / sampleRate), loBin + 1, FftSize / 2);

            var peak = 0.0;
            for (var k = loBin; k < hiBin; k++)
            {
                var re = _fft[k].X;
                var im = _fft[k].Y;
                var magnitude = Math.Sqrt(re * re + im * im);
                if (magnitude > peak) peak = magnitude;
            }

            var db = 20 * Math.Log10(Math.Max(peak / fullScale, 1e-7));
            var level = (float)Math.Clamp((db + 72) / 72, 0, 1);
            var previous = _bands[b];
            // Fast attack, slower release so bars dance without flickering.
            _bands[b] = level > previous ? previous + (level - previous) * 0.7f : previous + (level - previous) * 0.35f;
        }

        _lastAudioAt = Environment.TickCount64;
    }

    private float[] SnapshotBands()
    {
        lock (_gate)
        {
            // Paused/idle sinks make the loopback go quiet: decay towards zero.
            if (Environment.TickCount64 - _lastAudioAt > 200)
            {
                for (var i = 0; i < BandCount; i++)
                {
                    _bands[i] *= 0.7f;
                    if (_bands[i] < 0.001f) _bands[i] = 0;
                }
            }
            var copy = new float[BandCount];
            for (var i = 0; i < BandCount; i++) copy[i] = MathF.Round(_bands[i], 3);
            return copy;
        }
    }
}