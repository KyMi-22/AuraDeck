using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using AuraDeck.Core;

namespace AuraDeck.Agent;

/// <summary>
/// Polls the foreground window every second and reports whether it owns its monitor
/// (borderless/fullscreen games and players). Kept on its own loop so the telemetry
/// sampler and the scene engine never touch user32 directly.
/// </summary>
public sealed class ForegroundService(ILogger<ForegroundService> log) : BackgroundService
{
    private const uint MonitorDefaultToNearest = 2;
    private const int MaxTitleChars = 160;

    private static readonly HashSet<string> ShellClasses = new(StringComparer.OrdinalIgnoreCase)
    {
        "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd",
    };

    private volatile ForegroundSnapshot _snapshot = ForegroundSnapshot.None;

    public ForegroundSnapshot Snapshot => _snapshot;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                _snapshot = Read();
            }
            catch (Exception ex)
            {
                log.LogDebug("foreground: {Msg}", ex.Message);
                _snapshot = ForegroundSnapshot.None;
            }
            try { await Task.Delay(1000, stoppingToken); } catch (OperationCanceledException) { break; }
        }
    }

    private static ForegroundSnapshot Read()
    {
        var hwnd = GetForegroundWindow();
        if (hwnd == IntPtr.Zero) return ForegroundSnapshot.None;

        var title = ReadTitle(hwnd);
        var process = ReadProcess(hwnd);
        if (!IsWindowVisible(hwnd) || IsIconic(hwnd)) return new ForegroundSnapshot(process, title, false);
        if (IsShellWindow(hwnd)) return new ForegroundSnapshot(process, title, false);
        return new ForegroundSnapshot(process, title, CoversMonitor(hwnd));
    }

    private static string ReadTitle(IntPtr hwnd)
    {
        var buffer = new StringBuilder(MaxTitleChars + 1);
        var length = GetWindowText(hwnd, buffer, buffer.Capacity);
        return length > 0 ? buffer.ToString(0, length) : "";
    }

    private static string ReadProcess(IntPtr hwnd)
    {
        try
        {
            GetWindowThreadProcessId(hwnd, out var pid);
            if (pid == 0) return "";
            using var process = Process.GetProcessById((int)pid);
            return AuraConfig.NormalizeProcess(process.ProcessName);
        }
        catch
        {
            return "";
        }
    }

    /// <summary>Desktop/taskbar windows are foreground on the shell but never a "fullscreen app".</summary>
    private static bool IsShellWindow(IntPtr hwnd)
    {
        var buffer = new StringBuilder(64);
        return GetClassName(hwnd, buffer, buffer.Capacity) > 0 && ShellClasses.Contains(buffer.ToString());
    }

    private static bool CoversMonitor(IntPtr hwnd)
    {
        if (!GetWindowRect(hwnd, out var window)) return false;
        var monitor = MonitorFromWindow(hwnd, MonitorDefaultToNearest);
        if (monitor == IntPtr.Zero) return false;
        var info = new MonitorInfo { cbSize = (uint)Marshal.SizeOf<MonitorInfo>() };
        if (!GetMonitorInfo(monitor, ref info)) return false;

        var screen = info.rcMonitor;
        return Math.Abs(window.Left - screen.Left) <= 2
            && Math.Abs(window.Top - screen.Top) <= 2
            && Math.Abs(window.Right - screen.Right) <= 2
            && Math.Abs(window.Bottom - screen.Bottom) <= 2;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct WindowRect
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MonitorInfo
    {
        public uint cbSize;
        public WindowRect rcMonitor;
        public WindowRect rcWork;
        public uint dwFlags;
    }

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint processId);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetWindowRect(IntPtr hwnd, out WindowRect rect);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsWindowVisible(IntPtr hwnd);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsIconic(IntPtr hwnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int maxCount);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr hwnd, StringBuilder name, int maxCount);

    [DllImport("user32.dll")]
    private static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
}