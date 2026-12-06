using System.Diagnostics;
using System.Net.Http.Headers;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Data.Sqlite;

namespace AuraDeck.Agent;

public sealed record QoderCredits(long Total, long Used, long Remaining, string Unit);
public sealed record QoderHeatmapItem(string Date, double Value);
public sealed record QoderWorkspace(string Id, string Name, List<string> Paths, bool Active, long UpdatedAt);

public sealed record QoderAccount(string? Name, string? Plan);
public sealed record QoderCreditSet(QoderCredits? Plan, QoderCredits? Packages);
public sealed record QoderToday(long? Tokens, double Credits, int Turns);
public sealed record QoderHeatmap(string Unit, List<double> Levels, double Total, List<QoderHeatmapItem> Items);

public sealed record QoderSnapshot(
    long UpdatedAt,
    bool Online,
    bool ProcessRunning,
    bool ApiReachable,
    bool Active,
    int ActiveTurns,
    QoderAccount Account,
    QoderCreditSet Credits,
    QoderToday Today,
    QoderHeatmap Heatmap,
    List<QoderWorkspace> Workspaces,
    string? Error);

/// <summary>
/// Read-only Qoder account/usage monitor. The short-lived Qoder credential is
/// decrypted in memory from Electron's Windows-protected store and never returned.
/// </summary>
public sealed class QoderMonitorService
{
    private const string OpenApiBase = "https://openapi.qoder.com.cn";
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(15) };
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly SemaphoreSlim _mutex = new(1, 1);
    private readonly ILogger<QoderMonitorService> _log;
    private readonly string _dataDir;
    private QoderSnapshot? _cached;
    private DateTimeOffset _cachedAt;

    public QoderMonitorService(ILogger<QoderMonitorService> log)
    {
        _log = log;
        _dataDir = Environment.GetEnvironmentVariable("AURADECK_QODER_DATA_DIR") is { Length: > 0 } configured
            ? configured
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "com.qodercn.app.stable");
    }

    public async Task<QoderSnapshot> GetAsync(CancellationToken cancellationToken)
    {
        await _mutex.WaitAsync(cancellationToken);
        try
        {
            if (_cached is not null && DateTimeOffset.UtcNow - _cachedAt < TimeSpan.FromSeconds(30)) return _cached;
            var snapshot = await BuildAsync(cancellationToken);
            // A failed API call keeps the last good account/credits/heatmap instead of blanking them.
            if (snapshot.Error is not null && _cached is { Error: null } previous)
                snapshot = snapshot with { Account = previous.Account, Credits = previous.Credits, Heatmap = previous.Heatmap };
            _cached = snapshot;
            _cachedAt = DateTimeOffset.UtcNow;
            return _cached;
        }
        finally
        {
            _mutex.Release();
        }
    }

    private async Task<QoderSnapshot> BuildAsync(CancellationToken cancellationToken)
    {
        var processRunning = Process.GetProcessesByName("Qoder CN").Any(process => { process.Dispose(); return true; });
        var local = ReadLocal();
        try
        {
            var auth = ReadAuth();
            if (auth is null)
                return Empty(processRunning, local, "未找到 Qoder 登录信息");

            using var userInfo = await GetJsonAsync("/api/v1/userinfo", auth.Token, null, cancellationToken);
            using var plan = await GetJsonAsync("/api/v2/user/plan", auth.Token, null, cancellationToken);
            using var usage = await GetJsonAsync("/sash/api/v2/me/usage", auth.Token, null, cancellationToken);
            var organizationId = userInfo?.RootElement.TryGetProperty("organization_id", out var org) == true
                ? org.GetString() ?? ""
                : "";
            using var heatmap = await GetJsonAsync("/sash/api/v1/ai-conversations/credits-heatmap", auth.Token,
                new Dictionary<string, string> { ["organization_id"] = organizationId, ["days"] = "365" },
                cancellationToken);

            if (plan is null || usage is null)
                return Empty(processRunning, local, "Qoder 登录已过期或接口不可达");

            var qoderUsage = usage.RootElement.GetProperty("qoderUsage");
            var planCredits = ReadCredits(qoderUsage.GetProperty("userQuota"));
            var packageCredits = ReadPackageCredits(qoderUsage);
            var (unit, levels, total, items) = ReadHeatmap(heatmap?.RootElement, local.DailyCredits);
            var active = local.ActiveTurns > 0 || (local.LastActivityAt > 0 && DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - local.LastActivityAt < 300_000);
            var accountName = auth.Name;
            var planName = ReadString(plan.RootElement, "plan_tier_name", "planTierName", "plan_name", "planName");

            return new QoderSnapshot(
                DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                processRunning,
                processRunning,
                true,
                active,
                local.ActiveTurns,
                new QoderAccount(accountName, planName),
                new QoderCreditSet(planCredits, packageCredits),
                new QoderToday(local.TodayTokens, local.TodayCredits, local.TodayTurns),
                new QoderHeatmap(unit, levels, total, items),
                local.Workspaces,
                null);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            // The caller went away; never cache a half-built snapshot.
            throw;
        }
        catch (Exception ex)
        {
            _log.LogWarning("qoder monitor: {Message}", ex.Message);
            return Empty(processRunning, local, "Qoder 数据读取失败");
        }
    }

    private static QoderSnapshot Empty(bool processRunning, LocalData local, string error)
    {
        var (unit, levels, total, items) = ReadHeatmap(null, local.DailyCredits);
        return new QoderSnapshot(
            DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), false, processRunning, false,
            local.ActiveTurns > 0, local.ActiveTurns,
            new QoderAccount(null, null), new QoderCreditSet(null, null),
            new QoderToday(local.TodayTokens, local.TodayCredits, local.TodayTurns),
            new QoderHeatmap(unit, levels, total, items), local.Workspaces, error);
    }

    private static async Task<JsonDocument?> GetJsonAsync(
        string path, string token, Dictionary<string, string>? query, CancellationToken cancellationToken)
    {
        var uri = OpenApiBase + path;
        if (query is { Count: > 0 })
            uri += "?" + string.Join("&", query.Select(pair => $"{Uri.EscapeDataString(pair.Key)}={Uri.EscapeDataString(pair.Value)}"));
        using var request = new HttpRequestMessage(HttpMethod.Get, uri);
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        request.Headers.TryAddWithoutValidation("Cosy-ClientType", "10");
        request.Headers.UserAgent.ParseAdd("Qoder");
        using var response = await Http.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode) return null;
        return JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancellationToken));
    }

    private static QoderCredits ReadCredits(JsonElement value) => new(
        ReadLong(value, "total"), ReadLong(value, "used"), ReadLong(value, "remaining"),
        ReadString(value, "unit") ?? "credits");

    private static QoderCredits ReadPackageCredits(JsonElement usage)
    {
        long total = 0, used = 0, remaining = 0;
        string? unit = null;
        if (usage.TryGetProperty("addOnQuota", out var addOn))
        {
            total += ReadLong(addOn, "total");
            used += ReadLong(addOn, "used");
            remaining += ReadLong(addOn, "remaining");
            unit ??= ReadString(addOn, "unit");
        }
        if (usage.TryGetProperty("dedicatedResourcePackages", out var packages) && packages.ValueKind == JsonValueKind.Array)
        {
            foreach (var package in packages.EnumerateArray())
            {
                if (package.TryGetProperty("available", out var available) && available.ValueKind == JsonValueKind.False) continue;
                total += ReadLong(package, "total");
                used += ReadLong(package, "used");
                remaining += ReadLong(package, "remaining");
                unit ??= ReadString(package, "unit");
            }
        }
        return new QoderCredits(total, used, remaining, unit ?? "credits");
    }

    private static (string Unit, List<double> Levels, double Total, List<QoderHeatmapItem> Items) ReadHeatmap(
        JsonElement? value, IReadOnlyDictionary<string, double> localDaily)
    {
        var unit = value is { } heatmap ? ReadString(heatmap, "unit") ?? "credits" : "credits";
        // The API lags by a couple of days, so a local day with usage fills the gap.
        var merged = new SortedDictionary<string, double>(StringComparer.Ordinal);
        if (value is { } root && root.TryGetProperty("items", out var rawItems) && rawItems.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in rawItems.EnumerateArray())
            {
                var date = ReadString(item, "date");
                if (string.IsNullOrEmpty(date)) continue;
                merged[date] = Math.Max(ReadDouble(item, "value"), localDaily.GetValueOrDefault(date));
            }
        }
        foreach (var (date, credits) in localDaily)
            if (!merged.ContainsKey(date)) merged[date] = credits;

        var items = merged.Select(pair => new QoderHeatmapItem(pair.Key, pair.Value)).ToList();
        var used = items.Select(item => item.Value).Where(value => value > 0).OrderBy(value => value).ToList();
        var levels = new List<double>();
        if (used.Count > 0)
            levels.AddRange(new[] { used[0], Quantile(used, 0.5), Quantile(used, 0.75), used[^1] }
                .Distinct().OrderBy(value => value));
        return (unit, levels, items.Sum(item => item.Value), items);
    }

    private static double Quantile(List<double> sorted, double ratio) =>
        sorted[Math.Clamp((int)Math.Floor(ratio * (sorted.Count - 1)), 0, sorted.Count - 1)];

    private static string? ReadString(JsonElement value, params string[] names)
    {
        foreach (var name in names)
            if (value.TryGetProperty(name, out var property) && property.ValueKind == JsonValueKind.String)
                return property.GetString();
        return null;
    }

    private static long ReadLong(JsonElement value, string name) =>
        value.TryGetProperty(name, out var property) && property.TryGetInt64(out var number) ? number : 0;

    private static double ReadDouble(JsonElement value, string name) =>
        value.TryGetProperty(name, out var property) && property.TryGetDouble(out var number) ? number : 0;

    private sealed record Auth(string Token, string? Name);
    private sealed record LocalData(long? TodayTokens, double TodayCredits, int TodayTurns, int ActiveTurns, long LastActivityAt, List<QoderWorkspace> Workspaces, IReadOnlyDictionary<string, double> DailyCredits);

    private Auth? ReadAuth()
    {
        var statePath = Path.Combine(_dataDir, "Local State");
        var authPath = Path.Combine(_dataDir, "auth.v1.dat");
        if (!File.Exists(statePath) || !File.Exists(authPath)) return null;
        using var state = JsonDocument.Parse(File.ReadAllText(statePath));
        var wrapped = Convert.FromBase64String(state.RootElement.GetProperty("os_crypt").GetProperty("encrypted_key").GetString() ?? "");
        if (wrapped.Length <= 5 || !wrapped.AsSpan(0, 5).SequenceEqual("DPAPI"u8)) return null;
        var key = Unprotect(wrapped.AsSpan(5).ToArray());
        var encrypted = File.ReadAllBytes(authPath);
        if (encrypted.Length < 31 || !encrypted.AsSpan(0, 3).SequenceEqual("v10"u8)) return null;
        var cipher = encrypted.AsSpan(15);
        var plain = new byte[cipher.Length - 16];
        using (var aes = new AesGcm(key, 16))
            aes.Decrypt(encrypted.AsSpan(3, 12), cipher[..^16], cipher[^16..], plain);
        using var auth = JsonDocument.Parse(plain);
        var token = auth.RootElement.GetProperty("token").GetString();
        if (string.IsNullOrEmpty(token)) return null;
        var name = auth.RootElement.GetProperty("user").TryGetProperty("name", out var userName) ? userName.GetString() : null;
        return new Auth(token, name);
    }

    private static byte[] Unprotect(byte[] data)
    {
        var input = new DataBlob();
        var output = new DataBlob();
        var buffer = Marshal.AllocHGlobal(data.Length);
        try
        {
            Marshal.Copy(data, 0, buffer, data.Length);
            input.cbData = data.Length;
            input.pbData = buffer;
            if (!CryptUnprotectData(ref input, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, 0, out output))
                throw new CryptographicException(Marshal.GetLastWin32Error());
            var plain = new byte[output.cbData];
            Marshal.Copy(output.pbData, plain, 0, plain.Length);
            LocalFree(output.pbData);
            return plain;
        }
        finally
        {
            Marshal.FreeHGlobal(buffer);
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct DataBlob
    {
        public int cbData;
        public IntPtr pbData;
    }

    [DllImport("crypt32.dll", SetLastError = true)]
    private static extern bool CryptUnprotectData(ref DataBlob dataIn, IntPtr description, IntPtr optionalEntropy,
        IntPtr reserved, IntPtr prompt, int flags, out DataBlob dataOut);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr LocalFree(IntPtr memory);

    private LocalData ReadLocal()
    {
        var path = Path.Combine(_dataDir, "main.sqlite");
        if (!File.Exists(path)) return new LocalData(null, 0, 0, 0, 0, [], new Dictionary<string, double>());
        try
        {
            using var connection = new SqliteConnection(new SqliteConnectionStringBuilder
            {
                DataSource = path,
                Mode = SqliteOpenMode.ReadOnly,
                Cache = SqliteCacheMode.Shared,
            }.ToString());
            connection.Open();
            var start = new DateTimeOffset(DateTime.Now.Date).ToUnixTimeMilliseconds();
            using var today = connection.CreateCommand();
            today.CommandText = "select sum(turn_total_tokens), coalesce(sum(turn_credits),0), count(distinct turn_id) from chat_session_messages where created_at >= $start";
            today.Parameters.AddWithValue("$start", start);
            using var todayReader = today.ExecuteReader();
            todayReader.Read();
            long? tokens = todayReader.IsDBNull(0) ? null : todayReader.GetInt64(0);
            var credits = todayReader.IsDBNull(1) ? 0 : todayReader.GetDouble(1);
            var todayTurns = todayReader.IsDBNull(2) ? 0 : todayReader.GetInt32(2);

            using var active = connection.CreateCommand();
            active.CommandText = "select count(*) from chat_session_active_turns";
            var activeTurns = Convert.ToInt32(active.ExecuteScalar());

            using var last = connection.CreateCommand();
            last.CommandText = "select coalesce(max(created_at),0) from chat_session_messages";
            var lastActivity = Convert.ToInt64(last.ExecuteScalar());

            using var activeSession = connection.CreateCommand();
            activeSession.CommandText = "select s.workspace_id, s.cwd from chat_session_active_turns a join chat_sessions s on s.session_id = a.session_id";
            using var activeReader = activeSession.ExecuteReader();
            string? activeWorkspace = null;
            string? activeCwd = null;
            if (activeReader.Read())
            {
                activeWorkspace = activeReader.IsDBNull(0) ? null : activeReader.GetString(0);
                activeCwd = activeReader.IsDBNull(1) ? null : activeReader.GetString(1);
            }

            var workspaces = new List<QoderWorkspace>();
            using var projects = connection.CreateCommand();
            projects.CommandText = "select workspace_id,name,root_paths_json,updated_at from workspaces where archived = 0 and deleted_at is null order by updated_at desc";
            using var reader = projects.ExecuteReader();
            while (reader.Read())
            {
                var id = reader.GetString(0);
                var paths = JsonSerializer.Deserialize<List<string>>(reader.GetString(2), Json) ?? [];
                var isActive = id == activeWorkspace || (activeCwd is not null && paths.Any(path => activeCwd.StartsWith(path, StringComparison.OrdinalIgnoreCase)));
                workspaces.Add(new QoderWorkspace(id, reader.GetString(1), paths, isActive, reader.GetInt64(3)));
            }
            var dailyCredits = new Dictionary<string, double>(StringComparer.Ordinal);
            using var daily = connection.CreateCommand();
            daily.CommandText = "select date(created_at/1000,'unixepoch','localtime') as day, coalesce(sum(turn_credits),0) from chat_session_messages where turn_credits is not null group by day";
            using var dailyReader = daily.ExecuteReader();
            while (dailyReader.Read())
            {
                var day = dailyReader.GetString(0);
                if (day.Length > 0) dailyCredits[day] = dailyReader.GetDouble(1);
            }

            return new LocalData(tokens, credits, todayTurns, activeTurns, lastActivity, workspaces, dailyCredits);
        }
        catch (Exception ex)
        {
            _log.LogDebug("qoder sqlite: {Message}", ex.Message);
            return new LocalData(null, 0, 0, 0, 0, [], new Dictionary<string, double>());
        }
    }
}