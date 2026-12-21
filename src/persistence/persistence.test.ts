/**
 * Integration tests on a real SQLite engine (Node's built-in node:sqlite).
 * This verifies schema, constraints, transactions, migrations and reopen behaviour of
 * the SQL itself. It is not a test of expo-sqlite on an iPhone.
 */
import { createGame } from '@/game/engine';
import type { GameState } from '@/game/types';

import { Database } from './database';
import {
  insertSession,
  latestActivityUtc,
  listCompletedGames,
  listHistory,
  loadActiveGames,
  loadDailyByDate,
  loadSession,
  recordGuess,
  saveDraft,
  StaleWriteError,
  StorageConflictError,
} from './gameRepository';
import { getSchemaVersion, migrate, MIGRATIONS, SchemaTooNewError, SCHEMA_VERSION, type Migration } from './migrations';
import { loadSettingValues, saveSettingValues } from './settingsRepository';
import { openNodeDriver, removeDb, tempDbPath, type NodeDriver, type NodeDriverHooks } from './testing/nodeDriver';

const NOW = '2026-12-16T10:00:00.000Z';
const TODAY = '2026-12-16';

async function open(path = ':memory:', hooks: NodeDriverHooks = {}) {
  const driver = openNodeDriver(path, hooks);
  const db = new Database(driver);
  await migrate(db);
  return { db, driver, hooks };
}

function practice(target = 'CRANE'): GameState {
  const g = createGame({ mode: 'practice', target });
  if (!g.ok) throw new Error('bad game');
  return g.value;
}
function daily(target = 'ROGUE', number = 350): GameState {
  const g = createGame({ mode: 'daily', target, puzzleId: `daily-1#${number}` });
  if (!g.ok) throw new Error('bad game');
  return g.value;
}

async function newPractice(db: Database, id = 'p1', target = 'CRANE', abandon = false) {
  await insertSession(db, { id, game: practice(target), dailyDateUtc: null, datasetVersion: 'en-1', nowUtc: NOW }, { abandonActivePractice: abandon });
}
async function newDaily(db: Database, id = 'd1', date = TODAY, target = 'ROGUE') {
  await insertSession(db, { id, game: daily(target), dailyDateUtc: date, datasetVersion: 'en-1', nowUtc: NOW });
}
const guess = (id: string, attemptIndex: number, word: string, status: 'playing' | 'won' | 'lost' = 'playing', official: boolean | null = null) =>
  ({ id, attemptIndex, word, status, nextInput: '', revision: attemptIndex + 100, nowUtc: NOW, official });

describe('migrations', () => {
  it('fresh install: creates the latest schema with WAL-capable settings and foreign keys', async () => {
    const driver = openNodeDriver();
    const db = new Database(driver);
    expect(await getSchemaVersion(db)).toBe(0);
    expect(await migrate(db)).toEqual({ from: 0, to: SCHEMA_VERSION });
    expect(await getSchemaVersion(db)).toBe(4);
    const tables = await driver.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");
    expect(tables.map((t) => t.name)).toEqual(['game_help_events', 'game_sessions', 'guesses', 'saved_words', 'settings']);
    expect((await driver.get<{ foreign_keys: number }>('PRAGMA foreign_keys'))?.foreign_keys).toBe(1);
  });

  it('repeated initialization (e.g. React Strict Mode) applies nothing twice', async () => {
    const { db } = await open();
    expect(await migrate(db)).toEqual({ from: 4, to: 4 });
    await Promise.all([migrate(db), migrate(db)]);
    expect(await getSchemaVersion(db)).toBe(4);
  });

  it('reopening a database file keeps every game and setting', async () => {
    const file = tempDbPath();
    try {
      const first = await open(file);
      expect((await first.driver.get<{ journal_mode: string }>('PRAGMA journal_mode'))?.journal_mode).toBe('wal');
      await newPractice(first.db);
      await recordGuess(first.db, guess('p1', 0, 'SLATE'));
      await saveDraft(first.db, { id: 'p1', input: 'CR', revision: 200, nowUtc: NOW });
      await saveSettingValues(first.db, { theme: 'dark' });
      await first.db.close();

      const second = await open(file);
      const active = await loadActiveGames(second.db, TODAY, NOW);
      expect(active.practice?.game.guesses.map((g) => g.word)).toEqual(['SLATE']);
      expect(active.practice?.game.currentInput).toBe('CR');
      expect(await loadSettingValues(second.db)).toEqual({ theme: 'dark' });
      await second.db.close();
    } finally {
      removeDb(file);
    }
  });

  it('a failing migration rolls back completely, keeps user data, and can be retried', async () => {
    const { db, driver } = await open();
    await newPractice(db);
    const broken: Migration[] = [
      ...MIGRATIONS,
      { version: 5, name: 'broken', statements: ['CREATE TABLE extra (id INTEGER)', 'THIS IS NOT SQL'] },
    ];
    await expect(migrate(db, broken)).rejects.toThrow();
    expect(await getSchemaVersion(db)).toBe(4);
    expect(await driver.get("SELECT name FROM sqlite_master WHERE name = 'extra'")).toBeNull();
    expect((await loadActiveGames(db, TODAY, NOW)).practice?.id).toBe('p1');

    const fixed: Migration[] = [...MIGRATIONS, { version: 5, name: 'fixed', statements: ['CREATE TABLE extra (id INTEGER)'] }];
    expect(await migrate(db, fixed)).toEqual({ from: 4, to: 5 });
    expect(await getSchemaVersion(db)).toBe(5);
  });

  it('refuses a newer schema without touching it, and rejects out-of-order migrations', async () => {
    const { db, driver } = await open();
    await driver.exec('PRAGMA user_version = 7');
    await expect(migrate(db)).rejects.toBeInstanceOf(SchemaTooNewError);
    expect(await getSchemaVersion(db)).toBe(7);
    await expect(migrate(db, [{ version: 2, name: 'gap', statements: [] }])).rejects.toThrow('must have version 1');
  });
});

describe('constraints', () => {
  it('one daily per UTC day, whatever the dataset version', async () => {
    const { db } = await open();
    await newDaily(db, 'd1');
    await expect(
      insertSession(db, { id: 'd2', game: daily(), dailyDateUtc: TODAY, datasetVersion: 'en-2', nowUtc: NOW }),
    ).rejects.toEqual(new StorageConflictError('daily-exists'));
    await newDaily(db, 'd3', '2026-12-17');
  });

  it('one practice in progress; a new one requires an explicit choice, and the old one is abandoned (not lost)', async () => {
    const { db } = await open();
    await newPractice(db, 'p1');
    await expect(newPractice(db, 'p2')).rejects.toEqual(new StorageConflictError('practice-active'));
    await newPractice(db, 'p2', 'SLATE', true);
    const active = await loadActiveGames(db, TODAY, NOW);
    expect(active.practice?.id).toBe('p2');
    expect(await listCompletedGames(db)).toEqual([]);
  });

  it('rejects invalid values at the database level', async () => {
    const { driver } = await open();
    const insert = (status: string, len: number) =>
      driver.run(
        `INSERT INTO game_sessions (id, mode, word_length, answer, dataset_version, rules_version, max_attempts, status, started_at_utc, updated_at_utc)
         VALUES ('x', 'practice', ?, 'CRANE', 'en-1', 1, 6, ?, ?, ?)`,
        [len, status, NOW, NOW],
      );
    await expect(insert('paused', 5)).rejects.toThrow(/CHECK/);
    await expect(insert('playing', 11)).rejects.toThrow(/CHECK/);
    await expect(insert('won', 5)).rejects.toThrow(/CHECK/); // won without completion time
    await expect(driver.run("INSERT INTO guesses VALUES ('missing', 0, 'CRANE', ?)", [NOW])).rejects.toThrow(/FOREIGN KEY/);
  });
});

describe('game persistence', () => {
  it('restores the draft, submitted guesses with feedback, and the active row', async () => {
    const { db } = await open();
    await newPractice(db, 'p1', 'CRANE');
    await recordGuess(db, guess('p1', 0, 'SLATE'));
    await saveDraft(db, { id: 'p1', input: 'CRA', revision: 150, nowUtc: NOW });
    const restored = await loadSession(db, 'p1');
    if (!restored?.ok) throw new Error('not restored');
    expect(restored.value.game.guesses).toEqual([{ word: 'SLATE', feedback: ['absent', 'absent', 'correct', 'absent', 'correct'] }]);
    expect(restored.value.game.currentInput).toBe('CRA');
    expect(restored.value.status).toBe('playing');
    expect(restored.value.revision).toBe(150);
  });

  it('a win is written with the guess in one transaction and restored as finished', async () => {
    const { db } = await open();
    await newDaily(db, 'd1');
    await recordGuess(db, guess('d1', 0, 'ROGUE', 'won', true));
    const today = await loadDailyByDate(db, TODAY);
    if (!today?.ok) throw new Error('not restored');
    expect(today.value).toMatchObject({ status: 'won', official: true, completedAtUtc: NOW });
    expect(await listCompletedGames(db)).toEqual([
      expect.objectContaining({ id: 'd1', mode: 'daily', won: true, attempts: 1, official: true, dailyDateUtc: TODAY }),
    ]);
  });

  it('the same guess can never be written twice (duplicate attempt index)', async () => {
    const { db } = await open();
    await newPractice(db);
    await recordGuess(db, guess('p1', 0, 'SLATE'));
    await expect(recordGuess(db, { ...guess('p1', 0, 'SLATE'), revision: 999 })).rejects.toBeInstanceOf(StaleWriteError);
    const r = await loadSession(db, 'p1');
    expect(r?.ok && r.value.game.guesses).toHaveLength(1);
  });

  it('a finished game accepts no further writes (duplicate completion)', async () => {
    const { db } = await open();
    await newPractice(db);
    await recordGuess(db, guess('p1', 0, 'CRANE', 'won'));
    await expect(recordGuess(db, guess('p1', 1, 'SLATE', 'lost'))).rejects.toBeInstanceOf(StaleWriteError);
    expect(await saveDraft(db, { id: 'p1', input: 'AB', revision: 5000, nowUtc: NOW })).toBe(false);
    expect(await listCompletedGames(db)).toHaveLength(1);
  });

  it('stale drafts never overwrite newer state', async () => {
    const { db } = await open();
    await newPractice(db);
    expect(await saveDraft(db, { id: 'p1', input: 'ABC', revision: 3, nowUtc: NOW })).toBe(true);
    expect(await saveDraft(db, { id: 'p1', input: 'A', revision: 2, nowUtc: NOW })).toBe(false);
    const r = await loadSession(db, 'p1');
    expect(r?.ok && r.value.game.currentInput).toBe('ABC');
  });

  it('concurrent writes are applied in request order without interleaving transactions', async () => {
    const { db } = await open();
    await newPractice(db);
    const writes = [
      saveDraft(db, { id: 'p1', input: 'S', revision: 1, nowUtc: NOW }),
      saveDraft(db, { id: 'p1', input: 'SL', revision: 2, nowUtc: NOW }),
      recordGuess(db, { ...guess('p1', 0, 'SLATE'), revision: 3 }),
      saveDraft(db, { id: 'p1', input: 'C', revision: 4, nowUtc: NOW }),
      recordGuess(db, { ...guess('p1', 1, 'CRANE', 'won'), revision: 5 }),
    ];
    await Promise.all(writes);
    const r = await loadSession(db, 'p1');
    if (!r?.ok) throw new Error('not restored');
    expect(r.value.game.guesses.map((g) => g.word)).toEqual(['SLATE', 'CRANE']);
    expect(r.value.status).toBe('won');
    expect(r.value.game.currentInput).toBe('');
  });

  it('a storage failure inside the transaction leaves nothing half-written', async () => {
    const hooks: NodeDriverHooks = {};
    const { db } = await open(':memory:', hooks);
    await newPractice(db);
    hooks.failWhen = (sql) => sql.includes('UPDATE game_sessions');
    await expect(recordGuess(db, guess('p1', 0, 'CRANE', 'won'))).rejects.toThrow('simulated storage failure');
    hooks.failWhen = undefined;
    const r = await loadSession(db, 'p1');
    expect(r?.ok && r.value.status).toBe('playing');
    expect(r?.ok && r.value.game.guesses).toHaveLength(0);
    // The same guess can be retried afterwards.
    await recordGuess(db, guess('p1', 0, 'CRANE', 'won'));
    expect((await listCompletedGames(db))[0]?.won).toBe(true);
  });

  it('a transaction left open by a crash is never visible and is discarded', async () => {
    const file = tempDbPath();
    const first = await open(file);
    let second: Awaited<ReturnType<typeof open>> | null = null;
    try {
      await newPractice(first.db);
      await first.driver.exec('BEGIN IMMEDIATE');
      await first.driver.run("INSERT INTO guesses VALUES ('p1', 0, 'SLATE', ?)", [NOW]);
      // The process "dies" here: no COMMIT. Another connection only sees committed data.
      second = await open(file);
      const during = await loadSession(second.db, 'p1');
      expect(during?.ok && during.value.game.guesses).toHaveLength(0);
      await first.driver.close(); // closing without COMMIT discards the transaction
      const after = await loadSession(second.db, 'p1');
      expect(after?.ok && after.value.game.guesses).toHaveLength(0);
    } finally {
      await first.driver.close().catch(() => undefined);
      await second?.driver.close().catch(() => undefined);
      removeDb(file);
    }
  });

  it('active games: practice, today’s daily (any status) and an unfinished expired daily are separate', async () => {
    const { db } = await open();
    await newPractice(db);
    await newDaily(db, 'old', '2026-12-15', 'BOAST');
    await newDaily(db, 'today', TODAY);
    await recordGuess(db, guess('today', 0, 'ROGUE', 'won', true));
    const a = await loadActiveGames(db, TODAY, NOW);
    expect(a.practice?.id).toBe('p1');
    expect(a.todayDaily?.id).toBe('today');
    expect(a.todayDaily?.status).toBe('won');
    expect(a.expiredDaily?.id).toBe('old');
    expect(a.isolated).toBe(0);
  });

  it('history: newest first, finished games only, paged without gaps or repeats', async () => {
    const { db } = await open();
    for (let i = 0; i < 7; i++) {
      const id = `g${i}`;
      await insertSession(db, { id, game: practice(), dailyDateUtc: null, datasetVersion: 'en-1', nowUtc: NOW }, { abandonActivePractice: true });
      await recordGuess(db, { ...guess(id, 0, 'CRANE', 'won'), nowUtc: `2026-12-1${i}T10:00:00.000Z` });
    }
    await newPractice(db, 'open', 'SLATE', true); // in progress: its answer must not be listed
    const first = await listHistory(db, { limit: 3 });
    const second = await listHistory(db, { limit: 3, after: first.next });
    const third = await listHistory(db, { limit: 3, after: second.next });
    const ids = [...first.entries, ...second.entries, ...third.entries].map((e) => e.id);
    expect(ids).toEqual(['g6', 'g5', 'g4', 'g3', 'g2', 'g1', 'g0']);
    expect(third.next).toBeNull();
    expect(JSON.stringify([first, second, third])).not.toContain('SLATE');
  });

  it('expired dailies are listed as expired and excluded from official results', async () => {
    const { db } = await open();
    await newDaily(db, 'd1', '2026-12-15');
    await recordGuess(db, guess('d1', 0, 'ROGUE', 'won', false));
    const { entries } = await listHistory(db, { limit: 10 });
    expect(entries[0]).toMatchObject({ expired: true, won: true, puzzleNumber: 350, word: 'ROGUE' });
    expect((await listCompletedGames(db))[0]?.official).toBe(false);
  });

  it('reports the latest activity time (clock rollback detection)', async () => {
    const { db } = await open();
    expect(await latestActivityUtc(db)).toBeNull();
    await newPractice(db);
    expect(await latestActivityUtc(db)).toBe(NOW);
  });
});

describe('recovery from corrupt records', () => {
  async function tampered(sql: string, params: unknown[] = []) {
    const { db, driver } = await open();
    await newPractice(db, 'good');
    await newDaily(db, 'bad');
    await saveSettingValues(db, { theme: 'dark' });
    driver.raw.exec('PRAGMA ignore_check_constraints = ON');
    driver.raw.prepare(sql).run(...params);
    driver.raw.exec('PRAGMA ignore_check_constraints = OFF');
    return { db, driver };
  }

  it.each([
    ['invalid status', "UPDATE game_sessions SET status = 'paused' WHERE id = 'bad'"],
    ['invalid word length', "UPDATE game_sessions SET word_length = 42 WHERE id = 'bad'"],
    ['missing dataset reference', "UPDATE game_sessions SET dataset_version = '' WHERE id = 'bad'"],
    ['unsupported old rules', "UPDATE game_sessions SET rules_version = 0 WHERE id = 'bad'"],
    ['answer of the wrong length', "UPDATE game_sessions SET answer = 'AB' WHERE id = 'bad'"],
    ['missing guess (gap in attempts)', "INSERT INTO guesses VALUES ('bad', 1, 'SLATE', '2026-12-16T10:00:00.000Z')"],
    ['status that contradicts the guesses', "UPDATE game_sessions SET status = 'won', completed_at_utc = '2026-12-16T10:00:00.000Z' WHERE id = 'bad'"],
  ])('%s: isolates that record only; other games and settings survive', async (_label, sql) => {
    const { db } = await tampered(sql);
    const a = await loadActiveGames(db, TODAY, NOW);
    expect(a.isolated).toBe(1);
    expect(a.todayDaily).toBeNull();
    expect(a.practice?.id).toBe('good');
    expect(await loadSettingValues(db)).toEqual({ theme: 'dark' });
    // isolated, not deleted; and today's daily still cannot be replayed
    expect(await loadDailyByDate(db, TODAY)).toEqual({ ok: false, reason: 'isolated record' });
    await expect(newDaily(db, 'again')).rejects.toBeInstanceOf(StorageConflictError);
    // a second load does not count it again
    expect((await loadActiveGames(db, TODAY, NOW)).isolated).toBe(0);
  });

  it('repairs a corrupt draft instead of discarding the game', async () => {
    const { db } = await tampered("UPDATE game_sessions SET current_input = '12x' WHERE id = 'good'");
    const r = await loadSession(db, 'good');
    expect(r).toMatchObject({ ok: true, repaired: true });
    expect(r?.ok && r.value.game.currentInput).toBe('');
  });

  it('isolates a practice record so a new practice game can still start', async () => {
    const { db } = await tampered("UPDATE game_sessions SET answer = 'C1ANE' WHERE id = 'good'");
    expect((await loadActiveGames(db, TODAY, NOW)).practice).toBeNull();
    await newPractice(db, 'fresh');
    expect((await loadActiveGames(db, TODAY, NOW)).practice?.id).toBe('fresh');
  });
});

describe('settings storage', () => {
  it('saves all keys or none, and ignores non-string rows', async () => {
    const hooks: NodeDriverHooks = {};
    const { db, driver } = await open(':memory:', hooks);
    await saveSettingValues(db, { theme: 'light', haptics: '1' });
    let calls = 0;
    hooks.failWhen = (sql) => sql.startsWith('INSERT INTO settings') && ++calls === 2;
    await expect(saveSettingValues(db, { theme: 'dark', haptics: '0' })).rejects.toThrow();
    hooks.failWhen = undefined;
    expect(await loadSettingValues(db)).toEqual({ theme: 'light', haptics: '1' });
    await driver.exec("INSERT INTO settings VALUES ('weird', x'00')");
    expect(await loadSettingValues(db)).toEqual({ theme: 'light', haptics: '1' });
  });
});

export type { NodeDriver };
