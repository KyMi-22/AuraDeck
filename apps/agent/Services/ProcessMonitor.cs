using System.Diagnostics;
using AuraDeck.Core;

namespace AuraDeck.Agent;

public sealed class ProcessMonitor
{
    private static readonly HashSet<string> Protected = new(StringComparer.OrdinalIgnoreCase)
    {
        "system", "idle", "registry", "memory compression", "csrss", "wininit", "services",
        "lsass", "smss", "winlogon", "fontdrvhost", "dwm", "svchost", "audiodg",
    };

    private readonly object _gate = new();
    private readonly Dictionary<int, TimeSpan> _lastCpu = [];
    private readonly int _selfPid = Environment.ProcessId;
    private readonly int _cores = Environment.ProcessorCount;
    private long _lastTs;
    private long _lastSampleAt;
    private List<ProcGroup> _groups = [];

    public void Sample(bool force = false)
    {
        lock (_gate)
        {
            var now = Stopwatch.GetTimestamp();
            if (!force && _lastSampleAt != 0 && (now - _lastSampleAt) * 1000 / Stopwatch.Frequency < 900) return;
            var elapsed = _lastTs == 0 ? 0 : (now - _lastTs) / (double)Stopwatch.Frequency;
            _lastTs = now;
            _lastSampleAt = now;

            var cpuNow = new Dictionary<int, TimeSpan>();
            var acc = new Dictionary<string, (int Count, double Cpu, long Mem, bool Locked)>(StringComparer.OrdinalIgnoreCase);

            foreach (var p in Process.GetProcesses())
            {
                using (p)
                {
                    try
                    {
                        var name = p.ProcessName;
                        if (string.IsNullOrWhiteSpace(name)) continue;

                        double cpu = 0;
                        try
                        {
                            var t = p.TotalProcessorTime;
                            cpuNow[p.Id] = t;
                            if (elapsed > 0 && _lastCpu.TryGetValue(p.Id, out var prev))
                                cpu = Math.Max(0, (t - prev).TotalSeconds / elapsed / _cores * 100);
                        }
                        catch { /* protected processes do not expose CPU time */ }

                        long mem = 0;
                        try { mem = p.WorkingSet64; } catch { }

                        var locked = Protected.Contains(name) || p.Id == _selfPid;
                        acc.TryGetValue(name, out var a);
                        acc[name] = (a.Count + 1, a.Cpu + cpu, a.Mem + mem, a.Locked || locked);
                    }
                    catch { /* the process exited */ }
                }
            }

            _lastCpu.Clear();
            foreach (var (pid, time) in cpuNow) _lastCpu[pid] = time;

            _groups = acc
                .Select(kv => new ProcGroup(
                    kv.Key,
                    kv.Key,
                    kv.Value.Count,
                    Math.Round(kv.Value.Cpu, 1),
                    Math.Round(kv.Value.Mem / 1048576.0, 1),
                    kv.Value.Locked))
                .OrderByDescending(g => g.Cpu)
                .ThenByDescending(g => g.MemMb)
                .ToList();
        }
    }

    public IReadOnlyList<ProcGroup> Top(int top, string sort)
    {
        Sample();
        lock (_gate)
        {
            var ordered = sort.Equals("ram", StringComparison.OrdinalIgnoreCase)
                ? _groups.OrderByDescending(g => g.MemMb).ThenByDescending(g => g.Cpu)
                : _groups.OrderByDescending(g => g.Cpu).ThenByDescending(g => g.MemMb);
            return ordered.Take(Math.Clamp(top, 1, 100)).ToList();
        }
    }

    public int TotalGroups { get { lock (_gate) return _groups.Count; } }

    public (int Killed, string? Error) Kill(string name)
    {
        var wanted = name.Trim();
        if (wanted.Length == 0) return (0, "name is required");
        if (wanted.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) wanted = wanted[..^4];
        if (Protected.Contains(wanted) || string.Equals(wanted, Process.GetCurrentProcess().ProcessName, StringComparison.OrdinalIgnoreCase))
            return (0, "this process is protected");

        var killed = 0;
        string? error = null;
        foreach (var p in Process.GetProcessesByName(wanted))
        {
            using (p)
            {
                try
                {
                    p.Kill(entireProcessTree: true);
                    p.WaitForExit(1500);
                    killed++;
                }
                catch (Exception ex) { error ??= ex.Message; }
            }
        }
        return killed > 0 ? (killed, null) : (0, error ?? "no such process");
    }
}