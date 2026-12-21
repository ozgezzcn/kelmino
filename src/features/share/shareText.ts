import type { GameLanguage } from '@/game/language';
import type { LetterFeedback } from '@/game/types';
import { en, type Messages } from '@/i18n/en';

export interface ShareInput {
  readonly mode: 'daily' | 'practice';
  /** The game's language (not the interface's): "Kelmino TR #350" and "Kelmino EN #350" are different puzzles. */
  readonly language: GameLanguage;
  /** Daily number, e.g. 350. */
  readonly puzzleNumber: number | null;
  readonly wordLength: number;
  readonly maxAttempts: number;
  readonly won: boolean;
  /** Feedback of each submitted guess, in order. Words themselves are never passed in. */
  readonly rows: readonly (readonly LetterFeedback[])[];
  /** Colour-blind mode: orange/blue squares, matching the in-game colours. */
  readonly accessibleColors: boolean;
  /** Hints used (a count only: never which letters, the meaning or a translation). */
  readonly hints?: number;
}

const SQUARES = {
  standard: { correct: '🟩', present: '🟨', absent: '⬜' },
  accessible: { correct: '🟧', present: '🟦', absent: '⬜' },
} as const;

/**
 * Spoiler-free result text built from feedback only: no answer, no guessed words, no
 * names, ids or links. A loss is "X/6". The daily title is the same in every interface
 * language ("Kelmino TR #350 — 3/6"), so a shared result reads the same for everyone.
 */
export function buildShareText(input: ShareInput, m: Messages = en): string {
  const squares = input.accessibleColors ? SQUARES.accessible : SQUARES.standard;
  const score = `${input.won ? input.rows.length : 'X'}/${input.maxAttempts}`;
  const code = input.language.toUpperCase();
  const title =
    input.mode === 'daily' && input.puzzleNumber !== null
      ? `Kelmino ${code} #${input.puzzleNumber} — ${score}`
      : m.share.practice(code, input.wordLength, score);
  const grid = input.rows.map((row) => row.map((f) => squares[f]).join(''));
  const hints = input.hints ?? 0;
  return [title, ...(hints > 0 ? [m.share.hints(hints)] : []), '', ...grid].join('\n');
}
