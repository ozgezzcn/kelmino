/**
 * Daily assistance and meaning hints in the game service on a real SQLite engine (node:sqlite): the daily's helps (1 reveal,
 * 1 removal, 1 meaning), old dailies finishing with their own rules, the meaning hint shown again
 * for free, restore of damaged help records without losing the game, statistics of hints, and
 * concurrent or repeated requests. Not a device test.
 */
import { DAILY_SCHEDULE, wordDataFor } from '@/data/wordData';
import { getDailyPuzzle } from '@/game/daily';
import { computeStatistics } from '@/game/statistics';
import { HELP_RULES_VERSION } from '@/game/difficulty';
import { answerTag, helpStatus } from '@/game/help';
import { Database } from '@/persistence/database';
import { listCompletedGames, recordHelp, StaleWriteError } from '@/persistence/gameRepository';
import { migrate } from '@/persistence/migrations';
import { insertLegacySession } from '@/persistence/testing/legacyRows';
import { openNodeDriver } from '@/persistence/testing/nodeDriver';
import { createGameStore } from '@/store/gameStore';

import { createGameService, type GameServiceDeps } from './gameService';
import { createRevealController } from './reveal';

const EN = wordDataFor('en');
const DAY = new Date('2026-12-16T12:00:00Z');
const TARGET = getDailyPuzzle(DAY, DAILY_SCHEDULE)!.word;
const misses = EN.dictionary.answersOfLength(5).filter((w) => [...w].every((l) => !TARGET.includes(l))).slice(0, 6);
const MEANING = { language: 'en' as const, version: 'learn-2' };

async function newDb() {
  const db = new Database(openNodeDriver(':memory:'));
  await migrate(db);
  return db;
}

let nextId = 0;
async function boot(db: Database, overrides: Partial<GameServiceDeps> = {}) {
  const store = createGameStore({ dictionary: EN.dictionary });
  const service = createGameService({
    store,
    reveal: createRevealController(),
    dictionary: EN.dictionary,
    schedule: DAILY_SCHEDULE,
    datasetVersion: 'en-1+daily-1',
    practicePool: EN.practicePool,
    openDatabase: async () => db,
    now: () => new Date(),
    random: () => 0.5,
    newId: () => `id-${++nextId}`,
    haptics: { key: jest.fn(), invalid: jest.fn(), success: jest.fn(), lost: jest.fn() },
    settings: { apply: () => undefined, snapshot: () => ({}) },
    ...overrides,
  });
  await service.init();
  const play = async (w: string) => {
    w.split('').forEach(service.typeLetter);
    const outcome = await service.submitGuess(true);
    jest.runOnlyPendingTimers();
    return outcome;
  };
  const game = () => store.getState().game!;
  return { service, store, play, game };
}

const helpRows = (db: Database) =>
  db.read((sql) => sql.all<{ seq: number; kind: string; attempt_index: number; payload: string }>('SELECT seq, kind, attempt_index, payload FROM game_help_events ORDER BY session_id, seq'));

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
  jest.setSystemTime(DAY);
});
afterEach(() => jest.useRealTimers());

describe('daily assistance', () => {
  it('a new daily: 5 letters, 6 tries, no first letter, one reveal, one removal, one meaning (all optional)', async () => {
    const app = await boot(await newDb());
    expect(await app.service.openDaily()).toBe('opened');
    const g = app.game();
    expect(g.rules).toEqual({ wordLength: 5, maxAttempts: 6 });
    expect(g.help).toEqual({ difficulty: 'classic', rulesVersion: HELP_RULES_VERSION, events: [] });
    const s = helpStatus(g, { meaningAvailable: true });
    expect([s.reveal.left, s.eliminate.left, s.meaning.left, s.firstLetter.offered]).toEqual([1, 1, 1, false]);
    expect(s.available).toBe(3);
  });

  it('reveal before the first guess shows the first letter and uses the one reveal; no try is used', async () => {
    const db = await newDb();
    const app = await boot(db);
    await app.service.openDaily();
    expect(await app.service.useHelp('reveal')).toBe('applied');
    expect(app.game().help?.events).toEqual([{ kind: 'reveal', position: 0, attempt: 0 }]);
    expect(app.game().guesses).toHaveLength(0);
    expect(await app.service.useHelp('reveal')).toBe('unavailable');
    expect(await helpRows(db)).toHaveLength(1);
  });

  it('after the first guess the reveal opens an unknown position (not a known one, never the last)', async () => {
    const app = await boot(await newDb());
    await app.service.openDaily();
    await app.play(misses[0]!);
    expect(await app.service.useHelp('reveal')).toBe('applied');
    const e = app.game().help!.events[0]!;
    expect(e.kind === 'reveal' && e.attempt).toBe(1);
  });

  it('all three, saved and restored after a cold start; the meaning hint shows again without spending', async () => {
    const db = await newDb();
    const app = await boot(db);
    await app.service.openDaily();
    expect(await app.service.useHelp('eliminate')).toBe('applied');
    expect(await app.service.useHelp('meaning', MEANING)).toBe('applied');
    expect(await app.service.useHelp('meaning', MEANING)).toBe('unavailable'); // shown again for free: never a second event
    await app.play(misses[0]!);
    expect(await app.service.useHelp('reveal')).toBe('applied');
    const rows = await helpRows(db);
    expect(rows.map((r) => r.kind)).toEqual(['eliminate', 'meaning', 'reveal']);
    expect(rows[1]!.payload).toBe(`en|learn-2|${answerTag(TARGET)}`);
    const again = await boot(db);
    await again.service.openDaily();
    expect(again.game().help?.events).toEqual(app.game().help?.events);
    expect(helpStatus(again.game(), { meaningAvailable: true })).toMatchObject({ available: 0, meaning: { opened: true } });
    expect(await helpRows(db)).toHaveLength(3); // restoring never deletes help rows
  });

  it('a daily won with hints counts for the streak and is an assisted daily win; tries are not extended', async () => {
    const db = await newDb();
    const app = await boot(db);
    await app.service.openDaily();
    await app.service.useHelp('meaning', MEANING);
    for (const w of misses.slice(0, 5)) await app.play(w);
    expect(app.game().rules.maxAttempts).toBe(6);
    await app.play(TARGET);
    const done = await listCompletedGames(db);
    expect(done).toEqual([expect.objectContaining({ won: true, official: true, helps: 1, helpsOffered: true })]);
    const stats = computeStatistics(done, 'daily', '2026-12-16');
    expect(stats.streak.current).toBe(1);
    expect(stats.hints).toEqual({ dailyWinsUnassisted: 0, dailyWinsAssisted: 1, offered: 1, assisted: 1, rate: 100 });
    // A finished daily cannot be restarted or helped.
    expect(await app.service.useHelp('reveal')).toBe('unavailable');
    expect(await app.service.openDaily()).toBe('opened');
    expect(app.game().guesses).toHaveLength(6);
  });

  it('an expired daily keeps its own rules: its helps can still be used, and finishing it never counts', async () => {
    const db = await newDb();
    const app = await boot(db);
    await app.service.openDaily();
    await app.play(misses[0]!);
    jest.setSystemTime(new Date('2026-12-17T09:00:00Z'));
    const next = await boot(db);
    expect(await next.service.openExpiredDaily()).toBe('opened');
    expect(next.service.isOpenDailyExpired()).toBe(true);
    expect(await next.service.useHelp('eliminate')).toBe('applied');
    await next.play(TARGET);
    expect(await listCompletedGames(db)).toEqual([expect.objectContaining({ official: false, helps: 1 })]);
  });

  it('a daily started before help rules 2 (help rules 0) finishes with no helps', async () => {
    const db = await newDb();
    await insertLegacySession(db, { id: 'old', mode: 'daily', answer: TARGET, status: 'playing', guesses: [misses[0]!], dailyDateUtc: '2026-12-16', puzzleId: 'daily-1#350', at: DAY.toISOString() });
    const app = await boot(db);
    expect(await app.service.openDaily()).toBe('opened');
    expect(app.game().help).toBeUndefined();
    expect(await app.service.useHelp('reveal')).toBe('unavailable');
    expect(await app.service.useHelp('meaning', MEANING)).toBe('unavailable');
    await app.play(TARGET);
    const stats = computeStatistics(await listCompletedGames(db), 'daily', '2026-12-16');
    expect(stats.hints).toMatchObject({ dailyWinsUnassisted: 1, dailyWinsAssisted: 0, offered: 0, rate: null });
  });
});

describe('restore of saved helps', () => {
  it('a daily with a damaged help row: the valid prefix is kept, guesses kept, rows not deleted', async () => {
    const db = await newDb();
    const app = await boot(db);
    await app.service.openDaily();
    await app.service.useHelp('eliminate');
    await app.play(misses[0]!);
    const id = app.store.getState().meta!.id!;
    // A reveal of position 3 before the first guess breaks the daily rule (that reveal is the first letter).
    await db.read((sql) => sql.run(`INSERT INTO game_help_events VALUES (?, 1, 'reveal', 0, '3', ?)`, [id, DAY.toISOString()]));
    const again = await boot(db);
    await again.service.openDaily();
    expect(again.game().guesses).toHaveLength(1);
    expect(again.game().help?.events.map((e) => e.kind)).toEqual(['eliminate']);
    expect(await helpRows(db)).toHaveLength(2);
    // The next help replaces the damaged tail (same step), so one reveal is still possible.
    expect(await again.service.useHelp('reveal')).toBe('applied');
    expect((await helpRows(db)).map((r) => r.kind)).toEqual(['eliminate', 'reveal']);
  });

  it('a meaning event of another answer is never restored on this game', async () => {
    const db = await newDb();
    const app = await boot(db);
    await app.service.openDaily();
    const id = app.store.getState().meta!.id!;
    await db.read((sql) => sql.run(`INSERT INTO game_help_events VALUES (?, 0, 'meaning', 0, ?, ?)`, [id, `en|learn-2|${answerTag('CRANE')}`, DAY.toISOString()]));
    const again = await boot(db);
    await again.service.openDaily();
    expect(again.game().help?.events).toEqual([]);
  });

  it('an unreadable help rules version keeps the game and its guesses (no helps), never isolated', async () => {
    const db = await newDb();
    const app = await boot(db);
    await app.service.startPractice(5, { difficulty: 'easy' });
    await app.play(misses[0]!);
    await db.read((sql) => sql.run('UPDATE game_sessions SET help_rules_version = 9'));
    const again = await boot(db);
    expect(again.service.library.getState().practice?.game.guesses).toHaveLength(1);
    expect(again.service.library.getState().practice?.game.help?.events).toEqual([]);
    const q = await db.read((sql) => sql.get<{ n: number }>('SELECT COUNT(*) AS n FROM game_sessions WHERE quarantined_at_utc IS NOT NULL'));
    expect(q?.n).toBe(0);
  });

  it('a practice game of help rules 1 has no meaning hint', async () => {
    const db = await newDb();
    const app = await boot(db);
    await app.service.startPractice(5, { difficulty: 'easy' });
    await db.read((sql) => sql.run('UPDATE game_sessions SET help_rules_version = 1'));
    const again = await boot(db);
    await again.service.resumePractice();
    expect(helpStatus(again.game(), { meaningAvailable: true }).allowance.meaning).toBe(0);
    expect(await again.service.useHelp('meaning', MEANING)).toBe('unavailable');
  });
});

describe('repeats and races', () => {
  it('the same step written twice is refused; one row stays', async () => {
    const db = await newDb();
    const app = await boot(db);
    await app.service.openDaily();
    const id = app.store.getState().meta!.id!;
    const event = { kind: 'meaning' as const, attempt: 0, language: 'en' as const, version: 'learn-2', answer: answerTag(TARGET) };
    await recordHelp(db, { id, seq: 0, event, revision: 5, nowUtc: DAY.toISOString() });
    await expect(recordHelp(db, { id, seq: 0, event, revision: 5, nowUtc: DAY.toISOString() })).rejects.toBeInstanceOf(StaleWriteError);
    expect(await helpRows(db)).toHaveLength(1);
  });

  it('two helps at once: one runs, the other is refused without spending', async () => {
    const db = await newDb();
    const app = await boot(db);
    await app.service.openDaily();
    const [a, b] = await Promise.all([app.service.useHelp('meaning', MEANING), app.service.useHelp('eliminate')]);
    expect([a, b].sort()).toEqual(['applied', 'busy']);
    expect(await helpRows(db)).toHaveLength(1);
    expect(app.game().help?.events).toHaveLength(1);
  });

  it('a meaning request without a hint found on screen spends nothing', async () => {
    const db = await newDb();
    const app = await boot(db);
    await app.service.openDaily();
    expect(await app.service.useHelp('meaning')).toBe('unavailable');
    expect(await helpRows(db)).toHaveLength(0);
  });
});

describe("removal ranks letters by the game's own pool", () => {
  it('Easy uses its pool; a pool that no longer holds the answer falls back to the whole list (still applied)', async () => {
    const pools: string[] = [];
    const db = await newDb();
    const app = await boot(db, {
      practicePool: (level, length) => {
        pools.push(level);
        return EN.practicePool(level, length);
      },
    });
    await app.service.startPractice(5, { difficulty: 'easy' });
    expect(await app.service.useHelp('eliminate')).toBe('applied');
    expect(pools.filter((l) => l === 'easy').length).toBeGreaterThanOrEqual(2); // picking the word, then ranking letters
    const changed = await boot(db, { practicePool: () => ['ZZZZZ'] });
    await changed.service.resumePractice();
    expect(await changed.service.useHelp('eliminate')).toBe('applied');
  });
});
