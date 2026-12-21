import type { Dictionary } from './dictionary';
import { MS_PER_DAY, utcDateKey } from './dates';
import { DAILY_WORD_LENGTH } from './rules';

/** Puzzle #1 is the UTC day that starts at this instant. */
export const DAILY_EPOCH_UTC_MS = Date.UTC(2026, 0, 1);

/**
 * A frozen, ordered list of daily words. The order *is* the schedule: puzzle N uses
 * `words[N - 1]`, with no wrap-around: past the last word there is no daily. Any change
 * to the list (adding, removing or reordering words) must ship with a new `version`, because it changes which word
 * belongs to which day. The version is part of the puzzle id, so a saved game can
 * never be matched against a different schedule.
 */
export interface DailySchedule {
  readonly version: string;
  /**
   * Puzzle number of `words[0]` (default 1). All languages count days from the same epoch,
   * so Turkish puzzle #350 and English #350 are the same UTC day; a schedule added later
   * starts at a later number instead of giving players days that are already over.
   */
  readonly start?: number;
  readonly words: readonly string[];
}

const firstNumber = (schedule: DailySchedule) => schedule.start ?? 1;

export interface DailyPuzzle {
  readonly id: string;
  readonly number: number;
  readonly word: string;
  /** The UTC day this puzzle belongs to (YYYY-MM-DD). */
  readonly dateUtc: string;
}

/**
 * Days since the epoch, counted on UTC calendar days, plus one. Uses only the absolute
 * instant, so every device time zone gets the same number at the same moment.
 * A clock set before the epoch yields numbers ≤ 0, which have no puzzle.
 * The device clock is trusted: an offline app cannot stop a user from changing it.
 */
export function getDailyPuzzleNumber(now: Date): number {
  return Math.floor((now.getTime() - DAILY_EPOCH_UTC_MS) / MS_PER_DAY) + 1;
}

export function dailyPuzzleId(version: string, puzzleNumber: number): string {
  return `${version}#${puzzleNumber}`;
}

/** UTC day of puzzle `number` (puzzle #1 is the epoch day). */
export function dailyDateForNumber(number: number): string {
  return utcDateKey(new Date(DAILY_EPOCH_UTC_MS + (number - 1) * MS_PER_DAY));
}

/**
 * Today's puzzle, or null when the date is outside the schedule (before the epoch, or
 * after the last word). It never wraps around to the first word: a repeated answer
 * would look like a bug, and an empty schedule must not crash the app.
 */
export function getDailyPuzzle(now: Date, schedule: DailySchedule): DailyPuzzle | null {
  const number = getDailyPuzzleNumber(now);
  const index = number - firstNumber(schedule);
  const word = number >= 1 && index >= 0 ? schedule.words[index] : undefined;
  if (word === undefined) return null;
  return { id: dailyPuzzleId(schedule.version, number), number, word, dateUtc: dailyDateForNumber(number) };
}

/** First and last UTC day that have a puzzle, or null for an empty schedule. */
export function getDailyScheduleRange(schedule: DailySchedule): { first: string; last: string } | null {
  if (schedule.words.length === 0) return null;
  const start = firstNumber(schedule);
  return { first: dailyDateForNumber(start), last: dailyDateForNumber(start + schedule.words.length - 1) };
}

/** Puzzle number from an id such as `daily-1#350`, or null when malformed. */
export function parseDailyPuzzleNumber(puzzleId: string): number | null {
  const m = /#(\d+)$/.exec(puzzleId);
  return m ? Number(m[1]) : null;
}

/**
 * A game keeps the puzzle id it started with. When the date changes the game is
 * reported as `expired`; it is never silently swapped for the new puzzle.
 */
/** Returns the problems in a schedule (empty when valid). Used in tests and build checks. */
export function validateDailySchedule(schedule: DailySchedule, dictionary: Dictionary): string[] {
  const problems: string[] = [];
  if (schedule.version.trim() === '') problems.push('version is empty');
  if (schedule.words.length === 0) problems.push('schedule is empty');
  if (!Number.isInteger(firstNumber(schedule)) || firstNumber(schedule) < 1) problems.push('start is not a puzzle number');
  const seen = new Set<string>();
  for (const word of schedule.words) {
    if (word.length !== DAILY_WORD_LENGTH) problems.push(`${word}: length ${word.length}`);
    if (!dictionary.isAnswer(word)) problems.push(`${word}: not an answer word`);
    if (seen.has(word)) problems.push(`${word}: duplicate`);
    seen.add(word);
  }
  return problems;
}
