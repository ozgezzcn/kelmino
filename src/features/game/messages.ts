import type { MinoExpression } from '@/components/Mino';
import type { EvaluatedGuess, GameMode, GameStatus } from '@/game/types';
import { en, type Messages } from '@/i18n/en';
import type { FeedbackError } from '@/store/gameStore';

import type { Density } from './layout';

export interface HelperInput {
  readonly mode: GameMode;
  readonly status: GameStatus;
  /** Guesses whose reveal has finished (the row being turned is not counted yet). */
  readonly guesses: readonly EvaluatedGuess[];
  readonly maxAttempts: number;
  readonly wordLength: number;
  readonly error: FeedbackError | undefined;
  /** Letters still missing when an incomplete guess was submitted. */
  readonly missing: number;
  /**
   * Games with hints (Easy, Normal, dailies from help rules 2): what the board and the hints already
   * show. Without it (Hard, classic games, older dailies) Mino keeps its classic lines.
   */
  readonly assist?: AssistInput;
  /** Faint letters appear for the first time: Mino explains them (once, see ghostTip.ts). */
  readonly ghostTip?: boolean;
}

/** A help just used, as the board now shows it (letters given here are already on screen). */
export type JustUsed =
  | { readonly kind: 'reveal' | 'first_free'; readonly position: number; readonly letter: string }
  | { readonly kind: 'eliminate'; readonly letters: readonly string[] }
  | { readonly kind: 'meaning' };

export interface AssistInput {
  /** The first letter the game started with (Easy), or null. */
  readonly firstLetter: string | null;
  /** Positions known: right in a guess, or given by a help. */
  readonly known: number;
  /** Hints usable right now (the number on the Hints button). */
  readonly available: number;
  readonly justUsed: JustUsed | null;
}

export interface HelperMessage {
  readonly text: string;
  readonly expression: MinoExpression;
  /** Mino suggests a hint: the Hints button is highlighted. Never opens anything by itself. */
  readonly suggest?: boolean;
}


/** Positions known to be right, counted once even when several guesses confirm them. */
export function lockedPositions(guesses: readonly EvaluatedGuess[]): Set<number> {
  const locked = new Set<number>();
  for (const guess of guesses) guess.feedback.forEach((f, i) => f === 'correct' && locked.add(i));
  return locked;
}

/** A letter the board shows is not in the word, typed again in the last guess. */
export function reusedAbsentLetter(guesses: readonly EvaluatedGuess[]): string | null {
  if (guesses.length < 2) return null;
  const earlier = guesses.slice(0, -1);
  const inWord = new Set<string>();
  const absent = new Set<string>();
  for (const g of earlier) {
    [...g.word].forEach((l, i) => (g.feedback[i] === 'absent' ? absent.add(l) : inWord.add(l)));
  }
  const last = guesses[guesses.length - 1]!;
  return [...last.word].find((l) => absent.has(l) && !inWord.has(l)) ?? null;
}

/** A letter the board shows is in the word but not in that place, put in the same place again. */
export function samePlaceLetter(guesses: readonly EvaluatedGuess[]): string | null {
  if (guesses.length < 2) return null;
  const last = guesses[guesses.length - 1]!;
  for (const g of guesses.slice(0, -1)) {
    for (let i = 0; i < g.word.length; i++) {
      if (g.feedback[i] === 'present' && last.word[i] === g.word[i] && last.feedback[i] !== 'correct') return g.word[i]!;
    }
  }
  return null;
}

/** Letters shown in the word and positions shown right after the first `count` guesses. */
function clues(guesses: readonly EvaluatedGuess[], count: number): Set<string> {
  const set = new Set<string>();
  for (const g of guesses.slice(0, count)) {
    [...g.word].forEach((l, i) => {
      if (g.feedback[i] !== 'absent') set.add(l);
      if (g.feedback[i] === 'correct') set.add(`${i}`);
    });
  }
  return set;
}

/** The last two guesses showed nothing new (no new letter in the word, no new right place). */
export function noProgress(guesses: readonly EvaluatedGuess[]): boolean {
  const n = guesses.length;
  if (n < 3) return false;
  return clues(guesses, n).size === clues(guesses, n - 2).size;
}

/**
 * Mino's line, derived only from what the board already shows: it never adds a hint
 * about the hidden word, and it never names colours (colour-blind mode changes them).
 * Compact screens get the short wording, which always fits one line. The text is in the
 * interface language; the game language plays no part in it.
 */
export function helperMessage(input: HelperInput, density: Density, m: Messages = en): HelperMessage {
  const short = density === 'compact';
  const pick = ([regular, compact]: readonly [string, string]) => (short ? compact : regular);
  const say = m.game.mino;
  const { guesses } = input;

  if (input.status === 'won') return { text: pick(say.won), expression: 'celebrating' };
  if (input.status === 'lost') return { text: pick(say.lost), expression: 'encouraging' };
  // Storage failed: nothing was saved or spent, and the row is still there to retry.
  if (input.error === 'STORAGE') return { text: pick(say.storage), expression: 'thinking' };
  if (input.error === 'WORD_NOT_FOUND') return { text: pick(say.notFound), expression: 'thinking' };
  if (input.error === 'INVALID_LENGTH' && input.missing > 0) return { text: say.missing(input.missing), expression: 'curious' };

  if (input.ghostTip) return { text: pick(say.ghostTip), expression: 'curious' };
  if (input.assist) return assistMessage(input, input.assist, pick, say);

  if (guesses.length === 0) {
    return input.mode === 'daily'
      ? { text: pick(say.startDaily), expression: 'idle' }
      : { text: pick(say.startPractice(input.wordLength)), expression: 'idle' };
  }
  if (input.maxAttempts - guesses.length === 1) return { text: pick(say.lastChance), expression: 'surprised' };

  const last = guesses[guesses.length - 1]!;
  const lockedNow = lockedPositions(guesses);
  const lockedBefore = lockedPositions(guesses.slice(0, -1));
  if (lockedNow.size > lockedBefore.size) return { text: say.locked(lockedNow.size), expression: 'happy' };
  if (guesses.length === 1) return { text: pick(say.goodStart), expression: 'happy' };
  if (last.feedback.includes('present')) return { text: pick(say.close), expression: 'curious' };
  if (last.feedback.includes('correct')) return { text: pick(say.steady), expression: 'happy' };
  return { text: pick(say.fresh), expression: 'encouraging' };
}

/**
 * Practice with a difficulty: the classic lines plus what the hints and the board add. Every
 * letter named here is already on screen (a reveal, a removed key, the player's own guesses), so
 * nothing about the hidden word is given away. A hint is only ever suggested, never used.
 */
function assistMessage(
  input: HelperInput,
  a: AssistInput,
  pick: (pair: readonly [string, string]) => string,
  say: Messages['game']['mino'],
): HelperMessage {
  const { guesses } = input;
  const canHint = a.available > 0;
  const used = a.justUsed;
  if (used) {
    if (used.kind === 'eliminate') return { text: pick(say.usedEliminate(used.letters.join(', '), used.letters.length)), expression: 'happy' };
    if (used.kind === 'meaning') return { text: pick(say.usedMeaning), expression: 'curious' };
    return { text: pick(say.usedReveal(used.position + 1, used.letter)), expression: 'happy' };
  }
  if (guesses.length === 0) {
    if (a.firstLetter) return { text: pick(say.startFirst(a.firstLetter)), expression: 'idle' };
    return input.mode === 'daily'
      ? { text: pick(say.startDailyHints), expression: 'idle' }
      : { text: pick(say.startPractice(input.wordLength)), expression: 'idle' };
  }
  const left = input.maxAttempts - guesses.length;
  if (a.known === input.wordLength - 1) return { text: pick(say.oneLeft), expression: 'curious' };
  if (left === 1) return { text: pick(say.lastChance), expression: 'surprised' };
  if (left === 2 && canHint) return { text: pick(say.twoLeftHint), expression: 'curious', suggest: true };
  const reused = reusedAbsentLetter(guesses);
  if (reused) return { text: pick(say.reusedAbsent(reused)), expression: 'thinking' };
  const same = samePlaceLetter(guesses);
  if (same) return { text: pick(say.samePlace(same)), expression: 'thinking' };
  const last = guesses[guesses.length - 1]!;
  if (guesses.length === 1 && last.feedback.every((f) => f === 'absent') && canHint) {
    return { text: pick(say.noMatchHint), expression: 'encouraging', suggest: true };
  }
  if (noProgress(guesses) && canHint) return { text: pick(say.stuck), expression: 'thinking', suggest: true };

  const lockedNow = lockedPositions(guesses);
  if (lockedNow.size > lockedPositions(guesses.slice(0, -1)).size) return { text: say.locked(lockedNow.size), expression: 'happy' };
  if (guesses.length === 1) return { text: pick(say.goodStart), expression: 'happy' };
  // Alternate wordings so the same line does not repeat guess after guess.
  const again = guesses.length % 2 === 1;
  if (last.feedback.includes('present')) return { text: pick(again ? say.closeAgain : say.close), expression: 'curious' };
  if (last.feedback.includes('correct')) return { text: pick(again ? say.steadyAgain : say.steady), expression: 'happy' };
  return { text: pick(say.fresh), expression: 'encouraging' };
}
