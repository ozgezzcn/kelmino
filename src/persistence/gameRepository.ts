import { parseDailyPuzzleNumber } from '@/game/daily';
import { isUtcDateKey } from '@/game/dates';
import { chosenHelps, helpPayload, type HelpEvent } from '@/game/help';
import type { GameLanguage } from '@/game/language';
import { RULES_VERSION } from '@/game/rules';
import type { CompletedGame } from '@/game/statistics';
import type { GameMode, GameState } from '@/game/types';

import type { Database } from './database';
import type { SqlDriver } from './driver';
import { restoreGame, type GuessRow, type HelpRow, type RestoreResult, type SessionRow, type StoredGame, type StoredStatus } from './records';

/** A daily for that UTC day already exists, or a practice game is still in progress. */
export class StorageConflictError extends Error {
  constructor(readonly kind: 'daily-exists' | 'practice-active') {
    super(kind);
    this.name = 'StorageConflictError';
  }
}

/** The write was for a state the database has already moved past; nothing was changed. */
export class StaleWriteError extends Error {
  constructor(message = 'stale write') {
    super(message);
    this.name = 'StaleWriteError';
  }
}

/** Unique / primary-key violation. Duck-typed: driver errors may come from another JS realm. */
const isUniqueViolation = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null) return false;
  const { message, errcode } = error as { message?: unknown; errcode?: unknown };
  return errcode === 2067 || errcode === 1555 || (typeof message === 'string' && /UNIQUE constraint failed/i.test(message));
};

const SESSION_COLUMNS = `id, mode, puzzle_id, daily_date_utc, word_length, answer, dataset_version, rules_version,
  max_attempts, current_input, status, official, revision, started_at_utc, updated_at_utc, completed_at_utc, game_language,
  difficulty, help_rules_version`;

export interface NewSession {
  readonly id: string;
  /** A fresh game: no guesses yet. */
  readonly game: GameState;
  readonly dailyDateUtc: string | null;
  readonly datasetVersion: string;
  readonly nowUtc: string;
}

/**
 * Saves a new game. A practice game only replaces the one in progress when the player
 * chose "Start new game" (`abandonActivePractice`); the old one is kept as abandoned,
 * never counted as a loss. Both happen in one transaction.
 */
export async function insertSession(db: Database, s: NewSession, options: { abandonActivePractice?: boolean } = {}): Promise<void> {
  const { game } = s;
  if (game.guesses.length > 0) throw new Error('insertSession expects a new game');
  if ((game.mode === 'daily') !== (s.dailyDateUtc !== null)) throw new Error('daily date mismatch');
  const language: GameLanguage = game.language ?? 'en';
  try {
    await db.transaction(async (sql) => {
      if (game.mode === 'practice' && options.abandonActivePractice) {
        // Only the practice of the same language is replaced.
        await sql.run(
          `UPDATE game_sessions SET status = 'abandoned', updated_at_utc = ?, revision = revision + 1
           WHERE mode = 'practice' AND status = 'playing' AND quarantined_at_utc IS NULL AND game_language = ?`,
          [s.nowUtc, language],
        );
      }
      await sql.run(
        `INSERT INTO game_sessions (id, mode, puzzle_id, daily_date_utc, word_length, answer, dataset_version, rules_version,
           max_attempts, current_input, status, official, revision, started_at_utc, updated_at_utc, completed_at_utc, game_language,
           difficulty, help_rules_version)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'playing', NULL, 0, ?, ?, NULL, ?, ?, ?)`,
        [
          s.id,
          game.mode,
          game.puzzleId ?? null,
          s.dailyDateUtc,
          game.rules.wordLength,
          game.target,
          s.datasetVersion,
          RULES_VERSION,
          game.rules.maxAttempts,
          game.currentInput,
          s.nowUtc,
          s.nowUtc,
          language,
          game.help?.difficulty ?? 'classic',
          game.help?.rulesVersion ?? 0,
        ],
      );
      // Helps a game starts with (the first letter on Easy) are saved with it, in the same transaction.
      for (const [seq, event] of (game.help?.events ?? []).entries()) await insertHelpRow(sql, s.id, seq, event, s.nowUtc);
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new StorageConflictError(game.mode === 'daily' ? 'daily-exists' : 'practice-active');
    throw error;
  }
}

export interface GuessWrite {
  readonly id: string;
  /** 0-based index of this guess; the primary key makes a second write of it impossible. */
  readonly attemptIndex: number;
  readonly word: string;
  /** Status after this guess. Terminal results are written in the same transaction. */
  readonly status: StoredStatus;
  readonly nextInput: string;
  readonly revision: number;
  readonly nowUtc: string;
  /** Daily only, when the game ends: whether the result counts (not expired). */
  readonly official: boolean | null;
}

/** The guess, the new status and the final result: all or nothing. */
export async function recordGuess(db: Database, w: GuessWrite): Promise<void> {
  try {
    await db.transaction(async (sql) => {
      await sql.run('INSERT INTO guesses (session_id, attempt_index, word, submitted_at_utc) VALUES (?, ?, ?, ?)', [
        w.id,
        w.attemptIndex,
        w.word,
        w.nowUtc,
      ]);
      const finished = w.status !== 'playing';
      const { changes } = await sql.run(
        `UPDATE game_sessions
         SET status = ?, current_input = ?, revision = ?, updated_at_utc = ?, completed_at_utc = ?, official = ?
         WHERE id = ? AND status = 'playing' AND revision < ? AND quarantined_at_utc IS NULL`,
        [
          w.status,
          w.nextInput,
          w.revision,
          w.nowUtc,
          finished ? w.nowUtc : null,
          finished && w.official !== null ? Number(w.official) : null,
          w.id,
          w.revision,
        ],
      );
      if (changes !== 1) throw new StaleWriteError();
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new StaleWriteError('guess already recorded');
    throw error;
  }
}

async function insertHelpRow(sql: SqlDriver, id: string, seq: number, event: HelpEvent, nowUtc: string): Promise<void> {
  await sql.run('INSERT INTO game_help_events (session_id, seq, kind, attempt_index, payload, created_at_utc) VALUES (?, ?, ?, ?, ?, ?)', [
    id,
    seq,
    event.kind,
    event.attempt,
    helpPayload(event),
    nowUtc,
  ]);
}

export interface HelpWrite {
  readonly id: string;
  /** Position of this help in the game's help order; the primary key makes a second write of it impossible. */
  readonly seq: number;
  readonly event: HelpEvent;
  readonly revision: number;
  readonly nowUtc: string;
}

/**
 * One help, all or nothing: the event and the game's new revision. Refused (StaleWriteError) when
 * the game has ended, a newer write is already stored, or this step was already saved (double tap),
 * so a help is never spent twice and never applied to a finished game.
 */
export async function recordHelp(db: Database, w: HelpWrite): Promise<void> {
  try {
    await db.transaction(async (sql) => {
      // The revision check runs first: only a write newer than everything stored gets further.
      const { changes } = await sql.run(
        `UPDATE game_sessions SET revision = ?, updated_at_utc = ?
         WHERE id = ? AND status = 'playing' AND revision < ? AND quarantined_at_utc IS NULL`,
        [w.revision, w.nowUtc, w.id, w.revision],
      );
      if (changes !== 1) throw new StaleWriteError();
      // Rows from `seq` on can only be a damaged tail that restore dropped: they are replaced.
      await sql.run('DELETE FROM game_help_events WHERE session_id = ? AND seq >= ?', [w.id, w.seq]);
      await insertHelpRow(sql, w.id, w.seq, w.event, w.nowUtc);
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new StaleWriteError('help already recorded');
    throw error;
  }
}

/**
 * Answers of the latest practice games of one language and length (any status or difficulty),
 * newest first: the repeat guard. One indexed query, at most `limit` rows.
 */
export async function recentPracticeAnswers(db: Database, language: GameLanguage, wordLength: number, limit: number): Promise<string[]> {
  const rows = await db.read((sql) =>
    sql.all<{ answer: unknown }>(
      `SELECT answer FROM game_sessions WHERE mode = 'practice' AND game_language = ? AND word_length = ?
       ORDER BY started_at_utc DESC LIMIT ?`,
      [language, wordLength, limit],
    ),
  );
  return rows.map((r) => r.answer).filter((a): a is string => typeof a === 'string');
}

/**
 * Saves the row being typed. Ignored (returns false) when a newer revision is already
 * stored or the game has ended, so an old draft can never overwrite newer progress.
 */
export async function saveDraft(db: Database, d: { id: string; input: string; revision: number; nowUtc: string }): Promise<boolean> {
  const { changes } = await db.read((sql) =>
    sql.run(
      `UPDATE game_sessions SET current_input = ?, revision = ?, updated_at_utc = ?
       WHERE id = ? AND status = 'playing' AND revision < ? AND quarantined_at_utc IS NULL`,
      [d.input, d.revision, d.nowUtc, d.id, d.revision],
    ),
  );
  return changes === 1;
}

async function restoreRow(sql: SqlDriver, row: SessionRow): Promise<RestoreResult> {
  const guesses = await sql.all<GuessRow>('SELECT attempt_index, word FROM guesses WHERE session_id = ?', [row.id as string]);
  // Games without helps have no help rows; skipping the read keeps old games' restore exactly as it
  // was. Dailies have no level but have helps from help rules 2, so the version decides too.
  const classic = row.difficulty === undefined || row.difficulty === null || row.difficulty === 'classic';
  const versioned = typeof row.help_rules_version === 'number' && row.help_rules_version > 0;
  const helps =
    classic && !versioned
      ? []
      : await sql.all<HelpRow>('SELECT seq, kind, attempt_index, payload FROM game_help_events WHERE session_id = ?', [row.id as string]);
  return restoreGame(row, guesses, helps);
}

/** Marks a record that cannot be restored. It stays in the database; it is only excluded. */
async function quarantine(db: Database, id: string, nowUtc: string): Promise<void> {
  await db.read((sql) => sql.run('UPDATE game_sessions SET quarantined_at_utc = ? WHERE id = ?', [nowUtc, id]));
}

export async function loadSession(db: Database, id: string): Promise<RestoreResult | null> {
  return db.read(async (sql) => {
    const row = await sql.get<SessionRow>(`SELECT ${SESSION_COLUMNS} FROM game_sessions WHERE id = ?`, [id]);
    return row ? restoreRow(sql, row) : null;
  });
}

/** The daily of one UTC day (any status), or null when it was never started. */
export async function loadDailyByDate(db: Database, dateUtc: string, language: GameLanguage = 'en'): Promise<RestoreResult | null> {
  return db.read(async (sql) => {
    const row = await sql.get<SessionRow & { quarantined_at_utc: unknown }>(
      `SELECT ${SESSION_COLUMNS}, quarantined_at_utc FROM game_sessions WHERE mode = 'daily' AND daily_date_utc = ? AND game_language = ?`,
      [dateUtc, language],
    );
    if (!row) return null;
    if (row.quarantined_at_utc !== null) return { ok: false, reason: 'isolated record' };
    return restoreRow(sql, row);
  });
}

export interface ActiveGames {
  readonly practice: StoredGame | null;
  /** Today's daily in any state (playing, won or lost). */
  readonly todayDaily: StoredGame | null;
  /** The latest unfinished daily of an earlier UTC day. */
  readonly expiredDaily: StoredGame | null;
  /** Records that could not be restored and were isolated during this load. */
  readonly isolated: number;
}

/**
 * Everything the start screen needs. A broken record is isolated and skipped; it never
 * hides the other games or the settings.
 */
export async function loadActiveGames(db: Database, todayUtc: string, nowUtc: string, language: GameLanguage = 'en'): Promise<ActiveGames> {
  const { restored, broken } = await db.read(async (sql) => {
    const rows = await sql.all<SessionRow>(
      `SELECT ${SESSION_COLUMNS} FROM game_sessions
       WHERE quarantined_at_utc IS NULL AND game_language = ? AND (status = 'playing' OR (mode = 'daily' AND daily_date_utc = ?))
       ORDER BY updated_at_utc DESC`,
      [language, todayUtc],
    );
    const ok: StoredGame[] = [];
    const bad: string[] = [];
    for (const row of rows) {
      const result = await restoreRow(sql, row);
      if (result.ok) ok.push(result.value);
      else if (typeof row.id === 'string') bad.push(row.id);
    }
    return { restored: ok, broken: bad };
  });
  for (const id of broken) await quarantine(db, id, nowUtc);

  const practice = restored.find((g) => g.game.mode === 'practice' && g.status === 'playing') ?? null;
  const todayDaily = restored.find((g) => g.game.mode === 'daily' && g.dailyDateUtc === todayUtc) ?? null;
  const expiredDaily =
    restored
      .filter((g) => g.game.mode === 'daily' && g.status === 'playing' && (g.dailyDateUtc ?? '') < todayUtc)
      .sort((a, b) => ((a.dailyDateUtc ?? '') < (b.dailyDateUtc ?? '') ? 1 : -1))[0] ?? null;
  return { practice, todayDaily, expiredDaily, isolated: broken.length };
}

interface CompletedRow {
  /** Hints the player chose (the first letter an Easy game starts with is not one); 0 without helps. */
  helps?: unknown;
  difficulty?: unknown;
  help_rules_version?: unknown;
  id: unknown;
  mode: unknown;
  word_length: unknown;
  max_attempts: unknown;
  status: unknown;
  official: unknown;
  daily_date_utc: unknown;
  completed_at_utc: unknown;
  attempts: unknown;
}

function toCompleted(r: CompletedRow): CompletedGame | null {
  if (typeof r.id !== 'string' || (r.mode !== 'daily' && r.mode !== 'practice')) return null;
  if (r.status !== 'won' && r.status !== 'lost') return null;
  if (typeof r.word_length !== 'number' || typeof r.max_attempts !== 'number' || typeof r.attempts !== 'number') return null;
  if (typeof r.completed_at_utc !== 'string' || Number.isNaN(Date.parse(r.completed_at_utc))) return null;
  if (r.attempts < 1 || r.attempts > r.max_attempts) return null;
  const mode: GameMode = r.mode;
  if (mode === 'daily' && !isUtcDateKey(r.daily_date_utc)) return null;
  const rules = typeof r.help_rules_version === 'number' ? r.help_rules_version : 0;
  const helpsOffered = mode === 'daily' ? rules >= 2 : (r.difficulty === 'easy' || r.difficulty === 'normal') && rules >= 1;
  return {
    id: r.id,
    mode,
    helps: typeof r.helps === 'number' && r.helps > 0 ? r.helps : 0,
    helpsOffered,
    wordLength: r.word_length,
    maxAttempts: r.max_attempts,
    won: r.status === 'won',
    attempts: r.attempts,
    completedAtUtc: r.completed_at_utc,
    dailyDateUtc: mode === 'daily' ? (r.daily_date_utc as string) : null,
    official: mode === 'daily' && r.official === 1,
  };
}

/**
 * Finished games for statistics. In-progress, abandoned and isolated games are excluded. Hints are
 * the valid ones the restored game shows (validHelpPrefix), never a count of stored rows: a game
 * with help rows is restored to count them; damaged rows are left in place, only not counted.
 */
export async function listCompletedGames(db: Database, language: GameLanguage = 'en'): Promise<CompletedGame[]> {
  const rows = await db.read(async (sql) => {
    const found = await sql.all<CompletedRow>(
      `SELECT s.id, s.mode, s.word_length, s.max_attempts, s.status, s.official, s.daily_date_utc, s.completed_at_utc,
         s.difficulty, s.help_rules_version,
         (SELECT COUNT(*) FROM guesses g WHERE g.session_id = s.id) AS attempts,
         (SELECT COUNT(*) FROM game_help_events h WHERE h.session_id = s.id AND h.kind <> 'first') AS helps
       FROM game_sessions s
       WHERE s.status IN ('won', 'lost') AND s.quarantined_at_utc IS NULL AND s.game_language = ?`,
      [language],
    );
    for (const r of found) {
      if (typeof r.helps !== 'number' || r.helps === 0) continue;
      const row = await sql.get<SessionRow>(`SELECT ${SESSION_COLUMNS} FROM game_sessions WHERE id = ?`, [r.id as string]);
      const restored = row ? await restoreRow(sql, row) : null;
      r.helps = restored?.ok ? chosenHelps(restored.value.game) : 0;
    }
    return found;
  });
  return rows.map(toCompleted).filter((g): g is CompletedGame => g !== null);
}

export interface HistoryEntry {
  readonly id: string;
  readonly mode: GameMode;
  readonly puzzleNumber: number | null;
  readonly dailyDateUtc: string | null;
  /** Shown only because the game is over. */
  readonly word: string;
  readonly wordLength: number;
  readonly won: boolean;
  /** A daily finished after its UTC day ended: not counted. */
  readonly expired: boolean;
  readonly attempts: number;
  readonly maxAttempts: number;
  readonly completedAtUtc: string;
}

export interface HistoryCursor {
  readonly completedAtUtc: string;
  readonly id: string;
}

/** Newest first, one page at a time (keyset pagination, stable while new games arrive). */
export async function listHistory(
  db: Database,
  options: { limit: number; after?: HistoryCursor | null; language?: GameLanguage },
): Promise<{ entries: HistoryEntry[]; next: HistoryCursor | null }> {
  const after = options.after ?? null;
  const rows = await db.read((sql) =>
    sql.all<CompletedRow & { answer: unknown; puzzle_id: unknown }>(
      `SELECT s.id, s.mode, s.word_length, s.max_attempts, s.status, s.official, s.daily_date_utc, s.completed_at_utc,
         s.answer, s.puzzle_id, (SELECT COUNT(*) FROM guesses g WHERE g.session_id = s.id) AS attempts
       FROM game_sessions s
       WHERE s.status IN ('won', 'lost') AND s.quarantined_at_utc IS NULL AND s.game_language = ?
         AND (? IS NULL OR s.completed_at_utc < ? OR (s.completed_at_utc = ? AND s.id < ?))
       ORDER BY s.completed_at_utc DESC, s.id DESC
       LIMIT ?`,
      [options.language ?? 'en', after?.completedAtUtc ?? null, after?.completedAtUtc ?? null, after?.completedAtUtc ?? null, after?.id ?? null, options.limit],
    ),
  );
  const entries: HistoryEntry[] = [];
  for (const row of rows) {
    const done = toCompleted(row);
    if (!done || typeof row.answer !== 'string') continue;
    entries.push({
      id: done.id,
      mode: done.mode,
      puzzleNumber: typeof row.puzzle_id === 'string' ? parseDailyPuzzleNumber(row.puzzle_id) : null,
      dailyDateUtc: done.dailyDateUtc,
      word: row.answer,
      wordLength: done.wordLength,
      won: done.won,
      expired: done.mode === 'daily' && !done.official,
      attempts: done.attempts,
      maxAttempts: done.maxAttempts,
      completedAtUtc: done.completedAtUtc,
    });
  }
  const last = rows[rows.length - 1];
  const next =
    rows.length === options.limit && last && typeof last.id === 'string' && typeof last.completed_at_utc === 'string'
      ? { completedAtUtc: last.completed_at_utc, id: last.id }
      : null;
  return { entries, next };
}

/** Newest timestamp ever written: a clock earlier than this has been moved backwards. */
export async function latestActivityUtc(db: Database): Promise<string | null> {
  const row = await db.read((sql) =>
    sql.get<{ latest: string | null }>('SELECT MAX(updated_at_utc) AS latest FROM game_sessions'),
  );
  return row?.latest ?? null;
}
