import { languageProfile, TURKISH, type GameLanguage } from '@/game/language';
import type { LearningStatus, SavedWord } from '@/persistence/wordsRepository';

export { LEARNING_STATUSES } from '@/persistence/wordsRepository';

export type StatusFilter = 'all' | LearningStatus;
export type SortOrder = 'recent' | 'alphabetical';

/**
 * Case-insensitive and independent of the device locale (no toLowerCase, so a Turkish phone
 * never turns "I" into "ı"). Turkish "İ"/"ı" are read as "i"; spaces, hyphens and apostrophes
 * are ignored; any other character can't match a saved word (they are a–z only).
 */
export function normalizeQuery(query: string, language: GameLanguage = 'en'): string {
  if (language === 'tr') return normalizeTurkishQuery(query);
  let out = '';
  for (const ch of query) {
    const code = ch.charCodeAt(0);
    if (code >= 65 && code <= 90) out += String.fromCharCode(code + 32);
    else if (code >= 97 && code <= 122) out += ch;
    else if (ch === 'İ' || ch === 'ı') out += 'i';
    else if (/[\s'’-]/.test(ch)) continue;
    else out += '#';
  }
  return out;
}

/** Turkish search: Turkish casing (I → ı, İ → i: two different letters); anything outside the alphabet can't match. */
function normalizeTurkishQuery(query: string): string {
  let out = '';
  for (const ch of query.normalize('NFC').replace(/i\u0307/g, 'i')) {
    if (/[\s'’-]/.test(ch)) continue;
    const letter = TURKISH.normalizeLetter(ch);
    out += letter === null ? '#' : TURKISH.toLower(letter);
  }
  return out;
}

/**
 * Letters only, lower case by the language's rules (Turkish: I → ı, İ → i), everything else
 * dropped: for matching a query inside free text such as "iki kez, iki defa".
 */
export function normalizeText(text: string, language: GameLanguage): string {
  if (language === 'tr') {
    let out = '';
    for (const ch of text.normalize('NFC').replace(/i\u0307/g, 'i')) {
      const letter = TURKISH.normalizeLetter(ch);
      if (letter !== null) out += TURKISH.toLower(letter);
    }
    return out;
  }
  return normalizeQuery(text, 'en').replace(/#/g, '');
}

export function filterWords(
  words: readonly SavedWord[],
  options: {
    query: string;
    status: StatusFilter;
    sort: SortOrder;
    language?: GameLanguage;
    /** The word's equivalents in the interface language, searched as well (never stored). */
    translationOf?: (word: string) => string;
    interfaceLanguage?: GameLanguage;
  },
): SavedWord[] {
  const language = options.language ?? 'en';
  const q = normalizeQuery(options.query, language);
  const tq = options.translationOf ? normalizeText(options.query, options.interfaceLanguage ?? language) : '';
  const matches = (w: SavedWord) =>
    q === '' || w.word.includes(q) || (tq !== '' && !!options.translationOf && normalizeText(options.translationOf(w.word), options.interfaceLanguage ?? language).includes(tq));
  const out = words.filter((w) => (options.status === 'all' || w.status === options.status) && matches(w));
  // English keeps plain code-point order (a–z); Turkish uses its alphabet (c < ç < d, ı < i …).
  if (options.sort === 'alphabetical') out.sort(language === 'en' ? (a, b) => (a.word < b.word ? -1 : a.word > b.word ? 1 : 0) : (a, b) => languageProfile(language).compare(a.word, b.word));
  else out.sort((a, b) => (a.savedAtUtc < b.savedAtUtc ? 1 : a.savedAtUtc > b.savedAtUtc ? -1 : a.id < b.id ? 1 : -1));
  return out;
}

export function countByStatus(words: readonly SavedWord[]): Record<StatusFilter, number> {
  const counts: Record<StatusFilter, number> = { all: words.length, saved: 0, learning: 0, mastered: 0 };
  for (const w of words) counts[w.status]++;
  return counts;
}


/** A game still being played: its answer must not appear anywhere as a hint. */
export interface ActiveTarget {
  readonly target: string;
  readonly language?: GameLanguage;
}

/**
 * The most recent saved words for a preview (Home), without any word that is the answer of
 * a game still in progress. The collection itself is untouched: the word stays in My words.
 */
export function spoilerSafeRecent(words: readonly SavedWord[], active: readonly ActiveTarget[], count: number): SavedWord[] {
  const hidden = new Set(active.map((a) => `${a.language ?? 'en'}:${languageProfile(a.language).toLower(a.target)}`));
  return words.filter((w) => !hidden.has(`${w.language}:${w.word}`)).slice(0, count);
}
