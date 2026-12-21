import type { Dictionary } from './dictionary';
import { ENGLISH, type LanguageProfile } from './language';
import { isSupportedLength } from './rules';

/**
 * Word lists packed per length: every word of length n concatenated in sorted order,
 * so word i is `packed.slice(i * n, i * n + n)`. Produced by scripts/wordlists/build.js (English)
 * and scripts/wordlists-tr/build.js (Turkish). Every letter of both alphabets is one UTF-16
 * code unit (Ç Ğ İ Ö Ş Ü included), so code-unit slicing and comparison are exact.
 */
export interface PackedWordLists {
  readonly version: string;
  readonly accepted: Readonly<Record<string, string>>;
  readonly answers: Readonly<Record<string, string>>;
}

export class PackedDictionaryError extends Error {}

/** Binary search over a fixed-width packed string. No allocation besides one slice per step. */
export function packedIncludes(packed: string, width: number, word: string): boolean {
  if (word.length !== width) return false;
  let low = 0;
  let high = packed.length / width - 1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    const candidate = packed.slice(mid * width, mid * width + width);
    if (candidate === word) return true;
    if (candidate < word) low = mid + 1;
    else high = mid - 1;
  }
  return false;
}

function validatePacked(map: Readonly<Record<string, string>>, label: string, profile: LanguageProfile): void {
  const letters = new Set(profile.alphabet);
  for (const [key, packed] of Object.entries(map)) {
    const width = Number(key);
    if (!isSupportedLength(width) || packed.length % width !== 0 || ![...packed].every((c) => letters.has(c))) {
      throw new PackedDictionaryError(`${label}[${key}] is malformed`);
    }
  }
}

/**
 * Lookups binary-search the packed strings directly: start-up builds nothing, and a guess
 * costs about log2(n) short string comparisons. The answer arrays are split lazily, once
 * per length, the first time practice needs them.
 */
export function createPackedDictionary(lists: PackedWordLists, profile: LanguageProfile = ENGLISH): Dictionary {
  validatePacked(lists.accepted, 'accepted', profile);
  validatePacked(lists.answers, 'answers', profile);
  const answerCache = new Map<number, readonly string[]>();

  const isAnswer = (word: string) => packedIncludes(lists.answers[word.length] ?? '', word.length, word);

  return {
    version: lists.version,
    language: profile.code,
    answersOfLength: (length) => {
      const cached = answerCache.get(length);
      if (cached) return cached;
      const packed = lists.answers[length] ?? '';
      const words: string[] = [];
      for (let i = 0; i < packed.length; i += length) words.push(packed.slice(i, i + length));
      answerCache.set(length, words);
      return words;
    },
    // Answers are also always accepted, even if the build ever failed to enforce it.
    isAccepted: (word) => packedIncludes(lists.accepted[word.length] ?? '', word.length, word) || isAnswer(word),
    isAnswer,
  };
}
