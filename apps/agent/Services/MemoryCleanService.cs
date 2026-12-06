using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text.Json;

namespace AuraDeck.Agent;

/// <summary>
/// One-shot memory cleanup, mirroring PCL's toolbox "清理内存": enable
/// SeProfileSingleProcessPrivilege on the current token, then purge the standby list,
/// the low-priority standby list and the modified page list through
/// NtSetSystemInformation(SystemMemoryListInformation). When every purge command is
/// refused it falls back to trimming process working sets.
/// </summary>
public static class MemoryCleanService
{
    private const int SystemMemoryListInformation = 80;
    // MEMORY_LIST_COMMAND: 2 standby, 3 low-priority standby, 4 modified pages.
    private static readonly int[] PurgeCommands = [2, 3, 4];
    private const int PurgeTimeoutMs = 60_000;
    private const uint ProcessQueryInformation = 0x0400;
    private const uint ProcessSetQuota = 0x0100;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    // LUID is two 4-byte fields, so TOKEN_PRIVILEGES is 16 bytes: a `long` member would
    // align it to offset 8 and the API would read a bogus privilege id.
    [StructLayout(LayoutKind.Sequential)]
    private struct Luid
    {
        public uint LowPart;
        public int HighPart;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct PrivilegeToken
    {
        public int PrivilegeCount;
        public Luid Luid;
        public int Attributes;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MemoryStatusEx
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

    [DllImport("ntdll.dll", ExactSpelling = true)]
    private static extern int NtSetSystemInformation(int informationClass, IntPtr information, int length);

    [DllImport("advapi32.dll", EntryPoint = "LookupPrivilegeValueA", CharSet = CharSet.Ansi, SetLastError = true)]
    private static extern bool LookupPrivilegeValue(string? systemName, string name, out Luid luid);

    [DllImport("advapi32.dll", SetLastError = true)]
    private static extern bool AdjustTokenPrivileges(
        IntPtr token, bool disableAll, ref PrivilegeToken newState, int bufferLength, IntPtr previousState, out int returnLength);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GlobalMemoryStatusEx(ref MemoryStatusEx buffer);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr OpenProcess(uint access, bool inheritHandle, int processId);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CloseHandle(IntPtr handle);

    [DllImport("psapi.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool EmptyWorkingSet(IntPtr process);

    public sealed record CleanResult(bool Ok, long FreedMb, string? Error, string Strategy, string[] Details);

    /// <summary>Runs the cleanup in this process and reports freed megabytes; -1 on failure.</summary>
    public static int RunElevated(string? resultPath)
    {
        var result = Execute();
        if (resultPath is { Length: > 0 })
        {
            try { File.WriteAllText(resultPath, JsonSerializer.Serialize(result, Json)); }
            catch (Exception ex) { Console.Error.WriteLine($"memory clean: 无法写入结果文件：{ex.Message}"); }
        }
        if (!result.Ok) Console.Error.WriteLine($"memory clean: {result.Error}");
        return result.Ok ? (int)Math.Clamp(result.FreedMb, 0, 8192) : -1;
    }

    /// <summary>
    /// Purges in place when the agent is elevated; otherwise re-launches this executable
    /// elevated with <c>--clear-memory</c> and reads the detailed result it writes.
    /// </summary>
    public static CleanResult Clean() => IsElevated() ? Execute() : RunElevatedHelper();

    private static CleanResult RunElevatedHelper()
    {
        var entry = Environment.GetCommandLineArgs().FirstOrDefault() ?? "";
        var (fileName, prefix) = entry.EndsWith(".dll", StringComparison.OrdinalIgnoreCase)
            ? ("dotnet", $"\"{entry}\"")
            : (Environment.ProcessPath ?? entry, "");
        if (fileName.Length == 0) return Failed("找不到可执行文件");

        var resultPath = Path.Combine(Path.GetTempPath(), $"auradeck-clear-{Guid.NewGuid():N}.json");
        try
        {
            using var process = Process.Start(new ProcessStartInfo(fileName, $"{prefix} --clear-memory --result={resultPath}".Trim())
            {
                UseShellExecute = true,
                Verb = "runas",
                WindowStyle = ProcessWindowStyle.Hidden,
            });
            if (process is null) return Failed("无法启动提权进程");
            if (!process.WaitForExit(PurgeTimeoutMs))
            {
                try { process.Kill(); } catch { /* already gone */ }
                return Failed("内存清理超时");
            }
            if (File.Exists(resultPath))
            {
                var result = JsonSerializer.Deserialize<CleanResult>(File.ReadAllText(resultPath), Json);
                if (result is not null) return result;
            }
            return process.ExitCode >= 0
                ? new CleanResult(true, process.ExitCode, null, "purge", [])
                : Failed("提权进程未返回结果（可能被取消授权）");
        }
        catch (Win32Exception ex) when (ex.NativeErrorCode == 1223)
        {
            return Failed("已取消管理员授权");
        }
        catch (Exception ex)
        {
            return Failed(ex.Message);
        }
        finally
        {
            try { if (File.Exists(resultPath)) File.Delete(resultPath); } catch { /* temp file */ }
        }
    }

    private static CleanResult Execute()
    {
        var details = new List<string>();
        try
        {
            EnablePrivilege("SeProfileSingleProcessPrivilege");
        }
        catch (Exception ex)
        {
            return Failed(ex.Message);
        }

        long before;
        try { before = AvailablePhysicalMemoryKb(); }
        catch (Exception ex) { return Failed(ex.Message); }

        var purged = 0;
        foreach (var command in PurgeCommands)
        {
            var status = Purge(command);
            details.Add($"purge {command}: 0x{status:X8}");
            if (status == 0) purged++;
        }

        var strategy = "purge";
        if (purged == 0)
        {
            try { EnablePrivilege("SeDebugPrivilege", throwOnFailure: false); }
            catch (Exception ex) { details.Add($"debug privilege: {ex.Message}"); }
            var trimmed = TrimWorkingSets();
            details.Add($"working set trimmed: {trimmed}");
            strategy = "working-set";
            if (trimmed == 0)
                return new CleanResult(false, 0, $"系统拒绝了全部清理命令（{string.Join("，", details)}）", strategy, details.ToArray());
        }

        long freedKb;
        try { freedKb = AvailablePhysicalMemoryKb() - before; }
        catch (Exception ex) { return Failed(ex.Message); }
        return new CleanResult(true, Math.Max(0, freedKb / 1024), null, strategy, details.ToArray());
    }

    private static CleanResult Failed(string error) => new(false, 0, error, "none", []);

    private static bool IsElevated()
    {
        using var identity = WindowsIdentity.GetCurrent();
        return new WindowsPrincipal(identity).IsInRole(WindowsBuiltInRole.Administrator);
    }

    private static void EnablePrivilege(string name, bool throwOnFailure = true)
    {
        using var identity = WindowsIdentity.GetCurrent(TokenAccessLevels.Query | TokenAccessLevels.AdjustPrivileges);
        if (!LookupPrivilegeValue(null, name, out var luid))
            throw new InvalidOperationException($"LookupPrivilegeValue({name}) 失败（{Marshal.GetLastWin32Error()}）");

        var state = new PrivilegeToken { PrivilegeCount = 1, Luid = luid, Attributes = 2 };
        if (!AdjustTokenPrivileges(identity.Token, false, ref state, Marshal.SizeOf(state), IntPtr.Zero, out _))
            throw new InvalidOperationException($"AdjustTokenPrivileges({name}) 失败（{Marshal.GetLastWin32Error()}）");
        var error = Marshal.GetLastWin32Error();
        if (error != 0 && throwOnFailure)
            throw new InvalidOperationException($"未获得 {name}（错误 {error}，LUID {luid.LowPart}:{luid.HighPart}），需要管理员权限");
    }

    private static int Purge(int command)
    {
        var handle = GCHandle.Alloc(command, GCHandleType.Pinned);
        try
        {
            return NtSetSystemInformation(SystemMemoryListInformation, handle.AddrOfPinnedObject(), sizeof(int));
        }
        finally
        {
            handle.Free();
        }
    }

    private static int TrimWorkingSets()
    {
        var trimmed = 0;
        foreach (var process in Process.GetProcesses())
        {
            using (process)
            {
                var handle = OpenProcess(ProcessQueryInformation | ProcessSetQuota, false, process.Id);
                if (handle == IntPtr.Zero) continue;
                if (EmptyWorkingSet(handle)) trimmed++;
                CloseHandle(handle);
            }
        }
        return trimmed;
    }

    private static long AvailablePhysicalMemoryKb()
    {
        var status = new MemoryStatusEx { dwLength = (uint)Marshal.SizeOf<MemoryStatusEx>() };
        if (!GlobalMemoryStatusEx(ref status)) throw new InvalidOperationException($"读取内存状态失败（{Marshal.GetLastWin32Error()}）");
        return (long)(status.ullAvailPhys / 1024);
    }
}
