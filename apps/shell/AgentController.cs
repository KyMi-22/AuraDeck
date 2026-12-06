using System.Diagnostics;
using System.Net.Http;

namespace AuraDeck.Shell;

/// <summary>
/// Talks to the local AuraDeck agent: health probe plus best-effort process startup.
/// Only ever contacts 127.0.0.1.
/// </summary>
internal sealed class AgentController : IDisposable
{
    public const string BaseUrl = "http://127.0.0.1:17860";

    private const string AgentExecutableName = "AuraDeck.Agent.exe";

    private readonly HttpClient _http = new()
    {
        Timeout = TimeSpan.FromSeconds(2),
    };

    private Process? _agentProcess;
    private bool _disposed;

    /// <summary>Human readable result of the last connection/startup attempt.</summary>
    public string LastStatus { get; private set; } = "尚未尝试连接";

    public bool IsAgentProcessRunning => _agentProcess is { HasExited: false };

    public async Task<bool> IsHealthyAsync(CancellationToken cancellationToken = default)
    {
        if (_disposed)
        {
            return false;
        }

        try
        {
            using var response = await _http
                .GetAsync(BaseUrl + "/api/health", HttpCompletionOption.ResponseHeadersRead, cancellationToken)
                .ConfigureAwait(false);
            return response.IsSuccessStatusCode;
        }
        catch (HttpRequestException)
        {
            return false;
        }
        catch (OperationCanceledException)
        {
            // Covers both the HttpClient timeout and caller cancellation.
            return false;
        }
    }

    /// <summary>
    /// AURADECK_AGENT takes precedence when it points at an existing file,
    /// otherwise the agent shipped next to AuraDeck.Shell.exe is used.
    /// </summary>
    public string? ResolveAgentPath()
    {
        var configured = Environment.GetEnvironmentVariable("AURADECK_AGENT");
        if (!string.IsNullOrWhiteSpace(configured))
        {
            var candidate = Environment.ExpandEnvironmentVariables(configured.Trim().Trim('"'));
            if (File.Exists(candidate))
            {
                return Path.GetFullPath(candidate);
            }
        }

        var bundled = Path.Combine(AppContext.BaseDirectory, AgentExecutableName);
        return File.Exists(bundled) ? bundled : null;
    }

    /// <summary>
    /// Starts the agent hidden if it is not already running. Never starts a second copy
    /// of a process this shell already spawned.
    /// </summary>
    public bool TryStartAgent(out string detail)
    {
        if (_disposed)
        {
            detail = "Shell 正在退出";
            return false;
        }

        if (IsAgentProcessRunning)
        {
            detail = "Agent 进程已在运行，等待其响应";
            LastStatus = detail;
            return true;
        }

        var path = ResolveAgentPath();
        if (path is null)
        {
            detail = $"未找到 {AgentExecutableName}（应位于 Shell 同级目录，或通过 AURADECK_AGENT 指定）";
            LastStatus = detail;
            return false;
        }

        try
        {
            _agentProcess?.Dispose();
            _agentProcess = Process.Start(new ProcessStartInfo
            {
                FileName = path,
                WorkingDirectory = Path.GetDirectoryName(path) ?? AppContext.BaseDirectory,
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden,
            });

            detail = _agentProcess is null ? $"无法启动 {path}" : $"已启动 {path}";
            LastStatus = detail;
            return _agentProcess is not null;
        }
        catch (Exception ex)
        {
            detail = "启动 Agent 失败：" + ex.Message;
            LastStatus = detail;
            return false;
        }
    }

    /// <summary>
    /// Ensures /api/health responds, launching the agent if needed and retrying
    /// for up to <paramref name="timeout"/>.
    /// </summary>
    public async Task<bool> EnsureRunningAsync(TimeSpan timeout, CancellationToken cancellationToken = default)
    {
        if (await IsHealthyAsync(cancellationToken).ConfigureAwait(false))
        {
            LastStatus = "Agent 已在运行";
            return true;
        }

        if (!TryStartAgent(out var startDetail))
        {
            LastStatus = startDetail;
            return false;
        }

        var stopwatch = Stopwatch.StartNew();
        while (stopwatch.Elapsed < timeout)
        {
            try
            {
                await Task.Delay(250, cancellationToken).ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                break;
            }

            if (await IsHealthyAsync(cancellationToken).ConfigureAwait(false))
            {
                LastStatus = "Agent 已启动并响应";
                return true;
            }
        }

        LastStatus = $"{startDetail}，但 {timeout.TotalSeconds:0} 秒内未响应 /api/health";
        return false;
    }

    /// <summary>
    /// Stops the agent this shell started: quitting from the tray must leave nothing running.
    /// An agent that was already up before the shell started is left alone.
    /// </summary>
    public void StopAgent()
    {
        var process = _agentProcess;
        _agentProcess = null;
        if (process is null)
        {
            return;
        }

        try
        {
            if (!process.HasExited)
            {
                process.Kill(entireProcessTree: true);
                process.WaitForExit(3000);
            }
        }
        catch (Exception)
        {
            // The agent may already be gone; nothing else to do while shutting down.
        }
        finally
        {
            process.Dispose();
        }
    }

    public void Dispose()
    {
        if (_disposed)
        {
            return;
        }

        _disposed = true;
        _http.Dispose();
        StopAgent();
    }
}