import { useStore } from 'zustand';

import { WORD_DICTIONARY, wordDataFor } from '@/data/wordData';

import { createGameStore, type GameStoreState } from './gameStore';

/** App-wide game store on the production word lists; each game is checked in its own language. */
export const gameStore = createGameStore({ dictionary: WORD_DICTIONARY, dictionaryFor: (language) => wordDataFor(language).dictionary });

/** Subscribe to one slice; components re-render only when that slice changes. */
export function useGameStore<T>(selector: (state: GameStoreState) => T): T {
  return useStore(gameStore, selector);
}
