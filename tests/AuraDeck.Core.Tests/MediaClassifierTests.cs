using AuraDeck.Core;
using Xunit;

namespace AuraDeck.Core.Tests;

public sealed class MediaClassifierTests
{
    [Fact]
    public void Spotify_Song_IsMusic()
    {
        var kind = MediaClassifier.Kind("Spotify.exe", "Blinding Lights", "The Weeknd", "After Hours", 200_040);
        Assert.Equal("music", kind);
    }

    [Fact]
    public void NetEase_Song_IsMusic_EvenWithoutAlbum()
    {
        Assert.Equal("music", MediaClassifier.Kind("cloudmusic.exe", "晴天", "周杰伦", "", 269_000));
        Assert.Equal("music", MediaClassifier.Kind("com.netease.cloudmusic", "七里香", "周杰伦", "七里香", 299_000));
    }

    [Fact]
    public void Bilibili_Video_WithUploaderInArtist_IsVideo()
    {
        var kind = MediaClassifier.Kind(
            "msedge.exe",
            "【4K修复】海上钢琴师 完整版",
            "影视飓风", // uploader surfaced as artist
            "",
            1_200_000);
        Assert.Equal("video", kind);
    }

    [Fact]
    public void Vlc_Movie_IsVideo()
    {
        var kind = MediaClassifier.Kind("vlc.exe", "Oppenheimer.2023.2160p.mkv", "", "", 10_800_000);
        Assert.Equal("video", kind);
    }

    [Fact]
    public void Browser_WithTrackMetadata_IsMusic()
    {
        // Web players surface artist+album through the media session.
        var kind = MediaClassifier.Kind("chrome.exe", "Yellow", "Coldplay", "Parachutes", 266_000);
        Assert.Equal("music", kind);
    }

    [Fact]
    public void LongDuration_WinsOverUnknownApp()
    {
        var kind = MediaClassifier.Kind("WeChat.exe", "concert", "", "", 3_600_000);
        Assert.Equal("video", kind);
    }

    [Fact]
    public void TitleKeyword_MarksVideo()
    {
        Assert.Equal("video", MediaClassifier.Kind("unknown.exe", "Live at Wembley", "Band", "Album", 180_000));
        Assert.Equal("video", MediaClassifier.Kind("unknown.exe", "演唱会 MV", "", "", 0));
    }

    [Fact]
    public void Fallback_ArtistAndAlbum_IsMusic_OtherwiseVideo()
    {
        Assert.Equal("music", MediaClassifier.Kind("unknown.exe", "Track", "Artist", "Album", 0));
        Assert.Equal("video", MediaClassifier.Kind("unknown.exe", "Clip", "", "", 0));
    }

    [Fact]
    public void EmptySnapshot_DefaultsToVideo()
    {
        Assert.Equal("video", MediaSnapshot.Empty.Kind);
        Assert.Equal("video", MediaClassifier.Kind(null, null, null, null, 0));
    }
}