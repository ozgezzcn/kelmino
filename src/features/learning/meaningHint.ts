/**
 * Meaning hints: what the "Meaning hint" shows during a game, chosen from the app's own
 * offline learning data (the same resolver the result card uses). Free and fully offline.
 *
 *   word ≠ interface language  a reliable equivalent in the interface language: only a group the
 *                              data marks as sense-aligned with the main definition. Word-level
 *                              ("possible") translations are never used as a hint: they may belong
 *                              to another sense and would mislead. Without one: the definition in
 *                              the word's own language, labelled with that language.
 *   word = interface language  the definition in that language.
 *
 * Every text is checked before it is shown: the answer (any case, Turkish I/İ ı/i, NFC/NFD, inside
 * a longer word, common inflections) is masked; a text that is left too short, too masked, only a
 * pointer to another entry, unsafe or offensive is refused; an equivalent that is spelled (or
 * sounds) like the answer is refused. Examples are never used (they would name the answer).
 * When nothing safe is left there is no hint: no card, and no help is spent.
 */

import type { GameLanguage } from '@/game/language';

import type { PartOfSpeech } from './learningData';
import type { LearningEntry, SourceId } from './resolver';

export type MeaningHintKind = 'translation' | 'definition';

export interface MeaningHint {
  readonly kind: MeaningHintKind;
  /** The text shown, answer masked. */
  readonly text: string;
  /** Language of `text` (a translation is in the interface language, a definition in the word's). */
  readonly language: GameLanguage;
  readonly partOfSpeech: PartOfSpeech | null;
  /** Words hidden because they gave the answer away. */
  readonly masked: number;
  readonly source: SourceId;
}

export type RejectReason = 'leak' | 'similar' | 'pointer' | 'unsafe' | 'too-short' | 'over-masked' | 'empty' | 'unaligned';

export interface MeaningCandidate {
  readonly kind: MeaningHintKind;
  readonly text: string;
  readonly reason: RejectReason;
}

export interface MeaningResult {
  readonly hint: MeaningHint | null;
  /** Material that was there but refused, with the reason (for the content audit). */
  readonly rejected: readonly MeaningCandidate[];
}

/** Shown where a word that would give the answer away was. */
export const MASK = '＿＿＿';
const MAX_LENGTH = 160;
/** An equivalent item longer than this (in words) is a gloss, not an equivalent. */
const SHORT_ITEM_WORDS = 3;

/** Lower case by the language's rules (Turkish I → ı, İ → i), NFC. */
export function lowerFor(text: string, language: GameLanguage): string {
  const nfc = text.normalize('NFC');
  return language === 'tr' ? nfc.replace(/I/g, 'ı').replace(/İ/g, 'i').toLocaleLowerCase('tr') : nfc.toLowerCase();
}

/** Comparison key: lower case, no accents, dotless ı as i (so "Iİıi", "çc", "ğg" … all compare equal). */
export function fold(text: string, language: GameLanguage): string {
  return lowerFor(text, language)
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/ı/g, 'i');
}

/**
 * Rough sound key for spotting equivalents spelled like the answer across languages
 * (taxi/taksi, radio/radyo, bank/banka): folded, then a few spelling differences levelled.
 */
export function soundKey(text: string): string {
  return text
    .replace(/ks/g, 'x')
    .replace(/[kq]/g, 'c')
    .replace(/w/g, 'v')
    .replace(/y/g, 'i')
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/(.)\1+/g, '$1')
    .replace(/[aeiou]+$/, '');
}

function distance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j]!;
      prev[j] = Math.min(up + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return prev[b.length]!;
}

const VOWELS = new Set([...'aeıioöuü']);

/** Stems of the answer's inflected forms (folded): a word starting with one of them is masked. */
export function answerStems(answer: string, language: GameLanguage): string[] {
  const a = lowerFor(answer, language);
  const stems = new Set<string>([a]);
  if (language === 'tr') {
    // Consonant softening before a vowel suffix: kitap → kitabı, ağaç → ağacı, kanat → kanadı, renk → rengi, çocuk → çocuğu.
    const last = a.slice(-1);
    const soft: Record<string, string> = { p: 'b', ç: 'c', t: 'd', k: 'ğ' };
    if (soft[last]) stems.add(a.slice(0, -1) + (a.endsWith('nk') ? 'g' : soft[last]));
    // A dropped vowel: burun → burnu, oğul → oğlu, ağız → ağzı.
    if (a.length >= 4 && VOWELS.has(a.at(-2)!) && !VOWELS.has(last) && !VOWELS.has(a.at(-3)!)) stems.add(a.slice(0, -2) + last);
  } else {
    if (a.endsWith('e') && a.length >= 4) stems.add(a.slice(0, -1)); // make → making
    if (a.endsWith('y') && a.length >= 4) stems.add(`${a.slice(0, -1)}i`); // carry → carried
    if (a.length >= 3 && !VOWELS.has(a.at(-1)!)) stems.add(a + a.at(-1)); // stop → stopped
  }
  return [...stems].map((s) => fold(s, language)).filter((s) => s.length >= 3 || s === fold(a, language));
}

/** Derivational suffixes (folded) whose root alone gives a derived answer away (amaçsız → amacı, golcü → gol). */
const SUFFIXES: Record<GameLanguage, readonly string[]> = {
  tr: ['cilik', 'culuk', 'lik', 'luk', 'siz', 'suz', 'yis', 'yus', 'imsi', 'umsu', 'msi', 'msu', 'las', 'les', 'lan', 'len', 'lar', 'ler', 'sal', 'sel', 'das', 'tas', 'li', 'lu', 'ci', 'cu', 'ca', 'ce', 'la', 'le', 'ma', 'me'],
  en: ['lessness', 'fulness', 'less', 'ness', 'fully', 'ful', 'ment', 'able', 'ible', 'ers', 'er', 'ing', 'ed', 'ly', 'ity', 'ous', 'ish', 'ism', 'ist', 'al', 'ive'],
};

/**
 * Roots of a derived answer (folded): the answer without one derivational suffix, with Turkish
 * consonant softening (sebep → sebebi). Roots of 3 letters only match close forms (gol, golü, beli),
 * so a short root never masks every word that happens to start like it.
 */
export function answerRoots(answer: string, language: GameLanguage): string[] {
  const a = fold(answer, language);
  const min = language === 'tr' ? 3 : 4;
  const roots = new Set<string>();
  for (const suffix of SUFFIXES[language]) {
    if (!a.endsWith(suffix)) continue;
    const root = a.slice(0, -suffix.length);
    if (root.length < min || ![...root].some((c) => VOWELS.has(c))) continue;
    roots.add(root);
    if (language === 'tr') {
      const soft: Record<string, string> = { p: 'b', t: 'd', k: 'g' };
      const last = root.slice(-1);
      if (soft[last]) roots.add(root.slice(0, -1) + soft[last]);
    }
  }
  roots.delete(a);
  return [...roots];
}

interface AnswerForms {
  readonly stems: readonly string[];
  readonly roots: readonly string[];
}
const formsOf = (answer: string, language: GameLanguage): AnswerForms => ({ stems: answerStems(answer, language), roots: answerRoots(answer, language) });

/** A word of the text that gives the answer away: the answer, a form of it, its root, or a word containing it. */
function givesAway(token: string, answer: string, forms: AnswerForms): boolean {
  if (token === answer) return true;
  if (forms.stems.some((s) => token.startsWith(s))) return true;
  if (forms.roots.some((r) => token.startsWith(r) && (r.length >= 4 || token.length <= r.length + 3))) return true;
  if (answer.length >= 4 && token.includes(answer)) return true;
  // A word that is most of the answer: the root of a derived word (yoğurt → yoğurtlu) or a part of
  // a compound (board → boardroom).
  if (token.length >= 4 && token.length * 2 >= answer.length && answer.includes(token)) return true;
  let common = 0;
  while (common < token.length && common < answer.length && token[common] === answer[common]) common++;
  return common >= 4 && common * 5 >= answer.length * 3;
}

const TOKEN = /[\p{L}\p{M}]+/gu;

/**
 * Independent check used on every text before it is shown (and by the content audit): true when
 * the folded text still contains the answer as a word, a form of it or (4+ letters) inside a word.
 */
export function leaksAnswer(text: string, answer: string, language: GameLanguage): boolean {
  const a = fold(answer, language);
  const forms = formsOf(answer, language);
  const tokens = fold(text, language).match(TOKEN) ?? [];
  return tokens.some((t) => givesAway(t, a, forms));
}

const POINTER = [
  /^(an? )?(alternative|obsolete|archaic|dated|nonstandard|misspelling|plural|singular|past|present|comparative|superlative)( \w+)* (form|spelling|tense|participle|of)\b/i,
  /^(see|cf\.?|abbreviation|initialism|acronym|clipping|contraction)\b/i,
  /(sözcüğünün|kelimesinin|sözünün)\s.*(çekimi|hâli|hali|biçimi|yazımı|kısaltması)/i,
  /^(bkz\.?|bakınız|→)/i,
  /(kelimelerinin|sözcüklerinin)\s+(kaynaşması|birleşmesi)/i, // a word-formation note, not a meaning
];

const UNSAFE_MARKERS = [
  /\b(offensive|derogatory|disparaging|ethnic slur|slur|vulgar|obscene|insult(ing)?)\b/i,
  /(aşağılayıcı|hakaret|argo|kaba söz|küfür|müstehcen)/i,
];

/** Words never shown in a hint (folded). The sources are filtered already; this is a last guard. */
const OFFENSIVE = new Set([
  'nigger', 'nigga', 'faggot', 'fag', 'retard', 'whore', 'slut', 'cunt', 'bitch', 'dyke', 'tranny', 'spic', 'kike', 'chink', 'wetback', 'fuck', 'shit',
  'orospu', 'pic', 'ibne', 'gavat', 'yavsak', 'amcik', 'sik', 'got', 'kahpe', 'pezevenk', 'serefsiz', 'kaltak', 'amina',
]);

/** Filler words: after masking, a hint needs real words beyond these ("＿＿＿ ile ilgili" says nothing). */
const FILLER = new Set([
  'a', 'an', 'the', 'of', 'or', 'and', 'to', 'in', 'on', 'for', 'with', 'by', 'as', 'at', 'from', 'that', 'which', 'is', 'be', 'being', 'been',
  'state', 'act', 'process', 'quality', 'relating', 'related', 'something', 'someone', 'one', 'who', 'having', 'make', 'made',
  'ile', 'ilgili', 'olan', 'olma', 'olmak', 'durumu', 'durum', 'veya', 've', 'bir', 'işi', 'iş', 'ait', 'gibi', 'için', 'ilişkin', 'şey', 'kimse', 'biçimde', 'dayanan', 'yapılan', 'yapmak',
]);

export type TextVerdict = { ok: true; text: string; masked: number } | { ok: false; reason: RejectReason };

/** Masks the answer in a text and decides whether what is left is a usable, safe hint. */
export function checkHintText(raw: string, answer: string, language: GameLanguage): TextVerdict {
  const text = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!/[\p{L}]/u.test(text)) return { ok: false, reason: 'empty' };
  if (POINTER.some((r) => r.test(text))) return { ok: false, reason: 'pointer' };
  if (UNSAFE_MARKERS.some((r) => r.test(text))) return { ok: false, reason: 'unsafe' };
  const a = fold(answer, language);
  const forms = formsOf(answer, language);
  let masked = 0;
  let words = 0;
  let offensive = false;
  const out = text.replace(TOKEN, (token) => {
    const t = fold(token, language);
    if (OFFENSIVE.has(t)) offensive = true;
    words++;
    if (givesAway(t, a, forms)) {
      masked++;
      return MASK;
    }
    return token;
  });
  if (offensive) return { ok: false, reason: 'unsafe' };
  const left = (out.match(TOKEN) ?? []).filter((t) => t.length >= 2);
  const letters = left.join('').length;
  // A one-word synonym is a fine hint ("feline", "yüz"); a lone short word or "＿＿＿ işi" is not.
  if (left.length === 0 || (left.length === 1 && masked > 0)) return { ok: false, reason: masked > 0 ? 'over-masked' : 'too-short' };
  if (letters < 4) return { ok: false, reason: 'too-short' };
  if (masked > 0 && masked / words > 0.34) return { ok: false, reason: 'over-masked' };
  if (masked > 0 && left.filter((t) => !FILLER.has(fold(t, language))).length < 2) return { ok: false, reason: 'over-masked' };
  const short = out.length > MAX_LENGTH ? `${out.slice(0, MAX_LENGTH - 1).replace(/\s+\S*$/, '')}…` : out;
  // The independent check: nothing that gives the answer away may survive.
  if (leaksAnswer(short, answer, language)) return { ok: false, reason: 'leak' };
  return { ok: true, text: short, masked };
}

/** An equivalent spelled or sounding like the answer (taxi → taksi) would give it away. */
export function similarToAnswer(item: string, answer: string, itemLanguage: GameLanguage, answerLanguage: GameLanguage): boolean {
  const a = fold(answer, answerLanguage);
  const words = fold(item, itemLanguage).match(TOKEN) ?? [];
  return words.some((w) => {
    if (w === a || (a.length >= 4 && (w.includes(a) || (a.includes(w) && w.length >= 4)))) return true;
    const ka = soundKey(a);
    const kw = soundKey(w);
    const longest = Math.max(ka.length, kw.length);
    // Very short keys (tea → t, çay → c) only count when equal.
    const limit = longest <= 3 ? 0 : longest <= 5 ? 1 : 2;
    return distance(ka, kw) <= limit;
  });
}

/**
 * English words a gloss piece starts with ("any large", "a small", "such as grapes", "having …").
 * Idioms are equivalents: "of course", "in a hurry", "the other day" are not listed here.
 */
const GLOSS_START = new Set(['a', 'an', 'any', 'especially', 'such', 'having', 'relating']);

function isGlossPiece(item: string, language: GameLanguage): boolean {
  const words = item.split(' ');
  return words.length > SHORT_ITEM_WORDS || (language === 'en' && GLOSS_START.has(fold(words[0] ?? '', language)));
}

/** The equivalent items of one group that are safe to show ("yüz, sima" → ["yüz", "sima"]). */
/** Tells whether an English word is common (the app's answer list); used to keep a gloss for rare equivalents. */
export type CommonWord = (word: string) => boolean;

function safeEquivalents(
  text: string,
  answer: string,
  itemLanguage: GameLanguage,
  answerLanguage: GameLanguage,
  common?: CommonWord,
): { items: string[]; reason: RejectReason | null } {
  const items = text
    .replace(/\([^)]*\)/g, ' ')
    .split(/[,;/]/)
    .map((s) => s.replace(/\s+/g, ' ').trim().replace(/[.:;]+$/, ''))
    .filter((s) => /\p{L}/u.test(s));
  let reason: RejectReason | null = null;
  const kept: string[] = [];
  for (const item of items) {
    if (similarToAnswer(item, answer, itemLanguage, answerLanguage)) reason = 'similar';
    else if (leaksAnswer(item, answer, answerLanguage)) reason = 'leak';
    else if ([...item.matchAll(TOKEN)].some((m) => OFFENSIVE.has(fold(m[0], itemLanguage)))) reason = 'unsafe';
    else if (!kept.includes(item)) kept.push(item);
  }
  // Equivalents are words: "island, isle, a contiguous area of land …" shows "island, isle". Only the
  // equivalents before the first piece of a gloss count (after it, short pieces are the gloss cut at
  // its commas); a group that starts with a gloss is kept as it is written.
  // A sentence-style group ("Loud, hoarse and disturbing noise, …") is a gloss as a whole.
  const sentence = /^\p{Lu}/u.test(text.trim());
  const glossAt = sentence ? -1 : kept.findIndex((item) => isGlossPiece(item, itemLanguage));
  const before = glossAt > 0 ? kept.slice(0, glossAt) : kept;
  // Rare English equivalents alone ("sawm", "bastra") teach less than the gloss after them: kept then.
  const known = (item: string) => !common || itemLanguage !== 'en' || (item.match(TOKEN) ?? []).every((w) => w.length < 3 || common(w));
  const words = glossAt > 0 && !before.some(known) ? kept : before;
  return { items: words.slice(0, 3), reason: kept.length > 0 ? null : (reason ?? 'empty') };
}

/**
 * The meaning hint for `answer` (a word of `wordLanguage`) in `interfaceLanguage`, from its
 * learning entry; null hint when nothing safe and reliable exists.
 */
export function meaningHintFromEntry(
  entry: LearningEntry | null,
  answer: string,
  wordLanguage: GameLanguage,
  interfaceLanguage: GameLanguage,
  common?: CommonWord,
): MeaningResult {
  const rejected: MeaningCandidate[] = [];
  if (!entry) return { hint: null, rejected };
  if (wordLanguage !== interfaceLanguage) {
    for (const t of entry.translations) {
      if (!t.aligned) {
        rejected.push({ kind: 'translation', text: t.text, reason: 'unaligned' });
        continue;
      }
      const safe = safeEquivalents(t.text, answer, interfaceLanguage, wordLanguage, common);
      if (safe.items.length === 0) {
        rejected.push({ kind: 'translation', text: t.text, reason: safe.reason ?? 'empty' });
        continue;
      }
      const text = safe.items.join(', ');
      return {
        hint: { kind: 'translation', text, language: interfaceLanguage, partOfSpeech: t.partOfSpeech, masked: 0, source: t.source },
        rejected,
      };
    }
  }
  const def = entry.primaryDefinition;
  if (def) {
    const verdict = checkHintText(def.definition, answer, wordLanguage);
    if (verdict.ok) {
      const text = verdict.text.charAt(0).toLocaleUpperCase(wordLanguage === 'tr' ? 'tr' : 'en') + verdict.text.slice(1);
      return {
        hint: { kind: 'definition', text, language: wordLanguage, partOfSpeech: def.partOfSpeech, masked: verdict.masked, source: def.source },
        rejected,
      };
    }
    rejected.push({ kind: 'definition', text: def.definition, reason: verdict.reason });
  }
  return { hint: null, rejected };
}
