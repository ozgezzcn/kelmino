import type { Dictionary } from './dictionary';
import type { GameHelp } from './help';
import { evaluateGuess, isSolved } from './evaluate';
import { languageProfile, type GameLanguage } from './language';
import { getRulesForLength } from './rules';
import type { GameErrorCode, GameMode, GameState, GameStatus, Result } from './types';

export interface CreateGameOptions {
  readonly mode: GameMode;
  readonly target: string;
  readonly puzzleId?: string;
  /** Defaults to English; non-English games carry their language in the state. */
  readonly language?: GameLanguage;
  /** Practice difficulty and helps; omitted for classic games (every daily). */
  readonly help?: GameHelp;
}

/** Starts a game for `target`; the rules come from the target's length. */
export function createGame(options: CreateGameOptions): Result<GameState, 'INVALID_LENGTH' | 'INVALID_CHARACTER'> {
  const normalized = languageProfile(options.language).normalizeWord(options.target);
  if (!normalized.ok) return normalized;
  const rules = getRulesForLength(normalized.value.length);
  if (!rules.ok) return rules;
  return {
    ok: true,
    value: {
      mode: options.mode,
      rules: rules.value,
      target: normalized.value,
      guesses: [],
      currentInput: '',
      ...(options.puzzleId === undefined ? {} : { puzzleId: options.puzzleId }),
      ...(options.language === undefined || options.language === 'en' ? {} : { language: options.language }),
      ...(options.help === undefined ? {} : { help: options.help }),
    },
  };
}

export function getGameStatus(state: GameState): GameStatus {
  const last = state.guesses[state.guesses.length - 1];
  if (last && isSolved(last.feedback)) return 'won';
  if (state.guesses.length >= state.rules.maxAttempts) return 'lost';
  return 'playing';
}

export function getRemainingAttempts(state: GameState): number {
  return Math.max(0, state.rules.maxAttempts - state.guesses.length);
}

export function addLetter(state: GameState, letter: string): Result<GameState> {
  if (getGameStatus(state) !== 'playing') return { ok: false, error: 'GAME_FINISHED' };
  const normalized = languageProfile(state.language).normalizeLetter(letter);
  if (normalized === null) return { ok: false, error: 'INVALID_CHARACTER' };
  if (state.currentInput.length >= state.rules.wordLength) return { ok: false, error: 'INPUT_FULL' };
  return { ok: true, value: { ...state, currentInput: state.currentInput + normalized } };
}

export function removeLetter(state: GameState): Result<GameState> {
  if (getGameStatus(state) !== 'playing') return { ok: false, error: 'GAME_FINISHED' };
  if (state.currentInput.length === 0) return { ok: false, error: 'INPUT_EMPTY' };
  return { ok: true, value: { ...state, currentInput: state.currentInput.slice(0, -1) } };
}

/** Normalizes and validates a complete guess against the length and the accepted-guess list. */
export function isValidGuess(
  word: string,
  wordLength: number,
  dictionary: Dictionary,
  language?: GameLanguage,
): Result<string, 'INVALID_LENGTH' | 'INVALID_CHARACTER' | 'WORD_NOT_FOUND'> {
  const normalized = languageProfile(language ?? dictionary.language).normalizeWord(word);
  if (!normalized.ok) return normalized;
  if (normalized.value.length !== wordLength) return { ok: false, error: 'INVALID_LENGTH' };
  if (!dictionary.isAccepted(normalized.value)) return { ok: false, error: 'WORD_NOT_FOUND' };
  return normalized;
}

/**
 * Evaluates the current input. An invalid guess returns an error and the caller keeps
 * the previous state, so no attempt is consumed. A successful submit clears the input,
 * so submitting the resulting state again fails with INVALID_LENGTH instead of
 * counting the same guess twice.
 */
export function submitGuess(state: GameState, dictionary: Dictionary): Result<GameState, GameErrorCode> {
  if (getGameStatus(state) !== 'playing') return { ok: false, error: 'GAME_FINISHED' };
  // A dictionary of another language can never score this game.
  if ((dictionary.language ?? 'en') !== (state.language ?? 'en')) return { ok: false, error: 'WORD_NOT_FOUND' };
  const guess = isValidGuess(state.currentInput, state.rules.wordLength, dictionary, state.language);
  if (!guess.ok) return guess;
  const evaluated = { word: guess.value, feedback: evaluateGuess(state.target, guess.value) };
  return { ok: true, value: { ...state, guesses: [...state.guesses, evaluated], currentInput: '' } };
}
