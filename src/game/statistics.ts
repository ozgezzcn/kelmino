import { addUtcDays, utcWeekStart } from './dates';
import { computeStreak, type StreakSummary } from './streak';
import { SUPPORTED_WORD_LENGTHS } from './rules';
import type { GameMode } from './types';

/**
 * A finished game as statistics see it. Built from stored, completed sessions only:
 * games in progress and abandoned games never reach this module.
 */
export interface CompletedGame {
  readonly id: string;
  readonly mode: GameMode;
  readonly wordLength: number;
  readonly maxAttempts: number;
  readonly won: boolean;
  /** Guesses used. */
  readonly attempts: number;
  /** ISO instant the game ended. */
  readonly completedAtUtc: string;
  /** Daily only: the UTC day the puzzle belongs to. */
  readonly dailyDateUtc: string | null;
  /** Daily only: finished on its own UTC day (not expired). Practice is always false. */
  readonly official: boolean;
  /** Hints the player chose (the first letter an Easy game starts with is not counted). Missing: 0. */
  readonly helps?: number;
  /** The game had hints to offer (Easy or Normal practice, a daily from help rules 2). */
  readonly helpsOffered?: boolean;
}

export type StatsFilter = 'overall' | 'daily' | 'practice';

export interface DistributionRow {
  readonly attempts: number;
  readonly count: number;
}

export interface LengthStats {
  readonly wordLength: number;
  readonly played: number;
  readonly won: number;
  readonly winRate: number;
}

export type WeekDayState = 'won' | 'lost' | 'missed' | 'today' | 'upcoming';

export interface WeekDay {
  readonly dateUtc: string;
  /** Official daily state for that UTC day. */
  readonly state: WeekDayState;
  readonly isToday: boolean;
  /** Counted games (daily or practice) finished on that UTC day. */
  readonly games: number;
}

export interface Statistics {
  readonly filter: StatsFilter;
  readonly played: number;
  readonly won: number;
  readonly lost: number;
  /** Whole percent, 0 when nothing was played. */
  readonly winRate: number;
  /** Mean guesses over won games, one decimal; null without a win. */
  readonly averageGuesses: number | null;
  /** Rows 1…N (N = 6, or up to 8 when longer words were played). Wins only. */
  readonly distribution: readonly DistributionRow[];
  /** Most frequent winning guess count (ties → fewer guesses); null without a win. */
  readonly topAttempts: number | null;
  readonly dailyCompleted: number;
  readonly practiceCompleted: number;
  /** Always from official daily results, whatever the filter. */
  readonly streak: StreakSummary;
  readonly byLength: readonly LengthStats[];
  /** Monday–Sunday UTC week containing today. */
  readonly week: readonly WeekDay[];
  /** Hints; see computeStatistics for the definitions. */
  readonly hints: HintStats;
}

export interface HintStats {
  /** Official daily wins with no hint used (dailies from before hints existed included). */
  readonly dailyWinsUnassisted: number;
  /** Official daily wins with at least one hint. */
  readonly dailyWinsAssisted: number;
  /** Games of this filter that offered hints. */
  readonly offered: number;
  /** Of those, games where at least one hint was used. */
  readonly assisted: number;
  /** Whole percent assisted / offered; null when no game offered hints. */
  readonly rate: number | null;
}

const MIN_ROWS = 6;
const MAX_ROWS = 8;

const percent = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 100));

/** Practice games and official dailies count; expired dailies count nowhere. */
function isCounted(game: CompletedGame): boolean {
  return game.mode === 'practice' || game.official;
}

function uniqueById(games: readonly CompletedGame[]): CompletedGame[] {
  const seen = new Set<string>();
  return games.filter((g) => !seen.has(g.id) && (seen.add(g.id), true));
}

export function computeStatistics(all: readonly CompletedGame[], filter: StatsFilter, todayUtc: string): Statistics {
  const counted = uniqueById(all).filter(isCounted);
  const games = filter === 'overall' ? counted : counted.filter((g) => g.mode === filter);
  const wins = games.filter((g) => g.won);

  const rows = Math.min(
    MAX_ROWS,
    Math.max(MIN_ROWS, ...games.map((g) => g.maxAttempts), ...wins.map((g) => g.attempts)),
  );
  const distribution = Array.from({ length: rows }, (_, i) => ({
    attempts: i + 1,
    count: wins.filter((g) => g.attempts === i + 1).length,
  }));
  const top = distribution.reduce<DistributionRow | null>((a, r) => (r.count > 0 && (!a || r.count > a.count) ? r : a), null);

  const dailies = counted.filter((g) => g.mode === 'daily' && g.dailyDateUtc !== null);
  const streak = computeStreak(
    dailies.map((g) => ({ dateUtc: g.dailyDateUtc as string, won: g.won })),
    todayUtc,
  );

  const byLength = SUPPORTED_WORD_LENGTHS.map((wordLength) => {
    const ofLength = games.filter((g) => g.wordLength === wordLength);
    const won = ofLength.filter((g) => g.won).length;
    return { wordLength, played: ofLength.length, won, winRate: percent(won, ofLength.length) };
  });

  const dailyByDate = new Map(dailies.map((g) => [g.dailyDateUtc as string, g.won]));
  const start = utcWeekStart(todayUtc);
  const week = Array.from({ length: 7 }, (_, i): WeekDay => {
    const dateUtc = addUtcDays(start, i);
    const result = dailyByDate.get(dateUtc);
    const state: WeekDayState =
      result === true ? 'won'
      : result === false ? 'lost'
      : dateUtc === todayUtc ? 'today'
      : dateUtc > todayUtc ? 'upcoming'
      : 'missed';
    // Daily marks are official dailies on every filter; the count follows the filter.
    const played = games.filter((g) => g.completedAtUtc.slice(0, 10) === dateUtc).length;
    return { dateUtc, state, isToday: dateUtc === todayUtc, games: played };
  });

  // Hints. Daily wins are official dailies, whatever the filter (like the streak). The rate is over
  // the filter's counted finished games that offered hints: a Hard or classic game never counts.
  const dailyWins = dailies.filter((g) => g.won);
  const offered = games.filter((g) => g.helpsOffered === true);
  const assisted = offered.filter((g) => (g.helps ?? 0) > 0).length;
  const hints: HintStats = {
    dailyWinsUnassisted: dailyWins.filter((g) => (g.helps ?? 0) === 0).length,
    dailyWinsAssisted: dailyWins.filter((g) => (g.helps ?? 0) > 0).length,
    offered: offered.length,
    assisted,
    rate: offered.length === 0 ? null : percent(assisted, offered.length),
  };

  return {
    hints,
    filter,
    played: games.length,
    won: wins.length,
    lost: games.length - wins.length,
    winRate: percent(wins.length, games.length),
    averageGuesses: wins.length === 0 ? null : Math.round((wins.reduce((s, g) => s + g.attempts, 0) / wins.length) * 10) / 10,
    distribution,
    topAttempts: top?.attempts ?? null,
    dailyCompleted: games.filter((g) => g.mode === 'daily').length,
    practiceCompleted: games.filter((g) => g.mode === 'practice').length,
    streak,
    byLength,
    week,
  };
}
