using AuraDeck.Core;
using Xunit;

namespace AuraDeck.Core.Tests;

public sealed class SceneLifecycleTests
{
    private static SceneConfig Scene(bool fullscreen) => new()
    {
        Id = "scene",
        Name = "Scene",
        Trigger = new SceneTrigger { FullscreenOnly = fullscreen, Match = ["game.exe"] },
    };

    [Fact]
    public void AutoProcessScene_StaysWhileRunning_ThenLeavesAfterGrace()
    {
        var scene = Scene(false);
        Assert.Equal(SceneExitReason.None,
            SceneLifecycle.Evaluate(scene, false, false, false, true, true, 0, 4000));
        Assert.Equal(SceneExitReason.None,
            SceneLifecycle.Evaluate(scene, false, false, false, true, false, 3999, 4000));
        Assert.Equal(SceneExitReason.ProcessEnded,
            SceneLifecycle.Evaluate(scene, false, false, false, true, false, 4000, 4000));
    }

    [Fact]
    public void AutoProcessScene_LeavesWhenGatesExpire()
    {
        var scene = Scene(false);
        Assert.Equal(SceneExitReason.GateEnded,
            SceneLifecycle.Evaluate(scene, false, false, false, false, true, 0, 4000));
    }

    [Fact]
    public void AutoFullscreenScene_LeavesWhenFullscreenOrGatesEnd()
    {
        var scene = Scene(true);
        Assert.Equal(SceneExitReason.FullscreenEnded,
            SceneLifecycle.Evaluate(scene, false, false, false, true, true, 0, 4000));
        Assert.Equal(SceneExitReason.FullscreenEnded,
            SceneLifecycle.Evaluate(scene, false, true, true, false, true, 0, 4000));
        Assert.Equal(SceneExitReason.None,
            SceneLifecycle.Evaluate(scene, false, true, true, true, true, 0, 4000));
    }

    [Fact]
    public void ManualFullscreenScene_DoesNotLeaveBeforeItWasFullscreen()
    {
        var scene = Scene(true);
        Assert.Equal(SceneExitReason.None,
            SceneLifecycle.Evaluate(scene, true, false, false, true, false, 60_000, 4000));
    }

    [Fact]
    public void ManualFullscreenScene_LeavesAfterRealFullscreenEnds()
    {
        var scene = Scene(true);
        Assert.Equal(SceneExitReason.FullscreenEnded,
            SceneLifecycle.Evaluate(scene, true, true, false, true, true, 0, 4000));
        Assert.Equal(SceneExitReason.None,
            SceneLifecycle.Evaluate(scene, true, true, true, false, true, 0, 4000));
    }

    [Fact]
    public void ManualProcessScene_IgnoresGatesAndProcessExit()
    {
        var scene = Scene(false);
        Assert.Equal(SceneExitReason.None,
            SceneLifecycle.Evaluate(scene, true, false, false, false, false, 60_000, 4000));
    }
}
