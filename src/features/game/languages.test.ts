/**
 * English and Turkish games side by side, as the app runs them: one service
 * per game language, one shared game store and one database (node:sqlite, not a device).
 */
import { DAILY_SCHEDULE, WORD_DICTIONARY, wordDataFor } from '@/data/wordData';
import { getDailyPuzzle } from '@/game/daily';
import type { GameLanguage } from '@/game/language';
import { Database } from '@/persistence/database';
import { migrate } from '@/persistence/migrations';
import { openNodeDriver } from '@/persistence/testing/nodeDriver';
import { createGameStore } from '@/store/gameStore';

import { createGameService } from './gameService';
import { createRevealController } from './reveal';

const DAY = new Date('2026-12-16T12:00:00Z');
const TR = wordDataFor('tr');
const EN_TARGET = getDailyPuzzle(DAY, DAILY_SCHEDULE)!.word;
const TR_TARGET = getDailyPuzzle(DAY, TR.schedule)!.word;
const enMiss = WORD_DICTIONARY.answersOfLength(5).filter((w) => w !== EN_TARGET)[0]!;
const trMisses = TR.dictionary.answersOfLength(5).filter((w) => w !== TR_TARGET);

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(DAY);
});
afterEach(() => jest.useRealTimers());

/** Draft writes (`saveDraft`) reaching the database. */
const DRAFT_SQL = /SET current_input = \?, revision = \?/;

async function boot(db?: Database) {
  const drafts: string[] = [];
  const database = db ?? new Database(openNodeDriver(':memory:', { failWhen: (sql) => (DRAFT_SQL.test(sql) && drafts.push(sql), false) }));
  if (!db) await migrate(database);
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
      openDatabase: async () => database,
      now: () => new Date(),
      random: () => 0.25,
      newId: () => `${language}-${++n}`,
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
  return { db: database, drafts, store, en, tr, play, setActive: (l: GameLanguage) => (active = l), game: () => store.getState().game! };
}

describe('independent game languages', () => {
  it('the Turkish daily has its own id and target, checked against Turkish words only', async () => {
    const app = await boot();
    app.setActive('tr');
    expect(await app.tr.openDaily()).toBe('opened');
    expect(app.game()).toMatchObject({ language: 'tr', rules: { wordLength: 5, maxAttempts: 6 } });
    expect(app.game().puzzleId).toBe('tr-daily-1#350');
    expect(await app.play(app.tr, enMiss)).not.toBe('accepted'); // an English word is not a Turkish guess
    expect(app.game().guesses).toHaveLength(0);
    for (let i = 0; i < 5; i++) app.tr.deleteLetter();
    await app.play(app.tr, trMisses[0]!);
    expect(app.game().guesses).toHaveLength(1);
  });

  it('winning the English daily never touches the Turkish streak, and the reverse', async () => {
    const app = await boot();
    await app.en.openDaily();
    await app.play(app.en, EN_TARGET);
    app.setActive('tr');
    await app.tr.openDaily();
    for (const w of trMisses.slice(0, 6)) await app.play(app.tr, w);
    expect(app.en.library.getState().progress).toMatchObject({ streak: { current: 1 }, dailiesPlayed: 1 });
    expect(app.tr.library.getState().progress).toMatchObject({ streak: { current: 0 }, dailiesPlayed: 1 });
    expect((await app.en.loadStatistics('daily'))?.played).toBe(1);
    expect((await app.tr.loadStatistics('daily'))).toMatchObject({ played: 1, won: 0, lost: 1 });
    const enHistory = (await app.en.loadHistory(null))!.entries;
    const trHistory = (await app.tr.loadHistory(null))!.entries;
    expect(enHistory.map((e) => e.word)).toEqual([EN_TARGET]);
    expect(trHistory.map((e) => e.word)).toEqual([TR_TARGET]);
  });

  it('EN practice with 2 guesses and a draft → TR practice → back: the English game is exactly as left', async () => {
    const app = await boot();
    await app.en.startPractice(5);
    const enTarget = app.game().target;
    const enWords = WORD_DICTIONARY.answersOfLength(5).filter((w) => w !== enTarget).slice(0, 2);
    for (const w of enWords) await app.play(app.en, w);
    'PL'.split('').forEach(app.en.typeLetter);
    await app.en.suspend();

    app.setActive('tr');
    await app.en.flush();
    expect(await app.tr.startPractice(5)).toBe('opened');
    expect(app.game().language).toBe('tr');
    expect(app.game().guesses).toHaveLength(0);
    'ŞİŞ'.split('').forEach(app.tr.typeLetter);
    expect(app.game().currentInput).toBe('ŞİŞ');
    await app.tr.suspend();

    app.setActive('en');
    expect(await app.en.resumePractice()).toBe('opened');
    expect(app.game()).toMatchObject({ target: enTarget, currentInput: 'PL' });
    expect(app.game().language ?? 'en').toBe('en'); // English games may omit it (pre-5.1 shape)
    expect(app.game().guesses.map((g) => g.word)).toEqual(enWords);
    expect(app.tr.library.getState().practice?.game.currentInput).toBe('ŞİŞ');
  });

  it('a slow opening that finishes after the player switched back is dropped (EN → TR → EN quickly)', async () => {
    const app = await boot();
    await app.en.startPractice(5);
    const enSession = app.store.getState().session;
    app.setActive('tr');
    const opening = app.tr.startPractice(6); // still running…
    app.setActive('en'); // …when the player switches back
    expect(await opening).toBe('stale');
    expect(app.store.getState().session).toBe(enSession);
    expect(app.game().language ?? 'en').toBe('en');
  });

  it('restart: each language finds its own games again', async () => {
    const first = await boot();
    await first.en.startPractice(6);
    const enTarget = first.game().target;
    first.setActive('tr');
    await first.tr.startPractice(7);
    const trTarget = first.game().target;
    await first.tr.flush();

    const again = await boot(first.db);
    again.setActive('tr');
    await again.tr.resumePractice();
    expect(again.game()).toMatchObject({ language: 'tr', target: trTarget });
    again.setActive('en');
    await again.en.resumePractice();
    expect(again.game()).toMatchObject({ target: enTarget });
    expect(again.game().language ?? 'en').toBe('en');
  });
});

describe('drafts: each service saves only games of its own language', () => {
  const row = (app: Awaited<ReturnType<typeof boot>>, id: string) =>
    app.db.read((sql) => sql.get<{ current_input: string; revision: number }>('SELECT current_input, revision FROM game_sessions WHERE id = ?', [id]));

  it('flushing every started service (background, foreground) writes the open Turkish draft once, by Turkish', async () => {
    const app = await boot();
    app.setActive('tr');
    await app.tr.startPractice(5);
    const id = app.store.getState().meta!.id!;
    'ŞİŞ'.split('').forEach(app.tr.typeLetter);
    await Promise.all([app.en.flush(), app.tr.flush()]);
    expect(app.drafts).toHaveLength(1);
    expect(await row(app, id)).toEqual({ current_input: 'ŞİŞ', revision: 1 });
    expect(app.store.getState().meta!.revision).toBe(1);
  });

  it('and the reverse: an English draft (a game without a language field) is written once, by English', async () => {
    const app = await boot();
    await app.en.startPractice(5);
    expect(app.game().language ?? 'en').toBe('en');
    const id = app.store.getState().meta!.id!;
    'PL'.split('').forEach(app.en.typeLetter);
    await app.tr.flush();
    expect(app.drafts).toHaveLength(0);
    await Promise.all([app.tr.flush(), app.en.flush()]);
    expect(app.drafts).toHaveLength(1);
    expect(await row(app, id)).toEqual({ current_input: 'PL', revision: 1 });
  });

  it('an English draft timer still pending when a Turkish game opens never writes into it', async () => {
    const app = await boot();
    await app.en.startPractice(5);
    'PL'.split('').forEach(app.en.typeLetter); // English timer pending
    await app.en.flush(); // leaving the game screen saves it (play screen unmount)
    'A'.split('').forEach(app.en.typeLetter); // a late key: a new English timer
    app.setActive('tr');
    await app.tr.startPractice(5);
    const trId = app.store.getState().meta!.id!;
    const before = app.drafts.length;
    jest.runOnlyPendingTimers(); // the old English timer fires with the Turkish game on screen
    await app.en.flush();
    expect(app.drafts).toHaveLength(before);
    expect(app.store.getState().meta!.revision).toBe(0);
    expect(await row(app, trId)).toEqual({ current_input: '', revision: 0 });
  });

  it('flush racing a guess: one guess, one final input, revisions only go up', async () => {
    const app = await boot();
    await app.en.startPractice(5);
    const id = app.store.getState().meta!.id!;
    const word = WORD_DICTIONARY.answersOfLength(5).find((w) => w !== app.game().target)!;
    [...word].forEach(app.en.typeLetter);
    const [, outcome] = await Promise.all([app.en.flush(), app.en.submitGuess(true), app.tr.flush()]);
    expect(outcome).toBe('accepted');
    expect(app.game().guesses).toHaveLength(1);
    const stored = await row(app, id);
    expect(stored).toEqual({ current_input: '', revision: app.store.getState().meta!.revision });
    expect(app.drafts).toHaveLength(1);
  });
});

describe('a hint racing a game-language switch', () => {
  it('a meaning hint still being saved when the Turkish daily opens never lands on the Turkish game', async () => {
    const app = await boot();
    await app.en.openDaily();
    const enId = app.store.getState().meta!.id;
    const pending = app.en.useHelp('meaning', { language: 'en', version: 'learn-2' }); // still saving…
    app.setActive('tr');
    await app.tr.openDaily(); // …when the player switches to Turkish
    await pending;
    expect(app.game().language).toBe('tr');
    expect(app.game().help?.events).toEqual([]);
    const rows = await app.db.read((sql) => sql.all<{ session_id: string; kind: string }>('SELECT session_id, kind FROM game_help_events'));
    expect(rows.every((r) => r.session_id === enId)).toBe(true); // if saved at all, only on the English game
    app.setActive('en');
    await app.en.openDaily();
    expect(app.game().help?.events.map((e) => e.kind)).toEqual(rows.map((r) => r.kind)); // memory and storage agree
  });
});
