import type { DailyPuzzle } from './daily';
import { HELP_RULES_VERSION, type Difficulty } from './difficulty';
import type { Dictionary } from './dictionary';
import { createGame } from './engine';
import type { GameLanguage } from './language';
import { initialHelpEvents } from './help';
import { pickFromPool, pickPracticeTarget, type RandomSource } from './practice';
import { DAILY_WORD_LENGTH } from './rules';
import type { GameState } from './types';

/** A new practice game of `wordLength`, avoiding `previous` as the answer; null without words. */
export function createPracticeGame(
  dictionary: Dictionary,
  wordLength: number,
  random: RandomSource,
  previous?: string,
): GameState | null {
  const target = pickPracticeTarget(dictionary, wordLength, random, previous);
  if (target === null) return null;
  const game = createGame({ mode: 'practice', target, language: dictionary.language ?? 'en' });
  return game.ok ? game.value : null;
}

export interface PracticeOptions {
  /** Answers of this difficulty and length (see practicePool). */
  readonly pool: readonly string[];
  readonly wordLength: number;
  readonly difficulty: Difficulty;
  readonly language: GameLanguage;
  readonly random: RandomSource;
  /** Recent practice answers of this language and length, newest first. */
  readonly recent?: readonly string[];
}

/**
 * A new practice game at a difficulty: the word comes from its pool (recent words avoided) and
 * the game starts with its helps (the first letter on Easy up to seven letters). Null without words.
 */
export function createDifficultyPracticeGame(o: PracticeOptions): GameState | null {
  const target = pickFromPool(o.pool.filter((w) => w.length === o.wordLength), o.random, o.recent);
  if (target === null) return null;
  const help = { difficulty: o.difficulty, rulesVersion: HELP_RULES_VERSION, events: initialHelpEvents(o.difficulty, o.wordLength) };
  const game = createGame({ mode: 'practice', target, language: o.language, help });
  return game.ok ? game.value : null;
}

/**
 * The game for a daily puzzle; null if the schedule word is unusable. The daily has no level: it
 * is started under the current help rules (2+: one reveal, one removal, one meaning hint, all
 * optional). Dailies started before keep their own rules (0: no helps) until they end.
 */
export function createDailyGame(puzzle: DailyPuzzle, language: GameLanguage = 'en'): GameState | null {
  if (puzzle.word.length !== DAILY_WORD_LENGTH) return null;
  const help = { difficulty: 'classic' as const, rulesVersion: HELP_RULES_VERSION, events: [] };
  const game = createGame({ mode: 'daily', target: puzzle.word, puzzleId: puzzle.id, language, help });
  return game.ok ? game.value : null;
}
