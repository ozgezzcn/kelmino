import { createStore } from 'zustand/vanilla';

import type { GameLanguage } from '@/game/language';
import type { Database } from '@/persistence/database';
import {
  listAllSavedWords,
  normalizeSavedWord,
  recordReview as recordReviewRow,
  removeWord as removeRow,
  restoreWord,
  saveWord as saveRow,
  setLearningStatus,
  type LearningStatus,
  type SavedWord,
} from '@/persistence/wordsRepository';

export interface WordsState {
  /** `unavailable`: storage could not be opened; nothing is shown as saved. */
  readonly status: 'loading' | 'ready' | 'unavailable';
  /** Newest first, exactly what the database holds. */
  readonly words: readonly SavedWord[];
}

export interface WordsServiceDeps {
  readonly openDatabase: () => Promise<Database>;
  readonly now: () => Date;
  readonly newId: () => string;
  readonly learningVersion: () => string | null;
  readonly haptics: { saved(): void };
}

export type SaveResult = 'saved' | 'already-saved' | 'failed';

/**
 * The player's word collection. Every change is written to SQLite first and only then
 * shown: a failed write never leaves a word looking saved. A save already in flight for
 * the same word is shared, so a fast double tap writes once.
 */
export function createWordsService(deps: WordsServiceDeps) {
  const store = createStore<WordsState>()(() => ({ status: 'loading', words: [] }));
  const inFlight = new Map<string, Promise<SaveResult>>();

  async function database(): Promise<Database | null> {
    try {
      return await deps.openDatabase();
    } catch {
      store.setState({ status: 'unavailable' });
      return null;
    }
  }

  async function reload(db: Database): Promise<void> {
    // All languages: screens filter by the game language they show.
    store.setState({ status: 'ready', words: await listAllSavedWords(db) });
  }

  /** Reads the collection (start-up, or after storage came back). */
  async function load(): Promise<void> {
    const db = await database();
    if (!db) return;
    try {
      await reload(db);
    } catch {
      store.setState({ status: 'unavailable' });
    }
  }

  // Every word belongs to one game language: "can" (English) and "can" (Turkish) are two entries.
  const isSaved = (word: string, language: GameLanguage = 'en') => {
    const key = normalizeSavedWord(word, language);
    return !!key && store.getState().words.some((w) => w.word === key && w.language === language);
  };

  function save(word: string, sourceSessionId: string | null = null, language: GameLanguage = 'en'): Promise<SaveResult> {
    const key = normalizeSavedWord(word, language);
    if (!key) return Promise.resolve('failed');
    if (isSaved(key, language)) return Promise.resolve('already-saved');
    const flight = `${language}:${key}`;
    const pending = inFlight.get(flight);
    if (pending) return pending;
    const task = (async (): Promise<SaveResult> => {
      const db = await database();
      if (!db) return 'failed';
      try {
        // The learning version names the Open English WordNet data, which covers English words only.
        const learningVersion = language === 'en' ? deps.learningVersion() : null;
        await saveRow(db, { id: deps.newId(), word: key, language, sourceSessionId, learningVersion, nowUtc: deps.now().toISOString() });
        await reload(db);
        deps.haptics.saved();
        return 'saved';
      } catch {
        return 'failed';
      } finally {
        inFlight.delete(flight);
      }
    })();
    inFlight.set(flight, task);
    return task;
  }

  /** Removes the word from the collection only. Returns the entry for Undo, or null. */
  async function remove(word: string, language: GameLanguage = 'en'): Promise<SavedWord | null> {
    const db = await database();
    if (!db) return null;
    try {
      const removed = await removeRow(db, word, language);
      await reload(db);
      return removed;
    } catch {
      return null;
    }
  }

  async function undoRemove(entry: SavedWord): Promise<boolean> {
    const db = await database();
    if (!db) return false;
    try {
      await restoreWord(db, entry);
      await reload(db);
      return true;
    } catch {
      return false;
    }
  }

  async function setStatus(word: string, status: LearningStatus, language: GameLanguage = 'en'): Promise<boolean> {
    const db = await database();
    if (!db) return false;
    try {
      const updated = await setLearningStatus(db, word, status, deps.now().toISOString(), language);
      await reload(db);
      return updated !== null;
    } catch {
      return false;
    }
  }

  /** One flashcard answer. Only learning fields change; games, statistics and streaks never do. */
  async function recordReview(word: string, status: LearningStatus, language: GameLanguage = 'en'): Promise<boolean> {
    const db = await database();
    if (!db) return false;
    try {
      const updated = await recordReviewRow(db, word, status, deps.now().toISOString(), language);
      await reload(db);
      return updated !== null;
    } catch {
      return false;
    }
  }

  return { store, load, isSaved, save, remove, undoRemove, setStatus, recordReview };
}

export type WordsService = ReturnType<typeof createWordsService>;
