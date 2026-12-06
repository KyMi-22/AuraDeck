using AuraDeck.Core;
using Xunit;

namespace AuraDeck.Core.Tests;

public sealed class HardwareLabelTests
{
    [Theory]
    [InlineData("Intel(R) Wi-Fi 6 AX200 160MHz", "Wi-Fi 6")]
    [InlineData("Intel(R) Wi-Fi 6E AX211 160MHz", "Wi-Fi 6")]
    [InlineData("Intel(R) Wi-Fi 7 BE200 320MHz", "Wi-Fi 7")]
    [InlineData("Intel(R) Dual Band Wireless-AC 8265", "Wi-Fi 5")]
    [InlineData("Qualcomm Atheros QCA61x4A 802.11ac", "Wi-Fi 5")]
    [InlineData("Intel(R) Centrino(R) Wireless-N 2230", "Wi-Fi 4")]
    [InlineData("Realtek PCIe GbE Family Controller", "Ethernet")]
    [InlineData("Intel(R) Ethernet Connection (2) I219-V", "Ethernet")]
    [InlineData("", "Ethernet")]
    public void NetLabel_MapsAdapterDescription(string description, string expected)
    {
        Assert.Equal(expected, HardwareLabels.NetLabel(description));
    }

    [Theory]
    [InlineData("AMD Ryzen 7 7435H with Radeon Graphics", "AMD")]
    [InlineData("12th Gen Intel(R) Core(TM) i7-12700H", "Intel")]
    [InlineData("Apple M3 Pro", "Apple")]
    [InlineData("", "")]
    public void CpuVendor_ReadsTheName(string cpuName, string expected)
    {
        Assert.Equal(expected, HardwareLabels.CpuVendor(cpuName));
    }
}

public sealed class GpuSnapshotTests
{
    [Fact]
    public void ParseSmiLine_ReadsAllFields()
    {
        var gpu = GpuSnapshot.ParseSmiLine("NVIDIA GeForce RTX 3050 Laptop GPU, 12, 2048, 8192");
        Assert.NotNull(gpu);
        Assert.Equal("NVIDIA GeForce RTX 3050 Laptop GPU", gpu.Name);
        Assert.Equal(12, gpu.Util);
        Assert.Equal(2048, gpu.MemUsedMb);
        Assert.Equal(8192, gpu.MemTotalMb);
    }

    [Fact]
    public void ParseSmiLine_TreatsNAAsNull()
    {
        var gpu = GpuSnapshot.ParseSmiLine("NVIDIA GeForce RTX 3050 Laptop GPU, [N/A], 2048, 8192");
        Assert.NotNull(gpu);
        Assert.Null(gpu.Util);
        Assert.Equal(2048, gpu.MemUsedMb);
    }

    [Fact]
    public void ParseSmiLine_RejectsEmptyOutput()
    {
        Assert.Null(GpuSnapshot.ParseSmiLine(""));
        Assert.Null(GpuSnapshot.ParseSmiLine(null));
        Assert.Null(GpuSnapshot.ParseSmiLine("garbage"));
    }
}