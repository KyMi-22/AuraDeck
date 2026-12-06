using System.Text.Json;
using AuraDeck.Core;

namespace AuraDeck.Agent;

public sealed class StateCache
{
    public string Json { get; set; } = "{}";
    public long UpdatedAt { get; set; }
}

public sealed class TelemetryLoop(
    SystemMonitor system,
    ProcessMonitor processes,
    MediaService media,
    VolumeService volume,
    ForegroundService foreground,
    SceneEngine scenes,
    ConfigStore config,
    GpuService gpu,
    EventHub hub,
    StateCache cache,
    ILogger<TelemetryLoop> log) : BackgroundService
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private IReadOnlyList<ProcGroup> _proc = [];
    private int _procTotal;
    private long _lastProcAt;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                system.Sample();

                if (Environment.TickCount64 - _lastProcAt > 1500)
                {
                    _lastProcAt = Environment.TickCount64;
                    _proc = processes.Top(8, "cpu");
                    _procTotal = processes.TotalGroups;
                }

                var reading = system.Read();
                var state = new
                {
                    ts = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                    host = Environment.MachineName,
                    os = system.OsName,
                    uptimeSec = reading.UptimeSec,
                    cpu = reading.Cpu,
                    cpuName = system.CpuName,
                    cpuVendor = system.CpuVendor,
                    netLabel = system.NetLabel,
                    gpu = gpu.Current,
                    ramUsedGb = reading.RamUsedGb,
                    ramTotalGb = reading.RamTotalGb,
                    netDownBps = reading.NetDownBps,
                    netUpBps = reading.NetUpBps,
                    disks = reading.Disks,
                    media = media.Snapshot,
                    volume = volume.Read(),
                    foreground = foreground.Snapshot,
                    processes = _proc,
                    totalProcesses = _procTotal,
                    activeScene = scenes.ActiveId,
                    allowProcessKill = config.Get().AllowProcessKill,
                    version = Program.Version,
                };

                var json = JsonSerializer.Serialize(state, Json);
                cache.Json = json;
                cache.UpdatedAt = state.ts;
                hub.Publish("state", json);
            }
            catch (Exception ex)
            {
                log.LogDebug("telemetry: {Msg}", ex.Message);
            }

            try { await Task.Delay(1000, stoppingToken); } catch (OperationCanceledException) { break; }
        }
    }
}