import { isUtcDateKey, utcDayNumber } from './dates';

/** One official daily result. Expired and practice games are never passed in. */
export interface DailyResult {
  readonly dateUtc: string;
  readonly won: boolean;
}

export interface StreakSummary {
  readonly current: number;
  readonly best: number;
}

/**
 * Daily streak on UTC days, derived from official results only (pure; `todayUtc` is
 * injected so it never reads the clock).
 *
 * - A win on consecutive UTC days adds one; any gap or loss ends the run.
 * - Today not played yet: yesterday's run is still current.
 * - Today lost: the current streak is 0.
 * - Each day counts once: a repeated result for the same day is ignored.
 * - Results dated after `todayUtc` (the clock was moved back) are ignored for both current
 *   and best. They are not deleted: once the clock passes them again they count normally.
 */
export function computeStreak(results: readonly DailyResult[], todayUtc: string): StreakSummary {
  const today = isUtcDateKey(todayUtc) ? (utcDayNumber(todayUtc) as number) : null;
  const byDay = new Map<number, boolean>();
  for (const r of results) {
    const day = utcDayNumber(r.dateUtc);
    if (day === null || byDay.has(day)) continue;
    if (today !== null && day > today) continue;
    byDay.set(day, r.won);
  }

  let best = 0;
  let run = 0;
  let previous: number | null = null;
  for (const day of [...byDay.keys()].sort((a, b) => a - b)) {
    if (!byDay.get(day)) run = 0;
    else run = previous !== null && day === previous + 1 && run > 0 ? run + 1 : 1;
    best = Math.max(best, run);
    previous = day;
  }

  if (today === null) return { current: 0, best };
  const todayResult = byDay.get(today);
  if (todayResult === false) return { current: 0, best };
  let current = 0;
  let cursor = todayResult === true ? today : today - 1;
  while (byDay.get(cursor) === true) {
    current++;
    cursor--;
  }
  return { current, best: Math.max(best, current) };
}
