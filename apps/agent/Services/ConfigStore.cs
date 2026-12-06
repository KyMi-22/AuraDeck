using System.Security.Cryptography;
using System.Text.Json;
using AuraDeck.Core;

namespace AuraDeck.Agent;

public sealed class ConfigStore
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private readonly object _gate = new();
    private readonly ILogger<ConfigStore> _log;
    private AuraConfig _current;
    private int _version = 1;

    public string DataDir { get; }
    public string ConfigPath { get; }
    public string ExtensionsDir { get; }
    public int Version => Volatile.Read(ref _version);

    public ConfigStore(ILogger<ConfigStore> log)
    {
        _log = log;
        DataDir = Environment.GetEnvironmentVariable("AURADECK_DATA_DIR") is { Length: > 0 } dir && Directory.Exists(dir)
            ? dir
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "AuraDeck");
        ConfigPath = Path.Combine(DataDir, "config.json");
        ExtensionsDir = Path.Combine(DataDir, "extensions");
        Directory.CreateDirectory(DataDir);
        Directory.CreateDirectory(ExtensionsDir);
        _current = Load();
        if (string.IsNullOrEmpty(_current.NetworkToken))
        {
            _current.NetworkToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
            Save(_current);
        }
    }

    public AuraConfig Get() => Volatile.Read(ref _current);

    public AuraConfig Update(Func<AuraConfig, AuraConfig> mutate)
    {
        lock (_gate)
        {
            // Mutate a detached copy: readers enumerate the current snapshot concurrently.
            var working = JsonSerializer.Deserialize<AuraConfig>(JsonSerializer.Serialize(_current, Json), Json) ?? new AuraConfig();
            var next = AuraConfig.Normalize(mutate(working));
            _current = next;
            Interlocked.Increment(ref _version);
            Save(next);
            return next;
        }
    }

    private AuraConfig Load()
    {
        try
        {
            if (!File.Exists(ConfigPath))
            {
                var seeded = AuraConfig.Normalize(AuraConfig.CreateDefault());
                Save(seeded);
                return seeded;
            }
            var text = File.ReadAllText(ConfigPath);
            return AuraConfig.Normalize(JsonSerializer.Deserialize<AuraConfig>(text, Json));
        }
        catch (Exception ex)
        {
            _log.LogWarning("config: {Msg}; using defaults", ex.Message);
            try
            {
                if (File.Exists(ConfigPath))
                    File.Copy(ConfigPath, ConfigPath + ".broken-" + DateTime.Now.ToString("yyyyMMdd-HHmmss"), overwrite: true);
            }
            catch { /* best effort */ }
            return AuraConfig.Normalize(AuraConfig.CreateDefault());
        }
    }

    private void Save(AuraConfig cfg)
    {
        try
        {
            var tmp = ConfigPath + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(cfg, Json));
            File.Move(tmp, ConfigPath, overwrite: true);
        }
        catch (Exception ex)
        {
            _log.LogError("config save: {Msg}", ex.Message);
        }
    }
}