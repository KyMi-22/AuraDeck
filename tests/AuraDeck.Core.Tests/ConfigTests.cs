using AuraDeck.Core;
using Xunit;

namespace AuraDeck.Core.Tests;

public sealed class ConfigTests
{
    [Fact]
    public void Normalize_ClampsCoordinatesAndUnit()
    {
        var cfg = AuraConfig.Normalize(new AuraConfig
        {
            Weather = new WeatherConfig { Lat = 123, Lon = -999, Unit = "Kelvin", City = "  " },
        });

        Assert.Equal(90, cfg.Weather.Lat);
        Assert.Equal(-180, cfg.Weather.Lon);
        Assert.Equal("celsius", cfg.Weather.Unit);
        Assert.Equal("Shanghai", cfg.Weather.City);
    }

    [Fact]
    public void Normalize_TrimsNetworkToken()
    {
        var cfg = AuraConfig.Normalize(new AuraConfig { NetworkToken = "  abc123  " });
        Assert.Equal("abc123", cfg.NetworkToken);
    }

    [Fact]
    public void Normalize_DropsAppShortcutWhoseTargetIsMissing()
    {
        var cfg = AuraConfig.Normalize(new AuraConfig
        {
            Shortcuts =
            [
                new ShortcutConfig { Id = "ghost", Label = "Ghost", Kind = "app", Target = @"Z:\does\not\exist.exe" },
                new ShortcutConfig { Id = "play", Label = "Play", Kind = "media", Action = "playpause" },
            ],
        });

        Assert.Single(cfg.Shortcuts);
        Assert.Equal("play", cfg.Shortcuts[0].Id);
    }

    [Fact]
    public void Normalize_FixesUnknownActionsAndDedupesIds()
    {
        var cfg = AuraConfig.Normalize(new AuraConfig
        {
            Shortcuts =
            [
                new ShortcutConfig { Id = "x", Kind = "media", Action = "explode" },
                new ShortcutConfig { Id = "x", Kind = "media", Action = "next" },
            ],
        });

        Assert.Single(cfg.Shortcuts);
        Assert.Equal("playpause", cfg.Shortcuts[0].Action);
    }

    [Fact]
    public void Normalize_NormalizesProcessNames()
    {
        Assert.Equal("cloudmusic.exe", AuraConfig.NormalizeProcess(@"C:\Program Files\CloudMusic\CloudMusic.EXE"));
        Assert.Equal("spotify.exe", AuraConfig.NormalizeProcess("Spotify"));
        Assert.Equal("", AuraConfig.NormalizeProcess("   "));
    }

    [Fact]
    public void Normalize_KeepsSceneButRequiresProcessMatch()
    {
        var cfg = AuraConfig.Normalize(new AuraConfig
        {
            Scenes =
            [
                new SceneConfig { Id = "empty" },
                new SceneConfig { Id = "music", Name = "Music", Trigger = new SceneTrigger { Match = ["CloudMusic.exe"] } },
            ],
        });

        Assert.Single(cfg.Scenes);
        Assert.Equal("music", cfg.Scenes[0].Id);
        Assert.Equal("cloudmusic.exe", cfg.Scenes[0].Trigger.Match[0]);
    }

    [Fact]
    public void Normalize_FixesSceneActionTypes()
    {
        var cfg = AuraConfig.Normalize(new AuraConfig
        {
            Scenes =
            [
                new SceneConfig
                {
                    Id = "game",
                    Name = "Game",
                    RestoreVolume = true,
                    Trigger = new SceneTrigger { Match = ["steam.exe"] },
                    Actions =
                    [
                        new SceneAction { Type = "volume", Value = 999 },
                        new SceneAction { Type = "media", Target = "explode" },
                        new SceneAction { Type = "navigate", Target = "nope" },
                        new SceneAction { Type = "toast", Message = " hi " },
                        new SceneAction { Type = "volume", Value = -5 },
                    ],
                },
            ],
        });

        var scene = Assert.Single(cfg.Scenes);
        Assert.True(scene.RestoreVolume);
        Assert.Equal("volume", scene.Actions[0].Type);
        Assert.Equal(100, scene.Actions[0].Value);
        Assert.Equal("media", scene.Actions[1].Type);
        Assert.Equal("playpause", scene.Actions[1].Target);
        Assert.Equal("navigate", scene.Actions[2].Type);
        Assert.Equal("home", scene.Actions[2].Target);
        Assert.Equal("toast", scene.Actions[3].Type);
        Assert.Equal("hi", scene.Actions[3].Message);
        Assert.Equal(0, scene.Actions[4].Value);
    }
}

public sealed class VoiceIntentTests
{
    [Fact]
    public void Map_UnderstandsChineseMediaCommands()
    {
        Assert.Equal("media.playpause", VoiceIntents.Map("播放")?.Intent);
        Assert.Equal("media.next", VoiceIntents.Map("下一首")?.Intent);
        Assert.Equal("media.prev", VoiceIntents.Map("上一首")?.Intent);
    }

    [Fact]
    public void Map_PrefersUnmuteOverMute()
    {
        Assert.Equal("volume.mute", VoiceIntents.Map("取消静音")?.Intent);
        Assert.Equal("false", VoiceIntents.Map("取消静音")?.Target);
        Assert.Equal("volume.mute", VoiceIntents.Map("静音")?.Intent);
        Assert.Equal("true", VoiceIntents.Map("静音")?.Target);
    }

    [Fact]
    public void Map_RoutesPagesAndScenes()
    {
        Assert.Equal("page", VoiceIntents.Map("打开监控")?.Intent);
        Assert.Equal("monitor", VoiceIntents.Map("打开监控")?.Target);
        Assert.Equal("scene.leave", VoiceIntents.Map("退出场景")?.Intent);
        Assert.Equal("volume.step", VoiceIntents.Map("音量大")?.Intent);
        Assert.Equal("up", VoiceIntents.Map("音量大")?.Target);
    }

    [Fact]
    public void Map_IgnoresUnknownPhrases()
    {
        Assert.Null(VoiceIntents.Map("今天天气怎么样"));
        Assert.Null(VoiceIntents.Map(""));
        Assert.Null(VoiceIntents.Map(null));
    }
}

public sealed class SceneMatcherTests
{
    private static SceneConfig MusicScene() => new()
    {
        Id = "music",
        Name = "Music",
        Trigger = new SceneTrigger { Match = ["cloudmusic.exe"] },
    };

    [Fact]
    public void Started_FiresOnlyWhenProcessIsNew()
    {
        var scene = MusicScene();
        Assert.Empty(SceneMatcher.Started(["cloudmusic.exe"], ["cloudmusic.exe"], [scene]));
        Assert.Single(SceneMatcher.Started([], ["cloudmusic.exe"], [scene]));
        Assert.Equal("music", SceneMatcher.Started(["explorer.exe"], ["cloudmusic.exe"], [scene])[0].Id);
    }

    [Fact]
    public void Started_IgnoresDisabledScenes()
    {
        var scene = MusicScene();
        scene.Enabled = false;
        Assert.Empty(SceneMatcher.Started([], ["cloudmusic.exe"], [scene]));
    }

    [Fact]
    public void Started_MatchesWhenProcessNameLacksExeSuffix()
    {
        var scene = MusicScene();
        Assert.Single(SceneMatcher.Started([], ["CloudMusic"], [scene]));
    }
}

public sealed class ShortcutRulesTests
{
    [Fact]
    public void Validate_RejectsUnknownMediaAction()
    {
        var shortcut = new ShortcutConfig { Id = "x", Kind = "media", Action = "explode" };
        Assert.NotNull(ShortcutRules.Validate(shortcut));
    }

    [Fact]
    public void Validate_AcceptsKnownMediaAction()
    {
        var shortcut = new ShortcutConfig { Id = "x", Kind = "media", Action = "next" };
        Assert.Null(ShortcutRules.Validate(shortcut));
    }

    [Fact]
    public void Validate_RejectsNonHttpUrl()
    {
        var shortcut = new ShortcutConfig { Id = "x", Kind = "url", Target = "javascript:alert(1)" };
        Assert.NotNull(ShortcutRules.Validate(shortcut));
    }
}