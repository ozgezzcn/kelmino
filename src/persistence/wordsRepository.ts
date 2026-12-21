import { isGameLanguage, languageProfile, type GameLanguage } from '@/game/language';

import type { Database } from './database';

export type LearningStatus = 'saved' | 'learning' | 'mastered';
export const LEARNING_STATUSES: readonly LearningStatus[] = ['saved', 'learning', 'mastered'];

export interface SavedWord {
  readonly id: string;
  /** The word's language: "can" (English) and "can" (Turkish) are two entries. */
  readonly language: GameLanguage;
  /** Lower-case letters of its language; with `language`, the key of the collection. */
  readonly word: string;
  readonly status: LearningStatus;
  readonly sourceSessionId: string | null;
  readonly learningVersion: string | null;
  readonly savedAtUtc: string;
  readonly updatedAtUtc: string;
  readonly lastReviewedAtUtc: string | null;
  readonly reviewCount: number;
}

interface Row {
  id: string;
  language: string;
  normalized_word: string;
  learning_status: string;
  source_session_id: string | null;
  learning_version: string | null;
  saved_at_utc: string;
  updated_at_utc: string;
  last_reviewed_at_utc: string | null;
  review_count: number;
}

const COLUMNS = `id, language, normalized_word, learning_status, source_session_id, learning_version, saved_at_utc,
  updated_at_utc, last_reviewed_at_utc, review_count`;

const isStatus = (v: unknown): v is LearningStatus => LEARNING_STATUSES.includes(v as LearningStatus);

function toWord(row: Row): SavedWord | null {
  if (!isGameLanguage(row.language) || typeof row.normalized_word !== 'string' || !isStatus(row.learning_status)) return null;
  if (normalizeSavedWord(row.normalized_word, row.language) !== row.normalized_word) return null;
  return {
    id: row.id,
    language: row.language,
    word: row.normalized_word,
    status: row.learning_status,
    sourceSessionId: row.source_session_id,
    learningVersion: row.learning_version,
    savedAtUtc: row.saved_at_utc,
    updatedAtUtc: row.updated_at_utc,
    lastReviewedAtUtc: row.last_reviewed_at_utc,
    reviewCount: Number(row.review_count) || 0,
  };
}

/**
 * The stored key: lower-case letters of the word's language, by that language's own case
 * table (never the device locale: English "I" stays "i", Turkish "I" becomes "ı").
 * Letters outside the language's alphabet → null.
 */
export function normalizeSavedWord(input: string, language: GameLanguage = 'en'): string | null {
  const profile = languageProfile(language);
  const result = profile.normalizeWord(input);
  if (!result.ok || result.value.length === 0 || result.value.length > 32) return null;
  return profile.toLower(result.value);
}

export interface SaveWordInput {
  readonly id: string;
  readonly word: string;
  /** Defaults to English. */
  readonly language?: GameLanguage;
  readonly sourceSessionId: string | null;
  readonly learningVersion: string | null;
  readonly nowUtc: string;
}

/**
 * Adds a word to the collection, or returns the existing entry: saving twice (or two
 * taps racing each other) can never create a second row. The source game is only kept
 * as a reference when it still exists.
 */
export async function saveWord(db: Database, input: SaveWordInput): Promise<SavedWord> {
  const language = input.language ?? 'en';
  const word = normalizeSavedWord(input.word, language);
  if (!word) throw new Error('invalid word');
  return db.transaction(async (sql) => {
    const source = input.sourceSessionId
      ? await sql.get<{ id: string }>('SELECT id FROM game_sessions WHERE id = ?', [input.sourceSessionId])
      : null;
    await sql.run(
      `INSERT INTO saved_words (id, language, normalized_word, learning_status, source_session_id, learning_version, saved_at_utc, updated_at_utc)
       VALUES (?, ?, ?, 'saved', ?, ?, ?, ?) ON CONFLICT (language, normalized_word) DO NOTHING`,
      [input.id, language, word, source?.id ?? null, input.learningVersion, input.nowUtc, input.nowUtc],
    );
    const row = await sql.get<Row>(`SELECT ${COLUMNS} FROM saved_words WHERE language = ? AND normalized_word = ?`, [language, word]);
    const saved = row && toWord(row);
    if (!saved) throw new Error('saved word not readable');
    return saved;
  });
}

/** Removes a word from the collection only; games and statistics are untouched. */
export async function removeWord(db: Database, word: string, language: GameLanguage = 'en'): Promise<SavedWord | null> {
  const key = normalizeSavedWord(word, language);
  if (!key) return null;
  return db.transaction(async (sql) => {
    const row = await sql.get<Row>(`SELECT ${COLUMNS} FROM saved_words WHERE language = ? AND normalized_word = ?`, [language, key]);
    if (!row) return null;
    await sql.run('DELETE FROM saved_words WHERE language = ? AND normalized_word = ?', [language, key]);
    return toWord(row);
  });
}

/** Undo for a removal: puts the exact entry back (status, review count, dates). */
export async function restoreWord(db: Database, entry: SavedWord): Promise<SavedWord> {
  await db.transaction(async (sql) => {
    const source = entry.sourceSessionId
      ? await sql.get<{ id: string }>('SELECT id FROM game_sessions WHERE id = ?', [entry.sourceSessionId])
      : null;
    await sql.run(
      `INSERT INTO saved_words (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (language, normalized_word) DO NOTHING`,
      [entry.id, entry.language, entry.word, entry.status, source?.id ?? null, entry.learningVersion, entry.savedAtUtc, entry.updatedAtUtc, entry.lastReviewedAtUtc, entry.reviewCount],
    );
  });
  const restored = await getSavedWord(db, entry.word, entry.language);
  if (!restored) throw new Error('restore failed');
  return restored;
}

export async function setLearningStatus(
  db: Database,
  word: string,
  status: LearningStatus,
  nowUtc: string,
  language: GameLanguage = 'en',
): Promise<SavedWord | null> {
  const key = normalizeSavedWord(word, language);
  if (!key || !isStatus(status)) return null;
  await db.transaction((sql) =>
    sql.run('UPDATE saved_words SET learning_status = ?, updated_at_utc = ? WHERE language = ? AND normalized_word = ?', [status, nowUtc, language, key]),
  );
  return getSavedWord(db, key, language);
}

/** One flashcard answer: status, review count and time, all or nothing. */
export async function recordReview(
  db: Database,
  word: string,
  status: LearningStatus,
  nowUtc: string,
  language: GameLanguage = 'en',
): Promise<SavedWord | null> {
  const key = normalizeSavedWord(word, language);
  if (!key || !isStatus(status)) return null;
  await db.transaction((sql) =>
    sql.run(
      `UPDATE saved_words SET learning_status = ?, review_count = review_count + 1, last_reviewed_at_utc = ?, updated_at_utc = ?
       WHERE language = ? AND normalized_word = ?`,
      [status, nowUtc, nowUtc, language, key],
    ),
  );
  return getSavedWord(db, key, language);
}

export async function getSavedWord(db: Database, word: string, language: GameLanguage = 'en'): Promise<SavedWord | null> {
  const key = normalizeSavedWord(word, language);
  if (!key) return null;
  const row = await db.read((sql) =>
    sql.get<Row>(`SELECT ${COLUMNS} FROM saved_words WHERE language = ? AND normalized_word = ?`, [language, key]),
  );
  return row ? toWord(row) : null;
}

/** Newest first, one language's collection. Unreadable rows are skipped, never deleted. */
export async function listSavedWords(db: Database, language: GameLanguage = 'en'): Promise<SavedWord[]> {
  const rows = await db.read((sql) =>
    sql.all<Row>(`SELECT ${COLUMNS} FROM saved_words WHERE language = ? ORDER BY saved_at_utc DESC, id DESC`, [language]),
  );
  return rows.map(toWord).filter((w): w is SavedWord => w !== null);
}

/** Every saved word of every game language, newest first (the app's one collection store). */
export async function listAllSavedWords(db: Database): Promise<SavedWord[]> {
  const rows = await db.read((sql) => sql.all<Row>(`SELECT ${COLUMNS} FROM saved_words ORDER BY saved_at_utc DESC, id DESC`));
  return rows.map(toWord).filter((w): w is SavedWord => w !== null);
}

/** Any game ever stored (used to skip the introduction for players from before it existed). */
export async function hasAnyGame(db: Database): Promise<boolean> {
  const row = await db.read((sql) => sql.get<{ n: number }>('SELECT COUNT(*) AS n FROM game_sessions'));
  return (row?.n ?? 0) > 0;
}
