/**
 * Difficulty, helps and the repeat guard in the game service, on a real SQLite engine
 * (node:sqlite). Races are driven by starting operations without awaiting them. Not a device test.
 */
import { DAILY_SCHEDULE, wordDataFor } from '@/data/wordData';
import type { Difficulty } from '@/game/difficulty';
import { helpStatus, knownPositions } from '@/game/help';
import { Database } from '@/persistence/database';
import { migrate } from '@/persistence/migrations';
import { openNodeDriver, type NodeDriverHooks } from '@/persistence/testing/nodeDriver';
import { createGameStore } from '@/store/gameStore';

import { createGameService, type GameServiceDeps } from './gameService';
import { createRevealController } from './reveal';

const EN = wordDataFor('en');

interface Env {
  db: Database;
  hooks: NodeDriverHooks;
}

async function newEnv(): Promise<Env> {
  const hooks: NodeDriverHooks = {};
  const db = new Database(openNodeDriver(':memory:', hooks));
  await migrate(db);
  return { db, hooks };
}

/** Deterministic random source (LCG) so a run of picks is repeatable. */
const seeded = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};

/** Unique across cold starts (the clock is frozen by fake timers). */
let nextId = 0;

async function boot(env: Env, overrides: Partial<GameServiceDeps> = {}) {
  const store = createGameStore({ dictionary: EN.dictionary });
  const reveal = createRevealController();
  const haptics = { key: jest.fn(), invalid: jest.fn(), success: jest.fn(), lost: jest.fn() };
  const service = createGameService({
    store,
    reveal,
    dictionary: EN.dictionary,
    schedule: DAILY_SCHEDULE,
    datasetVersion: 'en-test',
    practicePool: EN.practicePool,
    openDatabase: async () => env.db,
    now: () => new Date(),
    random: seeded(11),
    newId: () => `id-${++nextId}`,
    haptics,
    settings: { apply: () => undefined, snapshot: () => ({}) },
    ...overrides,
  });
  await service.init();
  const game = () => store.getState().game!;
  const type = (w: string) => w.split('').forEach(service.typeLetter);
  const start = (difficulty: Difficulty, length = 5) => service.startPractice(length, { replace: true, difficulty });
  return { service, store, haptics, game, type, start };
}

const helpRows = (db: Database) =>
  db.read((sql) => sql.all<{ session_id: string; seq: number; kind: string }>('SELECT session_id, seq, kind FROM game_help_events ORDER BY session_id, seq'));

beforeEach(() => jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] }));
afterEach(() => jest.useRealTimers());

describe('difficulty at start', () => {
  it('Easy: a word from the Easy pool, first letter given and saved with the game; restored after a restart', async () => {
    const env = await newEnv();
    const app = await boot(env);
    expect(await app.start('easy')).toBe('opened');
    const g = app.game();
    expect(EN.practicePool('easy', 5)).toContain(g.target);
    expect(g.help?.difficulty).toBe('easy');
    expect(g.currentInput).toBe('');
    expect(await helpRows(env.db)).toEqual([{ session_id: app.store.getState().meta!.id, seq: 0, kind: 'first' }]);
    await app.service.suspend();

    const again = await boot(env);
    await again.service.resumePractice();
    expect(again.game().target).toBe(g.target);
    expect(again.game().help).toEqual(g.help);
  });

  it('without a difficulty (older callers) the game is classic', async () => {
    const app = await boot(await newEnv());
    await app.service.startPractice(5, { replace: true });
    expect(app.game().help).toBeUndefined();
    expect(await app.service.useHelp('reveal')).toBe('unavailable');
  });

  it('Hard: no helps, nothing is spent', async () => {
    const app = await boot(await newEnv());
    await app.start('hard');
    for (const kind of ['reveal', 'eliminate', 'first_free'] as const) expect(await app.service.useHelp(kind)).toBe('unavailable');
    expect(app.game().help?.events).toEqual([]);
  });
});

describe('using a help', () => {
  it('saved first, then shown; the row being typed stays; no try is used', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.start('normal');
    app.type('AB');
    const pending = app.service.useHelp('reveal');
    app.type('C'); // typing while the help is being saved
    expect(await pending).toBe('applied');
    expect(app.game().currentInput).toBe('ABC');
    expect(app.game().help?.events).toHaveLength(1);
    expect(app.game().guesses).toHaveLength(0);
    expect(app.game().rules.maxAttempts).toBe(6);
    expect((await helpRows(env.db)).map((r) => r.kind)).toEqual(['reveal']);
    expect(app.haptics.key).toHaveBeenCalled();
  });

  it('a double tap spends one help', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.start('easy');
    const results = await Promise.all([app.service.useHelp('reveal'), app.service.useHelp('reveal')]);
    expect(results.sort()).toEqual(['applied', 'busy']);
    expect(app.game().help?.events.filter((e) => e.kind === 'reveal')).toHaveLength(1);
    expect((await helpRows(env.db)).filter((r) => r.kind === 'reveal')).toHaveLength(1);
  });

  it('two different helps at once: one runs, the other is refused without spending', async () => {
    const app = await boot(await newEnv());
    await app.start('easy');
    const [a, b] = await Promise.all([app.service.useHelp('reveal'), app.service.useHelp('eliminate')]);
    expect([a, b]).toEqual(['applied', 'busy']);
    expect(helpStatus(app.game()).eliminate.left).toBe(2);
  });

  it('submit and help at once never both run; nothing is lost', async () => {
    const app = await boot(await newEnv());
    await app.start('normal');
    const target = app.game().target;
    const other = EN.dictionary.answersOfLength(5).find((w) => w !== target && ![...w].some((l) => target.includes(l)))!;
    app.type(other);
    const [submitted, helped] = await Promise.all([app.service.submitGuess(true), app.service.useHelp('eliminate')]);
    jest.runOnlyPendingTimers();
    expect(submitted).toBe('accepted');
    expect(helped).toBe('busy');
    expect(app.game().guesses).toHaveLength(1);
    expect(await app.service.useHelp('eliminate')).toBe('applied');
    // Never a letter of the word, never a letter already tried.
    const removed = app.game().help!.events.flatMap((e) => (e.kind === 'eliminate' ? e.letters : []));
    for (const l of removed) {
      expect(target).not.toContain(l);
      expect(other).not.toContain(l);
    }
  });

  it('a storage failure shows and spends nothing; the same help works on retry', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.start('normal');
    env.hooks.failWhen = (sql) => sql.startsWith('INSERT INTO game_help_events');
    expect(await app.service.useHelp('reveal')).toBe('failed');
    expect(app.game().help?.events).toEqual([]);
    expect(app.store.getState().feedback?.error).toBe('STORAGE');
    expect(helpStatus(app.game()).reveal.left).toBe(1);
    env.hooks.failWhen = undefined;
    expect(await app.service.useHelp('reveal')).toBe('applied');
    expect(await helpRows(env.db)).toHaveLength(1);
  });

  it('going to the background during a help: it completes and is saved', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.start('normal');
    const pending = app.service.useHelp('eliminate');
    await app.service.suspend();
    expect(await pending).toBe('applied');
    expect(await helpRows(env.db)).toHaveLength(1);
  });

  it('a new game opened during a help: the late result never lands on the new game', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.start('normal');
    const oldId = app.store.getState().meta!.id;
    const pending = app.service.useHelp('reveal');
    const opened = app.start('normal', 6);
    await Promise.all([pending, opened]);
    expect(app.game().rules.wordLength).toBe(6);
    expect(app.game().help?.events).toEqual([]);
    const rows = await helpRows(env.db);
    expect(rows.every((r) => r.session_id === oldId)).toBe(true);
  });

  it('app closed after a help: the help is there after a cold start, and the count is right', async () => {
    const env = await newEnv();
    const app = await boot(env);
    await app.start('easy');
    await app.service.useHelp('reveal');
    await app.service.useHelp('eliminate');
    const before = app.game();
    const again = await boot(env);
    await again.service.resumePractice();
    expect(again.game().help).toEqual(before.help);
    expect(helpStatus(again.game()).available).toBe(helpStatus(before).available);
    expect(knownPositions(again.game()).size).toBe(2);
  });

  it('storage unavailable: helps work in memory', async () => {
    const app = await boot(await newEnv(), { openDatabase: () => Promise.reject(new Error('disk full')) });
    expect(await app.start('easy')).toBe('opened');
    expect(app.store.getState().meta?.id).toBeNull();
    expect(await app.service.useHelp('reveal')).toBe('applied');
    expect(await app.service.useHelp('eliminate')).toBe('applied');
    expect(app.game().help?.events).toHaveLength(3);
  });

  it('nothing left: unavailable, and the count never goes below zero', async () => {
    const app = await boot(await newEnv());
    await app.start('normal');
    expect(await app.service.useHelp('reveal')).toBe('applied');
    expect(await app.service.useHelp('reveal')).toBe('unavailable');
    expect(helpStatus(app.game()).reveal.left).toBe(0);
  });
});

describe('repeat guard across games and restarts', () => {
  it('no word comes back within 30 games of the same language and length, any level', async () => {
    const env = await newEnv();
    const played: string[] = [];
    for (let i = 0; i < 45; i++) {
      // A cold start every 15 games: the guard reads the saved games, not only memory.
      const app = await boot(env, { random: seeded(100 + i) });
      const outcome = await app.start((['easy', 'normal', 'hard'] as const)[i % 3]!);
      expect([i, outcome, app.store.getState().feedback?.error]).toEqual([i, 'opened', undefined]);
      const target = app.game().target;
      expect(played.slice(-30)).not.toContain(target);
      played.push(target);
      await app.service.suspend();
    }
  });
});
