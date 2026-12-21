import type { LibraryState } from '@/features/game/gameService';
import type { LetterFeedback } from '@/game/types';
import type { StoredGame } from '@/persistence/records';
import { en, type Messages } from '@/i18n/en';

/**
 * What the start screen shows, derived from the saved games only (pure, so every state
 * is tested without rendering). Nothing here contains an answer or a guessed letter.
 */
export type DailyHero =
  | { readonly kind: 'new' }
  | { readonly kind: 'playing'; readonly used: number; readonly maxAttempts: number }
  | { readonly kind: 'won'; readonly attempts: number; readonly maxAttempts: number }
  | { readonly kind: 'lost'; readonly maxAttempts: number }
  | {
      readonly kind: 'unavailable';
      readonly reason: 'storage' | 'schedule' | 'record';
      /** Only a storage failure can be fixed by trying again. */
      readonly canRetry: boolean;
    };

export function dailyHero(library: Pick<LibraryState, 'todayDaily' | 'dailyBlocked'>): DailyHero {
  if (library.dailyBlocked !== null) {
    return { kind: 'unavailable', reason: library.dailyBlocked, canRetry: library.dailyBlocked === 'storage' };
  }
  const daily = library.todayDaily;
  if (!daily) return { kind: 'new' };
  const { guesses, rules } = daily.game;
  if (daily.status === 'won') return { kind: 'won', attempts: guesses.length, maxAttempts: rules.maxAttempts };
  if (daily.status === 'lost') return { kind: 'lost', maxAttempts: rules.maxAttempts };
  return { kind: 'playing', used: guesses.length, maxAttempts: rules.maxAttempts };
}

export interface ResumeCard {
  readonly wordLength: number;
  readonly used: number;
  readonly maxAttempts: number;
  /** "7 letters · 3 of 7 tries" */
  readonly summary: string;
  /** Colours of the rows played so far (no letters): a preview that cannot reveal the answer. */
  readonly rows: readonly (readonly LetterFeedback[])[];
}

export function resumeCard(stored: StoredGame | null, m: Messages = en): ResumeCard | null {
  if (!stored || stored.status !== 'playing') return null;
  const { rules, guesses } = stored.game;
  return {
    wordLength: rules.wordLength,
    used: guesses.length,
    maxAttempts: rules.maxAttempts,
    summary: m.home.resumeSummary(rules.wordLength, guesses.length, rules.maxAttempts),
    rows: guesses.map((g) => g.feedback),
  };
}

/** Puzzle number of a stored daily ("en-1+daily-1#351" → 351), or null. */
export function dailyNumber(stored: StoredGame | null): number | null {
  const n = Number(stored?.game.puzzleId?.split('#')[1]);
  return Number.isInteger(n) && n > 0 ? n : null;
}
