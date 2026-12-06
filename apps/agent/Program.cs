using System.Collections.Concurrent;
using System.Net;
using System.Net.NetworkInformation;
using System.Reflection;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json;
using System.Threading.Channels;
using AuraDeck.Agent;
using AuraDeck.Core;

// Elevated one-shot helper: purge the standby lists and report freed megabytes as the exit code.
if (args.Any(arg => arg.Equals("--clear-memory", StringComparison.OrdinalIgnoreCase)))
{
    var resultPath = args.FirstOrDefault(arg => arg.StartsWith("--result=", StringComparison.OrdinalIgnoreCase))?["--result=".Length..];
    return MemoryCleanService.RunElevated(resultPath);
}

// Development (`dotnet run`) serves the project's wwwroot, which build scripts and the
// smoke runs refresh in place. A published build serves the wwwroot next to its exe,
// no matter which folder a shortcut or the tray shell started it from.
var exeDir = AppContext.BaseDirectory;
var cwd = Directory.GetCurrentDirectory();
var contentRoot = File.Exists(Path.Combine(cwd, "AuraDeck.Agent.csproj")) && Directory.Exists(Path.Combine(cwd, "wwwroot"))
    ? cwd
    : Directory.Exists(Path.Combine(exeDir, "wwwroot")) ? exeDir : cwd;
var builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    Args = args,
    ContentRootPath = contentRoot,
});

Program.Version = Assembly.GetExecutingAssembly().GetName().Version?.ToString(3) ?? "0.1.0";
var port = int.TryParse(Environment.GetEnvironmentVariable("AURADECK_PORT"), out var p) ? p : 17860;
var host = Environment.GetEnvironmentVariable("AURADECK_HOST") is { Length: > 0 } h ? h : "127.0.0.1";
var lanPort = port + 1;
var reversePort = int.TryParse(Environment.GetEnvironmentVariable("AURADECK_REVERSE_PORT"), out var reversePortValue) ? reversePortValue : port;
var dataDir = Environment.GetEnvironmentVariable("AURADECK_DATA_DIR") is { Length: > 0 } dir && Directory.Exists(dir)
    ? dir
    : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "AuraDeck");
X509Certificate2? lanCert = null;
if (!IsLoopbackHost(host))
{
    if (!LanCertificate.PortAvailable(lanPort))
    {
        Console.Error.WriteLine($"LAN disabled: HTTPS port {lanPort} is already in use.");
    }
    else
    {
        try { lanCert = LanCertificate.LoadOrCreate(dataDir); }
        catch (Exception ex) { Console.Error.WriteLine($"LAN certificate: {ex.Message}"); }
    }
}
builder.WebHost.ConfigureKestrel(options =>
{
    options.Listen(IPAddress.Loopback, port);
    if (lanCert is not null)
        options.ListenAnyIP(lanPort, listen => listen.UseHttps(lanCert));
});
builder.Logging.AddFilter("Microsoft.AspNetCore", LogLevel.Warning).AddFilter("AuraDeck", LogLevel.Debug);

builder.Services.AddSingleton<ConfigStore>();
builder.Services.AddSingleton<EventHub>();
builder.Services.AddSingleton<StateCache>();
builder.Services.AddSingleton<SystemMonitor>();
builder.Services.AddSingleton<ProcessMonitor>();
builder.Services.AddSingleton<ProcessIconService>();
builder.Services.AddSingleton<QoderMonitorService>();
builder.Services.AddSingleton<VolumeService>();
builder.Services.AddSingleton<VoiceService>();
builder.Services.AddSingleton<PowerService>();
builder.Services.AddSingleton<ForegroundService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<ForegroundService>());
builder.Services.AddSingleton<BrightnessService>();
builder.Services.AddSingleton<MediaService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<MediaService>());
builder.Services.AddSingleton<SpectrumService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<SpectrumService>());
builder.Services.AddSingleton<GpuService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<GpuService>());
builder.Services.AddSingleton<SceneEngine>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<SceneEngine>());
builder.Services.AddSingleton<ShortcutService>();
builder.Services.AddSingleton<QuickActionService>();
builder.Services.AddSingleton(sp => new UsbLaunchService(
    sp.GetRequiredService<ILogger<UsbLaunchService>>(),
    sp.GetRequiredService<ConfigStore>(),
    port,
    reversePort));
builder.Services.AddSingleton<ExtensionCatalog>();
builder.Services.AddHostedService<TelemetryLoop>();
builder.Services.AddHttpClient("weather", client =>
{
    client.Timeout = TimeSpan.FromSeconds(10);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("AuraDeck/" + Program.Version);
});
builder.Services.AddSingleton(sp => new WeatherService(
    sp.GetRequiredService<IHttpClientFactory>().CreateClient("weather"),
    sp.GetRequiredService<ConfigStore>(),
    sp.GetRequiredService<ILogger<WeatherService>>()));
builder.Services.AddHttpClient("lyrics", client =>
{
    client.Timeout = TimeSpan.FromSeconds(10);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("AuraDeck/" + Program.Version + " (+https://github.com/auradeck)");
});
builder.Services.AddSingleton(sp => new LyricsService(
    sp.GetRequiredService<IHttpClientFactory>().CreateClient("lyrics"),
    sp.GetRequiredService<ConfigStore>(),
    sp.GetRequiredService<ILogger<LyricsService>>()));

var app = builder.Build();

// LAN requests carry the pairing token. Loopback (desktop UI and the phone's adb
// reverse tunnel) is trusted; health stays public so the app can probe a host.
var networkConfig = app.Services.GetRequiredService<ConfigStore>();
app.Use(async (ctx, next) =>
{
    var remote = ctx.Connection.RemoteIpAddress;
    if (remote is not null && IsLoopback(remote))
    {
        var requestHost = ctx.Request.Host;
        if (!IsLoopbackHost(requestHost.Host) ||
            (requestHost.Port is { } requestPort && requestPort != port && requestPort != reversePort))
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            await ctx.Response.WriteAsJsonAsync(new { error = "loopback host required" });
            return;
        }
        var origin = ctx.Request.Headers.Origin.ToString();
        if (origin.Length > 0 && !IsLoopbackOrigin(origin, port) && !IsLoopbackOrigin(origin, reversePort))
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            await ctx.Response.WriteAsJsonAsync(new { error = "loopback origin required" });
            return;
        }
        await next();
        return;
    }

    if (ctx.Request.Path.Equals("/api/health", StringComparison.OrdinalIgnoreCase))
    {
        await next();
        return;
    }

    var expected = networkConfig.Get().NetworkToken;
    var headerToken = ctx.Request.Headers["X-AuraDeck-Token"].ToString();
    if (expected.Length > 0 && TokenEquals(headerToken, expected))
    {
        await next();
        return;
    }

    var queryToken = ctx.Request.Query["token"].ToString();
    if (expected.Length > 0 && TokenEquals(queryToken, expected))
    {
        ctx.Response.Cookies.Append("auradeck_token", expected, new CookieOptions
        {
            HttpOnly = true,
            Secure = ctx.Request.IsHttps,
            SameSite = SameSiteMode.Strict,
            Path = "/",
            IsEssential = true,
        });
        var rest = ctx.Request.Query
            .Where(pair => !string.Equals(pair.Key, "token", StringComparison.OrdinalIgnoreCase))
            .SelectMany(pair => pair.Value.Select(value => new KeyValuePair<string, string?>(pair.Key, value)))
            .ToList();
        ctx.Response.Redirect(ctx.Request.PathBase + ctx.Request.Path + QueryString.Create(rest));
        return;
    }

    var cookieToken = ctx.Request.Cookies["auradeck_token"];
    if (expected.Length > 0 && TokenEquals(cookieToken, expected))
    {
        await next();
        return;
    }

    if (ctx.Request.Path.StartsWithSegments("/api"))
    {
        ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
        await ctx.Response.WriteAsJsonAsync(new { error = "pairing token required" });
        return;
    }

    ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
    ctx.Response.ContentType = "text/plain; charset=utf-8";
    await ctx.Response.WriteAsync("AuraDeck: pairing token required. Pair from the Android app over USB.");
});

// Extension files are hot-reloaded by the panel through this SSE event.
var eventHub = app.Services.GetRequiredService<EventHub>();
app.Services.GetRequiredService<ExtensionCatalog>().Changed += () =>
    eventHub.Publish("extensions", JsonSerializer.Serialize(new { ts = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() }));

var usbLaunch = app.Services.GetRequiredService<UsbLaunchService>();
app.Lifetime.ApplicationStarted.Register(usbLaunch.Start);
app.Lifetime.ApplicationStopping.Register(usbLaunch.Dispose);

var voiceService = app.Services.GetRequiredService<VoiceService>();
if (app.Services.GetRequiredService<ConfigStore>().Get().VoiceEnabled) voiceService.Start();
app.Lifetime.ApplicationStopping.Register(voiceService.Dispose);

var webRoot = app.Environment.WebRootPath;
if (!string.IsNullOrEmpty(webRoot) && Directory.Exists(webRoot))
{
    app.UseDefaultFiles();
    var contentTypes = new Microsoft.AspNetCore.StaticFiles.FileExtensionContentTypeProvider();
    contentTypes.Mappings[".task"] = "application/octet-stream";
    contentTypes.Mappings[".wasm"] = "application/wasm";
    contentTypes.Mappings[".woff2"] = "font/woff2";
    contentTypes.Mappings[".webmanifest"] = "application/manifest+json";
    app.UseStaticFiles(new StaticFileOptions { ContentTypeProvider = contentTypes });
}

app.MapGet("/api/health", () => Results.Json(new { ok = true, version = Program.Version, time = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() }));

// Loopback-only pairing payload: the Android app reads it over the USB tunnel,
// then uses the token and candidate LAN addresses over Wi-Fi.
app.MapGet("/api/network", (HttpContext ctx, ConfigStore cfg) =>
{
    if (ctx.Connection.RemoteIpAddress is not { } remote || !IsLoopback(remote))
        return Results.Json(new { error = "loopback only" }, statusCode: StatusCodes.Status403Forbidden);

    var lanEnabled = lanCert is not null;
    var hosts = new List<(int Rank, string Address)>();
    if (lanEnabled && !IsWildcardHost(host) && !host.Equals("localhost", StringComparison.OrdinalIgnoreCase))
        hosts.Add((-1, host));
    try
    {
        foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (nic.OperationalStatus != OperationalStatus.Up || nic.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
            var hasGateway = nic.GetIPProperties().GatewayAddresses.Any(g => g.Address is not null && !g.Address.Equals(IPAddress.Any));
            var baseRank = nic.NetworkInterfaceType switch
            {
                NetworkInterfaceType.Wireless80211 => hasGateway ? 0 : 2,
                NetworkInterfaceType.Ethernet => hasGateway ? 1 : 3,
                _ => 4,
            };
            foreach (var unicast in nic.GetIPProperties().UnicastAddresses)
            {
                if (unicast.Address.AddressFamily != System.Net.Sockets.AddressFamily.InterNetwork) continue;
                if (IPAddress.IsLoopback(unicast.Address)) continue;
                var text = unicast.Address.ToString();
                if (text.StartsWith("169.254.", StringComparison.Ordinal)) continue;
                hosts.Add((baseRank, text));
            }
        }
    }
    catch { /* best effort: USB pairing still gives the token */ }

    return Results.Json(new
    {
        version = Program.Version,
        token = cfg.Get().NetworkToken,
        port = lanEnabled ? lanPort : port,
        lanEnabled,
        tls = lanEnabled,
        fingerprint = lanCert is null ? "" : LanCertificate.Fingerprint(lanCert),
        hosts = hosts.OrderBy(entry => entry.Rank).Select(entry => entry.Address)
            .Distinct(StringComparer.OrdinalIgnoreCase).ToList(),
    });
});

app.MapGet("/api/state", (StateCache cache) => Results.Content(cache.Json, "application/json"));
app.MapGet("/api/stream", async (HttpContext ctx, EventHub hub, CancellationToken ct) =>
{
    ctx.Response.Headers.ContentType = "text/event-stream";
    ctx.Response.Headers.CacheControl = "no-cache";
    ctx.Response.Headers["X-Accel-Buffering"] = "no";
    await ctx.Response.WriteAsync("retry: 2000\n\n", ct);
    await ctx.Response.Body.FlushAsync(ct);

    var (id, reader) = hub.Subscribe();
    try
    {
        await foreach (var frame in reader.ReadAllAsync(ct))
        {
            await ctx.Response.WriteAsync(frame, ct);
            await ctx.Response.Body.FlushAsync(ct);
        }
    }
    catch (OperationCanceledException) { }
    finally { hub.Unsubscribe(id); }
});

app.MapGet("/api/config", (ConfigStore cfg) =>
{
    var c = cfg.Get();
    return Results.Json(new
    {
        version = cfg.Version,
        configPath = cfg.ConfigPath,
        extensionsPath = cfg.ExtensionsDir,
        allowProcessKill = c.AllowProcessKill,
        lyricsEnabled = c.LyricsEnabled,
        voiceEnabled = c.VoiceEnabled,
        weather = c.Weather,
        shortcuts = c.Shortcuts.Select(s => new { s.Id, s.Label, s.Icon, s.Kind, s.Action }),
    });
});
app.MapPost("/api/settings", (SettingsRequest req, ConfigStore cfg, VoiceService voice) =>
{
    cfg.Update(c =>
    {
        if (req.AllowProcessKill is { } allow) c.AllowProcessKill = allow;
        if (req.LyricsEnabled is { } lyricsEnabled) c.LyricsEnabled = lyricsEnabled;
        if (req.VoiceEnabled is { } voiceEnabled) c.VoiceEnabled = voiceEnabled;
        if (req.Weather is { } weather) c.Weather = weather;
        return c;
    });
    if (req.VoiceEnabled is true) voice.Start();
    if (req.VoiceEnabled is false) voice.Stop();
    return Results.Json(new { ok = true, version = cfg.Version });
});

app.MapGet("/api/processes", (ProcessMonitor procs, int? top, string? sort) =>
    Results.Json(new { processes = procs.Top(top ?? 20, sort ?? "cpu"), total = procs.TotalGroups }));
app.MapGet("/api/qoder", async (QoderMonitorService qoder, CancellationToken ct) =>
    Results.Json(await qoder.GetAsync(ct)));

app.MapGet("/api/processes/icon", (string? name, ProcessIconService icons, HttpContext ctx) =>
{
    var normalized = ProcessIconService.Normalize(name ?? "");
    if (normalized.Length == 0) return Results.BadRequest(new { error = "a valid process name is required" });
    ctx.Response.Headers.CacheControl = "public, max-age=86400";
    var bytes = icons.Get(normalized);
    if (bytes.Length > 0) return Results.Bytes(bytes, "image/png");

    // Protected processes do not expose their executable. Return a stable initials
    // tile so the row stays readable without producing a broken-image request.
    var initials = new string(normalized.Where(char.IsLetterOrDigit).Take(2).ToArray()).ToUpperInvariant();
    if (initials.Length == 0) initials = "?";
    var svg = $"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 32 32\"><rect width=\"32\" height=\"32\" rx=\"6\" fill=\"#1F2421\"/><text x=\"16\" y=\"20\" text-anchor=\"middle\" font-family=\"monospace\" font-size=\"11\" font-weight=\"700\" fill=\"#B9B8A8\">{WebUtility.HtmlEncode(initials)}</text></svg>";
    return Results.Content(svg, "image/svg+xml");
});
app.MapPost("/api/processes/kill", (string? name, ConfigStore cfg, ProcessMonitor procs) =>
{
    if (!cfg.Get().AllowProcessKill)
        return Results.Json(new { error = "process kill is turned off in AuraDeck settings" }, statusCode: 403);
    if (string.IsNullOrWhiteSpace(name)) return Results.BadRequest(new { error = "name is required" });
    var result = procs.Kill(name);
    return result.Killed > 0 ? Results.Ok(new { killed = result.Killed }) : Results.Json(new { error = result.Error }, statusCode: 409);
});

app.MapGet("/api/media", (MediaService media) => Results.Json(media.Snapshot));
app.MapPost("/api/media/{action}", async (string action, long? ms, MediaService media, CancellationToken ct) =>
{
    if (action is not ("playpause" or "next" or "prev" or "seek")) return Results.BadRequest(new { error = "unknown action" });
    if (action == "seek" && ms is null) return Results.BadRequest(new { error = "ms is required" });
    var ok = await media.ControlAsync(action, ms, ct);
    return ok ? Results.Ok(new { ok }) : Results.Json(new { error = "media control failed" }, statusCode: 409);
});
app.MapGet("/api/art", (HttpContext ctx, MediaService media) =>
{
    var (bytes, mime, rev) = media.Art;
    if (bytes is null) return Results.NotFound();
    ctx.Response.Headers.CacheControl = "private, max-age=86400";
    ctx.Response.Headers.ETag = $"\"{rev}\"";
    return Results.Bytes(bytes, mime);
});

app.MapGet("/api/weather", async (WeatherService weather, CancellationToken ct) =>
{
    var snapshot = await weather.GetAsync(ct);
    return snapshot is null ? Results.NoContent() : Results.Json(snapshot);
});
app.MapGet("/api/lyrics", async (MediaService media, LyricsService lyrics, CancellationToken ct) =>
    Results.Json(await lyrics.GetAsync(media.Snapshot, ct)));

app.MapGet("/api/scenes", (ConfigStore cfg, SceneEngine engine) => Results.Json(new
{
    active = engine.ActiveId,
    scenes = cfg.Get().Scenes.Select(ToStatus),
}));
app.MapGet("/api/scenes/history", (SceneEngine engine) => Results.Json(engine.History()));
app.MapPost("/api/scenes/{id}/activate", (string id, SceneEngine engine) =>
    engine.Activate(id) is { } scene ? Results.Ok(new { scene = scene.Id }) : Results.NotFound());
app.MapPost("/api/scenes/leave", (SceneEngine engine) => { engine.Leave(); return Results.Ok(); });
app.MapPost("/api/scenes", (SceneRequest body, ConfigStore cfg) =>
{
    if (BodyProcesses(body).Count == 0)
        return Results.BadRequest(new { error = "a scene needs at least one process trigger" });
    var id = string.IsNullOrWhiteSpace(body.Id) ? "scene-" + Guid.NewGuid().ToString("n")[..6] : body.Id.Trim();
    if (cfg.Get().Scenes.Any(s => s.Id.Equals(id, StringComparison.OrdinalIgnoreCase)))
        return Results.Json(new { error = "scene id already exists" }, statusCode: 409);
    var scene = ToScene(body);
    scene.Id = id;
    cfg.Update(c => { c.Scenes.Add(scene); return AuraConfig.Normalize(c); });
    var created = cfg.Get().Scenes.FirstOrDefault(s => s.Id.Equals(id, StringComparison.OrdinalIgnoreCase));
    return created is null
        ? Results.BadRequest(new { error = "the scene could not be saved (check the id and triggers)" })
        : Results.Json(ToStatus(created));
});
app.MapPut("/api/scenes/{id}", (string id, SceneRequest body, ConfigStore cfg, SceneEngine engine) =>
{
    var existing = cfg.Get().Scenes.FirstOrDefault(s => s.Id.Equals(id, StringComparison.OrdinalIgnoreCase));
    if (existing is null) return Results.NotFound();
    if (BodyProcesses(body).Count == 0)
        return Results.BadRequest(new { error = "a scene needs at least one process trigger" });
    var scene = ToScene(body);
    scene.Id = existing.Id;
    cfg.Update(c =>
    {
        var index = c.Scenes.FindIndex(s => s.Id.Equals(existing.Id, StringComparison.OrdinalIgnoreCase));
        if (index >= 0) c.Scenes[index] = scene;
        return AuraConfig.Normalize(c);
    });
    var updated = cfg.Get().Scenes.FirstOrDefault(s => s.Id.Equals(existing.Id, StringComparison.OrdinalIgnoreCase));
    if (updated is null) return Results.BadRequest(new { error = "the scene could not be saved" });
    if (engine.ActiveId?.Equals(updated.Id, StringComparison.OrdinalIgnoreCase) == true)
    {
        if (updated.Enabled) engine.Activate(updated.Id);
        else engine.Leave();
    }
    return Results.Ok(new { ok = true });
});
app.MapDelete("/api/scenes/{id}", (string id, ConfigStore cfg, SceneEngine engine) =>
{
    if (cfg.Get().Scenes.All(s => !s.Id.Equals(id, StringComparison.OrdinalIgnoreCase))) return Results.NotFound();
    if (engine.ActiveId?.Equals(id, StringComparison.OrdinalIgnoreCase) == true) engine.Leave();
    cfg.Update(c => { c.Scenes.RemoveAll(s => s.Id.Equals(id, StringComparison.OrdinalIgnoreCase)); return c; });
    return Results.Ok(new { ok = true });
});

app.MapGet("/api/volume", (VolumeService volume) => Results.Json(volume.Read()));
app.MapPost("/api/volume", (int? level, bool? muted, VolumeService volume) => Results.Json(volume.Set(level, muted)));

app.MapGet("/api/voice", (VoiceService voice) => Results.Json(voice.Status()));
app.MapPost("/api/voice/start", (ConfigStore cfg, VoiceService voice) =>
{
    cfg.Update(c => { c.VoiceEnabled = true; return c; });
    return Results.Json(voice.Start());
});
app.MapPost("/api/voice/stop", (ConfigStore cfg, VoiceService voice) =>
{
    cfg.Update(c => { c.VoiceEnabled = false; return c; });
    return Results.Json(voice.Stop());
});

var shortcutGate = new ConcurrentDictionary<string, long>(StringComparer.OrdinalIgnoreCase);
app.MapGet("/api/shortcuts", (ConfigStore cfg) =>
    cfg.Get().Shortcuts.Select(s => new { s.Id, s.Label, s.Icon, s.Kind, s.Action }));
app.MapPost("/api/shortcuts/{id}/run", async (string id, ShortcutService shortcuts, CancellationToken ct) =>
{
    var now = Environment.TickCount64;
    if (shortcutGate.TryGetValue(id, out var last) && now - last < 800)
        return Results.Json(new { error = "slow down" }, statusCode: 429);
    shortcutGate[id] = now;
    var error = await shortcuts.RunAsync(id, ct);
    return error is null ? Results.Ok() : Results.BadRequest(new { error });
});

// Quick actions are an allowlist: requests name an id from the Core catalog and the
// agent executes its hard-coded behavior; no command or path is ever accepted.
var quickGate = new ConcurrentDictionary<string, long>(StringComparer.OrdinalIgnoreCase);
app.MapGet("/api/quick", () => Results.Json(QuickActions.Catalog));
app.MapPost("/api/quick/{id}", (string id, QuickActionService quick) =>
{
    if (QuickActions.Find(id) is null) return Results.BadRequest(new { error = "unknown quick action" });
    var now = Environment.TickCount64;
    if (quickGate.TryGetValue(id, out var last) && now - last < 800)
        return Results.Json(new { error = "slow down" }, statusCode: 429);
    quickGate[id] = now;
    var error = quick.Run(id);
    return error is null ? Results.Ok(new { ok = true }) : Results.BadRequest(new { error });
});

// Latest real spectrum frame; 204 until the first video-with-subscriber capture.
app.MapGet("/api/spectrum", (SpectrumService spectrum) =>
    spectrum.LatestJson is { } json ? Results.Content(json, "application/json") : Results.NoContent());

app.MapGet("/api/extensions", (ExtensionCatalog catalog) => Results.Json(catalog.List()));
app.MapGet("/api/diagnostics", (EventHub hub, ExtensionCatalog catalog, SceneEngine scenes, MediaService media) =>
{
    using var process = System.Diagnostics.Process.GetCurrentProcess();
    return Results.Json(new
    {
        workingSetMb = Math.Round(process.WorkingSet64 / 1048576.0, 1),
        privateMemoryMb = Math.Round(process.PrivateMemorySize64 / 1048576.0, 1),
        sseClients = hub.SubscriberCount,
        extensions = catalog.List().Count,
        activeScene = scenes.ActiveId,
        media = media.Snapshot.Kind,
    });
});
app.MapGet("/extensions/{id}/{**file}", (string id, string? file, ExtensionCatalog catalog, HttpContext ctx) =>
{
    var manifest = catalog.Find(id);
    var path = manifest is null ? null : catalog.Resolve(manifest, file ?? "");
    if (path is null) return Results.NotFound();
    ctx.Response.Headers["X-Content-Type-Options"] = "nosniff";
    // Extensions are edited in place and hot-reloaded, so always revalidate.
    ctx.Response.Headers["Cache-Control"] = "no-cache";
    return Results.File(path, Mime(path));
});

app.MapFallbackToFile("index.html");

app.Logger.LogInformation("AuraDeck {Version} on {Transport} (data: {Data}, web: {Web})",
    Program.Version,
    lanCert is null
        ? $"http://127.0.0.1:{port}"
        : $"http://127.0.0.1:{port} + https LAN :{lanPort}",
    app.Services.GetRequiredService<ConfigStore>().DataDir, app.Environment.WebRootPath);

app.Run();
return 0;

static object ToStatus(SceneConfig scene) => new
{
    scene.Id,
    scene.Name,
    scene.Icon,
    scene.Accent,
    scene.Enabled,
    processes = scene.Trigger.Match,
    scene.Actions,
    scene.RestoreVolume,
    fullscreenOnly = scene.Trigger?.FullscreenOnly ?? false,
    timeStart = scene.Trigger?.TimeStart ?? "",
    timeEnd = scene.Trigger?.TimeEnd ?? "",
    power = scene.Trigger?.Power ?? "",
    scene.CooldownSec,
};

static List<string> BodyProcesses(SceneRequest body) =>
    body.Processes is { Count: > 0 } processes ? processes : body.Trigger?.Match ?? [];

static SceneConfig ToScene(SceneRequest body) => new()
{
    Id = body.Id ?? "",
    Name = string.IsNullOrWhiteSpace(body.Name) ? "Scene" : body.Name.Trim(),
    Icon = body.Icon ?? "boxes",
    Accent = body.Accent ?? "#3186FF",
    Enabled = body.Enabled ?? true,
    Trigger = new SceneTrigger
    {
        Match = BodyProcesses(body),
        FullscreenOnly = body.FullscreenOnly ?? false,
        TimeStart = body.TimeStart ?? "",
        TimeEnd = body.TimeEnd ?? "",
        Power = body.Power ?? "",
    },
    Actions = body.Actions ?? [],
    RestoreVolume = body.RestoreVolume ?? false,
    CooldownSec = body.CooldownSec ?? 60,
};

static string Mime(string path) => Path.GetExtension(path).ToLowerInvariant() switch
{
    ".html" => "text/html; charset=utf-8",
    ".js" => "text/javascript; charset=utf-8",
    ".css" => "text/css; charset=utf-8",
    ".json" => "application/json",
    ".svg" => "image/svg+xml",
    ".png" => "image/png",
    ".jpg" or ".jpeg" => "image/jpeg",
    ".webp" => "image/webp",
    ".woff2" => "font/woff2",
    _ => "application/octet-stream",
};

static bool IsLoopback(IPAddress address) =>
    address.IsIPv4MappedToIPv6 ? IPAddress.IsLoopback(address.MapToIPv4()) : IPAddress.IsLoopback(address);

static bool IsLoopbackHost(string value) =>
    value.Equals("127.0.0.1", StringComparison.OrdinalIgnoreCase)
    || value.Equals("localhost", StringComparison.OrdinalIgnoreCase)
    || value.Equals("::1", StringComparison.OrdinalIgnoreCase);

static bool IsWildcardHost(string value) => value is "0.0.0.0" or "::" or "*" or "+";

static bool IsLoopbackOrigin(string origin, int port)
{
    return Uri.TryCreate(origin, UriKind.Absolute, out var uri)
        && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps)
        && IsLoopbackHost(uri.Host)
        && uri.Port == port;
}

static bool TokenEquals(string? provided, string expected)
{
    if (string.IsNullOrEmpty(provided)) return false;
    var a = Encoding.UTF8.GetBytes(provided);
    var b = Encoding.UTF8.GetBytes(expected);
    return a.Length == b.Length && CryptographicOperations.FixedTimeEquals(a, b);
}

public sealed record SettingsRequest(bool? AllowProcessKill, WeatherConfig? Weather, bool? LyricsEnabled, bool? VoiceEnabled);

/// <summary>Scene editor payload: process names live in `processes`; raw config uses trigger.match.</summary>
public sealed record SceneRequest(
    string? Id,
    string? Name,
    string? Icon,
    string? Accent,
    bool? Enabled,
    List<string>? Processes,
    SceneTrigger? Trigger,
    List<SceneAction>? Actions,
    bool? RestoreVolume,
    int? CooldownSec,
    bool? FullscreenOnly,
    string? TimeStart,
    string? TimeEnd,
    string? Power);

public partial class Program
{
    public static string Version { get; set; } = "0.1.0";
}