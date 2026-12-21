import type { GameLanguage } from '@/game/language';
import { useLanguage } from '@/i18n';

import { resolver, type LearningEntry } from './resolver';

/**
 * The learning entry of a word in the current interface language: re-resolves when the
 * interface language changes, so every card updates with it (EN word: Turkish equivalent in
 * a Turkish interface, none in an English one).
 */
export function useLearningEntry(word: string | null | undefined, wordLanguage: GameLanguage): LearningEntry | null {
  const interfaceLanguage = useLanguage();
  return word ? resolver.resolve(word, wordLanguage, interfaceLanguage) : null;
}
