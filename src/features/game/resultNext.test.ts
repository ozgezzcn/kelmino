/**
 * The result screen's "next game" button: what it opens, and that a failure is reported on the
 * result screen itself (never silently, never as a success), on a real SQLite engine.
 */
import { DAILY_SCHEDULE, WORD_DICTIONARY, wordDataFor } from '@/data/wordData';
import { getDailyPuzzle } from '@/game/daily';
import { getGameStatus } from '@/game/engine';
import { Database } from '@/persistence/database';
import { listCompletedGames } from '@/persistence/gameRepository';
import { migrate } from '@/persistence/migrations';
import { openNodeDriver } from '@/persistence/testing/nodeDriver';
import { createGameStore } from '@/store/gameStore';

import { createGameService, type OpenResult } from './gameService';
import { createRevealController } from './reveal';
import { openNextFromResult } from './resultNext';

const DAY = new Date('2026-12-16T12:00:00Z');
const EN = wordDataFor('en');
const TARGET = getDailyPuzzle(DAY, DAILY_SCHEDULE)!.word;

describe('openNextFromResult (decision only)', () => {
  const api = (start: OpenResult[], resume: OpenResult[]) => {
    const calls: string[] = [];
    return {
      calls,
      resumePractice: async () => (calls.push('resume'), resume.shift() ?? 'error'),
      startPractice: async (n: number) => (calls.push(`start ${n}`), start.shift() ?? 'error'),
    };
  };

  it('a new practice game of the same length', async () => {
    const a = api(['opened'], []);
    await expect(openNextFromResult(a, { continuePractice: false, wordLength: 6 })).resolves.toBe('ok');
    expect(a.calls).toEqual(['start 6']);
  });

  it('continues the practice game in progress', async () => {
    const a = api([], ['opened']);
    await expect(openNextFromResult(a, { continuePractice: true, wordLength: 5 })).resolves.toBe('ok');
    expect(a.calls).toEqual(['resume']);
  });

  it('a practice game started meanwhile (elsewhere) is continued, never replaced', async () => {
    const a = api(['needs-choice'], ['opened']);
    await expect(openNextFromResult(a, { continuePractice: false, wordLength: 5 })).resolves.toBe('ok');
    expect(a.calls).toEqual(['start 5', 'resume']);
  });

  it('the practice game to continue has gone: a new one starts', async () => {
    const a = api(['opened'], ['unavailable']);
    await expect(openNextFromResult(a, { continuePractice: true, wordLength: 5 })).resolves.toBe('ok');
    expect(a.calls).toEqual(['resume', 'start 5']);
  });

  it('a language switch meanwhile ("stale") is not an error', async () => {
    await expect(openNextFromResult(api(['stale'], []), { continuePractice: false, wordLength: 5 })).resolves.toBe('ok');
  });

  it.each<OpenResult>(['error', 'unavailable'])('"%s" is reported as a failure', async (outcome) => {
    await expect(openNextFromResult(api([outcome], []), { continuePractice: false, wordLength: 5 })).resolves.toBe('failed');
  });

  it('a rejected promise is a failure, not an unhandled rejection', async () => {
    const a = { resumePractice: () => Promise.reject(new Error('x')), startPractice: () => Promise.reject(new Error('x')) };
    await expect(openNextFromResult(a, { continuePractice: false, wordLength: 5 })).resolves.toBe('failed');
  });
});

describe('the next game from a result, on real SQLite', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
    jest.setSystemTime(DAY);
  });
  afterEach(() => jest.useRealTimers());

  async function boot(fail: () => boolean) {
    const db = new Database(openNodeDriver(':memory:', { failWhen: (sql) => fail() && /INSERT INTO game_sessions/.test(sql) }));
    await migrate(db);
    const store = createGameStore({ dictionary: WORD_DICTIONARY });
    let n = 0;
    const service = createGameService({
      store,
      reveal: createRevealController(),
      dictionary: WORD_DICTIONARY,
      schedule: DAILY_SCHEDULE,
      datasetVersion: 'en-1+daily-1',
      practicePool: EN.practicePool,
      openDatabase: async () => db,
      now: () => new Date(),
      random: () => 0.25,
      newId: () => `id-${++n}`,
      haptics: { key: jest.fn(), invalid: jest.fn(), success: jest.fn(), lost: jest.fn() },
      settings: { apply: () => undefined, snapshot: () => ({}) },
    });
    await service.init();
    return { db, store, service };
  }

  it('a failed start keeps the won daily on screen and saved; a retry opens exactly one new game', async () => {
    let failing = false;
    const app = await boot(() => failing);
    await app.service.openDaily();
    [...TARGET].forEach(app.service.typeLetter);
    await app.service.submitGuess(true);
    jest.runOnlyPendingTimers();
    expect(getGameStatus(app.store.getState().game!)).toBe('won');

    failing = true;
    const api = { resumePractice: app.service.resumePractice, startPractice: (n: number) => app.service.startPractice(n, { difficulty: 'normal' }) };
    await expect(openNextFromResult(api, { continuePractice: false, wordLength: 5 })).resolves.toBe('failed');
    // Nothing else opened: the result stays, and it is still saved.
    expect(app.store.getState().game!.mode).toBe('daily');
    expect(getGameStatus(app.store.getState().game!)).toBe('won');
    expect(await listCompletedGames(app.db, 'en')).toHaveLength(1);

    failing = false;
    await expect(openNextFromResult(api, { continuePractice: false, wordLength: 5 })).resolves.toBe('ok');
    expect(app.store.getState().game!.mode).toBe('practice');
    // A second tap (or a retry) continues that game: no second practice record.
    await expect(openNextFromResult(api, { continuePractice: false, wordLength: 5 })).resolves.toBe('ok');
    const rows = await app.db.read((sql) => sql.all<{ n: number }>(`SELECT COUNT(*) AS n FROM game_sessions WHERE mode = 'practice'`));
    expect(rows[0]!.n).toBe(1);
    expect(await listCompletedGames(app.db, 'en')).toHaveLength(1);
  });

  it('the "could not start" notice for Home is cleared once a game does open', async () => {
    let failing = true;
    const app = await boot(() => failing);
    await expect(app.service.startPractice(5, { difficulty: 'normal' })).resolves.toBe('error');
    expect(app.service.library.getState().notice).toBe('startFailed');
    failing = false;
    await expect(app.service.startPractice(5, { difficulty: 'normal' })).resolves.toBe('opened');
    expect(app.service.library.getState().notice).toBeNull();
  });
});
