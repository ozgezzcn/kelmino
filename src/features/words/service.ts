import { useStore } from 'zustand';

import { openAppDatabase } from '@/persistence/appDatabase';
import { haptics } from '@/utils/haptics';

import { learning } from '../learning/learningData';

import { createWordsService, type WordsState } from './wordsService';

const newId = () => `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** The app's word collection on lexora.db. */
export const wordsService = createWordsService({
  openDatabase: openAppDatabase,
  now: () => new Date(),
  newId,
  learningVersion: () => learning.version(),
  haptics: { saved: () => haptics.saved() },
});

export function useWords<T>(selector: (state: WordsState) => T): T {
  return useStore(wordsService.store, selector);
}
