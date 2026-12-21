import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

import type { GameStatus } from '@/game/types';
import { revealTiming, waveTiming } from '@/theme/tokens';

/**
 * Presentation timing for a submitted guess, kept apart from the game state: the engine
 * has already scored the guess; this only decides when the board, keyboard, Mino and the
 * result panel *show* it. Driven by JS timers, never by animation callbacks, so a dropped
 * or cancelled animation cannot leave the game locked.
 */
export interface RevealPlan {
  /** Until the last tile has turned; the keyboard and Mino update after this. */
  readonly revealMs: number;
  /** After the reveal, before the result panel replaces the keyboard (0 while playing). */
  readonly resultMs: number;
}

const SETTLE_MS = 60;
const LOST_HOLD_MS = 650;
const REDUCED_RESULT_MS = 350;

export function revealPlan(wordLength: number, outcome: GameStatus, reduced: boolean): RevealPlan {
  const revealMs = reduced ? 0 : revealTiming(wordLength).total + SETTLE_MS;
  if (outcome === 'playing') return { revealMs, resultMs: 0 };
  if (reduced) return { revealMs, resultMs: REDUCED_RESULT_MS };
  return { revealMs, resultMs: outcome === 'won' ? waveTiming(wordLength).total + 380 : LOST_HOLD_MS };
}

export interface RevealState {
  /** Game session the timers belong to; anything else is treated as fully shown. */
  readonly session: number;
  /** Number of guesses whose colours may be shown outside the board. */
  readonly shownGuesses: number;
  readonly revealing: boolean;
  readonly resultReady: boolean;
}

export function createRevealController() {
  const store = createStore<RevealState>()(() => ({ session: -1, shownGuesses: 0, revealing: false, resultReady: true }));
  let timers: ReturnType<typeof setTimeout>[] = [];
  const clear = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };
  const later = (ms: number, run: () => void) => {
    timers.push(setTimeout(run, ms));
  };

  return {
    store,
    /** Starts showing guess number `guessCount` of `session`. `onShown` runs once the row has turned. */
    begin(session: number, guessCount: number, plan: RevealPlan, onShown?: () => void): void {
      clear();
      store.setState({ session, shownGuesses: guessCount - 1, revealing: true, resultReady: false });
      later(plan.revealMs, () => {
        if (store.getState().session !== session) return;
        store.setState({ shownGuesses: guessCount, revealing: false });
        onShown?.();
        if (plan.resultMs === 0) return;
        later(plan.resultMs, () => {
          if (store.getState().session === session) store.setState({ resultReady: true });
        });
      });
    },
    /** New game, leaving the screen, or app restart: drop pending timers, show everything. */
    reset(session: number): void {
      clear();
      store.setState({ session, shownGuesses: Number.MAX_SAFE_INTEGER, revealing: false, resultReady: true });
    },
    /** Skip the remaining wait (e.g. the app went to the background mid-reveal). */
    finish(): void {
      clear();
      store.setState({ shownGuesses: Number.MAX_SAFE_INTEGER, revealing: false, resultReady: true });
    },
    isRevealing: () => store.getState().revealing,
  };
}

export type RevealController = ReturnType<typeof createRevealController>;

export const reveal = createRevealController();

/** Guesses that may be shown on the keyboard / helper for the given session. */
export function shownGuessCount(state: RevealState, session: number, total: number): number {
  return state.session === session ? Math.min(total, state.shownGuesses) : total;
}

export function isResultReady(state: RevealState, session: number): boolean {
  return state.session !== session || state.resultReady;
}

export function useReveal<T>(selector: (state: RevealState) => T): T {
  return useStore(reveal.store, selector);
}
