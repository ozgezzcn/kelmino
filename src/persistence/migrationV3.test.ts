/**
 * Schema 3 (game language) on a real SQLite engine (Node's node:sqlite): upgrades from the
 * Schema 1 and schema 2 layouts (the English-only app versions), written with raw legacy SQL, and the per-language rules.
 * Not a test of expo-sqlite on a device.
 */
import { createGame } from '@/game/engine';
import type { GameState } from '@/game/types';

import { Database } from './database';
import {
  insertSession,
  listCompletedGames,
  listHistory,
  loadActiveGames,
  loadDailyByDate,
  recordGuess,
  StorageConflictError,
} from './gameRepository';
import { getSchemaVersion, migrate, MIGRATIONS, SCHEMA_VERSION } from './migrations';
import { loadSettingValues, saveSettingValues } from './settingsRepository';
import { insertLegacySavedWord, insertLegacySession } from './testing/legacyRows';
import { openNodeDriver, removeDb, tempDbPath } from './testing/nodeDriver';
import { getSavedWord, listSavedWords, removeWord, restoreWord, saveWord } from './wordsRepository';

const NOW = '2026-12-16T10:00:00.000Z';
const TODAY = '2026-12-16';

function game(options: Parameters<typeof createGame>[0]): GameState {
  const g = createGame(options);
  if (!g.ok) throw new Error(g.error);
  return g.value;
}

/** Everything a schema-2 (English-only) player can have: daily (won), practice in progress with a draft, history, words, settings. */
async function seedLegacy(db: Database, withWords: boolean) {
  await insertLegacySession(db, { id: 'd-old', mode: 'daily', answer: 'CRANE', status: 'won', guesses: ['SLATE', 'CRANE'], official: 1, dailyDateUtc: '2026-12-15', puzzleId: 'daily-1#349', at: '2026-12-15T09:00:00.000Z' });
  await insertLegacySession(db, { id: 'd-today', mode: 'daily', answer: 'ROGUE', status: 'playing', guesses: ['RAISE'], currentInput: 'RO', dailyDateUtc: TODAY, puzzleId: 'daily-1#350', at: NOW });
  await insertLegacySession(db, { id: 'p-live', mode: 'practice', answer: 'PLANET', status: 'playing', guesses: ['STREAM'], currentInput: 'PLA', at: NOW });
  await insertLegacySession(db, { id: 'p-lost', mode: 'practice', answer: 'CAT', status: 'lost', guesses: ['BAT', 'HAT', 'MAT', 'RAT', 'SAT', 'VAT'], at: '2026-12-14T09:00:00.000Z' });
  await saveSettingValues(db, { theme: 'dark', onboarding: '1', practice_length: '6' });
  if (withWords) {
    await insertLegacySavedWord(db, { id: 'w1', word: 'crane', status: 'mastered', source: 'd-old', reviewCount: 4, lastReviewedAtUtc: NOW, at: '2026-12-15T09:05:00.000Z' });
    await insertLegacySavedWord(db, { id: 'w2', word: 'idiom', status: 'learning', reviewCount: 1, at: '2026-12-15T10:00:00.000Z' });
  }
}

async function counts(db: Database) {
  return db.read(async (sql) => ({
    sessions: (await sql.get<{ n: number }>('SELECT COUNT(*) AS n FROM game_sessions'))?.n,
    guesses: (await sql.get<{ n: number }>('SELECT COUNT(*) AS n FROM guesses'))?.n,
    settings: (await sql.get<{ n: number }>('SELECT COUNT(*) AS n FROM settings'))?.n,
    words: (await sql.get<{ n: number }>("SELECT name FROM sqlite_master WHERE name = 'saved_words'"))
      ? (await sql.get<{ n: number }>('SELECT COUNT(*) AS n FROM saved_words'))?.n
      : 0,
  }));
}

async function integrity(db: Database) {
  return db.read(async (sql) => ({
    fk: await sql.all('PRAGMA foreign_key_check'),
    ok: (await sql.get<{ integrity_check: string }>('PRAGMA integrity_check'))?.integrity_check,
  }));
}

for (const from of [1, 2] as const) {
  describe(`schema ${from} → 3 upgrade`, () => {
    it('keeps every game, guess, draft, setting and saved word; existing rows become English; survives restart', async () => {
      const file = tempDbPath();
      try {
        const old = new Database(openNodeDriver(file));
        await migrate(old, MIGRATIONS.slice(0, from));
        await seedLegacy(old, from === 2);
        const before = await counts(old);
        await old.close();

        const db = new Database(openNodeDriver(file));
        expect(await migrate(db)).toEqual({ from, to: SCHEMA_VERSION });
        expect(SCHEMA_VERSION).toBe(4); // v3 and the additive v4 both run
        expect(await counts(db)).toEqual(before);
        expect(await integrity(db)).toEqual({ fk: [], ok: 'ok' });
        const languages = await db.read((sql) => sql.all<{ game_language: string }>('SELECT DISTINCT game_language FROM game_sessions'));
        expect(languages).toEqual([{ game_language: 'en' }]);

        const active = await loadActiveGames(db, TODAY, NOW);
        expect(active.todayDaily?.id).toBe('d-today');
        expect(active.todayDaily?.game.puzzleId).toBe('daily-1#350');
        expect(active.todayDaily?.game.currentInput).toBe('RO');
        expect(active.todayDaily?.game.language).toBeUndefined(); // English, the legacy default
        expect(active.practice?.id).toBe('p-live');
        expect(active.practice?.game.currentInput).toBe('PLA');
        expect(active.isolated).toBe(0);
        expect((await listHistory(db, { limit: 10 })).entries.map((h) => [h.id, h.puzzleNumber])).toEqual([
          ['d-old', 349],
          ['p-lost', null],
        ]);
        const stats = await listCompletedGames(db);
        expect(stats.map((g) => [g.id, g.won, g.official])).toEqual(expect.arrayContaining([['d-old', true, true], ['p-lost', false, false]]));
        expect(await loadSettingValues(db)).toEqual({ theme: 'dark', onboarding: '1', practice_length: '6' });

        const words = await listSavedWords(db);
        if (from === 2) {
          expect(words.map((w) => [w.id, w.language, w.word, w.status, w.reviewCount, w.sourceSessionId])).toEqual([
            ['w2', 'en', 'idiom', 'learning', 1, null],
            ['w1', 'en', 'crane', 'mastered', 4, 'd-old'],
          ]);
          expect(words[1]?.lastReviewedAtUtc).toBe(NOW);
        } else expect(words).toEqual([]);

        // Idempotent: running again changes nothing.
        expect(await migrate(db)).toEqual({ from: SCHEMA_VERSION, to: SCHEMA_VERSION });
        expect(await counts(db)).toEqual(before);
        await db.close();

        // Restart: same data after reopening the file.
        const again = new Database(openNodeDriver(file));
        expect(await migrate(again)).toEqual({ from: SCHEMA_VERSION, to: SCHEMA_VERSION });
        expect((await loadActiveGames(again, TODAY, NOW)).practice?.game.guesses.map((g) => g.word)).toEqual(['STREAM']);
        expect((await listSavedWords(again)).length).toBe(from === 2 ? 2 : 0);
        await again.close();
      } finally {
        removeDb(file);
      }
    });

    it('a failure in the middle of the upgrade rolls back to the old schema with all data intact, and can be retried', async () => {
      const file = tempDbPath();
      try {
        const old = new Database(openNodeDriver(file));
        await migrate(old, MIGRATIONS.slice(0, 2));
        await seedLegacy(old, true);
        const before = await counts(old);
        await old.close();

        // Fails after saved_words was copied and dropped: the transaction must undo all of it.
        const broken = new Database(openNodeDriver(file, { failWhen: (sql) => sql.startsWith('ALTER TABLE saved_words_v3') }));
        await expect(migrate(broken)).rejects.toThrow('simulated storage failure');
        expect(await getSchemaVersion(broken)).toBe(2);
        expect(await counts(broken)).toEqual(before);
        const cols = await broken.read((sql) => sql.all<{ name: string }>("SELECT name FROM pragma_table_info('game_sessions')"));
        expect(cols.map((c) => c.name)).not.toContain('game_language');
        const tables = await broken.read((sql) => sql.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"));
        expect(tables.map((t) => t.name)).toEqual(['game_sessions', 'guesses', 'saved_words', 'settings']);
        await broken.close();

        const fixed = new Database(openNodeDriver(file));
        expect(await migrate(fixed)).toEqual({ from: 2, to: SCHEMA_VERSION });
        expect(await counts(fixed)).toEqual(before);
        expect(await integrity(fixed)).toEqual({ fk: [], ok: 'ok' });
        await fixed.close();
      } finally {
        removeDb(file);
      }
    });
  });
}

describe('schema 3: languages are independent', () => {
  async function fresh() {
    const db = new Database(openNodeDriver(':memory:'));
    await migrate(db);
    return db;
  }

  it('fresh install has the per-language indexes and keeps foreign keys', async () => {
    const db = await fresh();
    const indexes = await db.read((sql) =>
      sql.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%' ORDER BY name"),
    );
    expect(indexes.map((i) => i.name)).toEqual([
      'ix_game_sessions_completed',
      'ix_game_sessions_language_completed',
      'ix_game_sessions_playing',
      'ix_game_sessions_recent_practice',
      'ix_saved_words_saved',
      'ux_game_sessions_active_practice_language',
      'ux_game_sessions_daily_language_date',
    ]);
    const fks = await db.read((sql) => sql.all<{ table: string }>("SELECT \"table\" FROM pragma_foreign_key_list('saved_words')"));
    expect(fks).toEqual([{ table: 'game_sessions' }]);
  });

  it('the same UTC day has one daily per language, never two of the same language', async () => {
    const db = await fresh();
    const en = game({ mode: 'daily', target: 'ROGUE', puzzleId: 'daily-1#350' });
    const tr = game({ mode: 'daily', target: 'GÜNEŞ', puzzleId: 'tr-fixture#1', language: 'tr' });
    await insertSession(db, { id: 'en', game: en, dailyDateUtc: TODAY, datasetVersion: 'en-1', nowUtc: NOW });
    await insertSession(db, { id: 'tr', game: tr, dailyDateUtc: TODAY, datasetVersion: 'tr-fixture', nowUtc: NOW });
    await expect(insertSession(db, { id: 'en2', game: en, dailyDateUtc: TODAY, datasetVersion: 'en-1', nowUtc: NOW })).rejects.toBeInstanceOf(StorageConflictError);
    await expect(insertSession(db, { id: 'tr2', game: tr, dailyDateUtc: TODAY, datasetVersion: 'tr-fixture', nowUtc: NOW })).rejects.toBeInstanceOf(StorageConflictError);

    const enDaily = await loadDailyByDate(db, TODAY, 'en');
    const trDaily = await loadDailyByDate(db, TODAY, 'tr');
    expect(enDaily?.ok && enDaily.value.id).toBe('en');
    expect(trDaily?.ok && [trDaily.value.id, trDaily.value.game.target, trDaily.value.game.language]).toEqual(['tr', 'GÜNEŞ', 'tr']);
    expect((await loadActiveGames(db, TODAY, NOW, 'en')).todayDaily?.id).toBe('en');
    expect((await loadActiveGames(db, TODAY, NOW, 'tr')).todayDaily?.id).toBe('tr');
  });

  it('starting a new practice replaces only the practice of the same language', async () => {
    const db = await fresh();
    const en = game({ mode: 'practice', target: 'CRANE' });
    const tr = game({ mode: 'practice', target: 'ŞİŞE', language: 'tr' });
    await insertSession(db, { id: 'en1', game: en, dailyDateUtc: null, datasetVersion: 'en-1', nowUtc: NOW });
    await insertSession(db, { id: 'tr1', game: tr, dailyDateUtc: null, datasetVersion: 'tr-fixture', nowUtc: NOW });
    await expect(insertSession(db, { id: 'tr2', game: tr, dailyDateUtc: null, datasetVersion: 'tr-fixture', nowUtc: NOW })).rejects.toBeInstanceOf(StorageConflictError);
    await insertSession(db, { id: 'tr2', game: tr, dailyDateUtc: null, datasetVersion: 'tr-fixture', nowUtc: NOW }, { abandonActivePractice: true });
    expect((await loadActiveGames(db, TODAY, NOW, 'en')).practice?.id).toBe('en1');
    expect((await loadActiveGames(db, TODAY, NOW, 'tr')).practice?.id).toBe('tr2');
    const status = await db.read((sql) => sql.get<{ status: string }>("SELECT status FROM game_sessions WHERE id = 'tr1'"));
    expect(status?.status).toBe('abandoned');
  });

  it('statistics, streak input and history are per language', async () => {
    const db = await fresh();
    const tr = game({ mode: 'daily', target: 'ÇİÇEK', puzzleId: 'tr-fixture#1', language: 'tr' });
    await insertSession(db, { id: 'tr', game: tr, dailyDateUtc: TODAY, datasetVersion: 'tr-fixture', nowUtc: NOW });
    await recordGuess(db, { id: 'tr', attemptIndex: 0, word: 'ÇİÇEK', status: 'won', nextInput: '', revision: 100, nowUtc: NOW, official: true });
    expect(await listCompletedGames(db, 'en')).toEqual([]);
    expect((await listCompletedGames(db, 'tr')).map((g) => g.id)).toEqual(['tr']);
    expect((await listHistory(db, { limit: 5 })).entries).toEqual([]);
    expect((await listHistory(db, { limit: 5, language: 'tr' })).entries.map((h) => h.word)).toEqual(['ÇİÇEK']);
  });

  it('"can" in English and Turkish are two saved words; each keeps its own progress', async () => {
    const db = await fresh();
    const en = await saveWord(db, { id: 'en', word: 'CAN', language: 'en', sourceSessionId: null, learningVersion: null, nowUtc: NOW });
    const tr = await saveWord(db, { id: 'tr', word: 'CAN', language: 'tr', sourceSessionId: null, learningVersion: null, nowUtc: NOW });
    expect([en.id, en.language, en.word]).toEqual(['en', 'en', 'can']);
    expect([tr.id, tr.language, tr.word]).toEqual(['tr', 'tr', 'can']);
    const again = await saveWord(db, { id: 'tr-dup', word: 'can', language: 'tr', sourceSessionId: null, learningVersion: null, nowUtc: NOW });
    expect(again.id).toBe('tr');
    expect((await listSavedWords(db, 'en')).map((w) => w.id)).toEqual(['en']);
    expect((await listSavedWords(db, 'tr')).map((w) => w.id)).toEqual(['tr']);

    const removed = await removeWord(db, 'can', 'tr');
    expect(await getSavedWord(db, 'can', 'en')).not.toBeNull();
    expect(await getSavedWord(db, 'can', 'tr')).toBeNull();
    if (removed) await restoreWord(db, removed);
    expect((await getSavedWord(db, 'can', 'tr'))?.id).toBe('tr');
  });

  it('Turkish words keep their letters (dotted and dotless i stay different); invalid letters are refused', async () => {
    const db = await fresh();
    const save = (word: string, id: string) =>
      saveWord(db, { id, word, language: 'tr', sourceSessionId: null, learningVersion: null, nowUtc: NOW });
    expect((await save('IŞIK', 'a')).word).toBe('ışık');
    expect((await save('İSTANBUL', 'b')).word).toBe('istanbul');
    expect((await save('Öğrenci', 'c')).word).toBe('öğrenci');
    await expect(save('WAX', 'd')).rejects.toThrow('invalid word');
    // English still refuses Turkish letters.
    await expect(saveWord(db, { id: 'e', word: 'şişe', language: 'en', sourceSessionId: null, learningVersion: null, nowUtc: NOW })).rejects.toThrow('invalid word');
    // The database itself enforces the alphabet of each language.
    await expect(
      db.read((sql) => sql.run("INSERT INTO saved_words (id, language, normalized_word, saved_at_utc, updated_at_utc) VALUES ('x', 'en', 'şişe', 'a', 'a')")),
    ).rejects.toThrow();
    await expect(
      db.read((sql) => sql.run("INSERT INTO saved_words (id, language, normalized_word, saved_at_utc, updated_at_utc) VALUES ('y', 'tr', 'wax', 'a', 'a')")),
    ).rejects.toThrow();
    await expect(
      db.read((sql) => sql.run("INSERT INTO saved_words (id, language, normalized_word, saved_at_utc, updated_at_utc) VALUES ('z', 'de', 'haus', 'a', 'a')")),
    ).rejects.toThrow();
  });
});
