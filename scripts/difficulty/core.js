'use strict';
/**
 * Practice difficulty tiers (pure functions, no I/O).
 *
 * Every practice answer gets one tier; the pools are nested (Easy ⊆ Normal ⊆ Hard):
 *   1  Easy   — Zipf ≥ 4.0, a definition that does not name the word itself, (up to five
 *               letters) at most four one-letter-different answers of the same length, and
 *               not on the reviewed notEasy list
 *   2  Normal — Zipf ≥ 3.0 (Turkish: ≥ 3.4) and a definition
 *   3  Hard   — every other answer (Hard plays the full list)
 * Guesses are never limited by tier, and the daily schedule does not use tiers at all.
 */

const RULES = Object.freeze({
  easyMinZipf: 4,
  normalMinZipf: 3,
  /**
   * Turkish Normal (difficulty-2): with 3.0 the Turkish Normal pool was almost the whole
   * list (8159 of 8200), so Normal and Hard played alike. English keeps 3.0.
   */
  normalMinZipfByLanguage: Object.freeze({ tr: 3.4 }),
  /** "Trap families" (CAT, BAT, HAT…): short words with many one-letter-different answers. */
  easyMaxNeighbours: 4,
  easyNeighbourRuleUpTo: 5,
  /**
   * Reviewed by hand (a sample of each Easy pool): common words whose first definition, the one
   * the meaning hint and the word card show, is a rare sense (GALAXY "a splendid assemblage",
   * PLATE "(baseball) base…", FAVORİ "sideburns"). They are never Easy; Normal and Hard keep
   * them, and guesses are never limited. ACE and SLANT were already not Easy (look-alike rule).
   */
  notEasy: Object.freeze({
    en: Object.freeze(['ace', 'breed', 'galaxy', 'generic', 'plate', 'slant', 'still']),
    tr: Object.freeze(['favori', 'halife']),
  }),
});

const TIER = Object.freeze({ easy: '1', normal: '2', hard: '3' });

/** Word i of a packed list of fixed-width words. */
function splitPacked(packed, width) {
  const words = [];
  for (let i = 0; i < packed.length; i += width) words.push(packed.slice(i, i + width));
  return words;
}

/** For every word: how many other words of the list differ from it in exactly one position. */
function neighbourCounts(words) {
  const width = words[0]?.length ?? 0;
  const keys = new Map();
  const keyOf = (w, i) => `${i}:${w.slice(0, i)}_${w.slice(i + 1)}`;
  for (const w of words) for (let i = 0; i < width; i++) keys.set(keyOf(w, i), (keys.get(keyOf(w, i)) ?? 0) + 1);
  return words.map((w) => {
    let n = 0;
    for (let i = 0; i < width; i++) n += keys.get(keyOf(w, i)) - 1;
    return n;
  });
}

/** Lower-case words of a text, by the language's casing rules (Turkish I/İ). */
function textWords(text, language) {
  const lower = language === 'tr' ? text.toLocaleLowerCase('tr') : text.toLowerCase();
  return lower.split(/[^\p{L}]+/u).filter(Boolean);
}

/** The definition contains the answer itself as a word (it would give the answer away). */
function definitionNamesWord(definition, lowerWord, language) {
  return textWords(definition, language).includes(lowerWord);
}

/**
 * Tier of one answer. `zipf` is 0 when the frequency list does not have the word;
 * `definition` is null when the app has no definition for it.
 */
/** Normal's frequency floor for a language. */
const normalMinZipf = (language) => RULES.normalMinZipfByLanguage[language] ?? RULES.normalMinZipf;

function tierOf({ zipf, definition, lowerWord, language, neighbours }) {
  if (definition === null || zipf < normalMinZipf(language)) return TIER.hard;
  const easy =
    zipf >= RULES.easyMinZipf &&
    !(RULES.notEasy[language] ?? []).includes(lowerWord) &&
    !definitionNamesWord(definition, lowerWord, language) &&
    (lowerWord.length > RULES.easyNeighbourRuleUpTo || neighbours <= RULES.easyMaxNeighbours);
  return easy ? TIER.easy : TIER.normal;
}

/**
 * Tiers of one language: per length, one digit per answer in the packed (sorted) order of
 * the shipped word list, so the app looks a word's tier up by its index.
 * `lookup(lowerWord)` → { zipf, definition }.
 */
function buildTiers(packedAnswers, language, lookup) {
  const lower = (w) => (language === 'tr' ? w.toLocaleLowerCase('tr') : w.toLowerCase());
  const tiers = {};
  const counts = { easy: {}, normal: {}, hard: {} };
  for (const [key, packed] of Object.entries(packedAnswers)) {
    const width = Number(key);
    const words = splitPacked(packed, width);
    const neighbours = neighbourCounts(words);
    let digits = '';
    words.forEach((w, i) => {
      const lw = lower(w);
      const { zipf, definition } = lookup(lw);
      digits += tierOf({ zipf, definition, lowerWord: lw, language, neighbours: neighbours[i] });
    });
    tiers[key] = digits;
    counts.easy[key] = [...digits].filter((d) => d === TIER.easy).length;
    counts.normal[key] = [...digits].filter((d) => d !== TIER.hard).length;
    counts.hard[key] = digits.length;
  }
  const total = (m) => Object.values(m).reduce((a, b) => a + b, 0);
  return { tiers, counts, totals: { easy: total(counts.easy), normal: total(counts.normal), hard: total(counts.hard) } };
}

module.exports = { RULES, TIER, normalMinZipf, splitPacked, neighbourCounts, textWords, definitionNamesWord, tierOf, buildTiers };
