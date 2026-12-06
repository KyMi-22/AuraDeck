using System.Diagnostics;

namespace AuraDeck.Agent;

/// <summary>
/// Watches for phones plugged in over USB and brings the receiver up: it opens the
/// reverse tunnel to this agent and starts the AuraDeck Android app. Emulators are
/// ignored, and a device is only launched once per connection.
/// </summary>
public sealed class UsbLaunchService : IDisposable
{
    private const string Package = "com.auradeck.panel";
    private const string Activity = "com.auradeck.panel/.MainActivity";
    private static readonly TimeSpan PollInterval = TimeSpan.FromSeconds(3);

    private readonly ILogger<UsbLaunchService> _log;
    private readonly ConfigStore _config;
    private readonly int _agentPort;
    private readonly int _reversePort;
    private readonly HashSet<string> _launched = new(StringComparer.OrdinalIgnoreCase);
    private readonly CancellationTokenSource _stopping = new();
    private Task? _loop;
    private string? _adb;
    private bool _adbMissingLogged;

    public UsbLaunchService(ILogger<UsbLaunchService> log, ConfigStore config, int agentPort, int reversePort)
    {
        _log = log;
        _config = config;
        _agentPort = agentPort;
        _reversePort = reversePort;
    }

    public void Start()
    {
        if (_config.Get().UsbAutoLaunch) _loop = Task.Run(() => LoopAsync(_stopping.Token));
    }

    private async Task LoopAsync(CancellationToken token)
    {
        while (!token.IsCancellationRequested)
        {
            try
            {
                var adb = ResolveAdb();
                if (adb is not null) await PollAsync(adb, token);
            }
            catch (OperationCanceledException)
            {
                return;
            }
            catch (Exception ex)
            {
                _log.LogDebug("usb launch: {Message}", ex.Message);
            }

            try { await Task.Delay(PollInterval, token); }
            catch (OperationCanceledException) { return; }
        }
    }

    private async Task PollAsync(string adb, CancellationToken token)
    {
        var devices = await RunAsync(adb, "devices", token);
        var connected = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var line in devices.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Skip(1))
        {
            var parts = line.Split('\t', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            if (parts.Length < 2 || parts[1] != "device" || parts[0].StartsWith("emulator-", StringComparison.OrdinalIgnoreCase)) continue;
            connected.Add(parts[0]);
            if (_launched.Contains(parts[0])) continue;

            await RunAsync(adb, $"-s {parts[0]} reverse tcp:{_agentPort} tcp:{_reversePort}", token);
            await RunAsync(adb, $"-s {parts[0]} shell am start -n {Activity}", token);
            _launched.Add(parts[0]);
            _log.LogInformation("usb launch: started {Package} on {Serial}", Package, parts[0]);
        }

        _launched.IntersectWith(connected);
    }

    private async Task<string> RunAsync(string adb, string arguments, CancellationToken token)
    {
        using var process = Process.Start(new ProcessStartInfo(adb, arguments)
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
        });
        if (process is null) return "";
        var output = await process.StandardOutput.ReadToEndAsync(token);
        await process.WaitForExitAsync(token);
        return output;
    }

    /// <summary>Config wins, then AURADECK_ADB, then PATH, then the usual SDK locations.</summary>
    private string? ResolveAdb()
    {
        if (_adb is not null) return _adb;

        var candidates = new List<string>();
        if (Environment.GetEnvironmentVariable("AURADECK_ADB") is { Length: > 0 } configured) candidates.Add(configured);
        if (_config.Get().AdbPath is { Length: > 0 } fromConfig) candidates.Add(fromConfig);
        candidates.Add("adb.exe");
        foreach (var root in new[] { Environment.GetEnvironmentVariable("ANDROID_SDK_ROOT"), Environment.GetEnvironmentVariable("ANDROID_HOME") })
        {
            if (!string.IsNullOrEmpty(root)) candidates.Add(Path.Combine(root, "platform-tools", "adb.exe"));
        }
        candidates.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Android", "Sdk", "platform-tools", "adb.exe"));

        _adb = candidates.FirstOrDefault(candidate =>
            candidate.Contains(Path.DirectorySeparatorChar) ? File.Exists(candidate) : OnPath(candidate));

        if (_adb is null && !_adbMissingLogged)
        {
            _adbMissingLogged = true;
            _log.LogInformation("usb launch: 未找到 adb，USB 自动启动已停用（在 config.json 设置 adbPath 或环境变量 AURADECK_ADB）");
        }
        return _adb;
    }

    private static bool OnPath(string name)
    {
        var path = Environment.GetEnvironmentVariable("PATH") ?? "";
        return path.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Any(directory => File.Exists(Path.Combine(directory, name)));
    }

    public void Dispose()
    {
        _stopping.Cancel();
        try { _loop?.Wait(TimeSpan.FromSeconds(2)); } catch (Exception) { /* shutting down */ }
        _stopping.Dispose();
    }
}
