import type { LetterFeedback } from './types';

/**
 * Two-pass evaluation that handles repeated letters.
 *
 * Pass 1 marks letters in the right position as `correct`; every target letter that
 * was not matched exactly goes into a remaining-count table.
 * Pass 2 walks the other guess letters left to right: a letter is `present` only while
 * the table still has an unused copy of it (and consumes that copy), otherwise `absent`.
 * A target letter is therefore never credited twice.
 *
 * Both words must already be normalized (A–Z) and have the same length.
 */
export function evaluateGuess(target: string, guess: string): LetterFeedback[] {
  if (target.length !== guess.length) {
    throw new RangeError(`evaluateGuess: length mismatch (${target.length} vs ${guess.length})`);
  }
  const feedback: LetterFeedback[] = new Array<LetterFeedback>(guess.length).fill('absent');
  const remaining = new Map<string, number>();

  for (let i = 0; i < guess.length; i++) {
    const t = target.charAt(i);
    if (guess.charAt(i) === t) feedback[i] = 'correct';
    else remaining.set(t, (remaining.get(t) ?? 0) + 1);
  }

  for (let i = 0; i < guess.length; i++) {
    if (feedback[i] === 'correct') continue;
    const g = guess.charAt(i);
    const left = remaining.get(g) ?? 0;
    if (left > 0) {
      feedback[i] = 'present';
      remaining.set(g, left - 1);
    }
  }
  return feedback;
}

export function isSolved(feedback: readonly LetterFeedback[]): boolean {
  return feedback.length > 0 && feedback.every((f) => f === 'correct');
}
