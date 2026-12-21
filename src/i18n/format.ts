/**
 * Language-specific number, plural and date helpers. Written by hand (no Intl): the output
 * is identical on Hermes, web and Node, and tests can pin it exactly.
 */
export type SupportedLanguage = 'en' | 'tr';
export type AppLanguage = 'system' | SupportedLanguage;


const isSupportedLanguage = (v: unknown): v is SupportedLanguage => v === 'en' || v === 'tr';
export const isAppLanguage = (v: unknown): v is AppLanguage => v === 'system' || isSupportedLanguage(v);

/** English: "1 try" / "2 tries". Turkish nouns stay singular after a number ("2 tahmin"). */
export const plural = (lang: SupportedLanguage, n: number, one: string, other: string): string =>
  lang === 'en' && n !== 1 ? other : one;

const group = (digits: string, sep: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, sep);

/** 1234.5 → "1,234.5" (en) / "1.234,5" (tr). Non-finite values never reach the screen: they become "0". */
export function formatNumber(lang: SupportedLanguage, value: number, fractionDigits = 0): string {
  const safe = Number.isFinite(value) ? value : 0;
  const [int = '0', frac] = Math.abs(safe).toFixed(fractionDigits).split('.');
  const sign = safe < 0 && Number(safe.toFixed(fractionDigits)) !== 0 ? '-' : '';
  const thousands = lang === 'tr' ? '.' : ',';
  const decimal = lang === 'tr' ? ',' : '.';
  return sign + group(int, thousands) + (frac ? decimal + frac : '');
}

/** 62 → "62%" (en) / "%62" (tr). */
export function formatPercent(lang: SupportedLanguage, value: number): string {
  const n = formatNumber(lang, Math.round(Number.isFinite(value) ? value : 0));
  return lang === 'tr' ? `%${n}` : `${n}%`;
}

/** Upper case by the language's own rules (Turkish i → İ, ı → I), independent of the device locale. */
export function upperCase(lang: SupportedLanguage, text: string): string {
  return (lang === 'tr' ? text.replace(/i/g, 'İ').replace(/ı/g, 'I') : text).toUpperCase();
}

/** Each language's name in that language: never a flag. */
export const NATIVE_LANGUAGE_NAME: Readonly<Record<SupportedLanguage, string>> = { en: 'English', tr: 'Türkçe' };

/** Device locale tags → the app language: Turkish devices get Turkish, everyone else English. */
export function resolveSystemLanguage(tags: readonly (string | null | undefined)[]): SupportedLanguage {
  const first = tags.find((t): t is string => typeof t === 'string' && t.length > 0);
  return first && /^tr(?:[-_]|$)/i.test(first) ? 'tr' : 'en';
}

export function resolveAppLanguage(preference: AppLanguage, system: SupportedLanguage): SupportedLanguage {
  return preference === 'system' ? system : preference;
}
