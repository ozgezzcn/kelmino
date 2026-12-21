import { getDailyPuzzle } from '@/game/daily';
import { createDictionary } from '@/game/dictionary';
import { getGameStatus, getRemainingAttempts } from '@/game/engine';
import { createDailyGame, createDifficultyPracticeGame, createPracticeGame } from '@/game/newGame';
import type { GameState } from '@/game/types';

import { createGameStore } from './gameStore';

const dictionary = createDictionary({
  version: 'test',
  answers: ['BLOOM', 'SPARK', 'OCEAN', 'OWL'],
  acceptedGuesses: ['ROBOT', 'CRAZY'],
});
const schedule = { version: 'v1', words: ['BLOOM', 'SPARK', 'OCEAN'] };
const META = { id: 'g1', dailyDateUtc: null, revision: 0 };

function setup() {
  const store = createGameStore({ dictionary });
  const typeWord = (w: string) => Array.from(w).forEach((c) => store.getState().addLetter(c));
  const loadPractice = (length = 5, previous?: string) => {
    const game = createPracticeGame(dictionary, length, () => 0, previous);
    if (game) store.getState().load(game, META);
    return game;
  };
  return { store, typeWord, loadPractice };
}

describe('new games', () => {
  it('practice uses the injected random source and avoids an immediate repeat', () => {
    expect(createPracticeGame(dictionary, 5, () => 0)).toMatchObject({ mode: 'practice', target: 'BLOOM' });
    expect(createPracticeGame(dictionary, 5, () => 0, 'BLOOM')?.target).toBe('OCEAN');
  });
  it('reports when no word of a length exists', () => {
    expect(createPracticeGame(dictionary, 9, () => 0)).toBeNull();
  });
  it('daily: puzzle of the UTC day, with its id', () => {
    const puzzle = getDailyPuzzle(new Date('2026-01-02T00:00:01Z'), schedule)!;
    expect(createDailyGame(puzzle)).toMatchObject({ mode: 'daily', target: 'SPARK', puzzleId: 'v1#2', guesses: [] });
  });
  it('daily refuses a schedule word of the wrong length', () => {
    const puzzle = getDailyPuzzle(new Date('2026-01-01T12:00:00Z'), { version: 'bad', words: ['OWL'] })!;
    expect(createDailyGame(puzzle)).toBeNull();
  });
});

describe('gameStore', () => {
  it('plays a full game through the engine', () => {
    const { store, typeWord, loadPractice } = setup();
    loadPractice();
    typeWord('crazy');
    expect(store.getState().submitGuess()).toBe(true);
    typeWord('bloom');
    store.getState().submitGuess();
    const game = store.getState().game as GameState;
    expect(getGameStatus(game)).toBe('won');
    expect(getRemainingAttempts(game)).toBe(4);
    expect(store.getState().meta?.revision).toBe(2);
  });

  it('records rejected actions with a growing id and keeps the state', () => {
    const { store, typeWord, loadPractice } = setup();
    loadPractice();
    typeWord('zzzzz');
    const before = store.getState().game;
    expect(store.getState().submitGuess()).toBe(false);
    const first = store.getState().feedback;
    store.getState().submitGuess();
    expect(store.getState().feedback?.error).toBe('WORD_NOT_FOUND');
    expect(store.getState().feedback?.id).toBe((first?.id ?? 0) + 1);
    expect(store.getState().game).toBe(before);
  });

  it('a double submit evaluates the row once', () => {
    const { store, typeWord, loadPractice } = setup();
    loadPractice();
    typeWord('robot');
    store.getState().submitGuess();
    store.getState().submitGuess();
    expect(store.getState().game?.guesses).toHaveLength(1);
    expect(store.getState().feedback?.error).toBe('INVALID_LENGTH');
  });

  it('removes letters and ignores actions without a game', () => {
    const { store, typeWord, loadPractice } = setup();
    store.getState().addLetter('A');
    store.getState().removeLetter();
    expect(store.getState().submitGuess()).toBe(false);
    loadPractice(3);
    typeWord('ow');
    store.getState().removeLetter();
    expect(store.getState().game?.currentInput).toBe('O');
  });

  it('previewSubmit scores without changing anything; commit applies it', () => {
    const { store, typeWord, loadPractice } = setup();
    loadPractice();
    typeWord('robot');
    const before = store.getState().game;
    const preview = store.getState().previewSubmit();
    expect(preview.ok && preview.value.guesses).toHaveLength(1);
    expect(store.getState().game).toBe(before);
    if (!preview.ok) throw new Error('rejected');
    expect(store.getState().commit(store.getState().session, preview.value, 7)).toBe(true);
    expect(store.getState().game?.guesses).toHaveLength(1);
    expect(store.getState().meta?.revision).toBe(7);
  });

  it('a commit for an earlier session (late save) never touches the newly opened game', () => {
    const { store, typeWord, loadPractice } = setup();
    loadPractice();
    typeWord('robot');
    const preview = store.getState().previewSubmit();
    const oldSession = store.getState().session;
    loadPractice(5, 'BLOOM');
    if (!preview.ok) throw new Error('rejected');
    expect(store.getState().commit(oldSession, preview.value, 1)).toBe(false);
    expect(store.getState().game?.target).toBe('OCEAN');
    expect(store.getState().game?.guesses).toHaveLength(0);
  });

  it('loading a game starts a new session and clears feedback', () => {
    const { store, loadPractice } = setup();
    store.getState().reject('STORAGE');
    const before = store.getState().session;
    loadPractice();
    expect(store.getState().session).toBe(before + 1);
    expect(store.getState().feedback).toBeNull();
  });
});

describe('applyHelp', () => {
  it('adds a saved help to the game on screen, keeping the row being typed', () => {
    const { store, typeWord } = setup();
    const game = createDifficultyPracticeGame({ pool: ['BLOOM'], wordLength: 5, difficulty: 'normal', language: 'en', random: () => 0 })!;
    store.getState().load(game, META);
    const session = store.getState().session;
    typeWord('SP');
    expect(store.getState().applyHelp(session, { kind: 'reveal', position: 2, attempt: 0 }, 3)).toBe(true);
    expect(store.getState().game?.currentInput).toBe('SP');
    expect(store.getState().game?.help?.events).toEqual([{ kind: 'reveal', position: 2, attempt: 0 }]);
    expect(store.getState().meta?.revision).toBe(3);
    expect(getRemainingAttempts(store.getState().game!)).toBe(6);
  });
  it('a late help for a game that is no longer on screen is ignored', () => {
    const { store, loadPractice } = setup();
    loadPractice();
    const old = store.getState().session;
    loadPractice(5, 'BLOOM');
    expect(store.getState().applyHelp(old, { kind: 'reveal', position: 1, attempt: 0 }, 9)).toBe(false);
    expect(store.getState().game?.help).toBeUndefined();
  });
});
