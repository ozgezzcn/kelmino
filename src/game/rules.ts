import type { GameRules, Result } from './types';

export const MIN_WORD_LENGTH = 3;
export const MAX_WORD_LENGTH = 10;

export const SUPPORTED_WORD_LENGTHS: readonly number[] = Array.from(
  { length: MAX_WORD_LENGTH - MIN_WORD_LENGTH + 1 },
  (_, i) => MIN_WORD_LENGTH + i,
);

/**
 * Attempts per word length (game design): 3–6 → 6, 7–8 → 7, 9–10 → 8.
 * Tiers are checked in order; the first tier whose `upTo` covers the length wins.
 */
const ATTEMPT_TIERS: readonly { readonly upTo: number; readonly attempts: number }[] = [
  { upTo: 6, attempts: 6 },
  { upTo: 8, attempts: 7 },
  { upTo: MAX_WORD_LENGTH, attempts: 8 },
];

/** Daily Challenge v1: one shared 5-letter word per UTC day. */
export const DAILY_WORD_LENGTH = 5;

export function isSupportedLength(length: number): boolean {
  return Number.isInteger(length) && length >= MIN_WORD_LENGTH && length <= MAX_WORD_LENGTH;
}

export function getRulesForLength(wordLength: number): Result<GameRules, 'INVALID_LENGTH'> {
  if (!isSupportedLength(wordLength)) return { ok: false, error: 'INVALID_LENGTH' };
  const tier = ATTEMPT_TIERS.find((t) => wordLength <= t.upTo);
  if (!tier) return { ok: false, error: 'INVALID_LENGTH' };
  return { ok: true, value: { wordLength, maxAttempts: tier.attempts } };
}

/**
 * Version of the scoring rules (evaluation + attempts). Stored with every game, so a
 * saved game is always re-scored with the rules it was played under.
 */
export const RULES_VERSION = 1;

/** Tries for a supported length (0 for an unsupported one): the single source for UI labels. */
export function attemptsForLength(wordLength: number): number {
  const rules = getRulesForLength(wordLength);
  return rules.ok ? rules.value.maxAttempts : 0;
}
