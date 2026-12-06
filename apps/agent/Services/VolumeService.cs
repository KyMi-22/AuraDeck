using NAudio.CoreAudioApi;

namespace AuraDeck.Agent;

public sealed record VolumeSnapshot(int Level, bool Muted);

public sealed class VolumeService
{
    public VolumeSnapshot Read()
    {
        try
        {
            using var enumerator = new MMDeviceEnumerator();
            using var device = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
            var volume = device.AudioEndpointVolume;
            return new VolumeSnapshot((int)Math.Round(volume.MasterVolumeLevelScalar * 100), volume.Mute);
        }
        catch
        {
            return new VolumeSnapshot(0, false);
        }
    }

    public VolumeSnapshot Set(int? level, bool? muted)
    {
        try
        {
            using var enumerator = new MMDeviceEnumerator();
            using var device = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
            var volume = device.AudioEndpointVolume;
            if (level is { } value) volume.MasterVolumeLevelScalar = Math.Clamp(value, 0, 100) / 100f;
            if (muted is { } mute) volume.Mute = mute;
            return new VolumeSnapshot((int)Math.Round(volume.MasterVolumeLevelScalar * 100), volume.Mute);
        }
        catch
        {
            return Read();
        }
    }
}