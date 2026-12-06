using System.Diagnostics;
using System.Text.Json;

namespace AuraDeck.Agent;

/// <summary>
/// Best-effort integrated-display brightness through WMI. External monitors usually expose no
/// WmiMonitorBrightnessMethods instance; the failure is reported to the panel instead of breaking
/// the scene. Runs powershell out of process so WMI latency never blocks the sampler.
/// </summary>
public sealed class BrightnessService(EventHub hub, ILogger<BrightnessService> log)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly SemaphoreSlim _gate = new(1, 1);

    public async Task SetAsync(int level)
    {
        var value = Math.Clamp(level, 0, 100);
        await _gate.WaitAsync();
        try
        {
            var script = "$ErrorActionPreference='Stop'; " +
                         $"$m = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods; " +
                         $"if (-not $m) {{ exit 3 }}; $m | ForEach-Object {{ $_.WmiSetBrightness(1, {value}) }}";
            var info = new ProcessStartInfo
            {
                FileName = "powershell.exe",
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardError = true,
                RedirectStandardOutput = true,
            };
            info.ArgumentList.Add("-NoProfile");
            info.ArgumentList.Add("-NonInteractive");
            info.ArgumentList.Add("-Command");
            info.ArgumentList.Add(script);
            using var process = Process.Start(info);
            if (process is null)
            {
                Notify("亮度调节失败：无法启动 PowerShell");
                return;
            }
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(6));
            try
            {
                await process.WaitForExitAsync(timeout.Token).ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                try { process.Kill(entireProcessTree: true); } catch { }
                Notify("亮度调节超时");
                return;
            }
            if (process.ExitCode != 0)
            {
                var error = process.ExitCode == 3 ? "当前显示器不支持亮度控制" : "亮度调节失败";
                Notify(error);
            }
        }
        catch (Exception ex)
        {
            log.LogDebug("brightness: {Msg}", ex.Message);
            Notify("亮度调节失败：" + ex.Message);
        }
        finally
        {
            _gate.Release();
        }
    }

    private void Notify(string text) =>
        hub.Publish("notice", JsonSerializer.Serialize(new { level = "warn", text }, Json));
}