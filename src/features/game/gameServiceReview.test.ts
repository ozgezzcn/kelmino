/**
 * Final gameplay review on a real SQLite engine (node:sqlite, not a device):
 *   - a save that fails late, after the player already opened another game, never reports a
 *     storage error on (or types queued letters into) the game now on screen;
 *   - statistics count the same valid hints the restored game shows: damaged help rows (bad
 *     second help, other answer's meaning, wrong try, repeats, bad payload, last letter) are
 *     never counted, never deleted, and never touch guesses, the streak or other games.
 */
import { DAILY_SCHEDULE, WORD_DICTIONARY, wordDataFor } from '@/data/wordData';
import { getDailyPuzzle } from '@/game/daily';
import type { GameLanguage } from '@/game/language';
import { answerTag, chosenHelps } from '@/game/help';
import { computeStatistics } from '@/game/statistics';
import { Database } from '@/persistence/database';
import { listCompletedGames, listHistory, loadActiveGames } from '@/persistence/gameRepository';
import { migrate } from '@/persistence/migrations';
import { openNodeDriver } from '@/persistence/testing/nodeDriver';
import { createGameStore } from '@/store/gameStore';

import { createGameService } from './gameService';
import { createRevealController } from './reveal';

const DAY = new Date('2026-12-16T12:00:00Z');
const EN = wordDataFor('en');
const TR = wordDataFor('tr');
const TARGET = getDailyPuzzle(DAY, DAILY_SCHEDULE)!.word;
const misses = EN.dictionary.answersOfLength(5).filter((w) => [...w].every((l) => !TARGET.includes(l))).slice(0, 6);
const MEANING = { language: 'en' as const, version: 'learn-2' };

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
  jest.setSystemTime(DAY);
});
afterEach(() => jest.useRealTimers());

async function boot(options: { db?: Database; fail?: (sql: string) => boolean } = {}) {
  const database = options.db ?? new Database(openNodeDriver(':memory:', { failWhen: (sql) => options.fail?.(sql) ?? false }));
  if (!options.db) await migrate(database);
  const store = createGameStore({ dictionary: WORD_DICTIONARY, dictionaryFor: (l) => (l === 'tr' ? TR.dictionary : WORD_DICTIONARY) });
  const reveal = createRevealController();
  let active: GameLanguage = 'en';
  let n = 0;
  const make = (language: GameLanguage) =>
    createGameService({
      store,
      reveal,
      dictionary: language === 'tr' ? TR.dictionary : WORD_DICTIONARY,
      schedule: language === 'tr' ? TR.schedule : DAILY_SCHEDULE,
      datasetVersion: language === 'tr' ? TR.datasetVersion : 'en-1+daily-1',
      practicePool: language === 'tr' ? TR.practicePool : EN.practicePool,
      openDatabase: async () => database,
      now: () => new Date(),
      random: () => 0.25,
      newId: () => `${language}-${++n}-${Math.random().toString(36).slice(2, 8)}`,
      haptics: { key: jest.fn(), invalid: jest.fn(), success: jest.fn(), lost: jest.fn() },
      settings: { apply: () => undefined, snapshot: () => ({}) },
      isActive: () => active === language,
    });
  const en = make('en');
  const tr = make('tr');
  await en.init();
  await tr.init();
  const play = async (service: typeof en, word: string) => {
    [...word].forEach(service.typeLetter);
    const outcome = await service.submitGuess(true);
    jest.runOnlyPendingTimers();
    return outcome;
  };
  return { db: database, store, en, tr, play, setActive: (l: GameLanguage) => (active = l), game: () => store.getState().game! };
}

describe('late failures never reach the game now on screen', () => {
  it('a help save that fails after the Turkish daily opened: no storage error on the Turkish game', async () => {
    let failHelps = false;
    const app = await boot({ fail: (sql) => failHelps && /INSERT INTO game_help_events/.test(sql) });
    await app.en.openDaily();
    failHelps = true;
    const pending = app.en.useHelp('meaning', MEANING); // still saving…
    app.setActive('tr');
    await app.tr.openDaily(); // …when the player switches to Turkish
    expect(await pending).toBe('failed');
    expect(app.game().language).toBe('tr');
    expect(app.store.getState().feedback).toBeNull();
  });

  it('a guess save that fails after the Turkish daily opened: no storage error, and letters typed meanwhile stay out of it', async () => {
    let failGuesses = false;
    const app = await boot({ fail: (sql) => failGuesses && /INSERT INTO guesses/.test(sql) });
    await app.en.openDaily();
    [...misses[0]!].forEach(app.en.typeLetter);
    failGuesses = true;
    const pending = app.en.submitGuess(true);
    app.en.typeLetter('Q'); // queued behind the save
    app.setActive('tr');
    await app.tr.openDaily();
    expect(await pending).toBe('failed');
    expect(app.game().language).toBe('tr');
    expect(app.game().currentInput).toBe('');
    expect(app.store.getState().feedback).toBeNull();
  });

  it('letters typed while the winning guess is saved never land on the Turkish game opened right after', async () => {
    const app = await boot();
    await app.en.openDaily();
    [...TARGET].forEach(app.en.typeLetter);
    const pending = app.en.submitGuess(true);
    app.en.typeLetter('Q'); // queued behind the save
    app.setActive('tr');
    const opening = app.tr.openDaily();
    await pending;
    await opening;
    expect(app.game().language).toBe('tr');
    expect(app.game().currentInput).toBe('');
  });

  it('the same failure on the game still on screen is reported, as before', async () => {
    const app = await boot({ fail: (sql) => /INSERT INTO game_help_events/.test(sql) });
    await app.en.openDaily();
    expect(await app.en.useHelp('eliminate')).toBe('failed');
    expect(app.store.getState().feedback?.error).toBe('STORAGE');
  });
});

/** Inserts a raw help row as damage would leave it (no validation). */
async function damage(db: Database, id: string, seq: number, kind: string, attempt: number, payload: string): Promise<void> {
  await db.read((sql) => sql.run('INSERT INTO game_help_events VALUES (?, ?, ?, ?, ?, ?)', [id, seq, kind, attempt, payload, DAY.toISOString()]));
}

const helpRows = async (db: Database) => (await db.read((sql) => sql.all<{ n: number }>('SELECT COUNT(*) AS n FROM game_help_events')))[0]!.n;

/** Plays today's English daily with `helps`, adds damaged rows, finishes it; returns the shown and counted hints. */
async function dailyWithDamage(setup: (ctx: { db: Database; id: string; seq: number }) => Promise<void>, helps: ('eliminate' | 'meaning' | 'reveal')[]) {
  const app = await boot();
  await app.en.openDaily();
  for (const h of helps) expect(await app.en.useHelp(h, h === 'meaning' ? MEANING : undefined)).toBe('applied');
  const id = app.store.getState().meta!.id!;
  await setup({ db: app.db, id, seq: helps.length });
  // A cold start restores the game (valid prefix only), then it is finished.
  const again = await boot({ db: app.db });
  await again.en.openDaily();
  await again.play(again.en, misses[0]!);
  await again.play(again.en, TARGET);
  const shown = chosenHelps(again.game());
  const done = await listCompletedGames(app.db);
  // A third start shows the finished game exactly as stored.
  const third = await boot({ db: app.db });
  await third.en.openDaily();
  return { shown, counted: done[0]?.helps, restored: chosenHelps(third.game()), done, db: app.db, guesses: third.game().guesses.length };
}

describe('statistics count the hints the game shows', () => {
  it.each<[string, ('eliminate' | 'meaning' | 'reveal')[], (c: { db: Database; id: string; seq: number }) => Promise<void>, number]>([
    ['a valid first help, then an invalid second (a reveal not of the first letter before any guess)', ['eliminate'], (c) => damage(c.db, c.id, c.seq, 'reveal', 0, '3'), 1],
    ['a meaning row of another answer', [], (c) => damage(c.db, c.id, c.seq, 'meaning', 0, `en|learn-2|${answerTag('CRANE')}`), 0],
    ['a wrong try index', ['meaning'], (c) => damage(c.db, c.id, c.seq, 'eliminate', 4, 'Q'), 1],
    ['the same help repeated beyond the allowance', ['eliminate'], (c) => damage(c.db, c.id, c.seq, 'eliminate', 0, 'Z'), 1],
    ['an unreadable payload', [], (c) => damage(c.db, c.id, c.seq, 'reveal', 0, 'x'), 0],
    ['a broken row followed by rows that would be valid alone', ['meaning'], async (c) => {
      await damage(c.db, c.id, c.seq, 'reveal', 0, '9');
      await damage(c.db, c.id, c.seq + 1, 'eliminate', 0, 'Q');
    }, 1],
  ])('%s', async (_name, helps, setup, expected) => {
    const r = await dailyWithDamage(setup, helps);
    expect(r.shown).toBe(expected);
    expect(r.restored).toBe(expected);
    expect(r.counted).toBe(expected);
    expect(r.guesses).toBe(2);
    expect(r.done).toEqual([expect.objectContaining({ won: true, official: true, attempts: 2 })]);
    // The damaged rows are still there (never deleted by restore or statistics).
    expect(await helpRows(r.db)).toBeGreaterThan(expected);
    const stats = computeStatistics(r.done, 'daily', '2026-12-16');
    expect(stats.streak.current).toBe(1);
    expect(stats.hints.dailyWinsAssisted + stats.hints.dailyWinsUnassisted).toBe(1);
    expect(stats.hints.dailyWinsAssisted).toBe(expected > 0 ? 1 : 0);
  });

  it('a corrupted row revealing the last unknown letter (Easy, 3 letters) is never counted', async () => {
    const app = await boot();
    await app.en.startPractice(3, { difficulty: 'easy' });
    const g = app.game();
    expect(g.help?.events).toEqual([{ kind: 'first', position: 0, attempt: 0 }]);
    expect(await app.en.useHelp('reveal')).toBe('applied');
    const id = app.store.getState().meta!.id!;
    const unknown = [0, 1, 2].find((p) => !app.game().help!.events.some((e) => 'position' in e && e.position === p))!;
    await damage(app.db, id, 2, 'reveal', 0, String(unknown));
    const again = await boot({ db: app.db });
    const active = await loadActiveGames(again.db, '2026-12-16', DAY.toISOString(), 'en');
    expect(chosenHelps(active.practice!.game)).toBe(1);
    expect(await again.en.resumePractice()).toBe('opened');
    await again.play(again.en, again.game().target);
    expect((await listCompletedGames(app.db))[0]).toMatchObject({ helps: 1, won: true });
  });

  it('after restore the next help replaces the damaged tail and is counted once', async () => {
    const app = await boot();
    await app.en.openDaily();
    await app.en.useHelp('eliminate');
    const id = app.store.getState().meta!.id!;
    await damage(app.db, id, 1, 'reveal', 0, '3');
    const again = await boot({ db: app.db });
    await again.en.openDaily();
    expect(await again.en.useHelp('reveal')).toBe('applied');
    await again.play(again.en, TARGET);
    expect((await listCompletedGames(app.db))[0]).toMatchObject({ helps: 2 });
    expect(chosenHelps(again.game())).toBe(2);
  });

  it('damage in one game never changes another game or the history', async () => {
    const app = await boot();
    await app.en.startPractice(5, { difficulty: 'easy' });
    await app.en.useHelp('eliminate');
    await app.play(app.en, app.game().target);
    await app.en.openDaily();
    await app.play(app.en, TARGET);
    const before = await listHistory(app.db, { limit: 10 });
    const daily = app.store.getState().meta!.id!;
    await damage(app.db, daily, 0, 'meaning', 0, 'garbage');
    const done = await listCompletedGames(app.db);
    expect(done.map((g) => [g.mode, g.helps]).sort()).toEqual([['daily', 0], ['practice', 1]]);
    expect(await listHistory(app.db, { limit: 10 })).toEqual(before);
  });
});

describe('a finished daily says "expired" only when it did not count', () => {
  it('won today (counted), still on the result after midnight UTC: not called expired', async () => {
    const app = await boot();
    await app.en.openDaily();
    await app.play(app.en, TARGET);
    expect(app.en.isOpenDailyExpired()).toBe(false);
    jest.setSystemTime(new Date('2026-12-17T00:01:00Z'));
    expect(app.en.isOpenDailyExpired()).toBe(false);
  });

  it('finished after its day (not counted): expired, before and after a restart', async () => {
    const app = await boot();
    await app.en.openDaily();
    await app.play(app.en, misses[0]!);
    jest.setSystemTime(new Date('2026-12-17T09:00:00Z'));
    const next = await boot({ db: app.db });
    await next.en.openExpiredDaily();
    await next.play(next.en, TARGET);
    expect(next.en.isOpenDailyExpired()).toBe(true);
  });
});

describe('opening the daily never rejects', () => {
  it('a daily already started elsewhere whose record then cannot be read: "unavailable", no rejection', async () => {
    let failRead = false;
    const db = new Database(openNodeDriver(':memory:', { failWhen: (sql) => failRead && /mode = 'daily' AND daily_date_utc = \?/.test(sql) }));
    await migrate(db);
    const late = await boot({ db }); // its library is read before the other start
    const first = await boot({ db });
    await first.en.openDaily();
    failRead = true;
    await expect(late.en.openDaily()).resolves.toBe('unavailable');
  });
});
