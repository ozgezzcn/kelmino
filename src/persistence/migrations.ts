import type { Database } from './database';

/**
 * Schema migrations, applied in order. Each one runs in a single transaction together
 * with its `PRAGMA user_version` bump, so it is applied completely or not at all and
 * never twice. Never edit a shipped migration: add a new one with the next version.
 */
export interface Migration {
  readonly version: number;
  readonly name: string;
  readonly statements: readonly string[];
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'games, guesses and settings',
    statements: [
      `CREATE TABLE game_sessions (
        id TEXT PRIMARY KEY NOT NULL,
        mode TEXT NOT NULL CHECK (mode IN ('daily', 'practice')),
        puzzle_id TEXT,
        daily_date_utc TEXT,
        word_length INTEGER NOT NULL CHECK (word_length BETWEEN 3 AND 10),
        answer TEXT NOT NULL,
        dataset_version TEXT NOT NULL,
        rules_version INTEGER NOT NULL,
        max_attempts INTEGER NOT NULL CHECK (max_attempts BETWEEN 1 AND 10),
        current_input TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL CHECK (status IN ('playing', 'won', 'lost', 'abandoned')),
        official INTEGER CHECK (official IN (0, 1)),
        revision INTEGER NOT NULL DEFAULT 0,
        started_at_utc TEXT NOT NULL,
        updated_at_utc TEXT NOT NULL,
        completed_at_utc TEXT,
        quarantined_at_utc TEXT,
        CHECK ((mode = 'daily') = (daily_date_utc IS NOT NULL AND puzzle_id IS NOT NULL)),
        CHECK ((status IN ('won', 'lost')) = (completed_at_utc IS NOT NULL))
      )`,
      // One daily per UTC day, whatever the dataset version: a second official result
      // for the same day is impossible at the database level.
      `CREATE UNIQUE INDEX ux_game_sessions_daily_date ON game_sessions (daily_date_utc) WHERE mode = 'daily'`,
      // At most one practice game in progress; a new one must end the old one explicitly.
      `CREATE UNIQUE INDEX ux_game_sessions_active_practice ON game_sessions (mode)
        WHERE mode = 'practice' AND status = 'playing' AND quarantined_at_utc IS NULL`,
      `CREATE INDEX ix_game_sessions_completed ON game_sessions (completed_at_utc DESC, id DESC)
        WHERE completed_at_utc IS NOT NULL`,
      `CREATE INDEX ix_game_sessions_playing ON game_sessions (status, mode)`,
      // Feedback is not stored: it is re-derived from answer + word under rules_version.
      `CREATE TABLE guesses (
        session_id TEXT NOT NULL REFERENCES game_sessions (id) ON DELETE CASCADE,
        attempt_index INTEGER NOT NULL CHECK (attempt_index >= 0),
        word TEXT NOT NULL,
        submitted_at_utc TEXT NOT NULL,
        PRIMARY KEY (session_id, attempt_index)
      ) WITHOUT ROWID`,
      `CREATE TABLE settings (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      ) WITHOUT ROWID`,
    ],
  },
  {
    version: 2,
    name: 'saved words',
    statements: [
      // The player's word collection. Definitions are not copied here: they come from the
      // bundled learning data (learning_version records which edition the word was saved with).
      // Removing a word never touches games, guesses or statistics.
      `CREATE TABLE saved_words (
        id TEXT PRIMARY KEY NOT NULL,
        normalized_word TEXT NOT NULL UNIQUE CHECK (length(normalized_word) BETWEEN 1 AND 32 AND normalized_word NOT GLOB '*[^a-z]*'),
        learning_status TEXT NOT NULL DEFAULT 'saved' CHECK (learning_status IN ('saved', 'learning', 'mastered')),
        source_session_id TEXT REFERENCES game_sessions (id) ON DELETE SET NULL,
        learning_version TEXT,
        saved_at_utc TEXT NOT NULL,
        updated_at_utc TEXT NOT NULL,
        last_reviewed_at_utc TEXT,
        review_count INTEGER NOT NULL DEFAULT 0 CHECK (review_count >= 0)
      )`,
      `CREATE INDEX ix_saved_words_saved ON saved_words (saved_at_utc DESC, id DESC)`,
    ],
  },
  {
    version: 3,
    name: 'game language',
    statements: [
      // Every existing game was English. Puzzle ids are unchanged (English stays "daily-1#N";
      // other languages use their own schedule version), so old results keep their identity.
      `ALTER TABLE game_sessions ADD COLUMN game_language TEXT NOT NULL DEFAULT 'en' CHECK (game_language IN ('en', 'tr'))`,
      // One official daily per language per UTC day; languages never block each other.
      `DROP INDEX ux_game_sessions_daily_date`,
      `CREATE UNIQUE INDEX ux_game_sessions_daily_language_date ON game_sessions (game_language, daily_date_utc) WHERE mode = 'daily'`,
      // At most one practice in progress per language: starting a Turkish practice never abandons an English one.
      `DROP INDEX ux_game_sessions_active_practice`,
      `CREATE UNIQUE INDEX ux_game_sessions_active_practice_language ON game_sessions (game_language)
        WHERE mode = 'practice' AND status = 'playing' AND quarantined_at_utc IS NULL`,
      `CREATE INDEX ix_game_sessions_language_completed ON game_sessions (game_language, completed_at_utc DESC, id DESC)
        WHERE completed_at_utc IS NOT NULL`,
      // saved_words is rebuilt (SQLite cannot change a UNIQUE or CHECK constraint in place):
      // uniqueness becomes (language, word) and the letters allowed depend on the language
      // (Turkish keeps ç ğ ı ö ş ü and has no q w x). Every row, id and date is copied as is.
      `CREATE TABLE saved_words_v3 (
        id TEXT PRIMARY KEY NOT NULL,
        language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'tr')),
        normalized_word TEXT NOT NULL CHECK (
          length(normalized_word) BETWEEN 1 AND 32 AND (
            (language = 'en' AND normalized_word NOT GLOB '*[^a-z]*') OR
            (language = 'tr' AND normalized_word NOT GLOB '*[^abcçdefgğhıijklmnoöprsştuüvyz]*')
          )
        ),
        learning_status TEXT NOT NULL DEFAULT 'saved' CHECK (learning_status IN ('saved', 'learning', 'mastered')),
        source_session_id TEXT REFERENCES game_sessions (id) ON DELETE SET NULL,
        learning_version TEXT,
        saved_at_utc TEXT NOT NULL,
        updated_at_utc TEXT NOT NULL,
        last_reviewed_at_utc TEXT,
        review_count INTEGER NOT NULL DEFAULT 0 CHECK (review_count >= 0),
        UNIQUE (language, normalized_word)
      )`,
      `INSERT INTO saved_words_v3 (id, language, normalized_word, learning_status, source_session_id, learning_version,
         saved_at_utc, updated_at_utc, last_reviewed_at_utc, review_count)
       SELECT id, 'en', normalized_word, learning_status, source_session_id, learning_version,
         saved_at_utc, updated_at_utc, last_reviewed_at_utc, review_count FROM saved_words`,
      `DROP TABLE saved_words`,
      `ALTER TABLE saved_words_v3 RENAME TO saved_words`,
      `CREATE INDEX ix_saved_words_saved ON saved_words (language, saved_at_utc DESC, id DESC)`,
    ],
  },
  {
    version: 4,
    name: 'practice difficulty and helps',
    statements: [
      // Additive only. Every existing game is "classic" (no helps, help rules 0): it restores and
      // finishes exactly as before, and statistics, streaks and history read it unchanged.
      `ALTER TABLE game_sessions ADD COLUMN difficulty TEXT NOT NULL DEFAULT 'classic'
        CHECK (difficulty IN ('classic', 'easy', 'normal', 'hard'))`,
      `ALTER TABLE game_sessions ADD COLUMN help_rules_version INTEGER NOT NULL DEFAULT 0 CHECK (help_rules_version >= 0)`,
      // One row per help used, in order (seq). What the player sees (given letters, removed
      // letters, helps left) is re-derived from these rows, like feedback from guesses. The primary
      // key makes a second write of the same step impossible (a double tap uses one help).
      // 'meaning' is written from help rules 2; the SQL below is unchanged.
      `CREATE TABLE game_help_events (
        session_id TEXT NOT NULL REFERENCES game_sessions (id) ON DELETE CASCADE,
        seq INTEGER NOT NULL CHECK (seq BETWEEN 0 AND 31),
        kind TEXT NOT NULL CHECK (kind IN ('first', 'first_free', 'reveal', 'eliminate', 'meaning')),
        attempt_index INTEGER NOT NULL CHECK (attempt_index BETWEEN 0 AND 10),
        payload TEXT NOT NULL CHECK (length(payload) BETWEEN 1 AND 64),
        created_at_utc TEXT NOT NULL,
        PRIMARY KEY (session_id, seq)
      ) WITHOUT ROWID`,
      // Recent practice answers per language and length (the repeat guard reads at most 30).
      `CREATE INDEX ix_game_sessions_recent_practice ON game_sessions (game_language, word_length, started_at_utc DESC)
        WHERE mode = 'practice'`,
    ],
  },
];

export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 0;

/** The database was written by a newer app version; it is left untouched. */
export class SchemaTooNewError extends Error {
  constructor(readonly found: number, readonly supported: number) {
    super(`Database schema ${found} is newer than this app supports (${supported})`);
    this.name = 'SchemaTooNewError';
  }
}

export async function getSchemaVersion(db: Database): Promise<number> {
  const row = await db.read((sql) => sql.get<{ user_version: number }>('PRAGMA user_version'));
  return row?.user_version ?? 0;
}

/**
 * Brings the schema up to date. Connection settings (WAL, foreign keys) are applied
 * outside the migration transactions, as SQLite requires. A failing migration rolls
 * back and throws; nothing is ever dropped or reset to "fix" it.
 */
export async function migrate(
  db: Database,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<{ from: number; to: number }> {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) throw new Error(`Migration ${m.name} must have version ${i + 1}`);
  });
  await db.read(async (sql) => {
    // Not every backend supports WAL (web storage may refuse it); that is not an error.
    await sql.exec('PRAGMA journal_mode = WAL').catch(() => undefined);
    await sql.exec('PRAGMA foreign_keys = ON');
  });
  const latest = migrations.length;
  const from = await getSchemaVersion(db);
  if (from > latest) throw new SchemaTooNewError(from, latest);
  for (const migration of migrations.slice(from)) {
    await db.transaction(async (sql) => {
      // Re-checked inside the transaction: a migration can never be applied twice.
      const current = (await sql.get<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
      if (current >= migration.version) return;
      for (const statement of migration.statements) await sql.exec(statement);
      // A rebuilt table must not leave a dangling reference: if it does, the whole migration rolls back.
      const dangling = await sql.all('PRAGMA foreign_key_check');
      if (dangling.length > 0) throw new Error(`Migration ${migration.name} left ${dangling.length} broken references`);
      await sql.exec(`PRAGMA user_version = ${migration.version}`);
    });
  }
  return { from, to: latest };
}
