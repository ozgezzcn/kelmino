import { createStore } from 'zustand/vanilla';

import { getDailyPuzzle, type DailySchedule } from '@/game/daily';
import { utcDateKey } from '@/game/dates';
import type { Difficulty } from '@/game/difficulty';
import type { Dictionary } from '@/game/dictionary';
import { getGameStatus } from '@/game/engine';
import { helpOf, planEliminate, planFirstLetter, planMeaning, planReveal, type HelpEvent } from '@/game/help';
import type { GameLanguage } from '@/game/language';
import { createDailyGame, createDifficultyPracticeGame, createPracticeGame } from '@/game/newGame';
import { RECENT_LIMIT, type RandomSource } from '@/game/practice';
import { computeStatistics, type Statistics, type StatsFilter, type WeekDay } from '@/game/statistics';
import type { StreakSummary } from '@/game/streak';
import type { GameState } from '@/game/types';
import type { Database } from '@/persistence/database';
import {
  insertSession,
  latestActivityUtc,
  listCompletedGames,
  listHistory,
  loadActiveGames,
  loadDailyByDate,
  recentPracticeAnswers,
  recordGuess,
  recordHelp,
  saveDraft,
  StorageConflictError,
  type HistoryCursor,
  type HistoryEntry,
} from '@/persistence/gameRepository';
import type { StoredGame } from '@/persistence/records';
import { loadSettingValues, saveSettingValues } from '@/persistence/settingsRepository';
import { hasAnyGame } from '@/persistence/wordsRepository';
import type { GameStore } from '@/store/gameStore';
import { ONBOARDING_KEY } from '@/store/settingsStore';

import { revealPlan, type RevealController } from './reveal';

export interface Haptics {
  key(): void;
  invalid(): void;
  success(): void;
  lost(): void;
}

export interface SettingsBridge {
  /** Applies values read from storage before the first screen is shown. */
  apply(stored: Readonly<Record<string, string>>): void;
  /** Current values to save. */
  snapshot(): Record<string, string>;
}

export interface GameServiceDeps {
  readonly store: GameStore;
  readonly reveal: RevealController;
  readonly dictionary: Dictionary;
  readonly schedule: DailySchedule;
  readonly datasetVersion: string;
  readonly openDatabase: () => Promise<Database>;
  readonly now: () => Date;
  readonly random: RandomSource;
  readonly newId: () => string;
  readonly haptics: Haptics;
  /** Only the one service that owns the global settings has it; the others never read or write them. */
  readonly settings?: SettingsBridge;
  /** Quiet time before the row being typed is saved. */
  readonly draftDelayMs?: number;
  /**
   * Whether this service's language is still the one the player chose. An opening that
   * finishes after the player switched language (EN → TR → EN quickly) must not put its
   * game on screen: it is dropped and reported as `stale`. Default: always active.
   */
  readonly isActive?: () => boolean;
  /** Practice answers of a difficulty and length. Default: the whole answer list. */
  readonly practicePool?: (difficulty: Difficulty, length: number) => readonly string[];
}

export type Storage = 'pending' | 'ok' | 'unavailable';

export interface LibraryState {
  readonly phase: 'loading' | 'ready';
  /** `unavailable`: the database could not be opened; games are playable but not saved. */
  readonly storage: Storage;
  readonly todayUtc: string;
  readonly practice: StoredGame | null;
  /** Today's daily in any state, so the start screen can show Play / Continue / Completed. */
  readonly todayDaily: StoredGame | null;
  /** An unfinished daily from an earlier UTC day. */
  readonly expiredDaily: StoredGame | null;
  /**
   * Why today's daily cannot be played: no puzzle for this date, its record is damaged, or
   * storage is unavailable (an unsaved daily could be replayed, so it is never offered).
   */
  readonly dailyBlocked: 'schedule' | 'record' | 'storage' | null;
  /** A short notice for Home, as a key: the text is chosen in the interface language. */
  readonly notice: NoticeKind | null;
  /** Settings could not be saved; they stay applied and are retried. */
  readonly settingsUnsaved: boolean;
  /** Grows whenever a game ends, so statistics and history reload. */
  readonly resultsVersion: number;
  /** Daily streak and this UTC week's daily marks for the start screen; null without storage. */
  readonly progress: DailyProgress | null;
}

export interface DailyProgress {
  readonly streak: StreakSummary;
  readonly week: readonly WeekDay[];
  /** Official dailies ever finished. */
  readonly dailiesPlayed: number;
}

export type OpenResult = 'opened' | 'needs-choice' | 'unavailable' | 'error' | 'stale';
export type SubmitOutcome = 'busy' | 'rejected' | 'failed' | 'accepted';
/** `unavailable`: nothing to do (none left, last letter, nothing to remove, no meaning): no help is spent. */
export type HelpOutcome = 'busy' | 'unavailable' | 'failed' | 'applied';
export type HelpRequest = 'reveal' | 'eliminate' | 'first_free' | 'meaning';
/** A meaning hint the screen found for the answer (its language and data edition). */
export interface MeaningRequest {
  readonly language: GameLanguage;
  readonly version: string;
}

/** Clock moved back by more than this relative to saved activity: dailies finished now do not count. */
const CLOCK_ROLLBACK_TOLERANCE_MS = 10 * 60_000;
const DEFAULT_DRAFT_DELAY_MS = 300;

export type NoticeKind = 'storage' | 'stillUnavailable' | 'isolated' | 'startFailed';
const NOTICE = {
  storage: 'storage',
  stillUnavailable: 'stillUnavailable',
  isolated: 'isolated',
  startFailed: 'startFailed',
} as const satisfies Record<NoticeKind, NoticeKind>;

/**
 * Orchestrates the open game and its storage. The rule for every guess:
 * score it (pure engine) → save guess + status + result in one transaction → only then
 * show it (reveal, celebration). Presentation timers never decide what is saved, so
 * closing the app during a flip, a win or confetti loses nothing and repeats nothing.
 */
export function createGameService(deps: GameServiceDeps) {
  const { store, reveal } = deps;
  const draftDelay = deps.draftDelayMs ?? DEFAULT_DRAFT_DELAY_MS;
  // One service per game language: its dictionary decides it. Games, dailies, statistics and
  // history of other languages are never read or changed by this instance.
  const language = deps.dictionary.language ?? 'en';
  const library = createStore<LibraryState>()(() => ({
    phase: 'loading',
    storage: 'pending',
    todayUtc: utcDateKey(deps.now()),
    practice: null,
    todayDaily: null,
    expiredDaily: null,
    dailyBlocked: null,
    notice: null,
    settingsUnsaved: false,
    resultsVersion: 0,
    progress: null,
  }));

  let db: Database | null = null;
  let initPromise: Promise<void> | null = null;
  /** Newest instant ever saved; a clock before it was moved backwards. */
  let highWater = 0;
  let draftTimer: ReturnType<typeof setTimeout> | null = null;
  /** Last draft known to be stored, per game id (only the game this service opened last). */
  const savedInputs = new Map<string, string>();
  let opening: Promise<OpenResult> | null = null;
  let submitting = false;
  /** A help is being saved: a second tap (or a submit) waits for it instead of running beside it. */
  let helping = false;
  /** Practice answers started without storage, newest first, per length (the repeat guard's memory). */
  const recentUnsaved = new Map<number, string[]>();
  let queuedKeys: (string | null)[] = [];
  let settingsWrite: Promise<void> = Promise.resolve();

  const nowIso = () => {
    const now = deps.now();
    highWater = Math.max(highWater, now.getTime());
    return now.toISOString();
  };
  const clockRolledBack = () => deps.now().getTime() < highWater - CLOCK_ROLLBACK_TOLERANCE_MS;
  const today = () => utcDateKey(deps.now());

  // ── start-up ────────────────────────────────────────────────────────────────

  async function loadLibrary(): Promise<void> {
    const todayUtc = today();
    const puzzle = getDailyPuzzle(deps.now(), deps.schedule);
    const blocked = !puzzle ? ('schedule' as const) : !db ? ('storage' as const) : null;
    if (!db) {
      library.setState({ todayUtc, dailyBlocked: blocked });
      return;
    }
    const active = await loadActiveGames(db, todayUtc, deps.now().toISOString(), language);
    const progress = await readProgress(todayUtc);
    library.setState({
      progress,
      todayUtc,
      practice: active.practice,
      todayDaily: active.todayDaily,
      expiredDaily: active.expiredDaily,
      dailyBlocked: blocked,
      ...(active.isolated > 0 ? { notice: NOTICE.isolated } : {}),
    });
  }

  /** Streak and week from official dailies; a failed read keeps the last value. */
  async function readProgress(todayUtc: string): Promise<DailyProgress | null> {
    if (!db) return null;
    try {
      const stats = computeStatistics(await listCompletedGames(db, language), 'daily', todayUtc);
      return { streak: stats.streak, week: stats.week, dailiesPlayed: stats.played };
    } catch {
      return library.getState().progress;
    }
  }

  /** Opens the database, migrates, restores settings and games. Safe to call repeatedly. */
  function init(): Promise<void> {
    initPromise ??= (async () => {
      await connect();
      library.setState({ phase: 'ready' });
    })();
    return initPromise;
  }

  /** Returns true when the database is open. Never drops, resets or overwrites saved games. */
  async function connect(): Promise<boolean> {
    try {
      db = await deps.openDatabase();
      // Settings changed while storage was down win over the stored ones; otherwise restore.
      if (library.getState().settingsUnsaved) await saveSettings();
      else if (deps.settings) {
        const stored = await loadSettingValues(db);
        // Players from before the introduction existed (any saved game) never get it forced on them.
        if (stored[ONBOARDING_KEY] === undefined && (await hasAnyGame(db))) {
          await saveSettingValues(db, { [ONBOARDING_KEY]: '1' });
          deps.settings.apply({ ...stored, [ONBOARDING_KEY]: '1' });
        } else deps.settings.apply(stored);
      }
      const latest = await latestActivityUtc(db);
      if (latest) highWater = Math.max(highWater, Date.parse(latest) || 0);
      library.setState({ storage: 'ok' });
      await loadLibrary();
    } catch (error) {
      // Nothing is dropped or reset: the app runs unsaved and says so.
      // The error text names the failing step only; it never contains game data.
      if (typeof __DEV__ !== 'undefined' && __DEV__) console.warn('[storage] init failed:', error instanceof Error ? error.message : String(error));
      db = null;
      library.setState({ storage: 'unavailable', notice: NOTICE.storage });
      await loadLibrary();
      return false;
    }
    return true;
  }

  /**
   * After a failed start: tries to open storage again. Saved games are only read, never
   * replaced; a practice game played unsaved meanwhile stays unsaved.
   */
  async function retryStorage(): Promise<boolean> {
    await init();
    if (db) return true;
    const ok = await connect();
    if (ok) library.setState({ notice: null });
    else library.setState({ notice: NOTICE.stillUnavailable });
    return ok;
  }

  /** Re-reads the day and the saved games (foreground, or the UTC day changed). */
  async function refresh(): Promise<void> {
    await init();
    await flush();
    await loadLibrary().catch(() => undefined);
  }

  // ── opening games ───────────────────────────────────────────────────────────

  const isActive = () => deps.isActive?.() ?? true;

  /** Shows a stored game; false (nothing shown) when the player has switched language meanwhile. */
  function open(stored: StoredGame): boolean {
    if (!isActive()) return false;
    flushSoon();
    savedInputs.clear();
    savedInputs.set(stored.id, stored.game.currentInput);
    store.getState().load(stored.game, { id: stored.id, dailyDateUtc: stored.dailyDateUtc, revision: stored.revision });
    // Restored rows appear as already revealed: no flip, wave or confetti is replayed.
    reveal.reset(store.getState().session);
    // A game did open: an earlier "could not start" note no longer applies.
    if (library.getState().notice === NOTICE.startFailed) library.setState({ notice: null });
    return true;
  }

  /** Practice only: the daily is never offered without storage. */
  function openUnsaved(game: GameState): boolean {
    if (!isActive()) return false;
    store.getState().load(game, { id: null, dailyDateUtc: null, revision: 0 });
    reveal.reset(store.getState().session);
    return true;
  }

  const shown = (ok: boolean): OpenResult => (ok ? 'opened' : 'stale');

  function asStored(game: GameState, id: string, dailyDateUtc: string | null, at: string): StoredGame {
    return {
      id,
      game,
      status: 'playing',
      dailyDateUtc,
      datasetVersion: deps.datasetVersion,
      revision: 0,
      official: null,
      startedAtUtc: at,
      updatedAtUtc: at,
      completedAtUtc: null,
    };
  }

  /** Today's daily: resumes it, shows its finished result, or starts it once. */
  async function openDaily(): Promise<OpenResult> {
    await init();
    await flush();
    const puzzle = getDailyPuzzle(deps.now(), deps.schedule);
    if (!puzzle) {
      library.setState({ dailyBlocked: 'schedule' });
      return 'unavailable';
    }
    if (library.getState().todayUtc !== puzzle.dateUtc) {
      try {
        await loadLibrary();
      } catch {
        // A new day whose saved state cannot be read: never guess today's game, say so instead.
        library.setState({ notice: NOTICE.startFailed });
        return 'error';
      }
    }
    const existing = library.getState().todayDaily;
    if (existing && existing.dailyDateUtc === puzzle.dateUtc) return shown(open(existing));
    const game = createDailyGame(puzzle, language);
    if (!game) {
      library.setState({ dailyBlocked: 'schedule' });
      return 'unavailable';
    }
    if (!db) {
      // An unsaved daily would reveal the official answer and could then be played again.
      library.setState({ dailyBlocked: 'storage' });
      return 'unavailable';
    }
    const id = deps.newId();
    const at = nowIso();
    try {
      await insertSession(db, { id, game, dailyDateUtc: puzzle.dateUtc, datasetVersion: deps.datasetVersion, nowUtc: at });
    } catch (error) {
      if (!(error instanceof StorageConflictError)) {
        library.setState({ notice: NOTICE.startFailed });
        return 'error';
      }
      // Already played today (e.g. the clock was moved back): show that game, never a new one.
      const saved = await loadDailyByDate(db, puzzle.dateUtc, language).catch(() => null);
      if (saved?.ok) {
        library.setState({ todayDaily: saved.value });
        return shown(open(saved.value));
      }
      library.setState({ dailyBlocked: 'record' });
      return 'unavailable';
    }
    const stored = asStored(game, id, puzzle.dateUtc, at);
    library.setState({ todayDaily: stored, dailyBlocked: null });
    return shown(open(stored));
  }

  async function openExpiredDaily(): Promise<OpenResult> {
    await init();
    await flush();
    const expired = library.getState().expiredDaily;
    if (!expired) return 'unavailable';
    return shown(open(expired));
  }

  async function resumePractice(): Promise<OpenResult> {
    await init();
    await flush();
    const practice = library.getState().practice;
    if (!practice) return 'unavailable';
    return shown(open(practice));
  }

  /**
   * A new practice game. With a game still in progress this returns `needs-choice`
   * unless the player explicitly chose to start over (`replace`); the old game is then
   * kept as abandoned, never counted as a loss.
   */
  /** Recent practice answers of this length, newest first: stored games, then unsaved ones. */
  async function recentAnswers(wordLength: number, previous: string | undefined): Promise<string[]> {
    const stored = db ? await recentPracticeAnswers(db, language, wordLength, RECENT_LIMIT).catch(() => []) : [];
    const list = [...(previous ? [previous] : []), ...(recentUnsaved.get(wordLength) ?? []), ...stored];
    return [...new Set(list)].slice(0, RECENT_LIMIT);
  }

  async function startPractice(wordLength: number, options: { replace?: boolean; difficulty?: Difficulty } = {}): Promise<OpenResult> {
    await init();
    await flush();
    const active = library.getState().practice;
    if (active && !options.replace) return 'needs-choice';
    const current = store.getState().game;
    const previous = active?.game.target ?? (current?.mode === 'practice' ? current.target : undefined);
    // Without a difficulty (callers from before difficulties existed) the game is classic.
    const game =
      options.difficulty === undefined
        ? createPracticeGame(deps.dictionary, wordLength, deps.random, previous)
        : createDifficultyPracticeGame({
            pool: deps.practicePool ? deps.practicePool(options.difficulty, wordLength) : deps.dictionary.answersOfLength(wordLength),
            wordLength,
            difficulty: options.difficulty,
            language,
            random: deps.random,
            recent: await recentAnswers(wordLength, previous),
          });
    if (game) recentUnsaved.set(wordLength, [game.target, ...(recentUnsaved.get(wordLength) ?? [])].slice(0, RECENT_LIMIT));
    if (!game) {
      store.getState().reject('NO_WORDS');
      return 'error';
    }
    if (!db) return shown(openUnsaved(game));
    const id = deps.newId();
    const at = nowIso();
    try {
      await insertSession(db, { id, game, dailyDateUtc: null, datasetVersion: deps.datasetVersion, nowUtc: at }, { abandonActivePractice: !!options.replace });
    } catch (error) {
      if (error instanceof StorageConflictError) {
        await loadLibrary().catch(() => undefined);
        return 'needs-choice';
      }
      library.setState({ notice: NOTICE.startFailed });
      return 'error';
    }
    const stored = asStored(game, id, null, at);
    library.setState({ practice: stored });
    return shown(open(stored));
  }

  /** One open at a time: a double tap cannot start two games. */
  function single(task: () => Promise<OpenResult>): Promise<OpenResult> {
    opening ??= task().finally(() => {
      opening = null;
    });
    return opening;
  }

  // ── keeping the library in step with the open game ──────────────────────────

  function syncLibrary(): void {
    const { game, meta } = store.getState();
    if (!game || !meta?.id) return;
    const status = getGameStatus(game);
    const patch = (g: StoredGame | null): StoredGame | null =>
      g && g.id === meta.id ? { ...g, game, status, revision: meta.revision } : g;
    const s = library.getState();
    library.setState({
      practice: status === 'playing' ? patch(s.practice) : s.practice?.id === meta.id ? null : s.practice,
      todayDaily: patch(s.todayDaily),
      expiredDaily: status === 'playing' ? patch(s.expiredDaily) : s.expiredDaily?.id === meta.id ? null : s.expiredDaily,
    });
  }

  // ── typing ──────────────────────────────────────────────────────────────────

  function scheduleDraft(): void {
    if (draftTimer) clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      draftTimer = null;
      void writeDraft();
    }, draftDelay);
  }

  function flushSoon(): void {
    if (draftTimer) {
      clearTimeout(draftTimer);
      draftTimer = null;
      void writeDraft();
    }
  }

  /** The game on screen, when it belongs to this service (games saved without a language are English). */
  const ownGame = () => {
    const state = store.getState();
    return (state.game?.language ?? 'en') === language ? state : null;
  };

  async function writeDraft(): Promise<void> {
    // The game store is shared by all languages: a flush of every service, or a late timer,
    // must never write (or bump the revision of) another language's game.
    const { game, meta } = ownGame() ?? {};
    if (!db || !game || !meta?.id || getGameStatus(game) !== 'playing') return;
    if (game.currentInput === savedInputs.get(meta.id)) return;
    const revision = meta.revision + 1;
    store.getState().setRevision(revision); // reserve it now: later writes always get a higher one
    const input = game.currentInput;
    const previous = savedInputs.get(meta.id);
    savedInputs.set(meta.id, input); // queued: a flush right now must not write it again
    try {
      const saved = await saveDraft(db, { id: meta.id, input, revision, nowUtc: nowIso() });
      if (!saved && savedInputs.get(meta.id) === input) savedInputs.delete(meta.id);
      syncLibrary();
    } catch {
      // Kept in memory; the next edit, submit or flush tries again.
      if (savedInputs.get(meta.id) === input) {
        if (previous === undefined) savedInputs.delete(meta.id);
        else savedInputs.set(meta.id, previous);
      }
    }
  }

  function applyKey(key: string | null): void {
    const before = store.getState().game?.currentInput;
    if (key === null) store.getState().removeLetter();
    else store.getState().addLetter(key);
    if (store.getState().game?.currentInput !== before) {
      deps.haptics.key();
      syncLibrary();
      scheduleDraft();
    }
  }

  /** Letters are never dropped: while a guess is being saved they wait in order. */
  function typeLetter(letter: string): void {
    if (submitting) queuedKeys.push(letter);
    else applyKey(letter);
  }

  function deleteLetter(): void {
    if (submitting) queuedKeys.push(null);
    else applyKey(null);
  }

  // ── submitting ──────────────────────────────────────────────────────────────

  async function submitGuess(reducedMotion: boolean): Promise<SubmitOutcome> {
    if (submitting || helping || reveal.isRevealing()) return 'busy';
    const before = store.getState();
    const preview = before.previewSubmit();
    if (!preview.ok) {
      deps.haptics.invalid();
      return 'rejected';
    }
    const next = preview.value;
    const session = before.session;
    const meta = before.meta;
    const status = getGameStatus(next);
    const revision = (meta?.revision ?? 0) + 1;

    submitting = true;
    if (draftTimer) {
      clearTimeout(draftTimer);
      draftTimer = null;
    }
    try {
      if (db && meta?.id) {
        const at = nowIso();
        const official =
          next.mode === 'daily' && status !== 'playing'
            ? meta.dailyDateUtc === utcDateKey(new Date(at)) && !clockRolledBack()
            : null;
        await recordGuess(db, {
          id: meta.id,
          attemptIndex: next.guesses.length - 1,
          word: next.guesses[next.guesses.length - 1]?.word ?? '',
          status,
          nextInput: next.currentInput,
          revision,
          nowUtc: at,
          official,
        });
        savedInputs.set(meta.id, next.currentInput);
      }
    } catch {
      // Nothing was saved and nothing is shown: the row stays as typed, ready to retry.
      submitting = false;
      if (store.getState().session === session) {
        store.getState().reject('STORAGE');
        deps.haptics.invalid();
      }
      replayQueuedKeys(session);
      return 'failed';
    }

    const applied = store.getState().commit(session, next, revision);
    submitting = false;
    if (applied) {
      // The reveal starts at once: opening a game leaves it marked fully revealed, so any await
      // before begin() would let the screen show the result (and confetti) before the tiles turn.
      reveal.begin(session, next.guesses.length, revealPlan(next.rules.wordLength, status, reducedMotion), () => {
        if (status === 'won') deps.haptics.success();
        else if (status === 'lost') deps.haptics.lost();
      });
      syncLibrary();
      if (status !== 'playing') {
        const s = library.getState();
        const todayDaily = s.todayDaily?.id === meta?.id && s.todayDaily ? { ...s.todayDaily, status, official: null } : s.todayDaily;
        library.setState({ resultsVersion: s.resultsVersion + 1, todayDaily });
        // Re-read the saved result so the start screen shows exactly what is stored.
        if (db && next.mode === 'daily' && meta?.dailyDateUtc) {
          const saved = await loadDailyByDate(db, meta.dailyDateUtc, language).catch(() => null);
          if (saved?.ok && library.getState().todayDaily?.id === saved.value.id) library.setState({ todayDaily: saved.value });
          library.setState({ progress: await readProgress(today()) });
        }
      }
    }
    replayQueuedKeys(session);
    return 'accepted';
  }

  // ── helps ───────────────────────────────────────────────────────────────────

  /**
   * Uses one free help on the game on screen. The help is chosen from what the game shows, saved
   * (event + revision in one transaction) and only then shown; a failed save shows nothing and
   * spends nothing. Nothing to do (none left, only one unknown letter, no letter to remove) spends
   * nothing either. The row being typed is kept, and no try is ever used.
   */
  /**
   * Answers an elimination ranks its letters by: the game's own practice pool (Easy, Normal) when
   * it still contains the answer, otherwise (daily, classic, a pool changed since the game began)
   * the whole answer list of that length. Guesses are never limited by it.
   */
  function eliminationAnswers(game: GameState): readonly string[] {
    const all = deps.dictionary.answersOfLength(game.rules.wordLength);
    const level = game.help?.difficulty;
    if (game.mode !== 'practice' || !deps.practicePool || (level !== 'easy' && level !== 'normal')) return all;
    const pool = deps.practicePool(level, game.rules.wordLength);
    return pool.length > 0 && pool.includes(game.target) ? pool : all;
  }

  async function useHelp(kind: HelpRequest, meaning?: MeaningRequest): Promise<HelpOutcome> {
    if (submitting || helping || reveal.isRevealing()) return 'busy';
    const state = ownGame();
    const game = state?.game;
    if (!state || !game) return 'unavailable';
    const { meta, session } = state;
    const event: HelpEvent | null =
      kind === 'reveal'
        ? planReveal(game)
        : kind === 'eliminate'
          ? planEliminate(game, eliminationAnswers(game))
          : kind === 'meaning'
            ? meaning
              ? planMeaning(game, meaning, { meaningAvailable: true })
              : null
            : planFirstLetter(game);
    if (!event) return 'unavailable';
    helping = true;
    try {
      let revision = meta?.revision ?? 0;
      if (db && meta?.id) {
        revision += 1;
        store.getState().setRevision(revision); // reserved now: a draft written meanwhile gets a higher one
        try {
          await recordHelp(db, { id: meta.id, seq: helpOf(game).events.length, event, revision, nowUtc: nowIso() });
        } catch {
          // Reported on this game only: another game opened meanwhile never shows this error.
          if (store.getState().session === session) {
            store.getState().reject('STORAGE');
            deps.haptics.invalid();
          }
          return 'failed';
        }
      }
      if (!store.getState().applyHelp(session, event, revision)) return 'failed';
      deps.haptics.key();
      syncLibrary();
      return 'applied';
    } finally {
      helping = false;
    }
  }

  /** Letters typed while a guess was saved go to that game only; another game opened meanwhile drops them. */
  function replayQueuedKeys(session: number): void {
    const keys = queuedKeys;
    queuedKeys = [];
    if (store.getState().session === session) keys.forEach(applyKey);
  }

  // ── lifecycle ───────────────────────────────────────────────────────────────

  /** Saves the pending draft and waits for every queued write. */
  async function flush(): Promise<void> {
    if (draftTimer) {
      clearTimeout(draftTimer);
      draftTimer = null;
    }
    await writeDraft();
    if (library.getState().settingsUnsaved) await saveSettings();
    if (db) await db.idle().catch(() => undefined);
  }

  /** Leaving the game or going to the background: finish presentation, save the draft. */
  async function suspend(): Promise<void> {
    reveal.finish();
    await flush();
  }

  /** For a daily game: its UTC day has ended. The game itself is never swapped. */
  /**
   * The daily on screen does not count: a finished one by its saved result (a daily won before
   * midnight UTC still counted after it), one in play (or not re-read yet) by its date.
   */
  function isOpenDailyExpired(): boolean {
    const { game, meta } = store.getState();
    if (game?.mode !== 'daily' || !meta?.dailyDateUtc) return false;
    const saved = library.getState().todayDaily;
    if (getGameStatus(game) !== 'playing' && saved?.id === meta.id && saved.official !== null) return !saved.official;
    return meta.dailyDateUtc !== today();
  }

  // ── settings ────────────────────────────────────────────────────────────────

  function saveSettings(): Promise<void> {
    if (!deps.settings) return Promise.resolve();
    const values = deps.settings.snapshot();
    settingsWrite = settingsWrite.then(async () => {
      if (!db) {
        // Kept in memory and written once storage comes back.
        library.setState({ settingsUnsaved: true });
        return;
      }
      try {
        await saveSettingValues(db, values);
        library.setState({ settingsUnsaved: false });
      } catch {
        library.setState({ settingsUnsaved: true });
      }
    });
    return settingsWrite;
  }

  // ── statistics & history ────────────────────────────────────────────────────

  async function loadStatistics(filter: StatsFilter): Promise<Statistics | null> {
    await init();
    if (!db) return null;
    await flush();
    return computeStatistics(await listCompletedGames(db, language), filter, today());
  }

  async function loadHistory(after: HistoryCursor | null, limit = 30): Promise<{ entries: HistoryEntry[]; next: HistoryCursor | null } | null> {
    await init();
    if (!db) return null;
    return listHistory(db, { limit, after, language });
  }

  return {
    library,
    init,
    refresh,
    retryStorage,
    openDaily: () => single(openDaily),
    openExpiredDaily: () => single(openExpiredDaily),
    resumePractice: () => single(resumePractice),
    startPractice: (wordLength: number, options?: { replace?: boolean; difficulty?: Difficulty }) => single(() => startPractice(wordLength, options)),
    useHelp,
    typeLetter,
    deleteLetter,
    submitGuess,
    flush,
    suspend,
    isOpenDailyExpired,
    saveSettings,
    loadStatistics,
    loadHistory,
    language,
    isSubmitting: () => submitting,
    isHelping: () => helping,
  };
}

export type GameService = ReturnType<typeof createGameService>;
