import { isUtcDateKey } from '@/game/dates';
import { HELP_RULES_VERSION, isGameDifficulty, type GameDifficulty } from '@/game/difficulty';
import { getGameStatus } from '@/game/engine';
import { evaluateGuess } from '@/game/evaluate';
import { helpEventFrom, validHelpPrefix, type HelpEvent } from '@/game/help';
import { isGameLanguage, languageProfile, type GameLanguage } from '@/game/language';
import { RULES_VERSION, isSupportedLength } from '@/game/rules';
import type { GameMode, GameState } from '@/game/types';

/** Raw rows exactly as SQLite returns them. Nothing here is trusted until restored. */
export interface SessionRow {
  readonly id: unknown;
  readonly mode: unknown;
  readonly puzzle_id: unknown;
  readonly daily_date_utc: unknown;
  readonly word_length: unknown;
  readonly answer: unknown;
  readonly dataset_version: unknown;
  readonly rules_version: unknown;
  readonly max_attempts: unknown;
  readonly current_input: unknown;
  readonly status: unknown;
  readonly official: unknown;
  readonly revision: unknown;
  readonly started_at_utc: unknown;
  readonly updated_at_utc: unknown;
  readonly completed_at_utc: unknown;
  /** Schema v3+. Absent (older rows, test fixtures) means English. */
  readonly game_language?: unknown;
  /** Schema v4+. Absent (older rows, test fixtures) means classic: no helps. */
  readonly difficulty?: unknown;
  readonly help_rules_version?: unknown;
}

/** One saved help (schema v4). */
export interface HelpRow {
  readonly seq: unknown;
  readonly kind: unknown;
  readonly attempt_index: unknown;
  readonly payload: unknown;
}

export interface GuessRow {
  readonly attempt_index: unknown;
  readonly word: unknown;
}

export type StoredStatus = 'playing' | 'won' | 'lost';

/** A saved game, validated and re-scored, ready to be shown or resumed. */
export interface StoredGame {
  readonly id: string;
  readonly game: GameState;
  readonly status: StoredStatus;
  readonly dailyDateUtc: string | null;
  readonly datasetVersion: string;
  readonly revision: number;
  /** Daily only, once finished: counted for streak and statistics. */
  readonly official: boolean | null;
  readonly startedAtUtc: string;
  readonly updatedAtUtc: string;
  readonly completedAtUtc: string | null;
}

export type RestoreResult =
  | { readonly ok: true; readonly value: StoredGame; readonly repaired: boolean }
  | { readonly ok: false; readonly reason: string };

const isString = (v: unknown): v is string => typeof v === 'string';
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isInstant = (v: unknown): v is string => isString(v) && !Number.isNaN(Date.parse(v));
const fail = (reason: string): RestoreResult => ({ ok: false, reason });

/**
 * Rebuilds a game from its rows and checks every invariant the engine relies on.
 * Small, safe problems are repaired (an invalid draft is cleared); anything that would
 * change the outcome of the game makes the record unrecoverable, so it can be isolated
 * without touching other games. Reasons never contain the answer or guesses.
 */
export function restoreGame(row: SessionRow, guessRows: readonly GuessRow[], helpRows: readonly HelpRow[] = []): RestoreResult {
  if (!isString(row.id) || row.id === '') return fail('missing id');
  const language: GameLanguage | null = row.game_language === undefined || row.game_language === null ? 'en' : isGameLanguage(row.game_language) ? row.game_language : null;
  if (language === null) return fail('invalid language');
  const profile = languageProfile(language);
  const isWord = (v: unknown): v is string => isString(v) && profile.isWord(v);
  if (row.mode !== 'daily' && row.mode !== 'practice') return fail('invalid mode');
  const mode: GameMode = row.mode;
  if (row.status !== 'playing' && row.status !== 'won' && row.status !== 'lost') return fail('invalid status');
  const status: StoredStatus = row.status;
  if (row.rules_version !== RULES_VERSION) return fail('unsupported rules version');
  if (!isString(row.dataset_version) || row.dataset_version.trim() === '') return fail('missing dataset version');
  if (!isInt(row.word_length) || !isSupportedLength(row.word_length)) return fail('invalid word length');
  const wordLength = row.word_length;
  if (!isWord(row.answer) || row.answer.length !== wordLength) return fail('invalid answer');
  if (!isInt(row.max_attempts) || row.max_attempts < 1 || row.max_attempts > 10) return fail('invalid attempts');
  const maxAttempts = row.max_attempts;
  if (!isInstant(row.started_at_utc) || !isInstant(row.updated_at_utc)) return fail('invalid timestamps');

  let dailyDateUtc: string | null = null;
  let puzzleId: string | undefined;
  if (mode === 'daily') {
    if (!isUtcDateKey(row.daily_date_utc)) return fail('invalid daily date');
    if (!isString(row.puzzle_id) || row.puzzle_id === '') return fail('missing puzzle id');
    dailyDateUtc = row.daily_date_utc;
    puzzleId = row.puzzle_id;
  }

  const ordered = [...guessRows].sort((a, b) => Number(a.attempt_index) - Number(b.attempt_index));
  if (ordered.length > maxAttempts) return fail('too many guesses');
  for (let i = 0; i < ordered.length; i++) {
    const g = ordered[i] as GuessRow;
    if (g.attempt_index !== i) return fail('missing or duplicate attempt');
    if (!isWord(g.word) || g.word.length !== wordLength) return fail('invalid guess');
  }

  const game: GameState = {
    mode,
    rules: { wordLength, maxAttempts },
    target: row.answer,
    guesses: ordered.map((g) => ({ word: g.word as string, feedback: evaluateGuess(row.answer as string, g.word as string) })),
    currentInput: '',
    ...(puzzleId === undefined ? {} : { puzzleId }),
    ...(language === 'en' ? {} : { language }),
  };
  if (getGameStatus(game) !== status) return fail('status does not match guesses');

  // Helps (schema v4). Games without helps (classic practice, dailies started before help rules 2,
  // every game from before) restore exactly as they always did. Practice helps follow the level;
  // a daily has no level ('classic') and gets its helps from help rules 2. A damaged help tail is
  // dropped (the rows stay in the database); it never changes the guesses or the outcome.
  const difficulty: GameDifficulty | null = row.difficulty === undefined || row.difficulty === null ? 'classic' : isGameDifficulty(row.difficulty) ? row.difficulty : null;
  if (difficulty === null) return fail('invalid difficulty');
  if (mode === 'daily' && difficulty !== 'classic') return fail('daily with difficulty');
  const storedRules = row.help_rules_version === undefined || row.help_rules_version === null ? 0 : row.help_rules_version;
  // An unreadable or unknown help rules version (damaged, or written by a newer app) never costs
  // the game: it restores with its guesses and without helps, and no help can be used in it.
  const rulesKnown = isInt(storedRules) && storedRules >= 0 && storedRules <= HELP_RULES_VERSION;
  const helpRules = rulesKnown ? storedRules : 0;
  let withHelp: GameState = game;
  let repaired = !rulesKnown;
  // (A practice level with unknown rules keeps its level; rules 0 allow no help, so every saved event is dropped.)
  const hasHelps = mode === 'daily' ? helpRules >= 2 : difficulty !== 'classic';
  if (hasHelps) {
    const ordered = [...helpRows].sort((a, b) => Number(a.seq) - Number(b.seq));
    const events: HelpEvent[] = [];
    for (let i = 0; i < ordered.length; i++) {
      const r = ordered[i] as HelpRow;
      const event = r.seq === i ? helpEventFrom(r.kind, r.attempt_index, r.payload) : null;
      if (!event) break;
      events.push(event);
    }
    const base: GameState = { ...game, help: { difficulty, rulesVersion: helpRules, events: [] } };
    const valid = validHelpPrefix(base, events);
    if (valid.events.length < helpRows.length) repaired = true;
    withHelp = { ...game, help: { difficulty, rulesVersion: helpRules, events: valid.events } };
  } else if (helpRows.length > 0) repaired = true;

  let currentInput = '';
  if (isString(row.current_input) && (row.current_input === '' || isWord(row.current_input)) && row.current_input.length <= wordLength && status === 'playing') {
    currentInput = row.current_input;
  } else if (row.current_input !== '') {
    repaired = true;
  }

  let completedAtUtc: string | null = null;
  if (status !== 'playing') {
    if (!isInstant(row.completed_at_utc)) return fail('missing completion time');
    completedAtUtc = row.completed_at_utc;
  }

  let official: boolean | null = null;
  if (mode === 'daily' && status !== 'playing') {
    if (row.official !== 0 && row.official !== 1) return fail('missing daily result flag');
    official = row.official === 1;
  }

  let revision = 0;
  if (isInt(row.revision) && row.revision >= 0) revision = row.revision;
  else repaired = true;

  return {
    ok: true,
    repaired,
    value: {
      id: row.id,
      game: { ...withHelp, currentInput },
      status,
      dailyDateUtc,
      datasetVersion: row.dataset_version,
      revision,
      official,
      startedAtUtc: row.started_at_utc,
      updatedAtUtc: row.updated_at_utc,
      completedAtUtc,
    },
  };
}
