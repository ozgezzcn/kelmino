import type { GameLanguage } from '@/game/language';
import type { HistoryCursor, HistoryEntry } from '@/persistence/gameRepository';

import { createHistoryPager, type HistoryPage, type HistoryView } from './historyPager';

const entry = (id: string): HistoryEntry => ({ id }) as HistoryEntry;
const cursorAfter = (id: string) => ({ completedAtUtc: id, id }) as HistoryCursor;

/** A loader whose requests are answered by the test, in any order. */
function harness() {
  const calls: { language: GameLanguage; after: HistoryCursor | null; resolve: (p: HistoryPage | null) => void; reject: (e: Error) => void }[] = [];
  const views: HistoryView[] = [];
  const pager = createHistoryPager(
    (language, after) => new Promise((resolve, reject) => calls.push({ language, after, resolve, reject })),
    (view) => views.push(view),
  );
  const view = () => views[views.length - 1]!;
  const page = (prefix: string, n: number, more: boolean): HistoryPage => ({
    entries: Array.from({ length: n }, (_, i) => entry(`${prefix}${i}`)),
    next: more ? cursorAfter(`${prefix}${n - 1}`) : null,
  });
  const settle = () => new Promise<void>((r) => setImmediate(() => r()));
  return { pager, calls, view, page, settle };
}

describe('history paging', () => {
  it('first page, then the next one, appended in order', async () => {
    const h = harness();
    h.pager.reset('en');
    expect(h.view()).toEqual({ language: 'en', entries: [], state: 'loading' });
    h.calls[0]!.resolve(h.page('a', 2, true));
    await h.settle();
    expect(h.view()).toMatchObject({ language: 'en', state: 'idle' });
    h.pager.more();
    expect(h.calls[1]!.after).toEqual(cursorAfter('a1'));
    h.calls[1]!.resolve(h.page('b', 1, false));
    await h.settle();
    expect(h.view().entries.map((e) => e.id)).toEqual(['a0', 'a1', 'b0']);
    expect(h.view().state).toBe('end');
  });

  it('switching EN → TR while an English page is loading: English rows never reach the Turkish list', async () => {
    const h = harness();
    h.pager.reset('en');
    h.calls[0]!.resolve(h.page('en', 2, true));
    await h.settle();
    h.pager.more(); // English page 2 in flight…
    h.pager.reset('tr'); // …when the player switches language
    expect(h.view()).toEqual({ language: 'tr', entries: [], state: 'loading' }); // no English row shown as Turkish
    h.calls[2]!.resolve(h.page('tr', 1, false));
    await h.settle();
    h.calls[1]!.resolve(h.page('enLate', 3, true)); // the old request finishes last
    await h.settle();
    expect(h.view()).toEqual({ language: 'tr', entries: [entry('tr0')], state: 'end' });
    expect(h.calls.map((c) => c.language)).toEqual(['en', 'en', 'tr']);
  });

  it('an older first page finishing after a newer one is ignored (fast EN → TR → EN)', async () => {
    const h = harness();
    h.pager.reset('en');
    h.pager.reset('tr');
    h.pager.reset('en');
    h.calls[2]!.resolve(h.page('en', 1, false));
    await h.settle();
    h.calls[1]!.resolve(h.page('tr', 1, false));
    h.calls[0]!.resolve(h.page('old', 1, false));
    await h.settle();
    expect(h.view()).toEqual({ language: 'en', entries: [entry('en0')], state: 'end' });
  });

  it('a stale request never releases the newer request’s lock: no double page request', async () => {
    const h = harness();
    h.pager.reset('en');
    h.calls[0]!.resolve(h.page('a', 1, true));
    await h.settle();
    h.pager.more(); // calls[1], stale after the reset below
    h.pager.reset('en'); // a game finished: reload (calls[2])
    h.calls[1]!.resolve(h.page('stale', 1, true));
    await h.settle();
    h.pager.more(); // the first page of the reload has not arrived: nothing to page from
    h.pager.more();
    expect(h.calls).toHaveLength(3);
  });

  it('reloading the same language (a game finished) keeps the rows on screen until the new page arrives', async () => {
    const h = harness();
    h.pager.reset('en');
    h.calls[0]!.resolve(h.page('a', 1, false));
    await h.settle();
    h.pager.reset('en');
    expect(h.view()).toMatchObject({ entries: [entry('a0')], state: 'loading' });
    h.calls[1]!.resolve(h.page('n', 2, false));
    await h.settle();
    expect(h.view().entries.map((e) => e.id)).toEqual(['n0', 'n1']);
  });

  it('a page error with rows on screen keeps them, reports the error, and Try again continues from the same place', async () => {
    const h = harness();
    h.pager.reset('en');
    h.calls[0]!.resolve(h.page('a', 2, true));
    await h.settle();
    h.pager.more();
    h.calls[1]!.reject(new Error('disk'));
    await h.settle();
    expect(h.view()).toMatchObject({ state: 'error', entries: [entry('a0'), entry('a1')] });
    h.pager.more();
    expect(h.calls[2]!.after).toEqual(cursorAfter('a1'));
    h.calls[2]!.resolve(h.page('b', 1, false));
    await h.settle();
    expect(h.view()).toMatchObject({ state: 'end' });
    expect(h.view().entries).toHaveLength(3);
  });

  it('a database error in the new language (or no storage) is an error state, not old rows', async () => {
    const h = harness();
    h.pager.reset('en');
    h.calls[0]!.resolve(h.page('a', 1, false));
    await h.settle();
    h.pager.reset('tr');
    h.calls[1]!.reject(new Error('disk'));
    await h.settle();
    expect(h.view()).toEqual({ language: 'tr', entries: [], state: 'error' });
    h.pager.reset('tr');
    h.calls[2]!.resolve(null); // storage unavailable
    await h.settle();
    expect(h.view()).toEqual({ language: 'tr', entries: [], state: 'error' });
  });

  it('after leaving the screen, a late answer changes nothing', async () => {
    const h = harness();
    h.pager.reset('en');
    h.pager.dispose();
    const before = h.calls.length;
    h.calls[0]!.resolve(h.page('a', 1, false));
    await h.settle();
    expect(h.view()).toEqual({ language: 'en', entries: [], state: 'loading' });
    h.pager.more();
    expect(h.calls).toHaveLength(before);
  });
});
