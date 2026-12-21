import { createDictionary, type Dictionary } from './dictionary';
import {
  addLetter,
  createGame,
  getGameStatus,
  getRemainingAttempts,
  isValidGuess,
  removeLetter,
  submitGuess,
} from './engine';
import { deriveKeyboardState, getKeyState } from './keyboard';
import { attemptsForLength, getRulesForLength, MAX_WORD_LENGTH, MIN_WORD_LENGTH, SUPPORTED_WORD_LENGTHS } from './rules';
import type { GameState, LetterFeedback, Result } from './types';

const dict: Dictionary = createDictionary({
  version: 'test',
  answers: ['BLOOM', 'OWL', 'DICTIONARY', 'APPLE'],
  acceptedGuesses: ['ROBOT', 'BOOST', 'CRAZY', 'LOW', 'ART', 'ALLEY', 'PAPAL', 'LIGHT', 'SPARK', 'STORM', 'OPERATIONS'],
});

function unwrap<T, E extends string>(r: Result<T, E>): T {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return r.value;
}

function start(target = 'BLOOM'): GameState {
  return unwrap(createGame({ mode: 'practice', target }));
}

function type(state: GameState, word: string): GameState {
  return Array.from(word).reduce((s, ch) => unwrap(addLetter(s, ch)), state);
}

function play(state: GameState, word: string): GameState {
  return unwrap(submitGuess(type(state, word), dict));
}

/** Deep-freezes so any mutation attempt throws in strict mode. */
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

describe('rules', () => {
  it('maps every supported length to its attempts (game design: 3–6 → 6, 7–8 → 7, 9–10 → 8)', () => {
    const attempts = SUPPORTED_WORD_LENGTHS.map((len) => unwrap(getRulesForLength(len)).maxAttempts);
    expect(SUPPORTED_WORD_LENGTHS).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
    expect(attempts).toEqual([6, 6, 6, 6, 7, 7, 8, 8]);
  });
  it.each([0, 2, 11, -5, 4.5, Number.NaN])('rejects length %p', (len) => {
    expect(getRulesForLength(len)).toEqual({ ok: false, error: 'INVALID_LENGTH' });
  });
  it('exposes min and max', () => {
    expect([MIN_WORD_LENGTH, MAX_WORD_LENGTH]).toEqual([3, 10]);
  });
});

describe('createGame', () => {
  it('normalizes the target and derives rules', () => {
    const g = start(' bloom ');
    expect(g).toMatchObject({ target: 'BLOOM', rules: { wordLength: 5, maxAttempts: 6 }, guesses: [], currentInput: '' });
    expect(getGameStatus(g)).toBe('playing');
    expect(getRemainingAttempts(g)).toBe(6);
    expect('puzzleId' in g).toBe(false);
  });
  it('keeps the daily puzzle id', () => {
    expect(unwrap(createGame({ mode: 'daily', target: 'BLOOM', puzzleId: 'v1#5' })).puzzleId).toBe('v1#5');
  });
  it('rejects unsupported lengths and characters', () => {
    expect(createGame({ mode: 'practice', target: 'AB' })).toEqual({ ok: false, error: 'INVALID_LENGTH' });
    expect(createGame({ mode: 'practice', target: 'ABCDEFGHIJK' })).toEqual({ ok: false, error: 'INVALID_LENGTH' });
    expect(createGame({ mode: 'practice', target: 'BLO0M' })).toEqual({ ok: false, error: 'INVALID_CHARACTER' });
    expect(createGame({ mode: 'practice', target: '' })).toEqual({ ok: false, error: 'INVALID_LENGTH' });
  });
});

describe('input', () => {
  it('adds upper-cased letters and refuses past the word length', () => {
    const full = type(start(), 'blo' + 'OM');
    expect(full.currentInput).toBe('BLOOM');
    expect(addLetter(full, 'A')).toEqual({ ok: false, error: 'INPUT_FULL' });
  });
  it.each(['1', ' ', 'İ', 'ı', 'é', 'AB', '', '-'])('rejects %p', (ch) => {
    expect(addLetter(start(), ch)).toEqual({ ok: false, error: 'INVALID_CHARACTER' });
  });
  it('removes the last letter and reports an empty row', () => {
    const s = type(start(), 'BL');
    expect(unwrap(removeLetter(s)).currentInput).toBe('B');
    expect(removeLetter(start())).toEqual({ ok: false, error: 'INPUT_EMPTY' });
  });
});

describe('submitGuess', () => {
  it('rejects an empty or short row without using an attempt', () => {
    expect(submitGuess(start(), dict)).toEqual({ ok: false, error: 'INVALID_LENGTH' });
    expect(submitGuess(type(start(), 'BLO'), dict)).toEqual({ ok: false, error: 'INVALID_LENGTH' });
  });
  it('rejects a word that is not accepted, keeping attempts', () => {
    const s = type(start(), 'ZZZZZ');
    expect(submitGuess(s, dict)).toEqual({ ok: false, error: 'WORD_NOT_FOUND' });
    expect(getRemainingAttempts(s)).toBe(6);
  });
  it('evaluates, clears the input and keeps playing', () => {
    const s = play(start(), 'ROBOT');
    expect(s.guesses).toEqual([{ word: 'ROBOT', feedback: ['absent', 'present', 'present', 'correct', 'absent'] }]);
    expect(s.currentInput).toBe('');
    expect(getRemainingAttempts(s)).toBe(5);
    expect(getGameStatus(s)).toBe('playing');
  });
  it('wins on a correct guess', () => {
    const s = play(start(), 'BLOOM');
    expect(getGameStatus(s)).toBe('won');
    expect(getRemainingAttempts(s)).toBe(5);
  });
  it('wins on the last attempt', () => {
    let s = start();
    for (let i = 0; i < 5; i++) s = play(s, 'CRAZY');
    expect(getRemainingAttempts(s)).toBe(1);
    s = play(s, 'BLOOM');
    expect(getGameStatus(s)).toBe('won');
    expect(getRemainingAttempts(s)).toBe(0);
  });
  it('loses after the last wrong attempt and never exceeds the maximum', () => {
    let s = start();
    for (let i = 0; i < 6; i++) s = play(s, 'CRAZY');
    expect(getGameStatus(s)).toBe('lost');
    expect(s.guesses).toHaveLength(6);
    expect(getRemainingAttempts(s)).toBe(0);
  });
  it('refuses all input once finished', () => {
    const won = play(start(), 'BLOOM');
    expect(addLetter(won, 'A')).toEqual({ ok: false, error: 'GAME_FINISHED' });
    expect(removeLetter(won)).toEqual({ ok: false, error: 'GAME_FINISHED' });
    expect(submitGuess(won, dict)).toEqual({ ok: false, error: 'GAME_FINISHED' });
  });
  it('a second submit of the resulting state does not consume another attempt', () => {
    const typed = type(start(), 'ROBOT');
    const once = unwrap(submitGuess(typed, dict));
    expect(submitGuess(once, dict)).toEqual({ ok: false, error: 'INVALID_LENGTH' });
    expect(once.guesses).toHaveLength(1);
  });
  it('submitting the same prior state twice yields identical results (pure)', () => {
    const typed = type(start(), 'ROBOT');
    expect(submitGuess(typed, dict)).toEqual(submitGuess(typed, dict));
  });
  it('supports every length from 3 to 10', () => {
    const owl = play(start('OWL'), 'LOW');
    expect(owl.guesses[0]?.feedback).toEqual(['present', 'present', 'present']);
    const dictionary = play(start('DICTIONARY'), 'OPERATIONS');
    expect(dictionary.guesses[0]?.feedback).toHaveLength(10);
    expect(getRemainingAttempts(dictionary)).toBe(7);
  });
});

describe('immutability', () => {
  it('never mutates the previous state', () => {
    const s0 = freeze(type(start(), 'ROBO'));
    const snapshot = JSON.stringify(s0);
    const s1 = freeze(unwrap(addLetter(s0, 'T')));
    unwrap(removeLetter(s0));
    const s2 = unwrap(submitGuess(s1, dict));
    expect(JSON.stringify(s0)).toBe(snapshot);
    expect(s1.currentInput).toBe('ROBOT');
    expect(s1.guesses).toHaveLength(0);
    expect(s2.guesses).not.toBe(s1.guesses);
  });
});

describe('isValidGuess', () => {
  it('normalizes and validates', () => {
    expect(isValidGuess(' robot ', 5, dict)).toEqual({ ok: true, value: 'ROBOT' });
    expect(isValidGuess('robo', 5, dict)).toEqual({ ok: false, error: 'INVALID_LENGTH' });
    expect(isValidGuess('robots', 5, dict)).toEqual({ ok: false, error: 'INVALID_LENGTH' });
    expect(isValidGuess('rob0t', 5, dict)).toEqual({ ok: false, error: 'INVALID_CHARACTER' });
    expect(isValidGuess('qwert', 5, dict)).toEqual({ ok: false, error: 'WORD_NOT_FOUND' });
    expect(isValidGuess('', 5, dict)).toEqual({ ok: false, error: 'INVALID_LENGTH' });
  });
});

describe('keyboard state', () => {
  const row = (word: string, feedback: string) => ({
    word,
    feedback: Array.from(feedback, (c): LetterFeedback => (c === 'C' ? 'correct' : c === 'P' ? 'present' : 'absent')),
  });

  it('is unused before any guess', () => {
    expect(getKeyState(deriveKeyboardState([]), 'A')).toBe('unused');
  });
  it('present then correct → correct', () => {
    const k = deriveKeyboardState([row('OXXXX', 'PAAAA'), row('XOXXX', 'ACAAA')]);
    expect(getKeyState(k, 'O')).toBe('correct');
  });
  it('correct then absent in a later guess stays correct', () => {
    const k = deriveKeyboardState([row('BXXXX', 'CAAAA'), row('XXXXB', 'AAAAA')]);
    expect(getKeyState(k, 'B')).toBe('correct');
  });
  it('present and absent in the same guess → present', () => {
    // target BLOOM, guess LLAMA: first L present, second L absent
    const k = deriveKeyboardState([row('LLAMA', 'PAPAP')]);
    expect(getKeyState(k, 'L')).toBe('present');
  });
  it('correct and present for the same letter → correct', () => {
    const k = deriveKeyboardState([row('OOXXX', 'PCAAA')]);
    expect(getKeyState(k, 'O')).toBe('correct');
  });
  it('matches the board after a real game (BLOOM)', () => {
    const s = play(play(start(), 'ROBOT'), 'BOOST');
    const k = deriveKeyboardState(s.guesses);
    expect(Object.fromEntries('ROBTS'.split('').map((l) => [l, getKeyState(k, l)]))).toEqual({
      R: 'absent', O: 'correct', B: 'correct', T: 'absent', S: 'absent',
    });
    // every board cell's feedback never outranks its key
    const rank = { unused: 0, absent: 1, present: 2, correct: 3 } as const;
    for (const g of s.guesses) {
      g.feedback.forEach((f, i) => expect(rank[getKeyState(k, g.word.charAt(i))]).toBeGreaterThanOrEqual(rank[f]));
    }
  });
});

describe('attemptsForLength (UI labels)', () => {
  it('gives the tries per length from the same tiers, 0 when unsupported', () => {
    expect([3, 4, 5, 6, 7, 8, 9, 10].map(attemptsForLength)).toEqual([6, 6, 6, 6, 7, 7, 8, 8]);
    expect(attemptsForLength(2)).toBe(0);
    expect(attemptsForLength(11)).toBe(0);
  });
});
