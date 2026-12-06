using System.Globalization;
using System.Speech.Recognition;
using System.Text.Json;
using AuraDeck.Core;

namespace AuraDeck.Agent;

public sealed record VoiceStatus(
    bool Enabled,
    bool Running,
    bool Available,
    string? Culture,
    IReadOnlyList<string> Recognizers,
    string? LastText,
    string? Error);

/// <summary>
/// Local Windows speech recognition (System.Speech). Audio is processed by the installed
/// on-device recognizer; the agent only publishes the mapped intent, never raw audio.
/// </summary>
public sealed class VoiceService(ConfigStore config, EventHub hub, ILogger<VoiceService> log) : IDisposable
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly string[] Phrases =
    [
        "播放", "暂停", "下一首", "下一曲", "上一首", "上一曲", "静音", "取消静音",
        "音量大", "音量小", "大声", "小声", "主页", "回到主控", "监控", "音乐", "场景", "工作台",
        "退出场景", "play", "pause", "next track", "previous track", "mute", "unmute",
        "volume up", "volume down", "home", "monitor", "media", "scenes", "studio", "leave scene",
    ];

    private readonly object _gate = new();
    private SpeechRecognitionEngine? _engine;
    private string? _culture;
    private string? _lastText;
    private string? _error;

    public VoiceStatus Status()
    {
        lock (_gate)
        {
            var installed = Installed();
            return new VoiceStatus(
                Enabled: config.Get().VoiceEnabled,
                Running: _engine is not null,
                Available: installed.Count > 0,
                Culture: _culture,
                Recognizers: installed,
                LastText: _lastText,
                Error: _error);
        }
    }

    public VoiceStatus Start()
    {
        lock (_gate)
        {
            if (_engine is not null) return StatusUnlocked();
            try
            {
                var installed = SpeechRecognitionEngine.InstalledRecognizers();
                if (installed.Count == 0)
                {
                    _error = "no Windows speech recognizer is installed";
                    return StatusUnlocked();
                }
                var info = installed.FirstOrDefault(r => r.Culture.Name.StartsWith("zh", StringComparison.OrdinalIgnoreCase))
                           ?? installed.FirstOrDefault(r => r.Culture.Name.StartsWith("en", StringComparison.OrdinalIgnoreCase))
                           ?? installed[0];
                var engine = new SpeechRecognitionEngine(info.Culture);
                var builder = new GrammarBuilder();
                builder.Append(new Choices(Phrases));
                engine.LoadGrammar(new Grammar(builder));
                engine.SpeechRecognized += OnSpeechRecognized;
                engine.SetInputToDefaultAudioDevice();
                engine.RecognizeAsync(RecognizeMode.Multiple);
                _engine = engine;
                _culture = info.Culture.Name;
                _error = null;
                log.LogInformation("voice: listening with {Culture}", _culture);
            }
            catch (Exception ex)
            {
                _error = ex.Message;
                _engine?.Dispose();
                _engine = null;
                log.LogWarning("voice start: {Msg}", ex.Message);
            }
            return StatusUnlocked();
        }
    }

    public VoiceStatus Stop()
    {
        lock (_gate)
        {
            try
            {
                if (_engine is not null)
                {
                    _engine.SpeechRecognized -= OnSpeechRecognized;
                    _engine.RecognizeAsyncCancel();
                    _engine.Dispose();
                }
            }
            catch { }
            _engine = null;
            return StatusUnlocked();
        }
    }

    public void Dispose() => Stop();

    private void OnSpeechRecognized(object? sender, SpeechRecognizedEventArgs e)
    {
        var text = e.Result.Text;
        _lastText = text;
        var intent = VoiceIntents.Map(text);
        if (intent is null) return;
        hub.Publish("voice", JsonSerializer.Serialize(new
        {
            text,
            intent = intent.Intent,
            target = intent.Target,
            confidence = Math.Round(e.Result.Confidence, 2),
        }, Json));
    }

    private VoiceStatus StatusUnlocked() => new(
        Enabled: config.Get().VoiceEnabled,
        Running: _engine is not null,
        Available: SpeechRecognitionEngine.InstalledRecognizers().Count > 0,
        Culture: _culture,
        Recognizers: Installed(),
        LastText: _lastText,
        Error: _error);

    private static IReadOnlyList<string> Installed()
    {
        try
        {
            return SpeechRecognitionEngine.InstalledRecognizers()
                .Select(r => $"{r.Culture.Name} · {r.Name}")
                .ToList();
        }
        catch { return []; }
    }
}