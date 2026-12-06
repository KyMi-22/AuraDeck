using System.Diagnostics;
using AuraDeck.Core;

namespace AuraDeck.Agent;

/// <summary>
/// Polls nvidia-smi every ~3 seconds and caches a <see cref="GpuSnapshot"/> so the state
/// loop never blocks on a process spawn. When nvidia-smi is unavailable the GPU name is
/// resolved once through a CIM query and util/memory stay null.
/// </summary>
public sealed class GpuService(ILogger<GpuService> log) : BackgroundService
{
    private const string SmiArgs = "--query-gpu=name,utilization.gpu,memory.used,memory.total --format=csv,noheader,nounits";

    private volatile GpuSnapshot _current = GpuSnapshot.Empty;
    private bool _fallbackTried;

    public GpuSnapshot Current => _current;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                var gpu = await QueryNvidiaSmiAsync(stoppingToken);
                if (gpu is not null)
                {
                    _current = gpu;
                }
                else if (!_fallbackTried)
                {
                    _fallbackTried = true;
                    var name = await QueryCimNameAsync(stoppingToken);
                    if (name.Length > 0) _current = new GpuSnapshot(name, null, null, null);
                    log.LogDebug("gpu: nvidia-smi unavailable, CIM name '{Name}'", name);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception ex) { log.LogDebug("gpu: {Msg}", ex.Message); }

            try { await Task.Delay(3000, stoppingToken); } catch (OperationCanceledException) { break; }
        }
    }

    private static async Task<GpuSnapshot?> QueryNvidiaSmiAsync(CancellationToken ct)
    {
        var output = await RunCaptureAsync("nvidia-smi.exe", SmiArgs, timeoutMs: 1800, ct);
        if (string.IsNullOrWhiteSpace(output))
            output = await RunCaptureAsync(Path.Combine(Environment.SystemDirectory, "nvidia-smi.exe"), SmiArgs, timeoutMs: 1800, ct);
        return GpuSnapshot.ParseSmiLine(output);
    }

    private static async Task<string> QueryCimNameAsync(CancellationToken ct)
    {
        var output = await RunCaptureAsync("powershell.exe",
            "-NoProfile -NonInteractive -Command \"(Get-CimInstance Win32_VideoController).Name\"",
            timeoutMs: 8000, ct);
        var names = (output ?? "")
            .Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Where(line => line.Length > 0)
            .ToList();
        // Prefer the discrete NVIDIA adapter when the machine also has an iGPU.
        return names.FirstOrDefault(n => n.Contains("nvidia", StringComparison.OrdinalIgnoreCase))
            ?? names.FirstOrDefault()
            ?? "";
    }

    private static async Task<string?> RunCaptureAsync(string fileName, string arguments, int timeoutMs, CancellationToken ct)
    {
        Process? process = null;
        try
        {
            process = Process.Start(new ProcessStartInfo(fileName, arguments)
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
            });
            if (process is null) return null;
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(timeoutMs);
            try
            {
                return await process.StandardOutput.ReadToEndAsync(cts.Token);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                throw;
            }
            catch (OperationCanceledException)
            {
                try { process.Kill(entireProcessTree: true); } catch { /* already gone */ }
                return null;
            }
        }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            return null;
        }
        finally
        {
            process?.Dispose();
        }
    }
}