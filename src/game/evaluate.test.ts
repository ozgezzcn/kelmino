import { evaluateGuess, isSolved } from './evaluate';
import type { LetterFeedback } from './types';

const CODE: Record<string, LetterFeedback> = { C: 'correct', P: 'present', A: 'absent' };
const parse = (pattern: string): LetterFeedback[] => pattern.split(' ').map((c) => {
  const f = CODE[c];
  if (!f) throw new Error(`bad pattern ${pattern}`);
  return f;
});

/**
 * Expected results were worked out by hand, letter by letter (not produced by the
 * implementation). C = correct, P = present, A = absent.
 */
const REGRESSION: readonly [target: string, guess: string, expected: string][] = [
  ['APPLE', 'ALLEY', 'C P A P A'],
  ['APPLE', 'PAPAL', 'P P C A P'],
  ['BLOOM', 'ROBOT', 'A P P C A'],
  ['BLOOM', 'BOOST', 'C P C A A'],
  ['LEVEL', 'EERIE', 'P C A A A'],
  ['BANAL', 'LLAMA', 'P A P A P'],
  ['SHEEP', 'PEEPS', 'P P C A P'],
  ['AAAAA', 'AAAAB', 'C C C C A'],
  ['ABCDE', 'AAAAA', 'C A A A A'],
  // More repeated-letter cases
  ['ABBEY', 'BABES', 'P P C C A'], // B twice in both; one B exact, other B present
  ['ROBOT', 'BOOST', 'P C P A C'], // O at 1 exact, the other O present; T exact
  ['SPEED', 'ERASE', 'P A A P P'], // two E in target, two E in guess, none exact
  ['SPEED', 'EERIE', 'P P A A A'], // two E in target: third guessed E is absent
  ['LLAMA', 'ALLAY', 'P C P P A'],
  ['MOON', 'NOON', 'A C C C'],
  ['MOON', 'OMEN', 'P P A C'],
  ['OWL', 'LOW', 'P P P'],
  ['OWL', 'OOO', 'C A A'], // one O in target: exact match uses it
  ['EERIE', 'LEVEL', 'A C A P A'],
  ['GEESE', 'EERIE', 'P C A A C'],
  ['PAPER', 'APPLE', 'P P C A P'],
  ['MUMMY', 'MAMMA', 'C A C C A'],
  ['BOOKKEEPER', 'KEEPERBOOK', 'P P P P P P P P P P'],
  ['DICTIONARY', 'DICTIONARY', 'C C C C C C C C C C'],
  ['DICTIONARY', 'CONVERSION', 'P P P A A P A P A A'], // second O and N have no copies left
];

describe('evaluateGuess — hand-verified regression cases', () => {
  it.each(REGRESSION)('target %s, guess %s → %s', (target, guess, expected) => {
    expect(evaluateGuess(target, guess)).toEqual(parse(expected));
  });
});

describe('evaluateGuess — basics', () => {
  it('all correct', () => {
    expect(evaluateGuess('BLOOM', 'BLOOM')).toEqual(parse('C C C C C'));
    expect(isSolved(evaluateGuess('BLOOM', 'BLOOM'))).toBe(true);
  });
  it('all absent', () => {
    expect(evaluateGuess('BLOOM', 'CRAZY')).toEqual(parse('A A A A A'));
    expect(isSolved(evaluateGuess('BLOOM', 'CRAZY'))).toBe(false);
  });
  it('anagram: all present', () => {
    expect(evaluateGuess('STAR', 'RATS')).toEqual(parse('P P P P'));
  });
  it('rejects mismatched lengths', () => {
    expect(() => evaluateGuess('BLOOM', 'BLOO')).toThrow(RangeError);
  });
  it('isSolved is false for an empty row', () => {
    expect(isSolved([])).toBe(false);
  });
});

/**
 * Independent reference: marks used target positions instead of counting letters.
 * Written differently on purpose so the two implementations check each other.
 */
function reference(target: string, guess: string): LetterFeedback[] {
  const used = Array.from(target, () => false);
  const out: (LetterFeedback | null)[] = Array.from(guess, (ch, i) => {
    if (ch === target[i]) {
      used[i] = true;
      return 'correct';
    }
    return null;
  });
  return out.map((f, i) => {
    if (f) return f;
    const j = Array.from(target).findIndex((ch, k) => !used[k] && ch === guess[i]);
    if (j === -1) return 'absent';
    used[j] = true;
    return 'present';
  });
}

function allWords(alphabet: string, length: number): string[] {
  if (length === 0) return [''];
  return allWords(alphabet, length - 1).flatMap((w) => Array.from(alphabet, (c) => w + c));
}

describe('evaluateGuess — exhaustive small-alphabet checks', () => {
  const words = allWords('ABC', 4); // 81 words → 6561 pairs

  it('matches the reference implementation on every pair', () => {
    for (const target of words) {
      for (const guess of words) {
        expect(evaluateGuess(target, guess)).toEqual(reference(target, guess));
      }
    }
  });

  it('holds the invariants on every pair', () => {
    for (const target of words) {
      for (const guess of words) {
        const result = evaluateGuess(target, guess);
        expect(result).toHaveLength(guess.length);
        for (const letter of 'ABC') {
          const credited = result.filter((f, i) => f !== 'absent' && guess[i] === letter).length;
          const inTarget = Array.from(target).filter((c) => c === letter).length;
          expect(credited).toBeLessThanOrEqual(inTarget);
          // present is only given while copies remain: credited = min(guessCount, targetCount)
          const inGuess = Array.from(guess).filter((c) => c === letter).length;
          expect(credited).toBe(Math.min(inGuess, inTarget));
        }
        result.forEach((f, i) => {
          if (f === 'correct') expect(guess[i]).toBe(target[i]);
          if (guess[i] === target[i]) expect(f).toBe('correct');
        });
        expect(evaluateGuess(target, guess)).toEqual(result); // deterministic
      }
    }
  });

  it('agrees with the reference on generated longer words (seeded)', () => {
    let seed = 0x5eed;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed / 2 ** 31;
    };
    const pick = (len: number) => Array.from({ length: len }, () => 'ABCDE'[Math.floor(next() * 5)]).join('');
    for (let n = 0; n < 2000; n++) {
      const len = 3 + (n % 8);
      const target = pick(len);
      const guess = pick(len);
      expect(evaluateGuess(target, guess)).toEqual(reference(target, guess));
    }
  });
});
