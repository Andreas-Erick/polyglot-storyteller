import { describe, expect, it } from 'vitest';
import { addReadingDay, dayKey, streakOf } from '../src/lib/streak';
import type { Story } from '../src/lib/types';

/** Noon on a local calendar day, so the tests don't depend on the machine's time zone. */
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime();

function readOn(readAt: number): Story {
  return {
    id: String(readAt), shelfId: 'a', level: 'A1', length: 'short', topic: { kind: 'surprise' }, topicLabel: 'Surprise',
    title: 'T', summary: '', sentences: [], status: 'ready', usage: { input: 0, output: 0 }, model: 'm', createdAt: 0, readAt,
  };
}

describe('reading streak', () => {
  it('keys days by the local calendar date', () => {
    expect(dayKey(at(2026, 3, 9))).toBe('2026-03-09');
    expect(dayKey(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });

  it('adds a day once, keeps the days in order and keeps only the most recent', () => {
    expect(addReadingDay(['2026-01-03'], at(2026, 1, 2))).toEqual(['2026-01-02', '2026-01-03']);
    expect(addReadingDay(['2026-01-02'], at(2026, 1, 2))).toEqual(['2026-01-02']);
    const long = Array.from({ length: 400 }, (_, i) => dayKey(at(2024, 1, 1 + i)));
    const next = addReadingDay(long, at(2026, 1, 1));
    expect(next).toHaveLength(400);
    expect(next.at(-1)).toBe('2026-01-01');
    expect(next[0]).toBe(long[1]);
  });

  it('counts days in a row up to today', () => {
    const days = ['2026-03-07', '2026-03-08', '2026-03-09'];
    expect(streakOf(days, [], at(2026, 3, 9))).toEqual({ days: 3, readToday: true });
  });

  it('keeps the streak through the next day until it is over, then breaks it', () => {
    const days = ['2026-03-07', '2026-03-08'];
    expect(streakOf(days, [], at(2026, 3, 9))).toEqual({ days: 2, readToday: false });
    expect(streakOf(days, [], at(2026, 3, 10))).toEqual({ days: 0, readToday: false });
  });

  it('stops at a gap', () => {
    expect(streakOf(['2026-03-05', '2026-03-07', '2026-03-08'], [], at(2026, 3, 8)).days).toBe(2);
  });

  it('counts across month and year ends, and across a daylight-saving change', () => {
    expect(streakOf(['2025-12-31', '2026-01-01'], [], at(2026, 1, 1)).days).toBe(2);
    expect(streakOf(['2026-03-28', '2026-03-29', '2026-03-30'], [], at(2026, 3, 30)).days).toBe(3);
  });

  it('includes the days stories were first read, so reading from before streaks existed counts', () => {
    const stories = [readOn(at(2026, 3, 7)), readOn(at(2026, 3, 8))];
    expect(streakOf(['2026-03-09'], stories, at(2026, 3, 9))).toEqual({ days: 3, readToday: true });
  });
});
