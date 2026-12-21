/**
 * Saved words on a real SQLite engine (Node's node:sqlite), including the upgrade of a
 * schema-1 database (before saved words). Not a test of expo-sqlite on a device.
 */
import { createGame } from '@/game/engine';

import { Database } from './database';
import { insertSession, listCompletedGames, listHistory, loadActiveGames, recordGuess } from './gameRepository';
import { getSchemaVersion, migrate, MIGRATIONS, SCHEMA_VERSION } from './migrations';
import { loadSettingValues, saveSettingValues } from './settingsRepository';
import { insertLegacySession } from './testing/legacyRows';
import { openNodeDriver, removeDb, tempDbPath, type NodeDriverHooks } from './testing/nodeDriver';
import {
  getSavedWord,
  hasAnyGame,
  listSavedWords,
  normalizeSavedWord,
  recordReview,
  removeWord,
  restoreWord,
  saveWord,
  setLearningStatus,
} from './wordsRepository';

const NOW = '2026-12-16T10:00:00.000Z';
const LATER = '2026-12-16T11:00:00.000Z';

async function open(path = ':memory:', hooks: NodeDriverHooks = {}) {
  const driver = openNodeDriver(path, hooks);
  const db = new Database(driver);
  await migrate(db);
  return { db, driver };
}

const save = (db: Database, word: string, id = `w-${word}`, source: string | null = null, at = NOW) =>
  saveWord(db, { id, word, sourceSessionId: source, learningVersion: 'learn-1', nowUtc: at });

async function finishedPractice(db: Database, id: string, target: string) {
  const g = createGame({ mode: 'practice', target });
  if (!g.ok) throw new Error('bad game');
  await insertSession(db, { id, game: g.value, dailyDateUtc: null, datasetVersion: 'en-1', nowUtc: NOW });
  await recordGuess(db, { id, attemptIndex: 0, word: target, status: 'won', nextInput: '', revision: 100, nowUtc: NOW, official: null });
}

describe('schema 2 upgrade (schema-1 database → saved words)', () => {
  it('keeps the daily, the practice draft, history, streak data and settings', async () => {
    const file = tempDbPath();
    try {
      // A schema-1 database only.
      const v1 = new Database(openNodeDriver(file));
      await migrate(v1, MIGRATIONS.slice(0, 1));
      expect(await getSchemaVersion(v1)).toBe(1);
      // Rows written exactly as the schema-1 app wrote them (no language column).
      await insertLegacySession(v1, { id: 'd1', mode: 'daily', answer: 'ROGUE', status: 'won', guesses: ['ROGUE'], official: 1, at: NOW });
      await insertLegacySession(v1, { id: 'p1', mode: 'practice', answer: 'CRANE', status: 'playing', guesses: ['SLATE'], currentInput: 'CR', at: NOW });
      await saveSettingValues(v1, { theme: 'dark', practice_length: '7' });
      await v1.close();

      const v2 = new Database(openNodeDriver(file));
      expect(await migrate(v2)).toEqual({ from: 1, to: SCHEMA_VERSION });
      expect((await listCompletedGames(v2)).map((g) => [g.id, g.won, g.attempts, g.official])).toEqual([['d1', true, 1, true]]);
      const active = await loadActiveGames(v2, '2026-12-16', NOW);
      expect(active.todayDaily?.status).toBe('won');
      expect(active.practice?.game.guesses.map((g) => g.word)).toEqual(['SLATE']);
      expect(active.practice?.game.currentInput).toBe('CR');
      expect((await listHistory(v2, { limit: 10 })).entries.map((h) => h.id)).toEqual(['d1']);
      expect(await loadSettingValues(v2)).toEqual({ theme: 'dark', practice_length: '7' });
      expect(await listSavedWords(v2)).toEqual([]);
      // Re-running is a no-op: no duplicate table, no duplicate rows.
      expect(await migrate(v2)).toEqual({ from: SCHEMA_VERSION, to: SCHEMA_VERSION });
      await v2.close();
    } finally {
      removeDb(file);
    }
  });

  it('a failing upgrade rolls back to schema 1 with every game intact, and can be retried', async () => {
    const driver = openNodeDriver(':memory:', { failWhen: (sql) => sql.includes('ix_saved_words_saved') });
    const db = new Database(driver);
    await migrate(db, MIGRATIONS.slice(0, 1));
    await insertLegacySession(db, { id: 'p1', mode: 'practice', answer: 'CRANE', status: 'won', guesses: ['CRANE'], at: NOW });
    await expect(migrate(db)).rejects.toThrow('simulated storage failure');
    expect(await getSchemaVersion(db)).toBe(1);
    expect(await driver.get("SELECT name FROM sqlite_master WHERE name = 'saved_words'")).toBeNull();
    expect(await hasAnyGame(db)).toBe(true);
  });
});

describe('saved words', () => {
  it('normalizes without locale rules (Turkish İ/ı never sneak in) and rejects non-letters', () => {
    expect(normalizeSavedWord(' CRANE ')).toBe('crane');
    expect(normalizeSavedWord('Idiom')).toBe('idiom');
    expect(normalizeSavedWord('İdiom')).toBeNull();
    expect(normalizeSavedWord('can’t')).toBeNull();
    expect(normalizeSavedWord('')).toBeNull();
  });

  it('save, then save again: one row, the first save wins', async () => {
    const { db } = await open();
    const first = await save(db, 'CRANE', 'w1');
    const again = await save(db, 'crane', 'w2', null, LATER);
    expect(again).toEqual(first);
    expect((await listSavedWords(db)).map((w) => w.id)).toEqual(['w1']);
    expect(first).toMatchObject({ word: 'crane', status: 'saved', reviewCount: 0, learningVersion: 'learn-1' });
  });

  it('concurrent saves (a fast double tap) never create a duplicate', async () => {
    const { db } = await open();
    const results = await Promise.all([save(db, 'crane', 'a'), save(db, 'CRANE', 'b'), save(db, 'Crane', 'c')]);
    expect(new Set(results.map((r) => r.id))).toEqual(new Set(['a']));
    expect(await listSavedWords(db)).toHaveLength(1);
  });

  it('keeps the source game when it exists; an unknown source is stored as none', async () => {
    const { db } = await open();
    await finishedPractice(db, 'p1', 'CRANE');
    expect((await save(db, 'crane', 'w1', 'p1')).sourceSessionId).toBe('p1');
    expect((await save(db, 'slate', 'w2', 'missing')).sourceSessionId).toBeNull();
  });

  it('remove deletes only the word: games, history and statistics stay; undo restores it exactly', async () => {
    const { db } = await open();
    await finishedPractice(db, 'p1', 'CRANE');
    await save(db, 'crane', 'w1', 'p1');
    await recordReview(db, 'crane', 'learning', LATER);
    const before = await getSavedWord(db, 'crane');
    const removed = await removeWord(db, 'CRANE');
    expect(removed).toEqual(before);
    expect(await listSavedWords(db)).toEqual([]);
    expect((await listCompletedGames(db)).map((g) => [g.id, g.won])).toEqual([['p1', true]]);
    expect(await restoreWord(db, removed!)).toEqual(before);
    expect(await removeWord(db, 'nothing')).toBeNull();
  });

  it('remove and save again starts fresh', async () => {
    const { db } = await open();
    await save(db, 'crane', 'w1');
    await setLearningStatus(db, 'crane', 'mastered', LATER);
    await removeWord(db, 'crane');
    const fresh = await save(db, 'crane', 'w2', null, LATER);
    expect(fresh).toMatchObject({ id: 'w2', status: 'saved', reviewCount: 0 });
  });

  it('status changes and reviews update only learning fields', async () => {
    const { db } = await open();
    await save(db, 'crane');
    expect(await setLearningStatus(db, 'crane', 'learning', LATER)).toMatchObject({ status: 'learning', reviewCount: 0, updatedAtUtc: LATER });
    expect(await recordReview(db, 'crane', 'mastered', LATER)).toMatchObject({ status: 'mastered', reviewCount: 1, lastReviewedAtUtc: LATER });
    expect(await setLearningStatus(db, 'crane', 'bogus' as never, LATER)).toBeNull();
  });

  it('newest first; persists across reopen', async () => {
    const file = tempDbPath();
    try {
      const first = await open(file);
      await save(first.db, 'crane', 'w1', null, NOW);
      await save(first.db, 'slate', 'w2', null, LATER);
      await first.db.close();
      const second = await open(file);
      expect((await listSavedWords(second.db)).map((w) => w.word)).toEqual(['slate', 'crane']);
      await second.db.close();
    } finally {
      removeDb(file);
    }
  });

  it('a failed write leaves nothing behind and reports the error', async () => {
    const { db } = await open(':memory:', { failWhen: (sql) => sql.startsWith('INSERT INTO saved_words (') });
    await expect(save(db, 'crane')).rejects.toThrow('simulated storage failure');
    expect(await listSavedWords(db)).toEqual([]);
  });

  it('the database rejects malformed words and statuses', async () => {
    const { driver } = await open();
    await expect(driver.run("INSERT INTO saved_words (id, normalized_word, saved_at_utc, updated_at_utc) VALUES ('x', 'Crane', 'a', 'a')")).rejects.toThrow();
    await expect(
      driver.run("INSERT INTO saved_words (id, normalized_word, learning_status, saved_at_utc, updated_at_utc) VALUES ('x', 'crane', 'done', 'a', 'a')"),
    ).rejects.toThrow();
  });
});
