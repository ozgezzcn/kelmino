import type { GameLanguage } from '@/game/language';
import type { HistoryCursor, HistoryEntry } from '@/persistence/gameRepository';

export interface HistoryPage {
  readonly entries: HistoryEntry[];
  readonly next: HistoryCursor | null;
}

export interface HistoryView {
  /** The game language the rows belong to (rows are never shown under another language). */
  readonly language: GameLanguage;
  readonly entries: readonly HistoryEntry[];
  readonly state: 'loading' | 'idle' | 'end' | 'error';
}

/** null: storage unavailable. */
export type HistoryLoader = (language: GameLanguage, after: HistoryCursor | null) => Promise<HistoryPage | null>;

/**
 * Paging for the History screen. Every reset (language change, a game finished) starts a new
 * generation: answers of older requests are dropped, so pages of one language or one reload never
 * mix into another, and a stale request never releases the lock of a newer one.
 */
export function createHistoryPager(load: HistoryLoader, publish: (view: HistoryView) => void) {
  let generation = 0;
  let cursor: HistoryCursor | null = null;
  let loading = false;
  let disposed = false;
  let view: HistoryView = { language: 'en', entries: [], state: 'loading' };

  const set = (next: HistoryView) => {
    view = next;
    publish(view);
  };

  async function request(reset: boolean): Promise<void> {
    const mine = generation;
    const current = () => !disposed && mine === generation;
    const language = view.language;
    loading = true;
    try {
      const page = await load(language, reset ? null : cursor);
      if (!current()) return;
      if (!page) {
        set({ language, entries: reset ? [] : view.entries, state: 'error' });
        return;
      }
      cursor = page.next;
      set({ language, entries: reset ? page.entries : [...view.entries, ...page.entries], state: page.next ? 'idle' : 'end' });
    } catch {
      if (current()) set({ language, entries: reset ? [] : view.entries, state: 'error' });
    } finally {
      if (current()) loading = false;
    }
  }

  return {
    /** First page of `language`. Rows of the same language stay visible until it arrives. */
    reset(language: GameLanguage): void {
      if (disposed) return;
      generation++;
      cursor = null;
      set({ language, entries: language === view.language ? view.entries : [], state: 'loading' });
      void request(true);
    },
    /** Next page (also the retry after a failed page). */
    more(): void {
      if (disposed || loading || !cursor) return;
      void request(false);
    },
    /** The screen is gone: late answers are ignored. */
    dispose(): void {
      disposed = true;
    },
  };
}
