import { ENGLISH, type GameLanguage, type LanguageProfile } from './language';
import { isSupportedLength } from './rules';

/**
 * Two separate concepts:
 * - answers: words that can be chosen as a target;
 * - accepted guesses: every word a player may submit.
 * Every answer is always an accepted guess (enforced here).
 */
export interface Dictionary {
  readonly version: string;
  /** Missing on hand-written test doubles: English. */
  readonly language?: GameLanguage;
  answersOfLength(length: number): readonly string[];
  isAccepted(word: string): boolean;
  isAnswer(word: string): boolean;
}

export interface DictionarySource {
  readonly version: string;
  readonly answers: readonly string[];
  readonly acceptedGuesses: readonly string[];
}

export class DictionaryError extends Error {}

function normalizeList(words: readonly string[], label: string, profile: LanguageProfile): string[] {
  return words.map((raw) => {
    const result = profile.normalizeWord(raw);
    if (!result.ok || !isSupportedLength(result.value.length)) {
      throw new DictionaryError(`${label}: unsupported word "${raw}"`);
    }
    return result.value;
  });
}

/** Builds lookup structures once. Throws on malformed source data (a build-time bug, not a player error). */
export function createDictionary(source: DictionarySource, profile: LanguageProfile = ENGLISH): Dictionary {
  const answers = normalizeList(source.answers, 'answers', profile);
  const accepted = new Set<string>([...normalizeList(source.acceptedGuesses, 'acceptedGuesses', profile), ...answers]);
  const answerSet = new Set(answers);
  const byLength = new Map<number, string[]>();
  for (const word of answerSet) {
    const list = byLength.get(word.length) ?? [];
    list.push(word);
    byLength.set(word.length, list);
  }
  // Sorted so selection never depends on the order of the source file (alphabet order of the language).
  for (const list of byLength.values()) list.sort(profile.code === 'en' ? undefined : profile.compare);

  return {
    version: source.version,
    language: profile.code,
    answersOfLength: (length) => byLength.get(length) ?? [],
    isAccepted: (word) => accepted.has(word),
    isAnswer: (word) => answerSet.has(word),
  };
}
