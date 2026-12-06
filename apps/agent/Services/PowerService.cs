using System.Runtime.InteropServices;

namespace AuraDeck.Agent;

/// <summary>Current power source for scene gates; null when Windows cannot tell (desktops).</summary>
public sealed class PowerService
{
    public bool? OnAc
    {
        get
        {
            try
            {
                if (!GetSystemPowerStatus(out var status)) return null;
                return status.ACLineStatus switch
                {
                    1 => true,
                    0 => false,
                    _ => null,
                };
            }
            catch
            {
                return null;
            }
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct SystemPowerStatus
    {
        public byte ACLineStatus; // 0 battery · 1 AC · 255 unknown
        public byte BatteryFlag;
        public byte BatteryLifePercent;
        public byte SystemStatusFlag;
        public int BatteryLifeTime;
        public int BatteryFullLifeTime;
    }

    [DllImport("kernel32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetSystemPowerStatus(out SystemPowerStatus status);
}