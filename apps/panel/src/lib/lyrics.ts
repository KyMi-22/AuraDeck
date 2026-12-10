import type { LyricsInfo } from './types';

export interface LyricWord {
  ms: number;
  text: string;
}

export interface LyricLine {
  ms: number;
  /** Visual sweep end. Capped so a long instrumental gap does not make one line crawl. */
  endMs: number;
  text: string;
  words: LyricWord[] | null;
  /** Reserved for providers that return a translation/transliteration; no data today. */
  translation?: string | null;
  transliteration?: string | null;
}

/** A gap longer than this between one line's sweep end and the next line gets a marker. */
export const GAP_MIN_MS = 4500;
const MIN_LINE_FILL_MS = 2200;
const MAX_LINE_FILL_MS = 8000;

const LINE_TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const WORD_TAG = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g;
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;

function stamp(minutes: string, seconds: string, fraction?: string): number {
  const frac = fraction ? Number(`0.${fraction}`) : 0;
  return (Number(minutes) * 60 + Number(seconds) + frac) * 1000;
}

function parseWords(content: string): LyricWord[] | null {
  WORD_TAG.lastIndex = 0;
  const tags: { ms: number; start: number; end: number }[] = [];
  let match: RegExpExecArray | null;
  while ((match = WORD_TAG.exec(content))) {
    tags.push({ ms: stamp(match[1], match[2], match[3]), start: match.index, end: WORD_TAG.lastIndex });
  }
  WORD_TAG.lastIndex = 0;
  if (tags.length === 0) return null;
  const words: LyricWord[] = [];
  for (let i = 0; i < tags.length; i++) {
    const end = i + 1 < tags.length ? tags[i + 1].start : content.length;
    const text = content.slice(tags[i].end, end);
    if (text.trim()) words.push({ ms: tags[i].ms, text });
  }
  return words.length ? words : null;
}

/** Parses an LRC / enhanced-LRC string into sorted timed lines. */
export function parseSynced(synced?: string | null): LyricLine[] {
  if (!synced) return [];
  let offset = 0;
  const lines: LyricLine[] = [];

  for (const raw of synced.split(/\r?\n/)) {
    const offsetTag = raw.match(/\[offset:\s*([+-]?\d+)\s*\]/i);
    if (offsetTag) { offset = Number(offsetTag[1]) || 0; continue; }

    LINE_TAG.lastIndex = 0;
    const stamps: number[] = [];
    let match: RegExpExecArray | null;
    while ((match = LINE_TAG.exec(raw))) stamps.push(stamp(match[1], match[2], match[3]));
    LINE_TAG.lastIndex = 0;
    if (stamps.length === 0) continue;

    const content = raw.replace(LINE_TAG, '').trim();
    const words = parseWords(content);
    const text = words ? words.map((word) => word.text).join('') : content;
    for (const ms of stamps) {
      lines.push({
        ms: ms - offset,
        endMs: 0,
        text,
        words: words ? words.map((word) => ({ ms: word.ms - offset, text: word.text })) : null,
      });
    }
  }

  lines.sort((a, b) => a.ms - b.ms);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const next = lines[i + 1];
    const naturalEnd = next ? next.ms : line.ms + MAX_LINE_FILL_MS;
    const cap = line.ms + estimateFill(line.text);
    line.endMs = Math.max(line.ms + 500, Math.min(naturalEnd, cap));
  }
  return lines;
}

/** Estimated readable duration for a line; CJK glyphs fill a little slower than Latin. */
function estimateFill(text: string): number {
  const trimmed = text.trim();
  const perChar = CJK.test(trimmed) ? 160 : 95;
  return Math.max(MIN_LINE_FILL_MS, Math.min(MAX_LINE_FILL_MS, trimmed.length * perChar));
}

export function plainLines(info: LyricsInfo | null): string[] {
  return (info?.plain ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function activeIndex(lines: LyricLine[], positionMs: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let answer = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (positionMs >= lines[mid].ms) { answer = mid; lo = mid + 1; }
    else hi = mid - 1;
  }
  return answer;
}

export function lineEnd(lines: LyricLine[], index: number): number {
  return lines[index]?.endMs ?? 0;
}

/** Silence between the current line's fill end and the next line start; 0 after the last line. */
export function lineGap(lines: LyricLine[], index: number): number {
  if (index + 1 >= lines.length) return 0;
  return Math.max(0, lines[index + 1].ms - lines[index].endMs);
}