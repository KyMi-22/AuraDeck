using System.Globalization;
using System.Text.RegularExpressions;

namespace AuraDeck.Core;

/// <summary>GPU reading for the home panel. Util/mem are null when only the name is known.</summary>
public sealed record GpuSnapshot(string Name, double? Util, double? MemUsedMb, double? MemTotalMb)
{
    public static readonly GpuSnapshot Empty = new("", null, null, null);

    /// <summary>
    /// Parses one `nvidia-smi --query-gpu=name,utilization.gpu,memory.used,memory.total
    /// --format=csv,noheader,nounits` line, e.g. "NVIDIA GeForce RTX 3050 Laptop GPU, 12, 2048, 8192".
    /// </summary>
    public static GpuSnapshot? ParseSmiLine(string? line)
    {
        var first = (line ?? "")
            .Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .FirstOrDefault();
        if (string.IsNullOrEmpty(first)) return null;
        var parts = first.Split(',', StringSplitOptions.TrimEntries);
        if (parts.Length < 4 || parts[0].Length == 0) return null;

        double? number(int index) =>
            double.TryParse(parts[index], NumberStyles.Float, CultureInfo.InvariantCulture, out var value)
                ? Math.Round(value, 1)
                : null;

        return new GpuSnapshot(parts[0], number(1), number(2), number(3));
    }
}

public static partial class HardwareLabels
{
    /// <summary>"AMD" / "Intel" / the first word of the CPU name.</summary>
    public static string CpuVendor(string? cpuName)
    {
        var name = (cpuName ?? "").Trim();
        if (name.Length == 0) return "";
        if (name.Contains("intel", StringComparison.OrdinalIgnoreCase)) return "Intel";
        if (name.Contains("amd", StringComparison.OrdinalIgnoreCase)) return "AMD";
        return name.Split(' ', StringSplitOptions.RemoveEmptyEntries)[0];
    }

    /// <summary>
    /// Maps an active adapter description to a connection label:
    /// BE / Wi-Fi 7 => "Wi-Fi 7", AX / Wi-Fi 6 => "Wi-Fi 6", AC / Wireless-AC => "Wi-Fi 5",
    /// N => "Wi-Fi 4", everything else (wired) => "Ethernet".
    /// </summary>
    public static string NetLabel(string? adapterDescription)
    {
        var d = (adapterDescription ?? "").Trim().ToUpperInvariant();
        if (d.Length == 0) return "Ethernet";
        if (d.Contains("WI-FI 7") || d.Contains("WIFI 7") || d.Contains("802.11BE") || BeToken().IsMatch(d)) return "Wi-Fi 7";
        if (d.Contains("WI-FI 6") || d.Contains("WIFI 6") || d.Contains("802.11AX") || AxToken().IsMatch(d)) return "Wi-Fi 6";
        if (d.Contains("WIRELESS-AC") || d.Contains("WI-FI 5") || d.Contains("802.11AC") || AcToken().IsMatch(d)) return "Wi-Fi 5";
        if (d.Contains("WIRELESS-N") || d.Contains("WI-FI 4") || d.Contains("802.11N") || NToken().IsMatch(d)) return "Wi-Fi 4";
        return "Ethernet";
    }

    // BE200 / BE201 ... but not any letters that merely end in "BE".
    [GeneratedRegex(@"(?:^|[^A-Z])BE\d")]
    private static partial Regex BeToken();

    // AX200 / AX211 ...
    [GeneratedRegex(@"(?:^|[^A-Z])AX\d")]
    private static partial Regex AxToken();

    // Wireless-AC 8265 / AC 9560 ...
    [GeneratedRegex(@"(?:^|[^A-Z])AC\s?\d{3,4}")]
    private static partial Regex AcToken();

    // Advanced-N 6205 / N 2230 ...
    [GeneratedRegex(@"(?:^|[^A-Z])N\s?\d{3,4}\b")]
    private static partial Regex NToken();
}