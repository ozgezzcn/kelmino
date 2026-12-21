/**
 * Turkish scoring. Every expected row below was worked out by hand from the
 * two-pass rule (first the exact matches, then misplaced letters while the target still has
 * unused copies), never produced by the code under test. C = correct, P = present (in the
 * word, other spot), A = absent.
 */
import { evaluateGuess } from './evaluate';
import { deriveKeyboardState, getKeyState } from './keyboard';
import { TURKISH } from './language';
import type { EvaluatedGuess, LetterFeedback } from './types';

const C: LetterFeedback = 'correct';
const P: LetterFeedback = 'present';
const A: LetterFeedback = 'absent';

describe('Turkish words, hand-verified rows', () => {
  it.each<[string, string, LetterFeedback[], string]>([
    ['ŞİŞE', 'ŞİŞE', [C, C, C, C], 'exact match'],
    ['IŞIK', 'İŞİK', [A, C, A, C], 'dotted İ is not dotless I (the §13 unit case)'],
    ['KIRIK', 'KİLİT', [C, A, A, A, A], 'İ ≠ I: none of KİLİT’s İ are in KIRIK'],
    ['KİLİT', 'KIRIK', [C, A, A, A, A], 'I ≠ İ, and the second K finds no unused K'],
    ['ÜZÜM', 'ÜÜÜÜ', [C, A, C, A], 'extra repeats: both Ü used by exact matches, the other two absent'],
    ['ÇİÇEK', 'KÜÇÜK', [A, A, C, A, C], 'the first K is absent: the only K is already matched at the end'],
    ['KÜÇÜK', 'ÇİÇEK', [A, A, C, A, C], 'the first Ç is absent: the only Ç is matched in place'],
    ['GÖĞÜS', 'ĞÖGÜS', [P, C, P, C, C], 'G and Ğ are different letters, each misplaced'],
    ['KIRMIZI', 'KIRIKLI', [C, C, C, P, A, A, C], 'three I in the target: two exact, one left for the misplaced I'],
    ['BAŞARI', 'BARIŞA', [C, C, P, P, P, P], 'mixed: two exact, four misplaced'],
    ['BAŞARI', 'ÇİÇEKS', [A, A, A, A, A, A], 'nothing in common (S is not Ş)'],
  ])('%s ← %s: %s', (target, guess, expected) => {
    expect(evaluateGuess(target, guess)).toEqual(expected);
  });

  it('İŞTE against ŞİŞE (the onboarding demo row) shows all three colours', () => {
    // E is exact; İ and Ş are in ŞİŞE elsewhere; T is not in it.
    expect(evaluateGuess('ŞİŞE', 'İŞTE')).toEqual([P, P, A, C]);
  });
});

describe('Turkish keyboard colours', () => {
  const guess = (word: string, feedback: LetterFeedback[]): EvaluatedGuess => ({ word, feedback });

  it('correct beats present beats absent, per key, and I and İ are separate keys', () => {
    // IŞIK: first ŞIKI (all misplaced), then İŞİK (İ absent, Ş and K exact), then IŞIK.
    const keys = deriveKeyboardState([
      guess('ŞIKI', [P, P, P, P]),
      guess('İŞİK', [A, C, A, C]),
      guess('IŞIK', [C, C, C, C]),
    ]);
    expect(getKeyState(keys, 'I')).toBe('correct');
    expect(getKeyState(keys, 'İ')).toBe('absent');
    expect(getKeyState(keys, 'Ş')).toBe('correct');
    expect(getKeyState(keys, 'K')).toBe('correct');
    expect(getKeyState(keys, 'Ü')).toBe('unused');
  });

  it('a later absent copy never downgrades a correct key', () => {
    const keys = deriveKeyboardState([guess('ÜZÜM', [C, A, C, A]), guess('ÜÜÜÜ', [C, A, C, A])]);
    expect(getKeyState(keys, 'Ü')).toBe('correct');
  });
});

describe('Turkish keyboard mapping', () => {
  const keys = TURKISH.keyboardRows.flat();

  it('holds all 29 letters exactly once, nothing else (no Q, W, X)', () => {
    expect(keys).toHaveLength(29);
    expect(new Set(keys).size).toBe(29);
    expect([...keys].sort()).toEqual([...TURKISH.alphabet].sort());
    for (const l of ['Q', 'W', 'X']) expect(keys).not.toContain(l);
  });

  it('has separate keys for I/İ, O/Ö, U/Ü, C/Ç, G/Ğ and S/Ş', () => {
    for (const [plain, marked] of [['I', 'İ'], ['O', 'Ö'], ['U', 'Ü'], ['C', 'Ç'], ['G', 'Ğ'], ['S', 'Ş']]) {
      expect(keys).toContain(plain);
      expect(keys).toContain(marked);
    }
  });

  it('every key types its own letter (one code unit, NFC)', () => {
    for (const k of keys) {
      expect(TURKISH.normalizeLetter(k)).toBe(k);
      expect(k.length).toBe(1);
      expect(k.normalize('NFC')).toBe(k);
    }
  });
});

/** mulberry32: a fixed seed gives the same "random" words on every run. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('scoring invariants over the 29 Turkish letters (deterministic generated cases)', () => {
  const random = seeded(20261216);
  const letters = TURKISH.alphabet;
  // Small alphabets slices too, so repeated letters are common.
  const word = (n: number, pool: readonly string[]) => Array.from({ length: n }, () => pool[Math.floor(random() * pool.length)]!).join('');
  const cases = Array.from({ length: 3000 }, (_, i) => {
    const n = 3 + (i % 8);
    const pool = i % 3 === 0 ? letters.slice(0, 4) : i % 3 === 1 ? ['I', 'İ', 'Ş', 'S', 'Ğ', 'G'] : letters;
    return [word(n, pool), word(n, pool)] as const;
  });
  const count = (s: string, l: string) => [...s].filter((c) => c === l).length;

  it('exact positions are exactly the equal letters', () => {
    for (const [t, g] of cases) {
      const f = evaluateGuess(t, g);
      [...g].forEach((l, i) => expect(f[i] === 'correct').toBe(l === t[i]));
    }
  });

  it('per letter, correct + present never exceeds the copies in the target, and absent only when none are left', () => {
    for (const [t, g] of cases) {
      const f = evaluateGuess(t, g);
      for (const l of new Set(g)) {
        const marked = [...g].filter((c, i) => c === l && f[i] !== 'absent').length;
        expect(marked).toBe(Math.min(count(g, l), count(t, l)));
      }
    }
  });

  it('all correct only for the target itself; feedback has the guess length', () => {
    for (const [t, g] of cases) {
      const f = evaluateGuess(t, g);
      expect(f).toHaveLength(g.length);
      expect(f.every((x) => x === 'correct')).toBe(t === g);
    }
  });

  it('misplaced letters come before later copies (left to right), like the English engine', () => {
    for (const [t, g] of cases) {
      const f = evaluateGuess(t, g);
      for (const l of new Set(g)) {
        const flags = [...g].map((c, i) => (c === l && f[i] !== 'correct' ? f[i] : null)).filter((x) => x !== null);
        const firstAbsent = flags.indexOf('absent');
        if (firstAbsent >= 0) expect(flags.slice(firstAbsent).every((x) => x === 'absent')).toBe(true);
      }
    }
  });
});
