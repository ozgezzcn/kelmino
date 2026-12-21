import { createStore } from 'zustand/vanilla';

import type { Dictionary } from '@/game/dictionary';
import { addLetter, removeLetter, submitGuess } from '@/game/engine';
import { helpEventAllowed, withHelp, type HelpEvent } from '@/game/help';
import type { GameLanguage } from '@/game/language';
import type { GameErrorCode, GameState, Result } from '@/game/types';

export interface GameStoreDeps {
  /** English dictionary; also used when `dictionaryFor` is not given. */
  readonly dictionary: Dictionary;
  /**
   * The dictionary of a game language. The one store shows games of every language, so a guess
   * is always checked against the open game's own language (a Turkish game, Turkish words).
   */
  readonly dictionaryFor?: (language: GameLanguage) => Dictionary;
}

export type FeedbackError = GameErrorCode | 'NO_WORDS' | 'STORAGE';

/** The last rejected action; `id` grows on every rejection so the UI can react to repeats. */
export interface GameFeedback {
  readonly id: number;
  readonly error: FeedbackError;
}

/** Where the open game is stored. `id` is null when storage is unavailable. */
export interface GameMeta {
  readonly id: string | null;
  readonly dailyDateUtc: string | null;
  /** Last revision written (or queued) for this game; grows with every write. */
  readonly revision: number;
}

export interface GameStoreState {
  readonly game: GameState | null;
  readonly meta: GameMeta | null;
  /** Grows every time a game is opened; presentation timers are scoped to it. */
  readonly session: number;
  readonly feedback: GameFeedback | null;
  /** Opens a game (new or restored). Its rows are shown as already revealed. */
  load(game: GameState, meta: GameMeta): void;
  addLetter(letter: string): void;
  removeLetter(): void;
  /** Scores the current row without changing the state (the caller saves it first). */
  previewSubmit(): Result<GameState>;
  /** Applies a scored state after it was saved. Ignored if another game was opened meanwhile. */
  commit(session: number, game: GameState, revision: number): boolean;
  /**
   * Adds a help that was saved to the game on screen. It is applied to the current state, so
   * letters typed while it was being saved stay. Ignored if another game was opened meanwhile.
   */
  applyHelp(session: number, event: HelpEvent, revision: number): boolean;
  setRevision(revision: number): void;
  reject(error: FeedbackError): void;
  /** previewSubmit + commit in one step, for in-memory use. */
  submitGuess(): boolean;
}

/**
 * Thin adapter around the pure engine: every rule lives in src/game; the store only
 * holds the open game and applies results. It holds no animation state and no storage
 * logic; saving is orchestrated by the game service.
 */
export function createGameStore(deps: GameStoreDeps) {
  return createStore<GameStoreState>()((set, get) => {
    let feedbackId = 0;
    const reject = (error: FeedbackError) => set({ feedback: { id: ++feedbackId, error } });

    const apply = (step: (game: GameState) => Result<GameState>): boolean => {
      const { game } = get();
      if (!game) return false;
      const result = step(game);
      if (result.ok) set({ game: result.value, feedback: null });
      else reject(result.error);
      return result.ok;
    };

    const previewSubmit = (): Result<GameState> => {
      const { game } = get();
      if (!game) return { ok: false, error: 'GAME_FINISHED' };
      const dictionary = deps.dictionaryFor ? deps.dictionaryFor(game.language ?? 'en') : deps.dictionary;
      const result = submitGuess(game, dictionary);
      if (!result.ok) reject(result.error);
      return result;
    };

    const commit = (session: number, game: GameState, revision: number): boolean => {
      const { meta } = get();
      if (get().session !== session) return false;
      set({ game, feedback: null, meta: meta ? { ...meta, revision } : meta });
      return true;
    };

    return {
      game: null,
      meta: null,
      session: 0,
      feedback: null,
      load: (game, meta) => set({ game, meta, feedback: null, session: get().session + 1 }),
      addLetter: (letter) => {
        apply((g) => addLetter(g, letter));
      },
      removeLetter: () => {
        apply(removeLetter);
      },
      previewSubmit,
      commit,
      applyHelp: (session, event, revision) => {
        const { game, meta } = get();
        // Another game opened meanwhile, or the event no longer fits this game: nothing is shown.
        if (!game || get().session !== session || !helpEventAllowed(game, event)) return false;
        set({ game: withHelp(game, event), feedback: null, meta: meta ? { ...meta, revision: Math.max(meta.revision, revision) } : meta });
        return true;
      },
      setRevision: (revision) => {
        const { meta } = get();
        if (meta) set({ meta: { ...meta, revision } });
      },
      reject,
      submitGuess: () => {
        const result = previewSubmit();
        if (!result.ok) return false;
        return commit(get().session, result.value, (get().meta?.revision ?? 0) + 1);
      },
    };
  });
}

export type GameStore = ReturnType<typeof createGameStore>;
