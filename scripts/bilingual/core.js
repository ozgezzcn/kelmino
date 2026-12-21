/**
 * Pure functions of the bilingual learning-data build (scripts/bilingual/build.js).
 *
 * Sources (all Wiktionary, CC BY-SA 4.0; kept apart, never merged into one text):
 *  - Turkish Wiktionary (Vikisözlük), kaikki tr-extract: Turkish definitions and examples of
 *    Turkish words; Turkish explanations of English words; translation tables (tr → en).
 *  - English Wiktionary, kaikki "Turkish" extract: English meanings of Turkish words, with
 *    Turkish example sentences and their English translations.
 *  - English Wiktionary, kaikki "English" extract: translation tables of English words (en → tr).
 *
 * Nothing here invents text: every string written is a source string, cleaned (whitespace,
 * NFC) or rejected. A translation is never reversed into the other direction.
 */
'use strict';

const crypto = require('node:crypto');

const nfc = (s) => String(s).normalize('NFC');
const lowerTr = (s) => nfc(s).replace(/I/g, 'ı').replace(/İ/g, 'i').toLocaleLowerCase('tr');
const lowerEn = (s) => nfc(s).toLowerCase();
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

// ---------------------------------------------------------------- text hygiene

/** Wiki/HTML markup, template residue or links: such a string is dropped, never "repaired". */
const MARKUP = /\[\[|\]\]|\{\{|\}\}|<\/?[a-z][^>]*>|''|https?:\/\/|&[a-z]+;|\|/i;
/** Replacement character, C0/C1 controls (except space), lone surrogates, private use. */
const BROKEN = /[�\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F-]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/** NFC, single spaces, trimmed; null when empty, too long, broken or carrying markup. */
function cleanText(value, { max = 260 } = {}) {
  if (typeof value !== 'string') return null;
  const text = nfc(value).replace(/\s+/g, ' ').trim();
  if (text.length < 2 || text.length > max) return null;
  if (BROKEN.test(text) || MARKUP.test(text)) return null;
  if (!/\p{L}/u.test(text)) return null;
  return text;
}

const TR_LETTERS = /[çğıöşüÇĞİÖŞÜ]/;
const EN_STOP = new Set('the of a an to and in is with for or by from that which as on at be it its this used'.split(' '));
const TR_STOP = new Set('ve bir bu olan ile için gibi veya da de her en çok olarak ya ki daha ne o şey kimse durum biçimde türlü'.split(' '));

/** Lower-case word tokens of a text (Turkish rules when `tr`). */
function tokens(text, tr) {
  return ((tr ? lowerTr(text) : lowerEn(text)).match(/[\p{L}]+/gu) || []);
}

/**
 * Is a Turkish-field text really Turkish? Half or more of its words must be Turkish words
 * (lexicon: Turkish Wiktionary headwords and hunspell-tr forms) and English function words
 * must not outnumber Turkish ones. "flower" in the definition of "çiçek" fails; "Gülgillerin
 * örnek bitkisi (Rosa)" passes. Text inside parentheses (Latin names, notes) is not counted.
 */
function isTurkishText(text, lexicon) {
  const words = tokens(text.replace(/\([^)]*\)/g, ' '), true);
  if (!words.length) return false;
  const known = words.filter((w) => lexicon.has(w) || TR_STOP.has(w)).length;
  const en = words.filter((w) => EN_STOP.has(w)).length;
  const tr = words.filter((w) => TR_STOP.has(w)).length;
  if (en > tr && en > 0) return false;
  return known / words.length >= 0.5 && (known > 0 || TR_LETTERS.test(text));
}

/** English-field text: Latin script, no Turkish-only letters outside quotes/parentheses. */
function isEnglishText(text) {
  const outside = text.replace(/\([^)]*\)|“[^”]*”|"[^"]*"/g, ' ');
  if (TR_LETTERS.test(outside)) return false;
  const words = tokens(outside, false);
  if (!words.length) return false;
  return words.every((w) => /^[a-zà-ÿ]+$/.test(w));
}

// ---------------------------------------------------------------- sense filters

/** Sense tags that keep a sense out (Wiktionary tags, both editions). */
const EXCLUDED_TAGS = new Set([
  'form-of', 'alt-of', 'obsolete', 'archaic', 'dated', 'historical', 'dialectal', 'rare', 'misspelling',
  'nonstandard', 'pejorative', 'derogatory', 'offensive', 'vulgar', 'slur', 'ethnic', 'sexual', 'abbreviation',
  'initialism', 'acronym', 'clipping', 'euphemistic', 'slang', 'humorous', 'ironic', 'Internet',
]);
/** Turkish qualifiers in front of a gloss that mark the same kinds of sense. */
// Unicode-aware word edges: JavaScript's \b treats ş, ç, ı… as non-letters ("eskimiş", "piç").
const EXCLUDED_QUALIFIER_TR = /^\((?:[^)]*?(?<!\p{L}))?(argo|kaba|hakaret|aşağılama|küfür|müstehcen|eskimiş|eski|halk ağzı|halk ağzında|yöresel|şive|nadir|alay|cinsel|ırkçı|kadın için|erkek için)(?!\p{L})[^)]*\)/iu;
/** A topic label in front of a gloss: kept, but not chosen as the first (main) sense. */
const TOPIC_QUALIFIER_TR = /^\((?!mecaz)[^)]{2,40}\)\s*/;
/** Glosses that only point at another word ("plural of …", "X sözcüğünün … çekimi"). */
const POINTER_GLOSS = /^(synonym|alternative (form|spelling)|abbreviation|initialism|acronym|clipping|diminutive|feminine|masculine|contraction|obsolete (form|spelling)|misspelling|superseded spelling|nonstandard (form|spelling)|eye dialect|archaic (form|spelling)|form) of\b|\b(plural|singular|imperative|participle|gerund|nominative|accusative|dative|genitive|locative|ablative|possessive|conditional|infinitive|tense|person) of\b|sözcüğünün|sözcüğüne bakınız|(?<!\p{L})çekimi\.?$|^bakınız(?!\p{L})/iu;
/** Turkish insult / sexist words inside a definition: the sense is dropped. */
const SENSITIVE_TR = /(?<!\p{L})(orospu|fahişe|kahpe|pezevenk|ibne|piç|aptal kadın|ahmak kadın|kaltak)(?!\p{L})/iu;
const SENSITIVE_EN = /\b(whore|slut|bitch|faggot|nigger|retard(ed)?|tranny|harlot|prostitute)\b/i;

const POS = {
  noun: 'noun',
  verb: 'verb',
  adj: 'adjective',
  adv: 'adverb',
  num: 'numeral',
  pron: 'pronoun',
  postp: 'postposition',
  prep: 'preposition',
  conj: 'conjunction',
  intj: 'interjection',
};

/** "(mecaz) Bilgi …" → main text without the topic for the topic check; the text itself is kept. */
function senseQualities(gloss, tags, tr) {
  const excludedTag = tags.find((t) => EXCLUDED_TAGS.has(t));
  if (excludedTag) return { ok: false, reason: `tag-${excludedTag}` };
  if (POINTER_GLOSS.test(gloss)) return { ok: false, reason: 'pointer-gloss' };
  if (tr && EXCLUDED_QUALIFIER_TR.test(gloss)) return { ok: false, reason: 'qualifier' };
  if ((tr ? SENSITIVE_TR : SENSITIVE_EN).test(gloss)) return { ok: false, reason: 'sensitive' };
  const topical = (tr && TOPIC_QUALIFIER_TR.test(gloss)) || tags.some((t) => /^(technical|jargon|chemistry|medicine|law|nautical|botany|zoology|mathematics|physics|computing|anatomy|biology|military)$/.test(t));
  const figurative = /^\(mecaz\)/i.test(gloss) || tags.includes('figuratively');
  return { ok: true, topical, figurative };
}

/** A definition cut before its example keeps the colon or comma that led into it: drop that. */
function trimDangling(gloss) {
  return gloss.replace(/\s*[:;,]+$/u, '');
}

/** A gloss that is just the headword (or the headword with a full stop) explains nothing. */
function selfReferencing(gloss, word, tr) {
  const g = (tr ? lowerTr(gloss) : lowerEn(gloss)).replace(/[.!;:,]+$/, '').trim();
  return g === (tr ? lowerTr(word) : lowerEn(word));
}

/**
 * Orders senses: plain first, then figurative, then topical (a technical first sense moves
 * down, it is never deleted); stable within each group, so the source order decides otherwise.
 */
function orderSenses(senses) {
  const rank = (s) => (s.topical ? 2 : s.figurative ? 1 : 0);
  return senses.map((s, i) => [s, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([s]) => s);
}

/** Dedupe by case-folded text, keeping the first. */
function dedupe(items, key) {
  const seen = new Set();
  return items.filter((item) => {
    const k = key(item);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ---------------------------------------------------------------- examples

/** A source example: Turkish text checked as Turkish, English as English; markup-free. */
function readExample(example, { textTr, translationTr, lexicon }) {
  if (!example) return null;
  const text = cleanText(example.text, { max: 200 });
  if (!text) return null;
  // "- Y. Atılgan": only the quoted author survived extraction, the sentence itself did not.
  if (/^[-–—]\s/.test(text)) return null;
  if (textTr ? !isTurkishText(text, lexicon) : !isEnglishText(text)) return null;
  const rawTranslation = example.english ?? example.translation;
  let translation = rawTranslation === undefined ? null : cleanText(rawTranslation, { max: 220 });
  if (translation && (translationTr ? !isTurkishText(translation, lexicon) : !isEnglishText(translation))) translation = null;
  return { text, translation };
}

// ---------------------------------------------------------------- alignment

/** Words that appear in definitions of every kind of thing: shared, they prove nothing. */
const GENERIC = new Set('container used use something someone person people thing things object objects act action state quality kind type part form made make makes having being especially usually often small large very other such which into from with without person’s one ones any more most less also being way manner'.split(' '));

/**
 * Turkish inflectional endings (case, plural, possessive, "with"), longest first. Only these are
 * removed: cutting a fixed number of letters made unrelated words meet (kalemi → "kale").
 */
const TR_ENDINGS = ['larından', 'lerinden', 'ların', 'lerin', 'ları', 'leri', 'lar', 'ler', 'ından', 'inden', 'undan', 'ünden', 'nın', 'nin', 'nun', 'nün', 'dan', 'den', 'tan', 'ten', 'yla', 'yle', 'ın', 'in', 'un', 'ün', 'da', 'de', 'ta', 'te', 'ya', 'ye', 'yı', 'yi', 'yu', 'yü', 'sı', 'si', 'su', 'sü', 'ı', 'i', 'u', 'ü', 'a', 'e'];

/** Rough stem: English plural/-ing/-ed and Turkish inflectional endings are removed so "foods" meets "food", "sayının" meets "sayı". */
function stem(w, tr) {
  if (tr) {
    // At most two endings (sayıların → sayı), never below three letters.
    let base = w;
    for (let round = 0; round < 2; round++) {
      const end = TR_ENDINGS.find((e) => base.endsWith(e) && [...base].length - [...e].length >= 3);
      if (!end) break;
      base = base.slice(0, base.length - end.length);
    }
    return base;
  }
  const base = w.replace(/(ies)$/, 'y').replace(/(ing|ed|es|s)$/, '');
  return base.length >= 3 ? base : w;
}

function contentStems(text, tr) {
  return new Set(tokens(text, tr).filter((w) => w.length > 2 && !EN_STOP.has(w) && !TR_STOP.has(w) && !GENERIC.has(w)).map((w) => stem(w, tr)));
}

/** Shared content stems of two same-language texts (a sense label against a definition). */
function overlap(a, b, tr) {
  const x = contentStems(a, tr);
  // Turkish derives by suffixing (Hristiyanlarca ↔ Hristiyanların): a shared beginning of at
  // least five letters counts as the same stem; shorter ones never do (kale ≠ kalem, göz ≠ gözlük).
  const same = (p, q) => p === q || (tr && Math.min([...p].length, [...q].length) >= 5 && (p.startsWith(q) || q.startsWith(p)));
  let n = 0;
  for (const s of contentStems(b, tr)) if ([...x].some((t) => same(s, t))) n++;
  return n;
}

/**
 * Does a translation-table sense label describe this definition? At least two shared content
 * words, or one in a short label of up to three content words ("fruit of the apple tree" ↔ "fruit
 * with red or yellow or green skin…"). Generic words (container, used, person…) never count.
 * Measured: requiring two words lost 885 English alignments, mostly right ones, so the
 * rare wrong single-word match (guild ↔ esnaf) is handled by the reviewed list instead.
 */
function labelMatches(label, definition, tr) {
  const n = overlap(label, definition, tr);
  const size = contentStems(label, tr).size;
  return n >= 2 || (n === 1 && size > 0 && size <= 3);
}

/** A Turkish equivalent of a verb must be a verb (its last word ends in -mak/-mek): "tree" (to chase up a tree) is not "ağaç". */
function isTurkishVerb(text) {
  const last = tokens(text, true).pop() || '';
  return /m[ae]k$/.test(last);
}

/** The head of an English gloss: "sun (light and warmth …)" → ["sun"]; "face, surface" → both. */
function glossHeads(gloss) {
  return gloss
    .replace(/\([^)]*\)/g, ' ')
    .split(/[;,]/)
    .map((p) => lowerEn(p).replace(/^(to|a|an|the)\s+/, '').trim())
    .filter((p) => p && p.split(' ').length <= 3);
}

/**
 * A translation word or phrase: clean, short (≤ 3 words), in the right language; Turkish
 * words must be in the Turkish lexicon. Returns the cleaned text or null.
 */
function readEquivalent(word, { tr, lexicon }) {
  const text = cleanText(word, { max: 40 });
  if (!text || text.split(' ').length > 3) return null;
  // Digits, notes ([-ar]), placeholders ("...-den başka", "ya ... ya") are not an equivalent.
  if (/[0-9()[\]]|\.\.|…/.test(text)) return null;
  if (tr) return tokens(text, true).every((w) => lexicon.has(w)) && !/^[A-ZÇĞİÖŞÜ]/.test(text) ? text : null;
  return isEnglishText(text) && !/^[A-Z]/.test(text) ? text : null;
}

// ---------------------------------------------------------------- packing

/** Rounds-trip safe compact record; `0` stands for "none" (keeps the JSON small). */
const z = (v) => (v === null || v === undefined || v === '' ? 0 : v);

/** Coverage counter: numerator/denominator by name. */
function coverage(words, has) {
  const total = words.length;
  const counts = {};
  for (const [name, fn] of Object.entries(has)) counts[name] = words.filter(fn).length;
  return { total, ...counts };
}

module.exports = {
  trimDangling,
  nfc,
  lowerTr,
  lowerEn,
  sha256,
  cleanText,
  tokens,
  isTurkishText,
  isEnglishText,
  senseQualities,
  selfReferencing,
  orderSenses,
  dedupe,
  readExample,
  overlap,
  labelMatches,
  isTurkishVerb,
  glossHeads,
  readEquivalent,
  contentStems,
  POS,
  EXCLUDED_TAGS,
  z,
  coverage,
};
