import type { Result } from './types';

const CODE_A = 65;
const CODE_Z = 90;
const CODE_LOWER_A = 97;
const CODE_LOWER_Z = 122;
const CASE_OFFSET = CODE_LOWER_A - CODE_A;

/**
 * Upper-cases one ASCII letter with plain char-code arithmetic.
 * Locale-aware APIs are deliberately avoided: under a Turkish locale
 * `'i'.toLocaleUpperCase()` is `'İ'`, and `'ı'.toUpperCase()` is `'I'`.
 * Returns null for anything outside A–Z / a–z (including `İ`, `ı`, accents and digits).
 */
export function normalizeLetter(char: string): string | null {
  if (char.length !== 1) return null;
  const code = char.charCodeAt(0);
  if (code >= CODE_A && code <= CODE_Z) return char;
  if (code >= CODE_LOWER_A && code <= CODE_LOWER_Z) return String.fromCharCode(code - CASE_OFFSET);
  return null;
}

/** Trims surrounding whitespace and upper-cases; rejects any non A–Z character. */
export function normalizeWord(input: string): Result<string, 'INVALID_CHARACTER'> {
  const trimmed = input.trim();
  let out = '';
  for (const char of trimmed) {
    const letter = normalizeLetter(char);
    if (letter === null) return { ok: false, error: 'INVALID_CHARACTER' };
    out += letter;
  }
  return { ok: true, value: out };
}
