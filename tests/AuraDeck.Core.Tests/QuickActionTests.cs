using AuraDeck.Core;
using Xunit;

namespace AuraDeck.Core.Tests;

public sealed class QuickActionTests
{
    [Fact]
    public void Catalog_HasExpectedActions()
    {
        var ids = QuickActions.Catalog.Select(a => a.Id).ToList();
        string[] expected = ["mute", "screenshot", "terminal", "explorer", "browser", "calculator", "notepad", "lock", "taskmanager", "settings", "downloads", "clearmemory"];
        Assert.Equal(expected, ids);
    }

    [Fact]
    public void Catalog_EntriesAreCompleteAndUnique()
    {
        Assert.Equal(QuickActions.Catalog.Count, QuickActions.Catalog.Select(a => a.Id).Distinct(StringComparer.OrdinalIgnoreCase).Count());
        Assert.All(QuickActions.Catalog, action =>
        {
            Assert.False(string.IsNullOrWhiteSpace(action.Id));
            Assert.False(string.IsNullOrWhiteSpace(action.Label));
            Assert.False(string.IsNullOrWhiteSpace(action.Icon));
            Assert.False(string.IsNullOrWhiteSpace(action.Description));
        });
    }

    [Fact]
    public void Find_IsCaseInsensitive_AndRejectsUnknown()
    {
        Assert.Equal("mute", QuickActions.Find("MUTE")?.Id);
        Assert.Null(QuickActions.Find("rm -rf /"));
        Assert.Null(QuickActions.Find(""));
        Assert.Null(QuickActions.Find(null));
    }
}