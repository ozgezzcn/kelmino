/**
 * Pure word-list processing used by build.js. No file or network access here, so every
 * rule is unit-tested (core.test.js). CommonJS so both Node and Jest load it directly.
 */
'use strict';

const crypto = require('node:crypto');

const MIN_LENGTH = 3;
const MAX_LENGTH = 10;
const LENGTHS = [3, 4, 5, 6, 7, 8, 9, 10];

/**
 * Source lists are lower-case for common words; capitalised entries are names, places
 * and trademarks. Filtering on the *source* spelling (before upper-casing) keeps that
 * metadata, so proper nouns never need to be guessed afterwards. The same test drops
 * digits, hyphens, apostrophes, spaces and non-ASCII letters.
 */
function isCleanSourceWord(word) {
  return /^[a-z]+$/.test(word) && word.length >= MIN_LENGTH && word.length <= MAX_LENGTH;
}

function splitLines(text) {
  return text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '' && !line.startsWith('#'));
}

/** Config lists: '#' comments, any number of words per line. */
function splitWords(text) {
  return splitLines(text).flatMap((line) => line.split(/\s+/)).map((w) => w.toLowerCase());
}

/** Clean, de-duplicated words of a plain one-word-per-line list. */
function cleanWords(lines) {
  return [...new Set(lines.filter(isCleanSourceWord))];
}

/**
 * 12dicts 2+2+3frq: "----- N -----" band headers (1 = most frequent), lemma lines at
 * column 0, inflected/variant forms indented. Returns lemma -> band (first band wins).
 */
function parseFrequencyBands(text) {
  const bands = new Map();
  let band = null;
  for (const line of text.split(/\r?\n/)) {
    const header = /^-+\s*(\d+)\s*-+\s*$/.exec(line);
    if (header) {
      band = Number(header[1]);
      continue;
    }
    if (band === null || line.trim() === '' || /^\s/.test(line)) continue;
    const word = line.trim();
    if (isCleanSourceWord(word) && !bands.has(word)) bands.set(word, band);
  }
  return bands;
}

/** Blocks a word together with its regular inflections, so "x" also stops "xs" and "xing". */
function expandBlocked(words) {
  const out = new Set();
  for (const raw of words) {
    const word = raw.trim().toLowerCase();
    if (!/^[a-z]+$/.test(word)) continue; // multi-word phrases cannot match single words
    for (const suffix of ['', 's', 'es', 'ed', 'ing', 'er', 'ers']) out.add(word + suffix);
  }
  return out;
}

/**
 * @param {object} input
 * @param {string[]} input.acceptedSources  every word allowed as a guess (clean lower-case)
 * @param {Set<string>} input.commonUs      US spellings of common words (SCOWL <= 50)
 * @param {Map<string, number>} input.bands lemma -> frequency band
 * @param {number} input.maxAnswerBand
 * @param {Iterable<string>} input.offensive   blocked from both pools (inflections included)
 * @param {Iterable<string>} input.guessAllow  ordinary words (with inflections) the offensive list catches by accident,
 *   e.g. "butt" -> "butter". Allowed as guesses; the base words themselves never become answers.
 * @param {Iterable<string>} input.denyAnswers never answers (sensitive, too obscure, too technical)
 */
function buildPools(input) {
  const offensiveBase = new Set([...input.offensive].map((w) => w.trim().toLowerCase()));
  const offensive = expandBlocked(offensiveBase);
  const allow = expandBlocked(input.guessAllow);
  const blocked = (word) => offensive.has(word) && !allow.has(word);
  const denyAnswers = new Set([...input.denyAnswers].map((w) => w.toLowerCase()));

  const accepted = new Set();
  for (const word of input.acceptedSources) {
    if (!isCleanSourceWord(word)) continue;
    if (!blocked(word)) accepted.add(word);
  }

  const lemmaCandidates = new Set();
  for (const [word, band] of input.bands) {
    if (band > input.maxAnswerBand) continue;
    if (!input.commonUs.has(word) || !accepted.has(word)) continue;
    if (offensiveBase.has(word) || blocked(word) || denyAnswers.has(word)) continue;
    lemmaCandidates.add(word);
  }
  // A lemma that is just another lemma plus "s" ("sometimes", "odds") is not a fair target.
  const answers = new Set(
    [...lemmaCandidates].filter((w) => !(w.endsWith('s') && lemmaCandidates.has(w.slice(0, -1)))),
  );
  return { accepted, answers };
}

/** Upper-cased, sorted, grouped by length. */
function groupByLength(words) {
  const groups = Object.fromEntries(LENGTHS.map((n) => [n, []]));
  for (const word of words) groups[word.length].push(word.toUpperCase());
  for (const n of LENGTHS) groups[n].sort();
  return groups;
}

/**
 * Fixed-width packing: all words of one length concatenated in sorted order. The app
 * binary-searches these strings, so no Set or array of 90k strings is built at start-up.
 */
function packGroups(groups) {
  return Object.fromEntries(LENGTHS.map((n) => [n, groups[n].join('')]));
}

/** FNV-1a 32-bit, used only to turn a fixed seed string into a PRNG seed. */
function hashSeed(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** mulberry32: tiny deterministic PRNG. Build-time only; the app never calls it. */
function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic Fisher-Yates over a sorted copy, so the same candidates and seed always
 * produce the same schedule regardless of input order. Every word appears once per
 * cycle, so a word cannot repeat until all others have been used.
 */
function shuffleSchedule(candidates, seed) {
  const words = [...new Set(candidates)].sort();
  const random = seededRandom(hashSeed(seed));
  for (let i = words.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [words[i], words[j]] = [words[j], words[i]];
  }
  return words;
}

/**
 * Keeps an already published schedule unchanged and appends only new words. Days that
 * were already assigned therefore keep their answer after any dictionary update.
 */
function extendSchedule(existing, candidates, seed) {
  const used = new Set(existing);
  const fresh = shuffleSchedule(candidates.filter((w) => !used.has(w)), seed);
  return [...existing, ...fresh];
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function countByLength(groups) {
  return Object.fromEntries(LENGTHS.map((n) => [n, groups[n].length]));
}

module.exports = {
  LENGTHS,
  isCleanSourceWord,
  splitLines,
  splitWords,
  cleanWords,
  parseFrequencyBands,
  expandBlocked,
  buildPools,
  groupByLength,
  packGroups,
  hashSeed,
  seededRandom,
  shuffleSchedule,
  extendSchedule,
  sha256,
  countByLength,
};
