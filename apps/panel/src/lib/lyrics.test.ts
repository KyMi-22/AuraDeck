import { describe, expect, it } from 'vitest';
import { activeIndex, lineEnd, parseSynced, plainLines } from './lyrics';

describe('lyrics parser', () => {
  it('parses stamps, offsets and multiple timestamps', () => {
    const lines = parseSynced('[offset:100]\n[00:01.50]First\n[00:03.00][00:05.00]Again\n[ar:meta]');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatchObject({ ms: 1400, text: 'First' });
    expect(lines[1].ms).toBe(2900);
    expect(lines[2].ms).toBe(4900);
  });

  it('parses enhanced word timing', () => {
    const [line] = parseSynced('[00:10.00]<00:10.00>Hello <00:10.60>world');
    expect(line.text).toBe('Hello world');
    expect(line.words).toHaveLength(2);
    expect(line.words?.[1].ms).toBe(10600);
  });

  it('finds the active line and its end', () => {
    const lines = parseSynced('[00:01.00]a\n[00:02.00]b\n[00:03.00]c');
    expect(activeIndex(lines, 500)).toBe(-1);
    expect(activeIndex(lines, 2100)).toBe(1);
    expect(activeIndex(lines, 9999)).toBe(2);
    expect(lineEnd(lines, 1, 0)).toBe(3000);
  });

  it('falls back to plain lines', () => {
    expect(plainLines({ status: 'ok', synced: null, plain: 'a\n\nb', instrumental: false, title: null, artist: null })).toEqual(['a', 'b']);
    expect(plainLines(null)).toEqual([]);
  });
});