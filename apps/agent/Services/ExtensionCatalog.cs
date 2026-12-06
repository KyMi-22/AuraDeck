using System.Text.Json;
using AuraDeck.Core;

namespace AuraDeck.Agent;

/// <summary>
/// Scans the extension folder and watches it for edits. A short debounce coalesces the
/// editor's burst of write events into one "extensions changed" notification each time.
/// </summary>
public sealed class ExtensionCatalog : IDisposable
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly ILogger<ExtensionCatalog> _log;
    private readonly object _gate = new();
    private FileSystemWatcher? _watcher;
    private int _pending;
    private bool _disposed;

    public string Root { get; }
    public event Action? Changed;

    public ExtensionCatalog(ConfigStore config, ILogger<ExtensionCatalog> log)
    {
        _log = log;
        Root = config.ExtensionsDir;
        Seed();
        Watch();
    }

    public IReadOnlyList<ExtensionManifest> List()
    {
        var list = new List<ExtensionManifest>();
        if (!Directory.Exists(Root)) return list;
        foreach (var dir in Directory.EnumerateDirectories(Root))
        {
            var manifestPath = Path.Combine(dir, "manifest.json");
            if (!File.Exists(manifestPath)) continue;
            try
            {
                var manifest = JsonSerializer.Deserialize<ExtensionManifest>(File.ReadAllText(manifestPath), Json);
                if (manifest is null) continue;
                if (!manifest.Id.Equals(Path.GetFileName(dir), StringComparison.OrdinalIgnoreCase)) continue;
                if (!File.Exists(Path.Combine(dir, manifest.Entry))) continue;
                list.Add(manifest);
            }
            catch (Exception ex) { _log.LogWarning("extension {Dir}: {Msg}", dir, ex.Message); }
        }
        return list.OrderBy(m => m.Name, StringComparer.OrdinalIgnoreCase).ToList();
    }

    public ExtensionManifest? Find(string id) =>
        List().FirstOrDefault(m => m.Id.Equals(id, StringComparison.OrdinalIgnoreCase));

    /// <summary>Resolves a file inside one extension folder; null for traversal or unknown extensions.</summary>
    public string? Resolve(ExtensionManifest manifest, string relative)
    {
        var file = (relative ?? "").Replace('\\', '/').Trim();
        if (file.Length == 0) file = manifest.Entry;
        if (file.Contains("..", StringComparison.Ordinal) || Path.IsPathRooted(file)) return null;

        var dir = Path.GetFullPath(Path.Combine(Root, manifest.Id));
        var full = Path.GetFullPath(Path.Combine(dir, file));
        return full.StartsWith(dir + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) && File.Exists(full) ? full : null;
    }

    private void Watch()
    {
        try
        {
            Directory.CreateDirectory(Root);
            _watcher = new FileSystemWatcher(Root)
            {
                IncludeSubdirectories = true,
                NotifyFilter = NotifyFilters.FileName | NotifyFilters.DirectoryName | NotifyFilters.LastWrite | NotifyFilters.Size,
                EnableRaisingEvents = true,
            };
            _watcher.Created += (_, _) => QueueChanged();
            _watcher.Changed += (_, _) => QueueChanged();
            _watcher.Deleted += (_, _) => QueueChanged();
            _watcher.Renamed += (_, _) => QueueChanged();
            _watcher.Error += (_, e) => _log.LogDebug("extension watcher: {Msg}", e.GetException().Message);
        }
        catch (Exception ex) { _log.LogDebug("extension watch: {Msg}", ex.Message); }
    }

    private void QueueChanged()
    {
        lock (_gate) _pending++;
        _ = Task.Run(async () =>
        {
            await Task.Delay(350).ConfigureAwait(false);
            lock (_gate)
            {
                if (--_pending > 0) return;
            }
            try { Changed?.Invoke(); } catch { }
        });
    }

    private void Seed()
    {
        try
        {
            var source = Path.Combine(AppContext.BaseDirectory, "extensions");
            if (!Directory.Exists(source)) return;
            foreach (var dir in Directory.EnumerateDirectories(source))
            {
                var target = Path.Combine(Root, Path.GetFileName(dir));
                Directory.CreateDirectory(target);
                foreach (var file in Directory.EnumerateFiles(dir, "*", SearchOption.AllDirectories))
                {
                    var dest = Path.Combine(target, Path.GetRelativePath(dir, file));
                    Directory.CreateDirectory(Path.GetDirectoryName(dest)!);
                    // Seed new bundled files without overwriting edits made by the user.
                    if (!File.Exists(dest)) File.Copy(file, dest);
                }
            }
        }
        catch (Exception ex) { _log.LogDebug("extension seed: {Msg}", ex.Message); }
    }

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;
        try { _watcher?.Dispose(); } catch { }
        _watcher = null;
    }
}