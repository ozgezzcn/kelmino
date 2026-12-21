import type { GameLanguage } from '@/game/language';

/**
 * The word-details route for a word of a given game language. Every link to /word/[word]
 * goes through here: without `language` the screen would read a Turkish word as English
 * (wrong meaning, and Save would add it to the English collection).
 */
export function wordHref(word: string, language: GameLanguage) {
  return { pathname: '/word/[word]', params: { word, language } } as const;
}
