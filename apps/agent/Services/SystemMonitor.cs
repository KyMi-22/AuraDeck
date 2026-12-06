using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using AuraDeck.Core;
using Microsoft.Win32;

namespace AuraDeck.Agent;

public sealed record SystemReading(
    double Cpu,
    double RamUsedGb,
    double RamTotalGb,
    double NetDownBps,
    double NetUpBps,
    long UptimeSec,
    IReadOnlyList<DiskInfo> Disks);

public sealed class SystemMonitor
{
    private readonly object _gate = new();
    private long _prevIdle, _prevKernel, _prevUser;
    private long _prevRx, _prevTx;
    private long _prevNetAt;
    private double _cpu, _down, _up;
    private IReadOnlyList<DiskInfo> _disks = [];
    private long _lastDiskAt;
    private int _ticks;

    public string CpuName { get; }
    public string CpuVendor { get; }
    public string OsName { get; }
    public string NetLabel { get; private set; }

    public SystemMonitor()
    {
        CpuName = ReadCpuName();
        CpuVendor = HardwareLabels.CpuVendor(CpuName);
        OsName = Environment.OSVersion.Version.Build >= 22000 ? "Windows 11" : "Windows 10";
        NetLabel = ReadNetLabel();
        GetSystemTimes(out _prevIdle, out _prevKernel, out _prevUser);
        (_prevRx, _prevTx) = ReadNetBytes();
        _prevNetAt = Environment.TickCount64;
        RefreshDisks();
    }

    public void Sample()
    {
        lock (_gate)
        {
            if (GetSystemTimes(out var idle, out var kernel, out var user))
            {
                var idleDelta = idle - _prevIdle;
                var totalDelta = (kernel - _prevKernel) + (user - _prevUser);
                if (totalDelta > 0)
                    _cpu = Math.Clamp((1 - (double)idleDelta / totalDelta) * 100, 0, 100);
                _prevIdle = idle; _prevKernel = kernel; _prevUser = user;
            }

            var now = Environment.TickCount64;
            var (rx, tx) = ReadNetBytes();
            var seconds = Math.Max(0.001, (now - _prevNetAt) / 1000.0);
            var down = Math.Max(0, rx - _prevRx) / seconds;
            var up = Math.Max(0, tx - _prevTx) / seconds;
            _down = _down * 0.55 + down * 0.45;
            _up = _up * 0.55 + up * 0.45;
            _prevRx = rx;
            _prevTx = tx;
            _prevNetAt = now;

            if (++_ticks % 10 == 0)
            {
                RefreshDisks();
                NetLabel = ReadNetLabel(); // the active adapter can change (Wi-Fi ⇄ Ethernet)
            }
        }
    }

    public SystemReading Read()
    {
        lock (_gate)
        {
            var mem = new MEMORYSTATUSEX { dwLength = (uint)Marshal.SizeOf<MEMORYSTATUSEX>() };
            GlobalMemoryStatusEx(ref mem);
            const double gb = 1024d * 1024 * 1024;
            var total = mem.ullTotalPhys / gb;
            var used = (mem.ullTotalPhys - mem.ullAvailPhys) / gb;
            return new SystemReading(
                Math.Round(_cpu, 1),
                Math.Round(used, 2),
                Math.Round(total, 2),
                Math.Round(_down),
                Math.Round(_up),
                Environment.TickCount64 / 1000,
                _disks);
        }
    }

    private void RefreshDisks()
    {
        var list = new List<DiskInfo>();
        try
        {
            foreach (var d in DriveInfo.GetDrives())
            {
                try
                {
                    if (d.DriveType != DriveType.Fixed || !d.IsReady) continue;
                    var total = d.TotalSize / (1024d * 1024 * 1024);
                    var used = (d.TotalSize - d.AvailableFreeSpace) / (1024d * 1024 * 1024);
                    if (total < 1) continue;
                    list.Add(new DiskInfo(d.Name.TrimEnd('\\'), Math.Round(total, 1), Math.Round(used, 1)));
                }
                catch { /* a drive can disappear mid-read */ }
            }
        }
        catch { /* no drives is still a valid reading */ }
        _disks = list;
        _lastDiskAt = Environment.TickCount64;
    }

    private static (long Rx, long Tx) ReadNetBytes()
    {
        long rx = 0, tx = 0;
        try
        {
            foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (ni.OperationalStatus != OperationalStatus.Up) continue;
                if (ni.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel) continue;
                try
                {
                    var stats = ni.GetIPStatistics();
                    rx += stats.BytesReceived;
                    tx += stats.BytesSent;
                }
                catch { }
            }
        }
        catch { }
        return (rx, tx);
    }

    private static string ReadCpuName()
    {
        try
        {
            using var key = Registry.LocalMachine.OpenSubKey(@"HARDWARE\DESCRIPTION\System\CentralProcessor\0");
            return (key?.GetValue("ProcessorNameString") as string)?.Trim() ?? "CPU";
        }
        catch { return "CPU"; }
    }

    // Virtual adapters never describe the physical link the user cares about.
    private static readonly string[] VirtualAdapterMarkers =
    [
        "virtual", "vmware", "hyper-v", "vethernet", "radmin", "vpn", "tap-", "tap ",
        "tun", "wintun", "wireguard", "openvpn", "loopback", "bluetooth", "pseudo",
        "docker", "zerotier", "tailscale", "npcap", "wan miniport", "teredo", "isatap",
    ];

    /// <summary>Label of the active physical adapter ("Wi-Fi 6", "Ethernet", ...).</summary>
    private static string ReadNetLabel()
    {
        try
        {
            NetworkInterface? best = null;
            var bestRank = -1;
            foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (ni.OperationalStatus != OperationalStatus.Up) continue;
                if (ni.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel) continue;
                var text = (ni.Description + " " + ni.Name).ToLowerInvariant();
                if (VirtualAdapterMarkers.Any(m => text.Contains(m, StringComparison.Ordinal))) continue;

                IPInterfaceProperties props;
                try { props = ni.GetIPProperties(); } catch { continue; }
                var hasV4 = props.UnicastAddresses.Any(a =>
                    a.Address.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(a.Address));
                if (!hasV4) continue;
                var hasGateway = props.GatewayAddresses.Any(g => g.Address is not null && !g.Address.Equals(IPAddress.Any));

                var rank = AdapterRank(ni.NetworkInterfaceType) + (hasGateway ? 10 : 0);
                if (rank > bestRank) { best = ni; bestRank = rank; }
            }
            return best is null ? "Ethernet" : HardwareLabels.NetLabel(best.Description);
        }
        catch { return "Ethernet"; }
    }

    private static int AdapterRank(NetworkInterfaceType type) => type switch
    {
        NetworkInterfaceType.Ethernet or NetworkInterfaceType.GigabitEthernet or NetworkInterfaceType.FastEthernetT => 2,
        NetworkInterfaceType.Wireless80211 => 1,
        _ => 0,
    };

    [StructLayout(LayoutKind.Sequential)]
    private struct MEMORYSTATUSEX
    {
        public uint dwLength;
        public uint dwMemoryLoad;
        public ulong ullTotalPhys;
        public ulong ullAvailPhys;
        public ulong ullTotalPageFile;
        public ulong ullAvailPageFile;
        public ulong ullTotalVirtual;
        public ulong ullAvailVirtual;
        public ulong ullAvailExtendedVirtual;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX buffer);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetSystemTimes(out long idleTime, out long kernelTime, out long userTime);
}