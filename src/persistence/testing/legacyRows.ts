/**
 * Rows exactly as older app versions wrote them (schema 1 games, schema 2 saved words), with
 * raw SQL and no repository code, so upgrade tests start from a genuine old database.
 * Test-only: never imported by app code.
 */
import { RULES_VERSION } from '@/game/rules';

import type { Database } from '../database';

export interface LegacySession {
  id: string;
  mode: 'daily' | 'practice';
  answer: string;
  status: 'playing' | 'won' | 'lost' | 'abandoned';
  guesses: string[];
  dailyDateUtc?: string;
  puzzleId?: string;
  official?: 0 | 1 | null;
  currentInput?: string;
  maxAttempts?: number;
  at: string;
}

/** A schema-1 game with its guesses (English-only layout, no language column). */
export async function insertLegacySession(db: Database, s: LegacySession): Promise<void> {
  await db.transaction(async (sql) => {
    const done = s.status === 'won' || s.status === 'lost';
    await sql.run(
      `INSERT INTO game_sessions (id, mode, puzzle_id, daily_date_utc, word_length, answer, dataset_version, rules_version,
         max_attempts, current_input, status, official, revision, started_at_utc, updated_at_utc, completed_at_utc)
       VALUES (?, ?, ?, ?, ?, ?, 'en-1', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        s.id,
        s.mode,
        s.mode === 'daily' ? (s.puzzleId ?? 'daily-1#350') : null,
        s.mode === 'daily' ? (s.dailyDateUtc ?? '2026-12-16') : null,
        s.answer.length,
        s.answer,
        RULES_VERSION,
        s.maxAttempts ?? 6,
        s.currentInput ?? '',
        s.status,
        s.official ?? null,
        s.guesses.length + (s.currentInput ? 1 : 0),
        s.at,
        s.at,
        done ? s.at : null,
      ],
    );
    for (const [i, word] of s.guesses.entries()) {
      await sql.run('INSERT INTO guesses (session_id, attempt_index, word, submitted_at_utc) VALUES (?, ?, ?, ?)', [s.id, i, word, s.at]);
    }
  });
}

export interface LegacySavedWord {
  id: string;
  word: string;
  status?: 'saved' | 'learning' | 'mastered';
  source?: string | null;
  reviewCount?: number;
  lastReviewedAtUtc?: string | null;
  at: string;
}

/** A schema-2 saved word (English-only layout: no language, ASCII-only unique word). */
export async function insertLegacySavedWord(db: Database, w: LegacySavedWord): Promise<void> {
  await db.transaction((sql) =>
    sql.run(
      `INSERT INTO saved_words (id, normalized_word, learning_status, source_session_id, learning_version, saved_at_utc,
         updated_at_utc, last_reviewed_at_utc, review_count) VALUES (?, ?, ?, ?, 'learn-1', ?, ?, ?, ?)`,
      [w.id, w.word, w.status ?? 'saved', w.source ?? null, w.at, w.at, w.lastReviewedAtUtc ?? null, w.reviewCount ?? 0],
    ),
  );
}
