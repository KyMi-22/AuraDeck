namespace AuraDeck.Core;

public sealed record VoiceIntent(string Intent, string? Target);

/// <summary>Maps a recognized phrase to one safe panel action; never to arbitrary text or commands.</summary>
public static class VoiceIntents
{
    public static VoiceIntent? Map(string? text)
    {
        var phrase = (text ?? "").Trim().ToLowerInvariant();
        if (phrase.Length == 0) return null;

        bool Say(params string[] words) => words.Any(word => phrase.Contains(word, StringComparison.OrdinalIgnoreCase));

        if (Say("退出场景", "leave scene", "end scene")) return new("scene.leave", null);
        if (Say("取消静音", "unmute")) return new("volume.mute", "false");
        if (Say("下一首", "下一曲", "next track", "next")) return new("media.next", null);
        if (Say("上一首", "上一曲", "previous track", "previous", "prev")) return new("media.prev", null);
        if (Say("播放", "暂停", "play", "pause")) return new("media.playpause", null);
        if (Say("静音", "mute")) return new("volume.mute", "true");
        if (Say("音量大", "大声", "volume up")) return new("volume.step", "up");
        if (Say("音量小", "小声", "volume down")) return new("volume.step", "down");
        if (Say("监控", "monitor")) return new("page", "monitor");
        if (Say("音乐", "media")) return new("page", "media");
        if (Say("场景", "scenes")) return new("page", "scenes");
        if (Say("工作台", "studio")) return new("page", "studio");
        if (Say("主页", "回到主控", "home")) return new("page", "home");
        return null;
    }
}