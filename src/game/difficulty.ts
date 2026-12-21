import type { GameMode } from './types';

/**
 * Practice difficulty (game design). It decides two things only: which answers a
 * practice word is chosen from, and which free helps the game offers. Guesses are never
 * limited by it, tries per length are the same at every level, and the daily is not affected.
 */
export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
export const DEFAULT_DIFFICULTY: Difficulty = 'easy';
export const isDifficulty = (v: unknown): v is Difficulty => v === 'easy' || v === 'normal' || v === 'hard';

/**
 * What a stored game was played under. `classic`: no helps at all — every daily, and every game
 * saved before difficulties existed (they finish with the rules they started with).
 */
export type GameDifficulty = Difficulty | 'classic';
export const isGameDifficulty = (v: unknown): v is GameDifficulty => isDifficulty(v) || v === 'classic';

/**
 * Version of the help rules below; saved with every game that has helps, and a game always
 * finishes with the rules it started with:
 *   0  no helps (classic games, and every daily started before help rules 2)
 *   1  practice helps: first letter, reveal, eliminate
 *   2  + one meaning hint (Easy, Normal) and the daily's helps (1 reveal, 1 eliminate, 1 meaning)
 */
export const HELP_RULES_VERSION = 2;

/** Letters one "eliminate" removes at most. */
export const ELIMINATE_PER_USE = 3;

export interface HelpAllowance {
  /** `auto`: the first letter is given at the start; `optional`: the player may show it once, free. */
  readonly firstLetter: 'auto' | 'optional' | 'none';
  readonly reveal: number;
  readonly eliminate: number;
  /** Meaning hints (help rules 2+). */
  readonly meaning: number;
}

const NONE: HelpAllowance = { firstLetter: 'none', reveal: 0, eliminate: 0, meaning: 0 };

/** The daily (help rules 2+): five letters, six tries, no first letter, one of each help. */
const DAILY: HelpAllowance = { firstLetter: 'none', reveal: 1, eliminate: 1, meaning: 1 };

/**
 * Easy: first letter given up to 7 letters (offered, free, on 8–10), 2 reveals and 2 eliminations
 * up to 5 letters, 1 + 1 from 6. Normal: 1 reveal, 1 elimination. From help rules 2 both add one
 * meaning hint. Hard and classic: nothing. Daily: nothing before help rules 2, then 1 + 1 + 1.
 */
export function helpAllowance(
  difficulty: GameDifficulty,
  wordLength: number,
  mode: GameMode = 'practice',
  rulesVersion: number = HELP_RULES_VERSION,
): HelpAllowance {
  if (!Number.isInteger(rulesVersion) || rulesVersion < 1 || rulesVersion > HELP_RULES_VERSION) return NONE;
  if (mode === 'daily') return rulesVersion >= 2 ? DAILY : NONE;
  const meaning = rulesVersion >= 2 ? 1 : 0;
  switch (difficulty) {
    case 'easy': {
      const short = wordLength <= 5;
      return { firstLetter: wordLength <= 7 ? 'auto' : 'optional', reveal: short ? 2 : 1, eliminate: short ? 2 : 1, meaning };
    }
    case 'normal':
      return { firstLetter: 'none', reveal: 1, eliminate: 1, meaning };
    default:
      return NONE;
  }
}

/** Some help exists at all (the Hints button is shown only then). */
export const offersHelp = (a: HelpAllowance): boolean => a.firstLetter !== 'none' || a.reveal > 0 || a.eliminate > 0 || a.meaning > 0;

/** Answer tier digits of one language (see scripts/difficulty): 1 Easy, 2 Normal, 3 Hard only. */
export interface DifficultyTiers {
  readonly wordlistVersion: string;
  readonly tiers: Readonly<Record<string, string>>;
}

const MAX_TIER: Record<Difficulty, string> = { easy: '1', normal: '2', hard: '3' };

/**
 * The answers of `length` a practice word of `difficulty` is chosen from, in list order.
 * The tiers must belong to the same word list (same version and length); if they do not,
 * every answer is used, so a mismatch can never leave a pool empty.
 */
export function practicePool(
  answers: readonly string[],
  difficulty: Difficulty,
  length: number,
  data: DifficultyTiers | null,
  wordlistVersion: string,
): readonly string[] {
  if (difficulty === 'hard' || !data || data.wordlistVersion !== wordlistVersion) return answers;
  const digits = data.tiers[String(length)];
  if (digits === undefined || digits.length !== answers.length) return answers;
  const max = MAX_TIER[difficulty];
  const pool = answers.filter((_, i) => (digits[i] ?? '3') <= max);
  return pool.length > 0 ? pool : answers;
}
