import { wordDataFor } from '@/data/wordData';

import { createDifficultyPracticeGame } from './newGame';
import { pickFromPool, RECENT_LIMIT, recentWindow } from './practice';

/** Small deterministic random source (LCG). */
const seeded = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};

describe('repeat guard', () => {
  it('window: up to 30, at most half a small pool, and always the last word', () => {
    expect(RECENT_LIMIT).toBe(30);
    expect(recentWindow(1000)).toBe(30);
    expect(recentWindow(42)).toBe(21);
    expect(recentWindow(3)).toBe(1);
    expect(recentWindow(2)).toBe(1);
    expect(recentWindow(1)).toBe(0);
    expect(recentWindow(0)).toBe(0);
  });

  it('never picks a word from the window while others exist', () => {
    const pool = Array.from({ length: 100 }, (_, i) => `W${i}`);
    const recent = pool.slice(0, 30);
    const random = seeded(7);
    for (let i = 0; i < 500; i++) expect(recent).not.toContain(pickFromPool(pool, random, recent));
  });

  it('a long run of a big pool has no repeat within 30 games', () => {
    const pool = wordDataFor('en').practicePool('easy', 5);
    const random = seeded(3);
    const played: string[] = [];
    for (let i = 0; i < 300; i++) {
      const w = pickFromPool(pool, random, [...played].reverse().slice(0, RECENT_LIMIT));
      expect(w).not.toBeNull();
      expect(played.slice(-RECENT_LIMIT)).not.toContain(w);
      played.push(w!);
    }
  });

  it('small pools: rotates through everything, never the same word twice in a row, never stuck', () => {
    for (const size of [1, 2, 3, 5, 9]) {
      const pool = Array.from({ length: size }, (_, i) => `S${i}`);
      const random = seeded(size);
      const played: string[] = [];
      for (let i = 0; i < 60; i++) {
        const w = pickFromPool(pool, random, [...played].reverse());
        expect(w).not.toBeNull();
        if (size > 1) expect(w).not.toBe(played[played.length - 1]);
        played.push(w!);
      }
      expect(new Set(played).size).toBe(size);
    }
  });

  it('every recent word blocked: the oldest comes back first; empty pool gives null', () => {
    expect(pickFromPool(['A', 'B'], () => 0, ['A', 'B'])).toBe('B'); // window 1: only A (newest) is kept out
    expect(pickFromPool(['A', 'B', 'C', 'D'], () => 0, ['A', 'B', 'C', 'D'])).toBe('C'); // window 2
    expect(pickFromPool([], () => 0, ['A'])).toBeNull();
    expect(pickFromPool(['A'], () => 0.99, ['A'])).toBe('A');
  });

  it('recent words of other difficulties count too (no back-to-back repeat across levels)', () => {
    const pool = ['A', 'B'];
    expect(pickFromPool(pool, () => 0, ['A'])).toBe('B');
  });
});

describe('createDifficultyPracticeGame', () => {
  it('Easy 5: a common word, first letter given; Hard: classic rules with no helps', () => {
    const tr = wordDataFor('tr');
    const easy = createDifficultyPracticeGame({ pool: tr.practicePool('easy', 5), wordLength: 5, difficulty: 'easy', language: 'tr', random: seeded(1) });
    expect(easy?.language).toBe('tr');
    expect(tr.practicePool('easy', 5)).toContain(easy?.target);
    expect(easy?.help).toEqual({ difficulty: 'easy', rulesVersion: 2, events: [{ kind: 'first', position: 0, attempt: 0 }] });
    expect(easy?.currentInput).toBe('');
    const hard = createDifficultyPracticeGame({ pool: tr.practicePool('hard', 9), wordLength: 9, difficulty: 'hard', language: 'tr', random: seeded(2) });
    expect(hard?.help?.events).toEqual([]);
    expect(hard?.rules.maxAttempts).toBe(8);
  });
  it('returns null without a word of that length', () => {
    expect(createDifficultyPracticeGame({ pool: ['CRANE'], wordLength: 6, difficulty: 'easy', language: 'en', random: () => 0 })).toBeNull();
  });
});
