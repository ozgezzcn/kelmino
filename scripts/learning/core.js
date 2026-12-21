/**
 * Pure learning-data processing used by build.js: WN-LMF parsing, sense choice, example
 * matching and content filtering. No file or network access, so every rule is unit-tested
 * (core.test.js). CommonJS so both Node and Jest load it directly.
 */
'use strict';

const crypto = require('node:crypto');

/** WN-LMF part of speech → the short code shipped in the app. Satellite adjectives are adjectives. */
const POS = { n: 'n', v: 'v', a: 'a', s: 'a', r: 'r' };
/** Tie-break when two parts of speech score the same. */
const POS_ORDER = ['n', 'v', 'a', 'r'];
/**
 * Main part of speech = most senses × weight. Nouns and verbs are what a learner usually
 * means by "the word" (sound → noun, close → verb, well → adverb, light → adjective).
 */
const POS_WEIGHT = { n: 1.5, v: 1.2, a: 1, r: 0.8 };
const MAX_SENSES = 3; // one main meaning + at most two more for the detail view
const MAX_EXAMPLE_LENGTH = 160;

/**
 * Usage domains whose senses are never shown (WordNet marks them with an "exemplifies"
 * relation to these synsets). Resolved by lemma at build time, not by hard-coded ids.
 */
const BLOCKED_USAGE_LEMMAS = ['obscenity', 'vulgarism', 'ethnic slur', 'disparagement', 'derogation', 'profanity', 'vulgarity', 'slur'];
/** Usage labels that are kept but never chosen as the main meaning (slang "screw" = prison guard). */
const MARKED_USAGE_LEMMAS = ['colloquialism', 'slang', 'archaism', 'trademark', 'trade name', 'euphemism', 'Yiddish', 'intensifier'];
/** Labels inside a definition that mark an offensive sense. */
const OFFENSIVE_LABEL = /\b(offensive|vulgar|obscene|derogatory|disparaging|slur|sexual intercourse|genitals?|excrement)\b/i;

const XML_ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
function decodeXml(text) {
  return text.replace(/&(amp|lt|gt|quot|apos);/g, (m) => XML_ENTITIES[m]).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}

function attr(attrs, name) {
  const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs);
  return m ? decodeXml(m[1]) : null;
}

/** Collapses whitespace and trims; never rewrites wording. */
function tidy(text) {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Parses the parts of a WN-LMF lexicon this pipeline needs.
 * - entries: lower-case lemma → [{ pos, senses: [{ id, synset, exemplifies[] }] }] in file order
 *   (sense order inside an entry is the WordNet sense order).
 * - synsets: id → { pos, definition, examples: [{ text, sourced }], exemplifies[] }
 * Only entries whose lemma is in `wanted` are kept (plus `alsoWanted` lemmas, for the
 * usage-domain lookup). Capitalised lemmas (names) never match a lower-case game word.
 * Pronunciations are ignored on purpose: their provenance is not documented.
 */
function parseLmf(xml, wanted, alsoWanted = new Set()) {
  const entries = new Map();
  const entryRe = /<LexicalEntry id="[^"]*">([\s\S]*?)<\/LexicalEntry>/g;
  for (let m; (m = entryRe.exec(xml)); ) {
    const body = m[1];
    const lemma = /<Lemma ([^>]*?)\/?>/.exec(body);
    if (!lemma) continue;
    const form = attr(lemma[1], 'writtenForm');
    if (!form || !(wanted.has(form) || alsoWanted.has(form))) continue;
    const pos = POS[attr(lemma[1], 'partOfSpeech')];
    if (!pos) continue;
    const senses = [];
    const senseRe = /<Sense ([^>]*?)(?:\/>|>([\s\S]*?)<\/Sense>)/g;
    for (let s; (s = senseRe.exec(body)); ) {
      const exemplifies = [...(s[2] ?? '').matchAll(/<SenseRelation relType="exemplifies" target="([^"]+)"/g)].map((r) => r[1]);
      senses.push({ id: attr(s[1], 'id'), synset: attr(s[1], 'synset'), exemplifies });
    }
    const forms = [...body.matchAll(/<Form writtenForm="([^"]+)"/g)].map((f) => f[1]);
    if (!entries.has(form)) entries.set(form, []);
    entries.get(form).push({ pos, senses, forms });
  }
  const needed = new Set();
  for (const list of entries.values()) for (const e of list) for (const s of e.senses) needed.add(s.synset);
  const synsets = new Map();
  const synRe = /<Synset ([^>]*)>([\s\S]*?)<\/Synset>/g;
  for (let m; (m = synRe.exec(xml)); ) {
    const id = attr(m[1], 'id');
    if (!needed.has(id)) continue;
    const body = m[2];
    const def = /<Definition[^>]*>([\s\S]*?)<\/Definition>/.exec(body);
    const examples = [...body.matchAll(/<Example([^>]*)>([\s\S]*?)<\/Example>/g)].map((x) => ({
      text: tidy(decodeXml(x[2])),
      sourced: /dc:source=/.test(x[1]),
    }));
    const exemplifies = [...body.matchAll(/<SynsetRelation relType="exemplifies" target="([^"]+)"/g)].map((r) => r[1]);
    synsets.set(id, { pos: POS[attr(m[1], 'partOfSpeech')] ?? null, definition: def ? tidy(decodeXml(def[1])) : '', examples, exemplifies });
  }
  return { entries, synsets };
}

/** Synset ids of the blocked usage domains (e.g. "obscenity", "ethnic slur"). */
function usageSynsets(entries, lemmas = BLOCKED_USAGE_LEMMAS) {
  const out = new Set();
  for (const lemma of lemmas) {
    for (const e of entries.get(lemma) ?? []) if (e.pos === 'n') for (const s of e.senses) out.add(s.synset);
  }
  return out;
}

/** Simple English inflections, so "cranes" or "craned" in an example counts as the word. */
function wordForms(word) {
  const forms = new Set([word, `${word}s`, `${word}es`, `${word}ed`, `${word}d`, `${word}ing`, `${word}er`, `${word}est`]);
  if (word.endsWith('e')) forms.add(`${word.slice(0, -1)}ing`);
  if (/[^aeiou]y$/.test(word)) ['ies', 'ied', 'ier', 'iest'].forEach((s) => forms.add(word.slice(0, -1) + s));
  if (/[^aeiou][aeiou][bdgklmnprt]$/.test(word)) ['ed', 'ing', 'er'].forEach((s) => forms.add(word + word.slice(-1) + s));
  return forms;
}

/** True when the text contains the word (or a regular inflection of it) as a whole word. */
function mentions(text, word) {
  const tokens = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const forms = wordForms(word);
  return tokens.some((t) => forms.has(t));
}

/** Word-boundary match against the bad-word list (multi-word phrases included). */
function makeBadWordTest(badWords) {
  const single = new Set();
  const phrases = [];
  for (const w of badWords) {
    const clean = w.toLowerCase().trim();
    if (!clean) continue;
    if (/^[a-z]+$/.test(clean)) single.add(clean);
    else phrases.push(clean);
  }
  return (text) => {
    const lower = text.toLowerCase();
    const tokens = lower.match(/[a-z]+/g) ?? [];
    if (tokens.some((t) => single.has(t))) return true;
    return phrases.some((p) => lower.includes(p));
  };
}

/**
 * The example for a sense: an example of *that* synset that actually uses the word, has no
 * literary attribution, is short and passes the content filter. No match → no example: an
 * example of another sense or another member word is never borrowed.
 */
function pickExample(word, synset, isBad) {
  for (const ex of synset.examples) {
    const text = ex.text.replace(/^"(.*)"$/, '$1');
    if (ex.sourced || text.length > MAX_EXAMPLE_LENGTH || !mentions(text, word) || isBad(text)) continue;
    return text;
  }
  return null;
}

/**
 * Learning entry for one game word: up to MAX_SENSES senses, main sense first.
 * The part of speech with the most senses goes first (ties: noun, verb, adjective, adverb);
 * inside it WordNet's own sense order. Extra senses prefer another part of speech first so
 * the detail view shows a genuinely different use. Returns [] when nothing usable remains.
 */
function senseList(word, parsed, blocked, isBad, marked = new Set(), denied = new Set(), allowed = new Set(), preferred = null, limit = MAX_SENSES) {
  const list = (parsed.entries.get(word) ?? []).slice();
  const score = (e) => e.senses.length * POS_WEIGHT[e.pos];
  list.sort((a, b) => score(b) - score(a) || POS_ORDER.indexOf(a.pos) - POS_ORDER.indexOf(b.pos));
  const isMarked = (sense, synset) => sense.exemplifies.some((t) => marked.has(t)) || synset.exemplifies.some((t) => marked.has(t)) || /^\(?(informal|slang|archaic|obsolete)\b/i.test(synset.definition) || /\binformal term\b/i.test(synset.definition);
  const usable = list.map((entry) =>
    entry.senses
      .map((s) => ({ sense: s, synset: parsed.synsets.get(s.synset) }))
      .filter(({ sense, synset }) => {
        if (!synset || !synset.definition) return false;
        const id = sense.synset.replace(/^oewn-/, '');
        if (denied.has(id)) return false;
        // A reviewed allow-list (allow-senses.txt, keyed by word and sense) may lift a usage
        // block for that word only, never the text filters below.
        if (!allowed.has(`${word} ${id}`) && (sense.exemplifies.some((t) => blocked.has(t)) || synset.exemplifies.some((t) => blocked.has(t)))) return false;
        if (OFFENSIVE_LABEL.test(synset.definition) || isBad(synset.definition)) return false;
        return true;
      })
      .map(({ sense, synset }) => ({ pos: entry.pos, definition: synset.definition, example: pickExample(word, synset, isBad), ref: sense.synset.replace(/^oewn-/, ''), marked: isMarked(sense, synset) }))
      // Stable: WordNet order inside each group, plain senses before usage-labelled ones.
      .sort((a, b) => Number(a.marked) - Number(b.marked)),
  );
  // A part of speech whose senses are all labelled (slang, archaic…) never leads.
  usable.sort((a, b) => Number(!a.some((s) => !s.marked)) - Number(!b.some((s) => !s.marked)));
  const order = [];
  if (usable[0]?.[0]) order.push(usable[0][0]);
  for (const group of usable.slice(1)) if (group[0]) order.push(group[0]);
  for (const group of usable) for (const s of group.slice(1)) order.push(s);
  // A reviewed main-sense choice (preferred-senses.txt) moves that sense first; nothing else changes.
  const pick = preferred ? order.findIndex((s) => s.ref === preferred) : -1;
  if (pick > 0) order.unshift(...order.splice(pick, 1));
  const seen = new Set();
  const out = [];
  for (const s of order) {
    const key = s.definition.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length === limit) break;
  }
  return out;
}

/**
 * Compact app format: word → [[pos, definition, example | 0, synsetRef], ...].
 * Words without a usable sense are left out (the app shows its "no definition" fallback).
 * Keys are sorted, so the output is byte-for-byte deterministic.
 */
function buildLearning(words, parsed, badWords, deniedSenses = [], allowedSenses = [], review = {}) {
  const denied = new Set(deniedSenses);
  const allowed = new Set(allowedSenses.map((a) => (typeof a === 'string' ? a : `${a.word} ${a.id}`)));
  const preferred = new Map((review.preferred ?? []).map((p) => [p.word, p.id]));
  const formSenses = new Map((review.forms ?? []).map((f) => [f.word, f]));
  const blocked = usageSynsets(parsed.entries);
  const marked = usageSynsets(parsed.entries, MARKED_USAGE_LEMMAS);
  const isBad = makeBadWordTest(badWords);
  const out = {};
  for (const word of [...words].sort()) {
    let senses = senseList(word, parsed, blocked, isBad, marked, denied, allowed, preferred.get(word) ?? null);
    const form = formSenses.get(word);
    if (!senses.length && form) senses = formSenseList(word, form, parsed, blocked, isBad, marked, denied, allowed);
    if (senses.length) out[word] = senses.map((s) => [s.pos, s.definition, s.example ?? 0, s.ref]);
  }
  return out;
}

/**
 * A word WordNet lists only as an inflected form of another lemma (e.g. "media", a Form of
 * "medium"): the reviewed senses of that lemma, when WordNet itself declares the form.
 * Examples must use the form itself; definitions are WordNet's own.
 */
function formSenseList(word, form, parsed, blocked, isBad, marked, denied, allowed) {
  const declared = (parsed.entries.get(form.lemma) ?? []).some((e) => e.forms?.includes(word));
  if (!declared) return [];
  const lemmaAllowed = new Set([...allowed].map((a) => a.replace(new RegExp(`^${word} `), `${form.lemma} `)));
  return senseList(form.lemma, parsed, blocked, isBad, marked, denied, lemmaAllowed, null, Infinity)
    .filter((s) => form.ids.includes(s.ref))
    .sort((a, b) => form.ids.indexOf(a.ref) - form.ids.indexOf(b.ref))
    .slice(0, MAX_SENSES)
    // The example must use the form itself ("the media…"), never only the lemma.
    .map((s) => ({ ...s, example: pickExample(word, parsed.synsets.get(`oewn-${s.ref}`), isBad) }));
}

const reviewLines = (text) => text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => l.split(/\s+/));

/** deny-senses.txt: first token of each non-comment line is an OEWN synset id. */
function parseDenySenses(text) {
  return reviewLines(text).map((t) => t[0]);
}

/** allow-senses.txt / preferred-senses.txt: "synset-id  word  …" → { id, word }. */
function parseWordSenses(text) {
  return reviewLines(text).map(([id, word]) => {
    if (!/^\d{8}-[nvasr]$/.test(id ?? '') || !word) throw new Error(`bad review line: ${id} ${word}`);
    return { id, word };
  });
}

/** form-senses.txt: "word  lemma  synset-id[,synset-id]" → { word, lemma, ids }. */
function parseFormSenses(text) {
  return reviewLines(text).map(([word, lemma, ids]) => {
    const list = (ids ?? '').split(',').filter(Boolean);
    if (!word || !lemma || !list.length || !list.every((id) => /^\d{8}-[nvasr]$/.test(id))) throw new Error(`bad form line: ${word}`);
    return { word, lemma, ids: list };
  });
}

function coverage(words, data) {
  const list = [...words];
  const has = list.filter((w) => data[w]);
  return {
    words: list.length,
    withDefinition: has.length,
    withExample: has.filter((w) => data[w].some((s) => s[2])).length,
    withMainExample: has.filter((w) => data[w][0][2]).length,
    withMultipleSenses: has.filter((w) => data[w].length > 1).length,
    withPronunciation: 0,
    missing: list.length - has.length,
  };
}

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

module.exports = {
  POS,
  MAX_SENSES,
  MAX_EXAMPLE_LENGTH,
  BLOCKED_USAGE_LEMMAS,
  MARKED_USAGE_LEMMAS,
  decodeXml,
  parseLmf,
  usageSynsets,
  wordForms,
  mentions,
  makeBadWordTest,
  pickExample,
  senseList,
  buildLearning,
  coverage,
  parseDenySenses,
  parseWordSenses,
  parseFormSenses,
  formSenseList,
  sha256,
};
