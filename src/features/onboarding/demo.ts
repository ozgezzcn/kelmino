import { evaluateGuess } from '@/game/evaluate';
import type { GameLanguage } from '@/game/language';
import type { LetterFeedback } from '@/game/types';

/**
 * Introduction content, in the game language the player picks. The daily is always five
 * letters, so a four-letter demo round and a six-letter sample word can never be (or become)
 * a daily answer. Nothing here is saved: no game, no statistics, no collection entry.
 */
export interface DemoContent {
  /** The hidden word of the demo round (four letters). */
  readonly target: string;
  readonly guesses: readonly [string, string];
  /** The sample word on the "keep your words" card (six letters). */
  readonly word: string;
}

export const DEMO: Readonly<Record<GameLanguage, DemoContent>> = {
  en: { target: 'MOON', guesses: ['MINT', 'MOON'], word: 'bright' },
  // ŞİŞE / İŞTE shows all three colours and Turkish letters (Ş, İ) on the first row.
  tr: { target: 'ŞİŞE', guesses: ['İŞTE', 'ŞİŞE'], word: 'kelime' },
};

export interface DemoRow {
  readonly word: string;
  readonly feedback: readonly LetterFeedback[];
}

/** Rows scored by the real game engine. */
export function demoRows(language: GameLanguage): readonly DemoRow[] {
  const d = DEMO[language];
  return d.guesses.map((word) => ({ word, feedback: evaluateGuess(d.target, word) }));
}

/** The introduction's screens, in order: hello, the game language, the clues, keeping words. */
export const ONBOARDING_FLOW = ['welcome', 'language', 'clues', 'keep'] as const;
export const ONBOARDING_STEPS = ONBOARDING_FLOW.length;
