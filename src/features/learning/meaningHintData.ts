/**
 * The meaning hint of a game's answer from the app's offline learning data (see meaningHint.ts
 * for the rules). Results are cached per word, word language and interface language.
 */
import { WORD_DICTIONARY } from '@/data/wordData';
import { answerTag, type MeaningSource } from '@/game/help';
import type { GameLanguage } from '@/game/language';

import { meaningHintFromEntry, type CommonWord, type MeaningHint } from './meaningHint';
import { resolver as appResolver, type LearningResolver } from './resolver';

export interface ResolvedMeaningHint {
  readonly hint: MeaningHint;
  /** Edition of the data it comes from (saved with the help event). */
  readonly version: string;
}

export type MeaningLookup = (word: string, wordLanguage: GameLanguage, interfaceLanguage: GameLanguage) => ResolvedMeaningHint | null;

export function createMeaningHints(resolver: Pick<LearningResolver, 'resolve' | 'dataVersion'>, common?: CommonWord): MeaningLookup {
  const cache = new Map<string, ResolvedMeaningHint | null>();
  return function meaningHintFor(word, wordLanguage, interfaceLanguage) {
    const id = `${wordLanguage}:${interfaceLanguage}:${word}`;
    if (!cache.has(id)) {
      const { hint } = meaningHintFromEntry(resolver.resolve(word, wordLanguage, interfaceLanguage), word, wordLanguage, interfaceLanguage, common);
      cache.set(id, hint ? { hint, version: resolver.dataVersion(wordLanguage, hint.kind) } : null);
    }
    return cache.get(id) ?? null;
  };
}

/** English words of the app's answer list count as common (the English list is always loaded). */
const commonEnglish: CommonWord = (word) => WORD_DICTIONARY.isAnswer(word.toUpperCase());

export const meaningHintFor = createMeaningHints(appResolver, commonEnglish);

/**
 * The meaning hint a player already opened, to show again, whatever the interface language is
 * now. The saved event names the language the hint was in and the data edition: a hint in another
 * language than the word was an equivalent in that (then interface) language; one in the word's
 * language was its definition, the same under either interface language. In order:
 *   1. that hint, same edition: exactly what was shown (exact);
 *   2. that kind and language from the data now (after an app update changed the edition);
 *   3. the hint of the interface language now;
 *   4. null: nothing to show (the sheet says so; nothing more is spent).
 * An event of another answer never shows anything.
 */
export function openedMeaningHint(
  lookup: MeaningLookup,
  word: string,
  wordLanguage: GameLanguage,
  source: MeaningSource,
  interfaceLanguage: GameLanguage,
): { hint: MeaningHint; exact: boolean } | null {
  if (source.answer !== answerTag(word)) return null;
  const kind = source.language === wordLanguage ? 'definition' : 'translation';
  const same = lookup(word, wordLanguage, source.language);
  if (same && same.hint.kind === kind && same.hint.language === source.language) return { hint: same.hint, exact: same.version === source.version };
  const now = lookup(word, wordLanguage, interfaceLanguage);
  return now ? { hint: now.hint, exact: false } : null;
}
