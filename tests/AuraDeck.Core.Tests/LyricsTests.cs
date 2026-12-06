using System.Text.Json;
using AuraDeck.Core;
using Xunit;

namespace AuraDeck.Core.Tests;

public sealed class LyricsTests
{
    private static JsonElement Parse(string json) => JsonDocument.Parse(json).RootElement;

    [Fact]
    public void Parser_ReadsSyncedLyrics()
    {
        var item = Parse("""
            {"trackName":"Song","artistName":"Artist","syncedLyrics":"[00:01.00]hello","plainLyrics":"hello","instrumental":false}
            """);
        var payload = LrcLibParser.FromElement(item, "fallback", "fallback");
        Assert.Equal("ok", payload.Status);
        Assert.Equal("[00:01.00]hello", payload.Synced);
        Assert.Equal("Song", payload.Title);
        Assert.False(payload.Instrumental);
    }

    [Fact]
    public void Parser_ReportsInstrumental()
    {
        var item = Parse("""{"trackName":"Prelude","artistName":"X","instrumental":true}""");
        var payload = LrcLibParser.FromElement(item, "fallback", "fallback");
        Assert.Equal("ok", payload.Status);
        Assert.True(payload.Instrumental);
    }

    [Fact]
    public void Parser_RejectsEmptyResult()
    {
        var item = Parse("""{"trackName":"Song","artistName":"Artist","syncedLyrics":null,"plainLyrics":"  ","instrumental":false}""");
        Assert.Equal("notfound", LrcLibParser.FromElement(item, "fallback", "fallback").Status);
    }

    [Fact]
    public void Parser_FallsBackToRequestMetadata()
    {
        var item = Parse("""{"syncedLyrics":"[00:00.00]x"}""");
        var payload = LrcLibParser.FromElement(item, "My Title", "My Artist");
        Assert.Equal("My Title", payload.Title);
        Assert.Equal("My Artist", payload.Artist);
    }
}