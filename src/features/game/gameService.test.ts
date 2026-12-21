/**
 * The game service on a real SQLite engine (node:sqlite). "Killing the app" is modelled
 * by dropping the service, its store and its timers and creating fresh ones on the same
 * database, which is what a cold start does. Not a device test.
 */
import { DAILY_SCHEDULE, WORD_DICTIONARY } from '@/data/wordData';
import { getDailyPuzzle } from '@/game/daily';
import { getGameStatus } from '@/game/engine';
import { Database } from '@/persistence/database';
import { insertSession, listCompletedGames } from '@/persistence/gameRepository';
import { migrate } from '@/persistence/migrations';
import { openNodeDriver, type NodeDriverHooks } from '@/persistence/testing/nodeDriver';
import { createGameStore } from '@/store/gameStore';

import { createGameService, type GameServiceDeps } from './gameService';
import { createRevealController, isResultReady, revealPlan, shownGuessCount } from './reveal';

const DAY = new Date('2026-12-16T12:00:00Z');
const TARGET = getDailyPuzzle(DAY, DAILY_SCHEDULE)!.word; // ROGUE
const misses = WORD_DICTIONARY.answersOfLength(5).filter((w) => w !== TARGET).slice(0, 6);

interface Env {
  db: Database;
  hooks: NodeDriverHooks;
  settings: Record<string, string>;
}

async function newEnv(): Promise<Env> {
  const hooks: NodeDriverHooks = {};
  const db = new Database(openNodeDriver(':memory:', hooks));
  await migrate(db);
  return { db, hooks, settings: {} };
}

/** A cold start of the app on `env`'s database. */
async function boot(env: Env, overrides: Partial<GameServiceDeps> = {}) {
  const store = createGameStore({ dictionary: WORD_DICTIONARY });
  const reveal = createRevealController();
  let n = 0;
  const haptics = { key: jest.fn(), invalid: jest.fn(), success: jest.fn(), lost: jest.fn() };
  const applied: Record<string, string>[] = [];
  const service = createGameService({
    store,
    reveal,
    dictionary: WORD_DICTIONARY,
    schedule: DAILY_SCHEDULE,
    datasetVersion: 'en-1+daily-1',
    openDatabase: async () => env.db,
    now: () => new Date(),
    random: () => 0.5,
    newId: () => `id-${Date.now()}-${++n}`,
    haptics,
    settings: { apply: (s) => applied.push({ ...s }), snapshot: () => ({ ...env.settings }) },
    ...overrides,
  });
  await service.init();
  const type = (w: string) => w.split('').forEach(service.typeLetter);
  const play = async (w: string, reduced = false) => {
    type(w);
    const outcome = await service.submitGuess(reduced);
    jest.runOnlyPendingTimers();
    jest.runOnlyPendingTimers();
    return outcome;
  };
  const game = () => store.getState().game!;
  return { service, store, reveal, haptics, applied, type, play, game };
}

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
  jest.setSystemTime(DAY);
});
afterEach(() => jest.useRealTimers());

describe('input', () => {
  it('rapid typing lands every letter, repeated letters included, and stops at the row length', async () => {
    const app = await boot(await newEnv());
    await app.service.openDaily();
    app.type('LLLLLL');
    expect(app.game().currentInput).toBe('LLLLL');
    expect(app.store.getState().feedback?.error).toBe('INPUT_FULL');
  });

  it('fast deleting is safe past an empty row', async () => {
    const app = await boot(await newEnv());
    await app.service.openDaily();
    app.type('AB');
    for (let i = 0; i < 5; i++) app.service.deleteLetter();
    expect(app.game().currentInput).toBe('');
    app.type('C');
    expect(app.game().currentInput).toBe('C');
  });

  it('an invalid word costs nothing, keeps the input, and is not written', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.openDaily();
    app.type('QXZQX');
    expect(await app.service.submitGuess(false)).toBe('rejected');
    expect(app.game().guesses).toHaveLength(0);
    expect(app.game().currentInput).toBe('QXZQX');
    expect(app.store.getState().feedback?.error).toBe('WORD_NOT_FOUND');
    expect(app.haptics.invalid).toHaveBeenCalled();
    await app.service.flush();
    const again = await boot(env);
    expect(again.service.library.getState().todayDaily?.game.currentInput).toBe('QXZQX');
  });

  it('an incomplete guess is rejected without starting a reveal', async () => {
    const app = await boot(await newEnv());
    await app.service.openDaily();
    app.type('AB');
    expect(await app.service.submitGuess(false)).toBe('rejected');
    expect(app.store.getState().feedback?.error).toBe('INVALID_LENGTH');
    expect(app.reveal.isRevealing()).toBe(false);
  });
});

describe('save first, then show', () => {
  it('the guess is in the database before the reveal starts', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.openDaily();
    app.type(misses[0]!);
    const pending = app.service.submitGuess(false);
    expect(app.reveal.isRevealing()).toBe(false); // nothing shown while saving
    expect(await pending).toBe('accepted');
    expect(app.reveal.isRevealing()).toBe(true);
    const fresh = await boot(env);
    expect(fresh.service.library.getState().todayDaily?.game.guesses).toHaveLength(1);
  });

  it('rapid triple Enter spends and stores one guess', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.openDaily();
    app.type(misses[0]!);
    const results = await Promise.all([app.service.submitGuess(false), app.service.submitGuess(false), app.service.submitGuess(false)]);
    expect(results.filter((r) => r === 'accepted')).toHaveLength(1);
    expect(results.filter((r) => r === 'busy')).toHaveLength(2);
    expect(app.game().guesses).toHaveLength(1);
    const fresh = await boot(env);
    expect(fresh.service.library.getState().todayDaily?.game.guesses).toHaveLength(1);
  });

  it('letters typed while a guess is being saved are kept, in order', async () => {
    const app = await boot(await newEnv());
    await app.service.openDaily();
    app.type(misses[0]!);
    const pending = app.service.submitGuess(false);
    app.type('AB');
    app.service.deleteLetter();
    app.type('C');
    await pending;
    expect(app.game().currentInput).toBe('AC');
  });

  it('keeps colours off the keyboard until the row has turned, then unlocks Enter', async () => {
    const app = await boot(await newEnv());
    await app.service.openDaily();
    app.type(misses[0]!);
    await app.service.submitGuess(false);
    const session = app.store.getState().session;
    expect(shownGuessCount(app.reveal.store.getState(), session, 1)).toBe(0);
    jest.advanceTimersByTime(revealPlan(5, 'playing', false).revealMs);
    expect(shownGuessCount(app.reveal.store.getState(), session, 1)).toBe(1);
    app.type(misses[1]!);
    expect(await app.service.submitGuess(false)).toBe('accepted');
  });

  it('wins on the last try; the result waits for reveal and wave; haptics after the row turns', async () => {
    const app = await boot(await newEnv());
    await app.service.openDaily();
    for (const w of misses.slice(0, 5)) await app.play(w);
    app.type(TARGET);
    await app.service.submitGuess(false);
    expect(getGameStatus(app.game())).toBe('won');
    const session = app.store.getState().session;
    const plan = revealPlan(5, 'won', false);
    expect(app.haptics.success).not.toHaveBeenCalled();
    jest.advanceTimersByTime(plan.revealMs);
    expect(app.haptics.success).toHaveBeenCalledTimes(1);
    expect(isResultReady(app.reveal.store.getState(), session)).toBe(false);
    jest.advanceTimersByTime(plan.resultMs);
    expect(isResultReady(app.reveal.store.getState(), session)).toBe(true);
  });

  it('Reduce Motion: the result is shown without waiting for animations', async () => {
    const app = await boot(await newEnv());
    await app.service.openDaily();
    app.type(TARGET);
    await app.service.submitGuess(true);
    jest.advanceTimersByTime(0);
    const session = app.store.getState().session;
    expect(shownGuessCount(app.reveal.store.getState(), session, 1)).toBe(1);
    jest.advanceTimersByTime(revealPlan(5, 'won', true).resultMs);
    expect(isResultReady(app.reveal.store.getState(), session)).toBe(true);
  });

  it('storage failure: nothing is shown or spent, the row stays, and retrying works', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.openDaily();
    app.type(misses[0]!);
    env.hooks.failWhen = (sql) => sql.startsWith('INSERT INTO guesses');
    expect(await app.service.submitGuess(false)).toBe('failed');
    expect(app.game().guesses).toHaveLength(0);
    expect(app.game().currentInput).toBe(misses[0]);
    expect(app.store.getState().feedback?.error).toBe('STORAGE');
    expect(app.reveal.isRevealing()).toBe(false);
    env.hooks.failWhen = undefined;
    expect(await app.service.submitGuess(false)).toBe('accepted');
    expect(app.game().guesses).toHaveLength(1);
  });

  it('haptics switched off or failing never block play', async () => {
    const app = await boot(await newEnv(), {
      haptics: { key: () => undefined, invalid: () => undefined, success: () => undefined, lost: () => undefined },
    });
    await app.service.openDaily();
    app.type(misses[0]!);
    expect(await app.service.submitGuess(false)).toBe('accepted');
  });
});

describe('critical regressions: closing the app at any moment', () => {
  it('submit → app killed mid-flip → reopen: the guess is there, fully shown, nothing locked', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.openDaily();
    app.type(misses[0]!);
    await app.service.submitGuess(false); // reveal timers still pending: the app dies here
    const next = await boot(env);
    expect(await next.service.openDaily()).toBe('opened');
    expect(next.game().guesses.map((g) => g.word)).toEqual([misses[0]]);
    expect(next.reveal.isRevealing()).toBe(false);
    expect(shownGuessCount(next.reveal.store.getState(), next.store.getState().session, 1)).toBe(1);
    next.type(misses[1]!);
    expect(await next.service.submitGuess(false)).toBe('accepted');
  });

  it('win → killed before the animation → reopen: the win is kept once, result shown immediately', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.openDaily();
    app.type(TARGET);
    await app.service.submitGuess(false); // no timers advanced: no wave, no confetti, no haptic
    const next = await boot(env);
    expect(next.service.library.getState().todayDaily).toMatchObject({ status: 'won', official: true });
    await next.service.openDaily();
    expect(isResultReady(next.reveal.store.getState(), next.store.getState().session)).toBe(true);
    expect((await listCompletedGames(env.db)).filter((g) => g.won)).toHaveLength(1);
    // opening it again (e.g. after confetti was interrupted) never records it twice
    await boot(env);
    expect(await listCompletedGames(env.db)).toHaveLength(1);
  });

  it('lose → killed → reopen: the loss is kept and the daily cannot be replayed', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.openDaily();
    for (const w of misses) await app.play(w);
    expect(getGameStatus(app.game())).toBe('lost');
    const next = await boot(env);
    await next.service.openDaily();
    expect(getGameStatus(next.game())).toBe('lost');
    expect(next.game().guesses).toHaveLength(6);
    expect(await listCompletedGames(env.db)).toEqual([expect.objectContaining({ won: false, official: true })]);
  });

  it('a new game during the old reveal: late timers never touch it', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.openDaily();
    app.type(misses[0]!);
    await app.service.submitGuess(false);
    expect(await app.service.startPractice(5)).toBe('opened');
    const session = app.store.getState().session;
    jest.runAllTimers();
    expect(app.reveal.store.getState().session).toBe(session);
    expect(app.reveal.isRevealing()).toBe(false);
    expect(app.game()).toMatchObject({ mode: 'practice', guesses: [] });
    expect(app.haptics.success).not.toHaveBeenCalled();
  });

  it('background during a flip: presentation finishes, the draft is saved, play continues', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.openDaily();
    app.type(misses[0]!);
    await app.service.submitGuess(false);
    app.type('CR');
    await app.service.suspend();
    expect(app.reveal.isRevealing()).toBe(false);
    const next = await boot(env);
    expect(next.service.library.getState().todayDaily?.game.currentInput).toBe('CR');
  });

  it('typed letters are saved after a short pause, without a write per key', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.openDaily();
    const writes: string[] = [];
    env.hooks.failWhen = (sql) => {
      if (sql.includes('SET current_input')) writes.push(sql);
      return false;
    };
    app.type('ROG');
    expect(writes).toHaveLength(0);
    jest.advanceTimersByTime(300);
    await app.service.flush();
    expect(writes).toHaveLength(1);
    const next = await boot(env);
    expect(next.service.library.getState().todayDaily?.game.currentInput).toBe('ROG');
  });

  it('a draft that failed to save is retried on the next flush', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.openDaily();
    env.hooks.failWhen = (sql) => sql.includes('SET current_input');
    app.type('RO');
    jest.advanceTimersByTime(300);
    await app.service.flush();
    env.hooks.failWhen = undefined;
    await app.service.flush();
    expect((await boot(env)).service.library.getState().todayDaily?.game.currentInput).toBe('RO');
  });

  it('a draft that failed to save is still retried after leaving and reopening the game', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.startPractice(5);
    env.hooks.failWhen = (sql) => sql.includes('SET current_input');
    app.type('PL');
    await app.service.suspend(); // fails: the start screen still shows the typed row
    expect(app.service.library.getState().practice?.game.currentInput).toBe('PL');
    env.hooks.failWhen = undefined;
    await app.service.resumePractice(); // reopened from memory, not from storage
    await app.service.suspend();
    const again = await boot(env);
    expect(again.service.library.getState().practice?.game.currentInput).toBe('PL');
  });

  it('settings change → restart: the choice is restored', async () => {
    const env = await newEnv();
    const app = await boot(env);
    env.settings = { theme: 'dark', colour_blind: '1' };
    await app.service.saveSettings();
    const next = await boot(env);
    expect(next.applied.at(-1)).toEqual({ theme: 'dark', colour_blind: '1' });
  });

  it('a failed settings save keeps the choice and retries on the next flush', async () => {
    const env = await newEnv();
    const app = await boot(env);
    env.settings = { theme: 'light' };
    env.hooks.failWhen = (sql) => sql.startsWith('INSERT INTO settings');
    await app.service.saveSettings();
    expect(app.service.library.getState().settingsUnsaved).toBe(true);
    env.hooks.failWhen = undefined;
    await app.service.flush();
    expect(app.service.library.getState().settingsUnsaved).toBe(false);
    expect((await boot(env)).applied.at(-1)).toEqual({ theme: 'light' });
  });
});

describe('daily challenge', () => {
  it('a finishing daily guess never shows the result before its reveal (no flash, no early confetti)', async () => {
    // Opening a game marks it fully revealed; the finishing guess must start its reveal right
    // after the save, before the library re-reads, or the result screen flashes in and out.
    const app = await boot(await newEnv());
    await app.service.openDaily();
    const session = app.store.getState().session;
    const seen: boolean[] = [];
    const stop = app.store.subscribe(() => {
      if (app.store.getState().game && getGameStatus(app.game()) === 'won') {
        // Checked on the next microtask: what the screen renders after the commit.
        void Promise.resolve().then(() => seen.push(isResultReady(app.reveal.store.getState(), session)));
      }
    });
    app.type(TARGET);
    await app.service.submitGuess(false);
    stop();
    expect(getGameStatus(app.game())).toBe('won');
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((ready) => ready === false)).toBe(true);
    jest.advanceTimersByTime(revealPlan(5, 'won', false).revealMs + revealPlan(5, 'won', false).resultMs);
    expect(isResultReady(app.reveal.store.getState(), session)).toBe(true);
  });

  it('first daily → resume → completed: one official result per UTC day', async () => {
    const env = await newEnv();
    const app = await boot(env);
    expect(app.service.library.getState().todayDaily).toBeNull(); // Play daily
    await app.service.openDaily();
    await app.play(misses[0]!);
    const reopened = await boot(env);
    expect(reopened.service.library.getState().todayDaily?.status).toBe('playing'); // Continue daily
    await reopened.service.openDaily();
    expect(reopened.game().guesses).toHaveLength(1);
    await reopened.play(TARGET);
    const later = await boot(env);
    expect(later.service.library.getState().todayDaily?.status).toBe('won'); // Completed
    await later.service.openDaily();
    expect(later.game().guesses).toHaveLength(2); // the finished game, not a new one
    expect(await listCompletedGames(env.db)).toHaveLength(1);
  });

  it('UTC midnight with the game open: it becomes expired, keeps its word, and the new daily opens', async () => {
    const app = await boot(await newEnv());
    await app.service.openDaily();
    await app.play(misses[0]!);
    const before = app.game();
    jest.setSystemTime(new Date('2026-12-17T00:00:01Z'));
    expect(app.service.isOpenDailyExpired()).toBe(true);
    expect(app.game()).toBe(before);
    expect(app.game().puzzleId).toBe('daily-1#350');
    await app.service.openDaily();
    expect(app.game().puzzleId).toBe('daily-1#351');
    expect(app.game().guesses).toHaveLength(0);
    expect(app.service.isOpenDailyExpired()).toBe(false);
  });

  it('app closed over midnight: the old game is offered as expired; finishing it never counts', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.openDaily();
    await app.play(misses[0]!);
    jest.setSystemTime(new Date('2026-12-17T09:00:00Z'));
    const next = await boot(env);
    const lib = next.service.library.getState();
    expect(lib.todayDaily).toBeNull();
    expect(lib.expiredDaily?.game.puzzleId).toBe('daily-1#350');
    await next.service.openExpiredDaily();
    await next.play(TARGET);
    const done = await listCompletedGames(env.db);
    expect(done).toEqual([expect.objectContaining({ won: true, official: false, dailyDateUtc: '2026-12-16' })]);
    expect((await next.service.loadStatistics('overall'))?.played).toBe(0);
    expect(next.service.library.getState().expiredDaily).toBeNull();
    // today's puzzle is unaffected
    await next.service.openDaily();
    expect(next.game()).toMatchObject({ puzzleId: 'daily-1#351', guesses: [] });
  });

  it('a different time zone at the same instant sees the same puzzle', async () => {
    const env = await newEnv();
    const app = await boot(env);
    jest.setSystemTime(new Date('2026-12-17T08:59:00+09:00')); // still 16 Dec in UTC
    await app.service.openDaily();
    expect(app.game().puzzleId).toBe('daily-1#350');
  });

  it('clock moved back: a recorded daily is shown, never replayed; a back-filled day does not count', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.openDaily();
    await app.play(TARGET); // 16 Dec won
    jest.setSystemTime(new Date('2026-12-15T12:00:00Z'));
    const back = await boot(env);
    await back.service.openDaily(); // 15 Dec was never played
    await back.play(getDailyPuzzle(new Date(), DAILY_SCHEDULE)!.word);
    const results = await listCompletedGames(env.db);
    expect(results.find((g) => g.dailyDateUtc === '2026-12-15')?.official).toBe(false);
    jest.setSystemTime(DAY);
    const again = await boot(env);
    await again.service.openDaily();
    expect(again.game().guesses).toHaveLength(1); // the same finished game
    expect((await again.service.loadStatistics('daily'))?.streak).toEqual({ current: 1, best: 1 });
  });

  it('a daily saved elsewhere (stale screen state) is opened, never duplicated', async () => {
    const env = await newEnv();
    const stale = await boot(env);
    const other = await boot(env);
    await other.service.openDaily();
    await other.play(misses[0]!);
    expect(stale.service.library.getState().todayDaily).toBeNull();
    expect(await stale.service.openDaily()).toBe('opened');
    expect(stale.game().guesses.map((g) => g.word)).toEqual([misses[0]]);
  });

  it('today’s daily record is damaged: the daily is blocked with a message, not replayed', async () => {
    const env = await newEnv();
    const first = await boot(env);
    await first.service.openDaily();
    await env.db.read((sql) => sql.exec("UPDATE game_sessions SET dataset_version = '' WHERE mode = 'daily'"));
    const app = await boot(env);
    expect(await app.service.openDaily()).toBe('unavailable');
    expect(app.service.library.getState().dailyBlocked).toBe('record');
    expect(await app.service.startPractice(5)).toBe('opened');
  });

  it('a storage error while starting a game shows a short notice and opens nothing', async () => {
    const env = await newEnv();
    const app = await boot(env);
    env.hooks.failWhen = (sql) => sql.startsWith('INSERT INTO game_sessions');
    expect(await app.service.openDaily()).toBe('error');
    expect(await app.service.startPractice(5)).toBe('error');
    expect(app.store.getState().game).toBeNull();
    expect(app.service.library.getState().notice).toBe('startFailed');
  });

  it('a read error when the day has changed shows the notice instead of an unhandled rejection', async () => {
    const env = await newEnv();
    const app = await boot(env);
    jest.setSystemTime(new Date(DAY.getTime() + 86_400_000)); // the next UTC day: the library is re-read
    env.hooks.failWhen = (sql) => sql.startsWith('SELECT');
    await expect(app.service.openDaily()).resolves.toBe('error');
    env.hooks.failWhen = undefined;
    expect(app.store.getState().game).toBeNull();
    expect(app.service.library.getState().notice).toBe('startFailed');
  });

  it('refresh after UTC midnight moves the start screen to the new day', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.openDaily();
    await app.play(TARGET);
    expect(app.service.library.getState().todayDaily?.status).toBe('won');
    jest.setSystemTime(new Date('2026-12-17T00:00:02Z'));
    await app.service.refresh();
    expect(app.service.library.getState()).toMatchObject({ todayUtc: '2026-12-17', todayDaily: null });
  });

  it('schedule exhausted: no daily (no wrap to the first word), practice still works', async () => {
    jest.setSystemTime(new Date('2029-04-16T08:00:00Z'));
    const app = await boot(await newEnv());
    expect(app.service.library.getState().dailyBlocked).toBe('schedule');
    expect(await app.service.openDaily()).toBe('unavailable');
    expect(await app.service.startPractice(5)).toBe('opened');
  });
});

describe('practice', () => {
  it('a game in progress is never replaced silently; Start new game abandons it without a loss', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.startPractice(7);
    await app.play(WORD_DICTIONARY.answersOfLength(7).find((w) => w !== app.game().target)!);
    const next = await boot(env);
    expect(next.service.library.getState().practice?.game.rules).toEqual({ wordLength: 7, maxAttempts: 7 });
    expect(await next.service.startPractice(5)).toBe('needs-choice');
    expect(await next.service.resumePractice()).toBe('opened');
    expect(next.game().guesses).toHaveLength(1);
    expect(await next.service.startPractice(5, { replace: true })).toBe('opened');
    expect(next.game()).toMatchObject({ guesses: [], rules: { wordLength: 5 } });
    expect(await listCompletedGames(env.db)).toEqual([]);
  });

  it('daily and practice never overwrite each other', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.openDaily();
    app.type('RO');
    await app.service.startPractice(4);
    app.type('AB');
    await app.service.openDaily();
    expect(app.game().currentInput).toBe('RO');
    await app.service.resumePractice();
    expect(app.game().currentInput).toBe('AB');
  });

  it('history lists finished games through the service, newest first', async () => {
    const app = await boot(await newEnv());
    await app.service.startPractice(5);
    const practiceWord = app.game().target;
    await app.play(practiceWord);
    jest.advanceTimersByTime(60_000);
    await app.service.openDaily();
    await app.play(TARGET);
    const page = await app.service.loadHistory(null);
    expect(page?.entries.map((e) => [e.mode, e.word])).toEqual([['daily', TARGET], ['practice', practiceWord]]);
  });

  it('statistics come from finished games only', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.startPractice(5);
    await app.play(app.game().target); // practice win in 1
    await app.service.openDaily();
    for (const w of misses) await app.play(w); // daily loss
    await app.service.startPractice(6); // in progress: not counted
    const stats = await app.service.loadStatistics('overall');
    expect(stats).toMatchObject({ played: 2, won: 1, lost: 1, winRate: 50, averageGuesses: 1, dailyCompleted: 1, practiceCompleted: 1 });
    expect(stats?.streak).toEqual({ current: 0, best: 0 });
    expect(app.service.library.getState().resultsVersion).toBe(2);
  });
});

describe('start-up and recovery', () => {
  it('storage unavailable: says so, practice is playable unsaved, nothing pretends to be saved', async () => {
    const app = await boot(await newEnv(), { openDatabase: () => Promise.reject(new Error('disk full')) });
    const lib = app.service.library.getState();
    expect(lib).toMatchObject({ phase: 'ready', storage: 'unavailable', dailyBlocked: 'storage' });
    expect(lib.notice).toBe('storage');
    expect(await app.service.startPractice(5)).toBe('opened');
    expect(app.store.getState().meta?.id).toBeNull();
    expect(await app.play(app.game().target)).toBe('accepted');
    expect(await app.service.loadStatistics('overall')).toBeNull();
  });

  it('storage unavailable: the official daily is never opened unsaved (its answer could be replayed)', async () => {
    const app = await boot(await newEnv(), { openDatabase: () => Promise.reject(new Error('disk full')) });
    expect(await app.service.openDaily()).toBe('unavailable');
    expect(app.store.getState().game).toBeNull();
    expect(app.service.library.getState().dailyBlocked).toBe('storage');
  });

  it('storage unavailable at start, a daily in progress on disk: it is not opened unsaved; Try again restores it', async () => {
    const env = await newEnv();
    const first = await boot(env);
    await first.service.openDaily();
    await first.play(misses[0]!);
    await first.service.suspend();

    let fail = true;
    const app = await boot(env, { openDatabase: async () => { if (fail) throw new Error('locked'); return env.db; } });
    expect(await app.service.openDaily()).toBe('unavailable');
    expect(app.store.getState().game).toBeNull();

    expect(await app.service.retryStorage()).toBe(false);
    expect(app.service.library.getState().notice).toBe('stillUnavailable');

    fail = false;
    expect(await app.service.retryStorage()).toBe(true);
    const lib = app.service.library.getState();
    expect(lib).toMatchObject({ storage: 'ok', dailyBlocked: null, notice: null });
    expect(lib.todayDaily?.game.guesses).toHaveLength(1);
    expect(await app.service.openDaily()).toBe('opened');
    expect(app.game().guesses.map((g) => g.word)).toEqual([misses[0]]);
  });

  it('retry after failure: settings changed while unsaved are written, stored games stay as they were', async () => {
    const env = await newEnv();
    const before = await boot(env);
    await before.service.startPractice(6);
    const practiceId = before.service.library.getState().practice?.id;
    let fail = true;
    const app = await boot(env, { openDatabase: async () => { if (fail) throw new Error('locked'); return env.db; } });
    env.settings = { theme: 'dark' };
    await app.service.saveSettings();
    expect(app.service.library.getState().settingsUnsaved).toBe(true);
    fail = false;
    await app.service.retryStorage();
    expect(app.service.library.getState().settingsUnsaved).toBe(false);
    expect(app.applied).toEqual([]); // stored values did not overwrite the newer choice
    expect(app.service.library.getState().practice?.id).toBe(practiceId);
    expect((await boot(env)).applied.at(-1)).toEqual({ theme: 'dark', onboarding: '1' }); // has games: existing player
  });

  it('retry is a no-op when storage is already open', async () => {
    const env = await newEnv();
    const open = jest.fn(async () => env.db);
    const app = await boot(env, { openDatabase: open });
    expect(await app.service.retryStorage()).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('a corrupt saved game is isolated with a short notice; everything else loads', async () => {
    const env = await newEnv();
    await insertSession(env.db, {
      id: 'broken',
      game: { mode: 'practice', rules: { wordLength: 5, maxAttempts: 6 }, target: 'CRANE', guesses: [], currentInput: '' },
      dailyDateUtc: null,
      datasetVersion: 'en-1',
      nowUtc: DAY.toISOString(),
    });
    await env.db.read((sql) => sql.exec("UPDATE game_sessions SET rules_version = 99 WHERE id = 'broken'"));
    env.settings = { theme: 'dark' };
    const app = await boot(env);
    await app.service.saveSettings();
    expect(app.service.library.getState().notice).toBe('isolated');
    expect(await app.service.startPractice(5)).toBe('opened');
    expect((await boot(env)).applied.at(-1)).toEqual({ theme: 'dark', onboarding: '1' }); // has games: existing player
  });

  it('init is idempotent (Strict Mode double effects)', async () => {
    const env = await newEnv();
    const open = jest.fn(async () => env.db);
    const app = await boot(env, { openDatabase: open });
    await Promise.all([app.service.init(), app.service.init()]);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('a double tap on Play opens one game', async () => {
    const env = await newEnv();
    const app = await boot(env);
    const [a, b] = await Promise.all([app.service.startPractice(5), app.service.startPractice(5)]);
    expect([a, b]).toEqual(['opened', 'opened']);
    const rows = await env.db.read((sql) => sql.all<{ n: number }>('SELECT COUNT(*) AS n FROM game_sessions'));
    expect(rows[0]?.n).toBe(1);
  });
});

describe('start screen data (Home)', () => {
  it('progress: a new player has no streak and no dailies; a daily win shows up at once', async () => {
    const app = await boot(await newEnv());
    expect(app.service.library.getState().progress).toMatchObject({ streak: { current: 0, best: 0 }, dailiesPlayed: 0 });
    await app.service.openDaily();
    await app.play(misses[0]!);
    expect(app.service.library.getState().progress?.dailiesPlayed).toBe(0); // in progress is not a result
    await app.play(TARGET);
    const progress = app.service.library.getState().progress!;
    expect(progress).toMatchObject({ streak: { current: 1, best: 1 }, dailiesPlayed: 1 });
    expect(progress.week.find((d) => d.isToday)?.state).toBe('won');
  });

  it('progress: a daily loss resets the streak badge and marks today lost', async () => {
    const app = await boot(await newEnv());
    await app.service.openDaily();
    for (const w of misses) await app.play(w);
    const progress = app.service.library.getState().progress!;
    expect(progress.streak.current).toBe(0);
    expect(progress.week.find((d) => d.isToday)?.state).toBe('lost');
  });

  it('progress follows the UTC day: after midnight yesterday’s win still counts, today is open', async () => {
    const app = await boot(await newEnv());
    await app.service.openDaily();
    await app.play(TARGET);
    jest.setSystemTime(new Date('2026-12-17T00:00:02Z'));
    await app.service.refresh();
    const progress = app.service.library.getState().progress!;
    expect(progress.streak.current).toBe(1);
    expect(progress.week.find((d) => d.isToday)).toMatchObject({ dateUtc: '2026-12-17', state: 'today' });
  });

  it('practice games never change the daily streak or week marks', async () => {
    const app = await boot(await newEnv());
    await app.service.startPractice(6);
    await app.play(app.game().target);
    expect(app.service.library.getState().progress).toMatchObject({ streak: { current: 0 }, dailiesPlayed: 0 });
  });

  it('storage unavailable: no progress is invented', async () => {
    const app = await boot(await newEnv(), { openDatabase: () => Promise.reject(new Error('disk full')) });
    expect(app.service.library.getState().progress).toBeNull();
  });

  it('rapid double press on Play daily / Continue practice opens one game each time', async () => {
    const env = await newEnv();
    const app = await boot(env);
    const [a, b] = await Promise.all([app.service.openDaily(), app.service.openDaily()]);
    expect([a, b]).toEqual(['opened', 'opened']);
    const sessions = await env.db.read((sql) => sql.all("SELECT id FROM game_sessions WHERE mode = 'daily'"));
    expect(sessions).toHaveLength(1);
    await app.service.startPractice(7);
    const first = app.store.getState().session;
    await Promise.all([app.service.resumePractice(), app.service.resumePractice()]);
    expect(app.store.getState().session).toBe(first + 1);
  });

  it('the last practice length survives a restart', async () => {
    const env = await newEnv();
    const app = await boot(env);
    env.settings = { practice_length: '8' };
    await app.service.saveSettings();
    expect((await boot(env)).applied.at(-1)).toEqual({ practice_length: '8' });
  });

  it('returning from a game: leaving mid-row keeps the draft for the start screen and the next open', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.service.startPractice(5);
    app.type('PLA');
    await app.service.suspend(); // screen blur / back / tab switch / background all end here
    expect(app.service.library.getState().practice?.game.currentInput).toBe('PLA');
    const again = await boot(env);
    await again.service.resumePractice();
    expect(again.game().currentInput).toBe('PLA');
  });
});

describe('introduction for existing players', () => {
  it('fresh install (no games): the introduction is not marked done', async () => {
    const app = await boot(await newEnv());
    expect(app.applied.at(-1) ?? {}).not.toHaveProperty('onboarding');
  });

  it('a player with saved games from before is marked done once, and it is stored', async () => {
    const env = await newEnv();
    const first = await boot(env);
    await first.service.startPractice(5);
    const second = await boot(env);
    expect(second.applied.at(-1)).toMatchObject({ onboarding: '1' });
    const third = await boot(env);
    expect(third.applied.at(-1)).toMatchObject({ onboarding: '1' });
  });

  it('a stored choice is respected (never overwritten by the check)', async () => {
    const env = await newEnv();
    const first = await boot(env);
    await first.service.startPractice(5);
    env.settings = { onboarding: '0' };
    await first.service.saveSettings();
    expect((await boot(env)).applied.at(-1)).toEqual({ onboarding: '0' });
  });
});

