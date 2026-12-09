import type { Story } from './types';

/** How many reading days are kept: enough for any streak anyone will reach, small enough for settings. */
const KEEP_DAYS = 400;

/** The local calendar day of a moment, as YYYY-MM-DD, so a streak follows the reader's own midnight. */
export function dayKey(at: number | Date): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The day before a YYYY-MM-DD day. Built from the calendar date, so daylight-saving changes cannot skip a day. */
function previousDay(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d - 1));
}

/** The reading days with this one added: sorted, without repeats, and only the most recent KEEP_DAYS. */
export function addReadingDay(days: readonly string[], at: number): string[] {
  const today = dayKey(at);
  if (days.includes(today)) return [...days];
  return [...days, today].sort().slice(-KEEP_DAYS);
}

export interface Streak {
  /** Days in a row with a finished story, ending today or yesterday. 0 when the run is broken. */
  days: number;
  /** True once a story has been finished today. */
  readToday: boolean;
}

/**
 * The current streak. A run still counts on the morning after the last reading day, so the streak
 * isn't lost before the reader has had the chance to read today. It breaks after a whole day with no story.
 * Days when a story was first read count too, which covers reading done before streaks existed.
 */
export function streakOf(days: readonly string[], stories: readonly Story[], now: number): Streak {
  const all = new Set(days);
  for (const story of stories) if (story.readAt) all.add(dayKey(story.readAt));

  const today = dayKey(now);
  const readToday = all.has(today);
  let day = readToday ? today : previousDay(today);
  let count = 0;
  while (all.has(day)) {
    count++;
    day = previousDay(day);
  }
  return { days: count, readToday };
}
