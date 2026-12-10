namespace AuraDeck.Core;

public enum SceneExitReason
{
    None,
    FullscreenEnded,
    GateEnded,
    ProcessEnded,
}

/// <summary>
/// Pure lifecycle decision for an already active scene. The engine owns sampling and grace
/// timers; this keeps the manual/auto and fullscreen/process rules testable without WinRT.
/// </summary>
public static class SceneLifecycle
{
    public static SceneExitReason Evaluate(
        SceneConfig scene,
        bool manual,
        bool sawFullscreen,
        bool fullscreenMatch,
        bool gatesMatch,
        bool triggerRunning,
        long missingForMs,
        long graceMs)
    {
        var fullscreenScene = scene.Trigger?.FullscreenOnly == true;

        if (manual)
        {
            // Manual sessions bypass entry gates. A fullscreen scene only ends after it has
            // actually been fullscreen at least once and the user leaves fullscreen.
            return fullscreenScene && sawFullscreen && !fullscreenMatch
                ? SceneExitReason.FullscreenEnded
                : SceneExitReason.None;
        }

        if (fullscreenScene)
            return !fullscreenMatch || !gatesMatch
                ? SceneExitReason.FullscreenEnded
                : SceneExitReason.None;

        if (!gatesMatch) return SceneExitReason.GateEnded;
        if (!triggerRunning && missingForMs >= graceMs) return SceneExitReason.ProcessEnded;
        return SceneExitReason.None;
    }
}
