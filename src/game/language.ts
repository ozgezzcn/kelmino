import type { Result } from './types';

/**
 * Game languages. The language of a game (its alphabet, keyboard, dictionary and daily
 * schedule) is independent of the app's interface language: a Turkish interface can show
 * an English game, and the game decides how letters are normalized, never the device locale.
 */
export type GameLanguage = 'en' | 'tr';
export const GAME_LANGUAGES: readonly GameLanguage[] = ['en', 'tr'];

export const isGameLanguage = (v: unknown): v is GameLanguage => v === 'en' || v === 'tr';

export interface LanguageProfile {
  readonly code: GameLanguage;
  /** Upper-case letters in alphabetical order. */
  readonly alphabet: readonly string[];
  /** On-screen keyboard letter rows (Enter and Backspace are added by the UI). */
  readonly keyboardRows: readonly (readonly string[])[];
  /** BCP 47 tag for text-to-speech and Intl collation. */
  readonly locale: string;
  /** One typed character → its upper-case game letter, or null if it is not in this alphabet. */
  normalizeLetter(char: string): string | null;
  /** Whole word → upper-case game letters (NFC, trimmed); rejects any letter outside the alphabet. */
  normalizeWord(input: string): Result<string, 'INVALID_CHARACTER'>;
  /** A stored or evaluated word: upper-case letters of this alphabet only. */
  isWord(word: string): boolean;
  /** Upper-case game word → lower-case display / storage form (Turkish İ→i, I→ı). */
  toLower(word: string): string;
  /** Alphabetical order of this language (Turkish: Ç after C, I before İ …). */
  compare(a: string, b: string): number;
}

/** Explicit case tables: locale-aware APIs are never used, so a phone's locale cannot change a game. */
function caseTables(upper: string, lower: string): { up: Map<string, string>; low: Map<string, string> } {
  const U = [...upper];
  const L = [...lower];
  if (U.length !== L.length) throw new Error('case table mismatch');
  const up = new Map<string, string>();
  const low = new Map<string, string>();
  U.forEach((u, i) => {
    const l = L[i] as string;
    up.set(u, u);
    up.set(l, u);
    low.set(u, l);
  });
  return { up, low };
}

function makeProfile(config: {
  code: GameLanguage;
  upper: string;
  lower: string;
  keyboardRows: readonly string[];
  locale: string;
}): LanguageProfile {
  const { up, low } = caseTables(config.upper, config.lower);
  const alphabet = [...config.upper];
  const order = new Map(alphabet.map((l, i) => [l, i]));
  const normalizeLetter = (char: string): string | null => {
    const c = char.normalize('NFC');
    return [...c].length === 1 ? (up.get(c) ?? null) : null;
  };
  const normalizeWord = (input: string): Result<string, 'INVALID_CHARACTER'> => {
    // NFC first (a decomposed "İ" = I + U+0307 becomes one letter). A lower-case "i" followed
    // by a combining dot (what toLowerCase("İ") produces) is the same letter "i".
    const text = input.trim().normalize('NFC').replace(/i̇/g, 'i');
    let out = '';
    for (const ch of text) {
      const letter = up.get(ch);
      if (letter === undefined) return { ok: false, error: 'INVALID_CHARACTER' };
      out += letter;
    }
    return { ok: true, value: out };
  };
  const toLower = (word: string) => [...word].map((c) => low.get(c) ?? c).join('');
  return {
    code: config.code,
    alphabet,
    keyboardRows: config.keyboardRows.map((r) => [...r]),
    locale: config.locale,
    normalizeLetter,
    normalizeWord,
    isWord: (word) => word.length > 0 && [...word].every((c) => order.has(c)),
    toLower,
    compare: (a, b) => {
      const letters = (w: string) => {
        const r = normalizeWord(w);
        return [...(r.ok ? r.value : w)];
      };
      const A = letters(a);
      const B = letters(b);
      for (let i = 0; i < Math.min(A.length, B.length); i++) {
        const d = (order.get(A[i] as string) ?? 99) - (order.get(B[i] as string) ?? 99);
        if (d !== 0) return d;
      }
      return A.length - B.length;
    },
  };
}

export const ENGLISH: LanguageProfile = makeProfile({
  code: 'en',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lower: 'abcdefghijklmnopqrstuvwxyz',
  keyboardRows: ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'],
  locale: 'en-US',
});

/** 29 letters: no Q, W, X. Dotted İ/i and dotless I/ı are different letters. */
export const TURKISH: LanguageProfile = makeProfile({
  code: 'tr',
  upper: 'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ',
  lower: 'abcçdefgğhıijklmnoöprsştuüvyz',
  // Turkish Q layout without the letters Turkish does not use (Q, W, X).
  keyboardRows: ['ERTYUIOPĞÜ', 'ASDFGHJKLŞİ', 'ZCVBNMÖÇ'],
  locale: 'tr-TR',
});

const LANGUAGE_PROFILES: Readonly<Record<GameLanguage, LanguageProfile>> = { en: ENGLISH, tr: TURKISH };

export function languageProfile(language: GameLanguage | undefined): LanguageProfile {
  return LANGUAGE_PROFILES[language ?? 'en'];
}
