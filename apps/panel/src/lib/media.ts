import type { MediaInfo } from './types';

const VIDEO_WORDS = /4k|1080p|2160p|剧场版|电影|完整|未删减|哔哩哔哩|bilibili|youtube|直播|视频|mv\b/i;
const MUSIC_APPS = /spotify|cloudmusic|netease|qqmusic|kugou|foobar|tidal|deezer|apple ?music|aimp|musicbee/i;

/** The agent classifies media; this keeps the panel sane against older agents. */
export function mediaKind(media: MediaInfo | null): 'music' | 'video' {
  if (!media) return 'music';
  if (media.kind) return media.kind;
  const app = `${media.app || ''}`;
  const title = `${media.title || ''}`;
  if (MUSIC_APPS.test(app)) return 'music';
  if (VIDEO_WORDS.test(title)) return 'video';
  if (media.album) return 'music';
  return media.artist ? 'music' : 'video';
}

export function shortGpuName(name?: string): string {
  if (!name) return 'GPU';
  return name
    .replace(/^NVIDIA\s+/i, '')
    .replace(/^GeForce\s+/i, '')
    .replace(/^AMD\s+Radeon\s+/i, '')
    .replace(/^Intel\s+/i, '')
    .replace(/\s+GPU$/i, '')
    .trim();
}