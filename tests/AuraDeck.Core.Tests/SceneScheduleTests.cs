using AuraDeck.Core;
using Xunit;

namespace AuraDeck.Core.Tests;

public sealed class SceneScheduleTests
{
    [Fact]
    public void WithinTime_DayWindowIsStartInclusiveEndExclusive()
    {
        var at = (int hour) => new DateTime(2026, 12, 5, hour, 0, 0);
        Assert.False(SceneSchedule.WithinTime("09:00", "18:00", at(8)));
        Assert.True(SceneSchedule.WithinTime("09:00", "18:00", at(9)));
        Assert.True(SceneSchedule.WithinTime("09:00", "18:00", at(17)));
        Assert.False(SceneSchedule.WithinTime("09:00", "18:00", at(18)));
    }

    [Fact]
    public void WithinTime_OvernightWindowWrapsMidnight()
    {
        var at = (int hour) => new DateTime(2026, 12, 5, hour, 0, 0);
        Assert.True(SceneSchedule.WithinTime("22:00", "06:00", at(23)));
        Assert.True(SceneSchedule.WithinTime("22:00", "06:00", at(2)));
        Assert.False(SceneSchedule.WithinTime("22:00", "06:00", at(12)));
    }

    [Fact]
    public void WithinTime_EmptyOrInvalidDisablesTheGate()
    {
        Assert.True(SceneSchedule.WithinTime("", "18:00", DateTime.Now));
        Assert.True(SceneSchedule.WithinTime("nonsense", "18:00", DateTime.Now));
        Assert.True(SceneSchedule.WithinTime("09:00", "09:00", DateTime.Now));
    }

    [Theory]
    [InlineData("9:05", "09:05")]
    [InlineData("23:59", "23:59")]
    [InlineData("24:00", "")]
    [InlineData("nope", "")]
    public void NormalizeTime_CanonicalizesOrClears(string input, string expected) =>
        Assert.Equal(expected, SceneSchedule.NormalizeTime(input));

    [Fact]
    public void PowerGate_RequiresKnownSourceOnlyWhenSet()
    {
        Assert.True(SceneSchedule.MatchesPower("", null));
        Assert.True(SceneSchedule.MatchesPower("ac", true));
        Assert.False(SceneSchedule.MatchesPower("ac", false));
        Assert.False(SceneSchedule.MatchesPower("battery", true));
        Assert.True(SceneSchedule.MatchesPower("battery", false));
        Assert.False(SceneSchedule.MatchesPower("ac", null));
        Assert.Equal("battery", SceneSchedule.NormalizePower(" BATTERY "));
        Assert.Equal("", SceneSchedule.NormalizePower("solar"));
    }

    [Fact]
    public void AnyTriggerRunning_NormalizesNamesAndIgnoresOtherProcesses()
    {
        var scene = new SceneConfig
        {
            Id = "game",
            Trigger = new SceneTrigger { Match = ["Steam", "game.exe"] },
        };

        Assert.True(SceneMatcher.AnyTriggerRunning(scene, new[] { "steam.exe", "chrome.exe" }));
        Assert.True(SceneMatcher.AnyTriggerRunning(scene, new[] { "GAME.EXE" }));
        Assert.False(SceneMatcher.AnyTriggerRunning(scene, new[] { "chrome.exe" }));
    }

    [Fact]
    public void FullscreenMatch_RequiresFullscreenAndProcess()
    {
        var scene = new SceneConfig
        {
            Id = "game",
            Enabled = true,
            Trigger = new SceneTrigger { FullscreenOnly = true, Match = ["steam.exe"] },
        };
        Assert.True(SceneMatcher.FullscreenMatch(scene, "Steam", true));
        Assert.False(SceneMatcher.FullscreenMatch(scene, "Steam", false));
        Assert.False(SceneMatcher.FullscreenMatch(scene, "chrome", true));
        scene.Enabled = false;
        Assert.False(SceneMatcher.FullscreenMatch(scene, "steam", true));
    }

    [Fact]
    public void Normalize_KeepsSceneGatesAndClampsBrightness()
    {
        var cfg = AuraConfig.Normalize(new AuraConfig
        {
            Scenes =
            [
                new SceneConfig
                {
                    Id = "game",
                    Name = "Game",
                    Trigger = new SceneTrigger
                    {
                        Match = ["steam.exe"],
                        FullscreenOnly = true,
                        TimeStart = "9:05",
                        TimeEnd = "25:00",
                        Power = "battery",
                    },
                    Actions = [new SceneAction { Type = "brightness", Value = 250 }],
                },
            ],
        });

        var scene = Assert.Single(cfg.Scenes);
        Assert.True(scene.Trigger.FullscreenOnly);
        Assert.Equal("09:05", scene.Trigger.TimeStart);
        Assert.Equal("", scene.Trigger.TimeEnd);
        Assert.Equal("battery", scene.Trigger.Power);
        Assert.Equal("brightness", scene.Actions[0].Type);
        Assert.Equal(100, scene.Actions[0].Value);
    }
}