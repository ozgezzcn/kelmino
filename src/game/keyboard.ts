import type { EvaluatedGuess, KeyState, LetterFeedback } from './types';

const PRIORITY: Record<KeyState, number> = { unused: 0, absent: 1, present: 2, correct: 3 };

export type KeyboardState = Readonly<Record<string, LetterFeedback>>;

/**
 * Best feedback seen for every letter across all evaluated guesses
 * (correct > present > absent). Derived on demand from the guesses, so the board
 * and the keyboard can never disagree. Letters never evaluated are absent from the map.
 */
export function deriveKeyboardState(guesses: readonly EvaluatedGuess[]): KeyboardState {
  const states: Record<string, LetterFeedback> = {};
  for (const guess of guesses) {
    guess.feedback.forEach((feedback, i) => {
      const letter = guess.word.charAt(i);
      const current = states[letter];
      if (current === undefined || PRIORITY[feedback] > PRIORITY[current]) states[letter] = feedback;
    });
  }
  return states;
}

export function getKeyState(keyboard: KeyboardState, letter: string): KeyState {
  return keyboard[letter] ?? 'unused';
}
