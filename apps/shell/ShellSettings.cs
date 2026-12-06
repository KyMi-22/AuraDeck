using System.Text.Json;
using System.Text.Json.Serialization;

namespace AuraDeck.Shell;

/// <summary>
/// Window placement persisted to %APPDATA%\AuraDeck\shell.json.
/// </summary>
internal sealed class ShellSettings
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
    };

    [JsonPropertyName("x")]
    public int X { get; set; }

    [JsonPropertyName("y")]
    public int Y { get; set; }

    [JsonPropertyName("width")]
    public int Width { get; set; } = 1280;

    [JsonPropertyName("height")]
    public int Height { get; set; } = 800;

    [JsonPropertyName("maximized")]
    public bool Maximized { get; set; }

    public Rectangle ToBounds() => new(X, Y, Width, Height);

    public static ShellSettings? Load(string path)
    {
        try
        {
            if (!File.Exists(path))
            {
                return null;
            }

            return JsonSerializer.Deserialize<ShellSettings>(File.ReadAllText(path), JsonOptions);
        }
        catch (Exception)
        {
            // A corrupt settings file should never block startup.
            return null;
        }
    }

    public void Save(string path)
    {
        try
        {
            var directory = Path.GetDirectoryName(path);
            if (!string.IsNullOrEmpty(directory))
            {
                Directory.CreateDirectory(directory);
            }

            File.WriteAllText(path, JsonSerializer.Serialize(this, JsonOptions));
        }
        catch (Exception)
        {
            // Persisting placement is best effort; ignore I/O failures.
        }
    }
}