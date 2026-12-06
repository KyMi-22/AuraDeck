using System.Collections.Concurrent;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;

namespace AuraDeck.Agent;

/// <summary>Extracts and caches the real Windows icon of a running process.</summary>
public sealed class ProcessIconService
{
    private static readonly ConcurrentDictionary<string, byte[]> Cache = new(StringComparer.OrdinalIgnoreCase);

    public byte[] Get(string name)
    {
        var normalized = Normalize(name);
        if (normalized.Length == 0) return [];
        return Cache.GetOrAdd(normalized, Extract);
    }

    public static string Normalize(string name)
    {
        var value = name.Trim();
        if (value.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) value = value[..^4];
        if (value.Length == 0 || value.Length > 128) return "";
        if (value.Any(Path.GetInvalidFileNameChars().Contains)) return "";
        return value;
    }

    private static byte[] Extract(string name)
    {
        foreach (var process in Process.GetProcessesByName(name))
        {
            using (process)
            {
                try
                {
                    var path = process.MainModule?.FileName;
                    if (string.IsNullOrWhiteSpace(path) || !File.Exists(path)) continue;
                    using var icon = Icon.ExtractAssociatedIcon(path);
                    if (icon is null) continue;
                    using var bitmap = new Bitmap(32, 32, PixelFormat.Format32bppArgb);
                    using var graphics = Graphics.FromImage(bitmap);
                    graphics.Clear(Color.Transparent);
                    graphics.DrawIcon(icon, new Rectangle(0, 0, 32, 32));
                    using var stream = new MemoryStream();
                    bitmap.Save(stream, ImageFormat.Png);
                    return stream.ToArray();
                }
                catch
                {
                    // Protected or exited instance: try the next process with this name.
                }
            }
        }
        return [];
    }
}