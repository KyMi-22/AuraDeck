using System.Diagnostics;
using System.Text.Json;
using AuraDeck.Core;

namespace AuraDeck.Agent;

public sealed class SceneEngine(
    ConfigStore config,
    EventHub hub,
    VolumeService volume,
    MediaService media,
    ForegroundService foreground,
    PowerService power,
    BrightnessService brightness,
    ILogger<SceneEngine> log) : BackgroundService
{
    private const int HistoryLimit = 100;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly object _gate = new();
    private readonly Dictionary<string, long> _lastFired = new(StringComparer.OrdinalIgnoreCase);
    private readonly LinkedList<SceneHistoryEntry> _history = new();
    private const long ProcessExitGraceMs = 4000;
    private HashSet<string> _previous = new(StringComparer.OrdinalIgnoreCase);
    private VolumeSnapshot? _restoreVolume;
    private volatile string? _active;
    private string? _activeName;
    private bool _activeManual;
    private bool _activeSawFullscreen;
    private long _activeMissingSince;

    public string? ActiveId => _active;

    public IReadOnlyList<SceneHistoryEntry> History()
    {
        lock (_gate) return _history.ToList();
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(1500, stoppingToken); } catch (OperationCanceledException) { return; }
        _previous = CurrentProcesses();

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                var now = DateTime.Now;
                var onAc = power.OnAc;
                var front = foreground.Snapshot;
                var scenes = config.Get().Scenes;
                var current = CurrentProcesses();
                var activeScene = _active is { } activeId
                    ? scenes.FirstOrDefault(scene => scene.Id.Equals(activeId, StringComparison.OrdinalIgnoreCase))
                    : null;

                if (activeScene is not null)
                {
                    var fullscreenMatch = activeScene.Trigger?.FullscreenOnly == true
                        && SceneMatcher.FullscreenMatch(activeScene, front.Process, front.Fullscreen);
                    if (fullscreenMatch) _activeSawFullscreen = true;

                    var running = SceneMatcher.AnyTriggerRunning(activeScene, current);
                    // Processes can disappear for a sample while a launcher restarts them.
                    if (!running && _activeMissingSince == 0)
                        _activeMissingSince = Environment.TickCount64;
                    var missingFor = running || _activeMissingSince == 0
                        ? 0
                        : Environment.TickCount64 - _activeMissingSince;

                    var exit = SceneLifecycle.Evaluate(
                        activeScene,
                        _activeManual,
                        _activeSawFullscreen,
                        fullscreenMatch,
                        Gates(activeScene, now, onAc),
                        running,
                        missingFor,
                        ProcessExitGraceMs);

                    if (exit != SceneExitReason.None)
                        Leave(exit switch
                        {
                            SceneExitReason.FullscreenEnded => "fullscreen ended",
                            SceneExitReason.GateEnded => "gate ended",
                            _ => "process ended",
                        }, manual: false);
                    else if (running)
                        _activeMissingSince = 0;
                }

                foreach (var scene in SceneMatcher.Started(_previous, current, scenes))
                {
                    // Fullscreen scenes enter on the fullscreen transition, not on process start.
                    if (scene.Trigger?.FullscreenOnly == true) continue;
                    if (!Gates(scene, now, onAc) || InCooldown(scene)) continue;
                    Fire(scene, "process", manual: false);
                    log.LogInformation("scene {Scene} ← process trigger", scene.Id);
                }

                foreach (var scene in scenes)
                {
                    if (scene.Trigger?.FullscreenOnly != true) continue;
                    if (_active?.Equals(scene.Id, StringComparison.OrdinalIgnoreCase) == true) continue;
                    if (!SceneMatcher.FullscreenMatch(scene, front.Process, front.Fullscreen)) continue;
                    if (!Gates(scene, now, onAc) || InCooldown(scene)) continue;
                    Fire(scene, "fullscreen", manual: false);
                    log.LogInformation("scene {Scene} ← fullscreen {Process}", scene.Id, front.Process);
                }

                _previous = current;
            }
            catch (Exception ex) { log.LogDebug("scene scan: {Msg}", ex.Message); }

            try { await Task.Delay(1500, stoppingToken); } catch (OperationCanceledException) { break; }
        }
    }

    public override async Task StopAsync(CancellationToken cancellationToken)
    {
        lock (_gate) RestoreVolumeLocked();
        await base.StopAsync(cancellationToken);
    }

    public SceneConfig? Activate(string id)
    {
        var scene = config.Get().Scenes.FirstOrDefault(s => s.Id.Equals(id, StringComparison.OrdinalIgnoreCase));
        if (scene is null) return null;
        Fire(scene, "manual", manual: true);
        return scene;
    }

    /// <summary>Re-apply an active scene after an edit, preserving whether it was auto or manual.</summary>
    public SceneConfig? Refresh(string id)
    {
        var scene = config.Get().Scenes.FirstOrDefault(s => s.Id.Equals(id, StringComparison.OrdinalIgnoreCase));
        if (scene is null) return null;
        Fire(scene, "refresh", manual: _activeManual);
        return scene;
    }

    public void Leave() => Leave("manual", manual: true);

    public void Leave(string reason, bool manual)
    {
        lock (_gate)
        {
            if (_active is null) return;
            Record("leave", _active, _activeName ?? _active, reason, manual);
            _active = null;
            _activeName = null;
            _activeManual = false;
            _activeSawFullscreen = false;
            _activeMissingSince = 0;
            RestoreVolumeLocked();
        }
        hub.Publish("scene", JsonSerializer.Serialize(new { kind = "leave", reason, manual }, Json));
    }

    private void Fire(SceneConfig scene, string reason, bool manual)
    {
        lock (_gate)
        {
            RestoreVolumeLocked();
            _active = scene.Id;
            _activeName = scene.Name;
            _activeManual = manual;
            _activeSawFullscreen = false;
            _activeMissingSince = 0;
            _lastFired[scene.Id] = Environment.TickCount64;
            Record("enter", scene.Id, scene.Name, reason, manual);
            if (scene.RestoreVolume) _restoreVolume = volume.Read();
        }

        hub.Publish("scene", JsonSerializer.Serialize(new
        {
            kind = "enter",
            sceneId = scene.Id,
            name = scene.Name,
            icon = scene.Icon,
            accent = scene.Accent,
            actions = scene.Actions,
            reason,
            manual,
            ts = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
        }, Json));

        foreach (var action in scene.Actions) Apply(action);
    }

    private void Apply(SceneAction action)
    {
        try
        {
            if (action.Type == "volume") volume.Set(action.Value ?? 50, null);
            else if (action.Type == "brightness") _ = brightness.SetAsync(action.Value ?? 80);
            else if (action.Type == "media") _ = media.ControlAsync(action.Target, null, CancellationToken.None);
        }
        catch (Exception ex) { log.LogDebug("scene action {Type}: {Msg}", action.Type, ex.Message); }
    }

    private bool InCooldown(SceneConfig scene)
    {
        lock (_gate)
        {
            return _lastFired.TryGetValue(scene.Id, out var at)
                && Environment.TickCount64 - at < scene.CooldownSec * 1000L;
        }
    }

    private static bool Gates(SceneConfig scene, DateTime now, bool? onAc) =>
        SceneSchedule.WithinTime(scene.Trigger?.TimeStart, scene.Trigger?.TimeEnd, now)
        && SceneSchedule.MatchesPower(scene.Trigger?.Power, onAc);

    private void Record(string kind, string sceneId, string name, string reason, bool manual)
    {
        _history.AddFirst(new SceneHistoryEntry(
            DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            kind,
            sceneId,
            name,
            reason,
            manual));
        while (_history.Count > HistoryLimit) _history.RemoveLast();
    }

    private void RestoreVolumeLocked()
    {
        if (_restoreVolume is not { } snapshot) return;
        _restoreVolume = null;
        volume.Set(snapshot.Level, snapshot.Muted);
    }

    private static HashSet<string> CurrentProcesses()
    {
        var names = new List<string>();
        foreach (var process in Process.GetProcesses())
        {
            using (process)
            {
                try { names.Add(process.ProcessName); } catch { }
            }
        }
        return SceneMatcher.ToSet(names);
    }
}