/**
 * Schema 4 (practice difficulty and helps) on a real SQLite engine (Node's node:sqlite): upgrades
 * from schema 1, 2 and 3 databases written with raw legacy SQL, rollback of a failed upgrade, an
 * older app meeting the new schema, and the help events themselves. Not a test of expo-sqlite on a device.
 */
import { HELP_RULES_VERSION, type Difficulty } from '@/game/difficulty';
import { createGame } from '@/game/engine';
import { initialHelpEvents, type HelpEvent } from '@/game/help';
import type { GameLanguage } from '@/game/language';
import type { GameState } from '@/game/types';

import { Database } from './database';
import {
  insertSession,
  listCompletedGames,
  listHistory,
  loadActiveGames,
  recentPracticeAnswers,
  recordGuess,
  recordHelp,
  StaleWriteError,
} from './gameRepository';
import { getSchemaVersion, migrate, MIGRATIONS, SchemaTooNewError, SCHEMA_VERSION } from './migrations';
import { insertLegacySession } from './testing/legacyRows';
import { openNodeDriver, removeDb, tempDbPath } from './testing/nodeDriver';

const NOW = '2026-12-18T10:00:00.000Z';
const TODAY = '2026-12-18';

function practice(target: string, difficulty: Difficulty, language: GameLanguage = 'en'): GameState {
  const g = createGame({ mode: 'practice', target, language, help: { difficulty, rulesVersion: HELP_RULES_VERSION, events: initialHelpEvents(difficulty, target.length) } });
  if (!g.ok) throw new Error(g.error);
  return g.value;
}

async function fresh() {
  const db = new Database(openNodeDriver(':memory:'));
  await migrate(db);
  return db;
}

async function seedOld(db: Database) {
  await insertLegacySession(db, { id: 'd-old', mode: 'daily', answer: 'CRANE', status: 'won', guesses: ['SLATE', 'CRANE'], official: 1, dailyDateUtc: '2026-12-17', puzzleId: 'daily-1#351', at: '2026-12-17T09:00:00.000Z' });
  await insertLegacySession(db, { id: 'd-today', mode: 'daily', answer: 'ROGUE', status: 'playing', guesses: ['RAISE'], currentInput: 'RO', dailyDateUtc: TODAY, puzzleId: 'daily-1#352', at: NOW });
  await insertLegacySession(db, { id: 'p-live', mode: 'practice', answer: 'PLANET', status: 'playing', guesses: ['STREAM'], currentInput: 'PLA', at: NOW });
  await insertLegacySession(db, { id: 'p-lost', mode: 'practice', answer: 'CAT', status: 'lost', guesses: ['BAT', 'HAT', 'MAT', 'RAT', 'SAT', 'VAT'], at: '2026-12-14T09:00:00.000Z' });
}

const counts = (db: Database) =>
  db.read(async (sql) => ({
    sessions: (await sql.get<{ n: number }>('SELECT COUNT(*) AS n FROM game_sessions'))?.n,
    guesses: (await sql.get<{ n: number }>('SELECT COUNT(*) AS n FROM guesses'))?.n,
  }));

describe.each([1, 2, 3] as const)('schema %i → 4 upgrade', (from) => {
  it('keeps every game as classic: restores, plays and counts exactly as before', async () => {
    const file = tempDbPath();
    try {
      const old = new Database(openNodeDriver(file));
      await migrate(old, MIGRATIONS.slice(0, from));
      await seedOld(old);
      const before = await counts(old);
      await old.close();

      const db = new Database(openNodeDriver(file));
      expect(await migrate(db)).toEqual({ from, to: SCHEMA_VERSION });
      expect(SCHEMA_VERSION).toBe(4);
      expect(await counts(db)).toEqual(before);
      const rows = await db.read((sql) => sql.all<{ difficulty: string; help_rules_version: number }>('SELECT DISTINCT difficulty, help_rules_version FROM game_sessions'));
      expect(rows).toEqual([{ difficulty: 'classic', help_rules_version: 0 }]);
      const fk = await db.read((sql) => sql.all('PRAGMA foreign_key_check'));
      expect(fk).toEqual([]);

      const active = await loadActiveGames(db, TODAY, NOW);
      expect(active.practice?.game.help).toBeUndefined(); // an old game finishes under its own rules
      expect(active.practice?.game.currentInput).toBe('PLA');
      expect(active.todayDaily?.game.help).toBeUndefined();
      expect(active.isolated).toBe(0);
      // The old game still plays on.
      await recordGuess(db, { id: 'p-live', attemptIndex: 1, word: 'PLANET', status: 'won', nextInput: '', revision: 10, nowUtc: NOW, official: null });
      const stats = await listCompletedGames(db);
      expect(stats.map((g) => [g.id, g.won])).toEqual(expect.arrayContaining([['d-old', true], ['p-lost', false], ['p-live', true]]));
      expect((await listHistory(db, { limit: 10 })).entries.map((h) => h.id)).toEqual(['p-live', 'd-old', 'p-lost']);

      expect(await migrate(db)).toEqual({ from: 4, to: 4 }); // idempotent
      await db.close();
    } finally {
      removeDb(file);
    }
  });
});

describe('schema 4: failed upgrade and older apps', () => {
  it('a failure inside the upgrade rolls back to schema 3 with all data, and can be retried', async () => {
    const file = tempDbPath();
    try {
      const old = new Database(openNodeDriver(file));
      await migrate(old, MIGRATIONS.slice(0, 3));
      await seedOld(old);
      const before = await counts(old);
      await old.close();

      const broken = new Database(openNodeDriver(file, { failWhen: (sql) => sql.startsWith('CREATE TABLE game_help_events') }));
      await expect(migrate(broken)).rejects.toThrow('simulated storage failure');
      expect(await getSchemaVersion(broken)).toBe(3);
      const cols = await broken.read((sql) => sql.all<{ name: string }>("SELECT name FROM pragma_table_info('game_sessions')"));
      expect(cols.map((c) => c.name)).not.toContain('difficulty');
      expect(cols.map((c) => c.name)).not.toContain('help_rules_version');
      expect(await counts(broken)).toEqual(before);
      await broken.close();

      const fixed = new Database(openNodeDriver(file));
      expect(await migrate(fixed)).toEqual({ from: 3, to: 4 });
      expect(await counts(fixed)).toEqual(before);
      await fixed.close();
    } finally {
      removeDb(file);
    }
  });

  it('an older app (schema 3 code) refuses the new schema without touching it; v3 queries still read it', async () => {
    const db = await fresh();
    await insertSession(db, { id: 'p1', game: practice('CRANE', 'easy'), dailyDateUtc: null, datasetVersion: 'en-1', nowUtc: NOW });
    await expect(migrate(db, MIGRATIONS.slice(0, 3))).rejects.toBeInstanceOf(SchemaTooNewError);
    expect(await getSchemaVersion(db)).toBe(4);
    // Additive: the columns an older version selects are all still there.
    const row = await db.read((sql) => sql.get<{ answer: string; game_language: string }>('SELECT id, mode, answer, status, revision, game_language FROM game_sessions'));
    expect(row).toMatchObject({ answer: 'CRANE', game_language: 'en' });
  });

  it('rejects an unknown difficulty and a daily with a difficulty is isolated, not restored', async () => {
    const db = await fresh();
    await expect(
      db.transaction((sql) =>
        sql.run(`INSERT INTO game_sessions (id, mode, word_length, answer, dataset_version, rules_version, max_attempts, status, started_at_utc, updated_at_utc, difficulty)
                 VALUES ('x', 'practice', 5, 'CRANE', 'en-1', 1, 6, 'playing', ?, ?, 'expert')`, [NOW, NOW]),
      ),
    ).rejects.toThrow();
    await insertLegacySession(db, { id: 'd', mode: 'daily', answer: 'ROGUE', status: 'playing', guesses: [], dailyDateUtc: TODAY, puzzleId: 'daily-1#352', at: NOW });
    await db.transaction((sql) => sql.run("UPDATE game_sessions SET difficulty = 'easy' WHERE id = 'd'"));
    const active = await loadActiveGames(db, TODAY, NOW);
    expect(active.todayDaily).toBeNull();
    expect(active.isolated).toBe(1);
  });
});

describe('schema 4: help events', () => {
  const eventsOf = (db: Database, id: string) =>
    db.read((sql) => sql.all<{ seq: number; kind: string; payload: string }>('SELECT seq, kind, payload FROM game_help_events WHERE session_id = ? ORDER BY seq', [id]));

  it('a new Easy game is saved with its difficulty and its first letter, in one write', async () => {
    const db = await fresh();
    await insertSession(db, { id: 'p1', game: practice('CRANE', 'easy'), dailyDateUtc: null, datasetVersion: 'en-1', nowUtc: NOW });
    const row = await db.read((sql) => sql.get<{ difficulty: string; help_rules_version: number }>('SELECT difficulty, help_rules_version FROM game_sessions'));
    expect(row).toEqual({ difficulty: 'easy', help_rules_version: 2 }); // help rules 2
    expect(await eventsOf(db, 'p1')).toEqual([{ seq: 0, kind: 'first', payload: '0' }]);
    const restored = (await loadActiveGames(db, TODAY, NOW)).practice?.game;
    expect(restored?.help).toEqual({ difficulty: 'easy', rulesVersion: 2, events: [{ kind: 'first', position: 0, attempt: 0 }] });
  });

  it('helps are saved in order, survive a restart and restore with the typed row', async () => {
    const file = tempDbPath();
    try {
      const db = new Database(openNodeDriver(file));
      await migrate(db);
      await insertSession(db, { id: 'p1', game: practice('CRANE', 'easy'), dailyDateUtc: null, datasetVersion: 'en-1', nowUtc: NOW });
      await recordGuess(db, { id: 'p1', attemptIndex: 0, word: 'MOUSE', status: 'playing', nextInput: '', revision: 1, nowUtc: NOW, official: null });
      const reveal: HelpEvent = { kind: 'reveal', position: 3, attempt: 1 };
      const elim: HelpEvent = { kind: 'eliminate', letters: ['T', 'L', 'D'], attempt: 1 };
      await recordHelp(db, { id: 'p1', seq: 1, event: reveal, revision: 2, nowUtc: NOW });
      await recordHelp(db, { id: 'p1', seq: 2, event: elim, revision: 3, nowUtc: NOW });
      await db.close();

      const again = new Database(openNodeDriver(file));
      await migrate(again);
      const game = (await loadActiveGames(again, TODAY, NOW)).practice?.game;
      expect(game?.help?.events).toEqual([{ kind: 'first', position: 0, attempt: 0 }, reveal, elim]);
      expect(game?.guesses).toHaveLength(1);
      expect(game?.rules.maxAttempts).toBe(6); // a help never takes a try
      await again.close();
    } finally {
      removeDb(file);
    }
  });

  it('a double tap spends one help: the same step cannot be written twice', async () => {
    const db = await fresh();
    await insertSession(db, { id: 'p1', game: practice('CRANE', 'normal'), dailyDateUtc: null, datasetVersion: 'en-1', nowUtc: NOW });
    const event: HelpEvent = { kind: 'reveal', position: 2, attempt: 0 };
    const results = await Promise.allSettled([
      recordHelp(db, { id: 'p1', seq: 0, event, revision: 1, nowUtc: NOW }),
      recordHelp(db, { id: 'p1', seq: 0, event, revision: 1, nowUtc: NOW }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect((results.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason).toBeInstanceOf(StaleWriteError);
    expect(await eventsOf(db, 'p1')).toHaveLength(1);
  });

  it('a late help from an old state, or for a finished game, is refused and changes nothing', async () => {
    const db = await fresh();
    await insertSession(db, { id: 'p1', game: practice('CRANE', 'normal'), dailyDateUtc: null, datasetVersion: 'en-1', nowUtc: NOW });
    await recordGuess(db, { id: 'p1', attemptIndex: 0, word: 'SLATE', status: 'playing', nextInput: '', revision: 5, nowUtc: NOW, official: null });
    await expect(recordHelp(db, { id: 'p1', seq: 0, event: { kind: 'reveal', position: 1, attempt: 0 }, revision: 4, nowUtc: NOW })).rejects.toBeInstanceOf(StaleWriteError);
    await recordGuess(db, { id: 'p1', attemptIndex: 1, word: 'CRANE', status: 'won', nextInput: '', revision: 6, nowUtc: NOW, official: null });
    await expect(recordHelp(db, { id: 'p1', seq: 0, event: { kind: 'reveal', position: 1, attempt: 2 }, revision: 7, nowUtc: NOW })).rejects.toBeInstanceOf(StaleWriteError);
    expect(await eventsOf(db, 'p1')).toEqual([]);
  });

  it('a storage failure saves nothing and the same help can be retried', async () => {
    let fail = true;
    const db = new Database(openNodeDriver(':memory:', { failWhen: (sql) => fail && sql.startsWith('INSERT INTO game_help_events') }));
    await migrate(db);
    await insertSession(db, { id: 'p1', game: practice('CRANE', 'normal'), dailyDateUtc: null, datasetVersion: 'en-1', nowUtc: NOW });
    const write = { id: 'p1', seq: 0, event: { kind: 'eliminate', letters: ['S'], attempt: 0 } as HelpEvent, revision: 1, nowUtc: NOW };
    await expect(recordHelp(db, write)).rejects.toThrow('simulated storage failure');
    expect(await eventsOf(db, 'p1')).toEqual([]);
    const rev = await db.read((sql) => sql.get<{ revision: number }>('SELECT revision FROM game_sessions'));
    expect(rev?.revision).toBe(0); // the revision bump was rolled back with it
    fail = false;
    await recordHelp(db, write);
    expect(await eventsOf(db, 'p1')).toEqual([{ seq: 0, kind: 'eliminate', payload: 'S' }]);
  });

  it('a damaged help row is dropped on restore (the game stays) and the next help replaces it', async () => {
    const db = await fresh();
    await insertSession(db, { id: 'p1', game: practice('CRANE', 'easy'), dailyDateUtc: null, datasetVersion: 'en-1', nowUtc: NOW });
    await db.transaction((sql) =>
      sql.run("INSERT INTO game_help_events (session_id, seq, kind, attempt_index, payload, created_at_utc) VALUES ('p1', 1, 'eliminate', 0, 'C', ?)", [NOW]),
    );
    const loaded = await loadActiveGames(db, TODAY, NOW);
    expect(loaded.practice?.game.help?.events).toEqual([{ kind: 'first', position: 0, attempt: 0 }]); // 'C' is in the word: dropped
    await recordHelp(db, { id: 'p1', seq: 1, event: { kind: 'reveal', position: 2, attempt: 0 }, revision: 1, nowUtc: NOW });
    expect(await eventsOf(db, 'p1')).toEqual([
      { seq: 0, kind: 'first', payload: '0' },
      { seq: 1, kind: 'reveal', payload: '2' },
    ]);
  });

  it('recent practice answers: per language and length, newest first, limited', async () => {
    const db = await fresh();
    const add = async (id: string, target: string, at: string, language: GameLanguage = 'en') => {
      await insertSession(db, { id, game: practice(target, 'hard', language), dailyDateUtc: null, datasetVersion: 'x', nowUtc: at });
      await db.transaction((sql) => sql.run("UPDATE game_sessions SET status = 'abandoned' WHERE id = ?", [id]));
    };
    await add('a', 'CRANE', '2026-12-18T01:00:00.000Z');
    await add('b', 'SLATE', '2026-12-18T02:00:00.000Z');
    await add('c', 'PLANET', '2026-12-18T03:00:00.000Z');
    await add('d', 'KİTAP', '2026-12-18T04:00:00.000Z', 'tr');
    expect(await recentPracticeAnswers(db, 'en', 5, 30)).toEqual(['SLATE', 'CRANE']);
    expect(await recentPracticeAnswers(db, 'en', 5, 1)).toEqual(['SLATE']);
    expect(await recentPracticeAnswers(db, 'tr', 5, 30)).toEqual(['KİTAP']);
    expect(await recentPracticeAnswers(db, 'en', 6, 30)).toEqual(['PLANET']);
  });
});
