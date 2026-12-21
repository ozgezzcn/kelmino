/**
 * Offline learning data: definitions and examples from Open English WordNet 2026, built by
 * scripts/learning/build.js for the game's answer words only. Loaded on first use, not at
 * start-up (the JSON is about 2 MB).
 */

import { languageProfile, type GameLanguage } from '@/game/language';

export type PartOfSpeech = 'noun' | 'verb' | 'adjective' | 'adverb' | 'numeral' | 'pronoun' | 'postposition' | 'preposition' | 'conjunction' | 'interjection';

export interface Sense {
  readonly partOfSpeech: PartOfSpeech;
  readonly definition: string;
  readonly example: string | null;
  /** Open English WordNet synset id, e.g. "oewn-03131358-n". */
  readonly reference: string;
}

export interface WordInfo {
  /** Lower-case a–z. */
  readonly word: string;
  /** Main sense first; at most two more. Empty when the source has no usable definition. */
  readonly senses: readonly Sense[];
}

export type RawSense = readonly [string, string, string | 0, string];
export interface RawLearningData {
  readonly version: string;
  readonly source: string;
  readonly words: Readonly<Record<string, readonly RawSense[]>>;
}

const POS: Record<string, PartOfSpeech> = { n: 'noun', v: 'verb', a: 'adjective', r: 'adverb' };

/** Lower-case ASCII without locale rules (Turkish "I" must not become "ı"). Non-letters → null. */
export function normalizeLookup(word: string): string | null {
  let out = '';
  for (const ch of word.trim()) {
    const code = ch.charCodeAt(0);
    if (code >= 65 && code <= 90) out += String.fromCharCode(code + 32);
    else if (code >= 97 && code <= 122) out += ch;
    else return null;
  }
  return out || null;
}

/** Sentence case for display only: WordNet glosses start in lower case. Wording is unchanged. */
export function displayDefinition(text: string): string {
  return text ? text[0]!.toUpperCase() + text.slice(1) : text;
}

export function createLearningLookup(load: () => RawLearningData) {
  let data: RawLearningData | null = null;
  const get = () => (data ??= load());
  return {
    version: () => get().version,
    source: () => get().source,
    /**
     * Always returns the word; `senses` is empty when there is no definition (never invented).
     * The definitions are English (Open English WordNet): a word of another game language never
     * gets them, even when it is spelled the same (Turkish "can" is not English "can").
     */
    lookup(word: string, language: GameLanguage = 'en'): WordInfo | null {
      if (language !== 'en') {
        const r = languageProfile(language).normalizeWord(word);
        return r.ok && r.value ? { word: languageProfile(language).toLower(r.value), senses: [] } : null;
      }
      const key = normalizeLookup(word);
      if (!key) return null;
      const raw = get().words[key] ?? [];
      const senses: Sense[] = [];
      for (const [pos, definition, example, ref] of raw) {
        const partOfSpeech = POS[pos];
        if (!partOfSpeech || typeof definition !== 'string' || !definition) continue;
        senses.push({ partOfSpeech, definition, example: typeof example === 'string' && example ? example : null, reference: `oewn-${ref}` });
      }
      return { word: key, senses };
    },
    hasDefinition(word: string, language: GameLanguage = 'en'): boolean {
      if (language !== 'en') return false;
      const key = normalizeLookup(word);
      return !!key && (get().words[key]?.length ?? 0) > 0;
    },
  };
}

export type LearningLookup = ReturnType<typeof createLearningLookup>;

export const learning = createLearningLookup(() => require('@/data/generated/learning.json') as RawLearningData);
