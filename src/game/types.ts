import type { GameHelp } from './help';
import type { GameLanguage } from './language';

/** Feedback for one letter of an evaluated guess. */
export type LetterFeedback = 'correct' | 'present' | 'absent';

/** Keyboard key state: a letter that has not been evaluated yet is `unused`. */
export type KeyState = LetterFeedback | 'unused';

export type GameStatus = 'playing' | 'won' | 'lost';

export type GameMode = 'daily' | 'practice';

/** Domain error codes. Returned as values, never thrown, so the UI decides how to present them. */
export type GameErrorCode =
  | 'INVALID_LENGTH'
  | 'INVALID_CHARACTER'
  | 'WORD_NOT_FOUND'
  | 'GAME_FINISHED'
  | 'INPUT_FULL'
  | 'INPUT_EMPTY';

export type Result<T, E extends string = GameErrorCode> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export interface GameRules {
  readonly wordLength: number;
  readonly maxAttempts: number;
}

export interface EvaluatedGuess {
  readonly word: string;
  readonly feedback: readonly LetterFeedback[];
}

/**
 * Immutable game state. `currentInput` (the row being typed) is kept apart from
 * `guesses` (rows already evaluated). Status is derived from the guesses, never stored.
 * The state holds no animation data.
 */
export interface GameState {
  readonly mode: GameMode;
  readonly rules: GameRules;
  readonly target: string;
  readonly guesses: readonly EvaluatedGuess[];
  readonly currentInput: string;
  /** Daily puzzle identity (`<datasetVersion>#<number>`); undefined for practice. */
  readonly puzzleId?: string;
  /** Game language (alphabet, dictionary, schedule). Missing on games saved before Turkish was added: English. */
  readonly language?: GameLanguage;
  /**
   * Practice difficulty and the helps used, in order. Missing on dailies and on games saved before
   * difficulties existed: those are classic games with no helps.
   */
  readonly help?: GameHelp;
}
