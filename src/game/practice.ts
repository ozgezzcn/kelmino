import type { Dictionary } from './dictionary';

/** Returns a value in [0, 1). Injected so tests are deterministic; the app passes Math.random. */
export type RandomSource = () => number;

/** Recent practice answers remembered per language and length (newest first). */
export const RECENT_LIMIT = 30;

/**
 * How many of the most recent answers are kept out of the next pick: up to 30, and at most half
 * the pool, so a small pool (Easy 3-letter words: about 40) still leaves a real choice. With two
 * or more words the last answer is always avoided.
 */
export function recentWindow(poolSize: number): number {
  return Math.max(poolSize > 1 ? 1 : 0, Math.min(RECENT_LIMIT, Math.floor(poolSize / 2)));
}

/**
 * Picks a practice target from `pool`, avoiding the recently played answers (`recent`, newest
 * first, of any difficulty). The window is `recentWindow(pool size)`; if every word of the pool is
 * in it, the oldest recent words become available again first. Never loops without end and never
 * returns null for a non-empty pool.
 */
export function pickFromPool(pool: readonly string[], random: RandomSource, recent: readonly string[] = []): string | null {
  if (pool.length === 0) return null;
  const inPool = new Set(pool);
  const blocked = [...new Set(recent.filter((w) => inPool.has(w)))].slice(0, recentWindow(pool.length));
  // Bounded: at most blocked.length + 1 passes, each releasing the oldest blocked word.
  for (let keep = blocked.length; keep >= 0; keep--) {
    const avoid = new Set(blocked.slice(0, keep));
    const choices = avoid.size === 0 ? pool : pool.filter((w) => !avoid.has(w));
    if (choices.length > 0) return choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))] ?? null;
  }
  return null;
}

/**
 * Picks a practice target of `length` from the whole answer list, avoiding an immediate repeat
 * of `previous` when another word exists. Returns null when the dictionary has no word of that length.
 */
export function pickPracticeTarget(
  dictionary: Dictionary,
  length: number,
  random: RandomSource,
  previous?: string,
): string | null {
  return pickFromPool(dictionary.answersOfLength(length), random, previous === undefined ? [] : [previous]);
}
