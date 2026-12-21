/**
 * Pure Turkish word-list processing used by build.js (no file or network access, so every
 * rule is unit-tested in core.test.js). CommonJS so both Node and Jest load it directly.
 *
 * Sources (see sources.json):
 *  - Turkish Wiktionary (tr.wiktionary.org via kaikki.org/wiktextract, CC BY-SA 4.0):
 *    lemmas with part of speech, categories and sense tags; inflection-table forms.
 *  - hunspell-tr (Turkish Data Depository, MPL 2.0): spell-checked word forms.
 *  - wordfreq 3.1.1 Turkish frequencies (CC BY-SA 4.0): build-time ranking only, not shipped.
 *  - LDNOOBW Turkish list (CC BY 4.0): build-time filter only, not shipped.
 */
'use strict';

const shared = require('../wordlists/core');

const LENGTHS = [3, 4, 5, 6, 7, 8, 9, 10];
const LOWER = 'abcçdefgğhıijklmnoöprsştuüvyz';
/** The 29 letters, lower case, nothing else: no â î û, q w x, digits, spaces, hyphens or apostrophes. */
const WORD_RE = /^[abcçdefgğhıijklmnoöprsştuüvyz]+$/;

/** NFC, and the length counted in letters. */
const nfc = (w) => String(w).normalize('NFC');
const letters = (w) => [...w].length;

/**
 * A clean source word: lower-case Turkish letters only, 3–10 letters. Filtering the *source*
 * spelling keeps its metadata: capitalised entries (names, places) and words with â/î/û are
 * rejected instead of being flattened into another word (kâr ≠ kar, hâlâ ≠ hala).
 */
function isCleanTurkishWord(word) {
  const w = nfc(word);
  const n = letters(w);
  return WORD_RE.test(w) && n >= 3 && n <= 10;
}

/** Turkish upper case independent of any locale: i → İ, ı → I. */
function upperTr(word) {
  return nfc(word).replace(/i/g, 'İ').replace(/ı/g, 'I').toUpperCase();
}

/** Why a raw source spelling is not a clean word (for the per-length report). */
function rejectReason(word) {
  const w = nfc(word);
  if (/\s/.test(w)) return 'multi-word';
  if (/['’\-.]/.test(w)) return 'apostrophe-or-hyphen';
  if (/[âîûÂÎÛ]/.test(w)) return 'circumflex';
  if (w !== w.toLocaleLowerCase('tr') || /^[A-ZÇĞİÖŞÜ]/.test(w)) return 'capitalised';
  if (/[qwx]/.test(w)) return 'non-turkish-letter';
  if (!WORD_RE.test(w)) return 'other-character';
  const n = letters(w);
  if (n < 3 || n > 10) return 'length';
  return null;
}

/** Parts of speech that can be answers. Verbs (-mak/-mek), names and phrases cannot. */
const ANSWER_POS = new Set(['noun', 'adj', 'adv']);
/** Parts of speech never used even as guesses (names, abbreviations, phrases, affixes…). */
const NON_WORD_POS = new Set(['name', 'abbrev', 'phrase', 'proverb', 'character', 'symbol', 'suffix', 'prefix', 'unknown']);
/** A sense with any of these tags does not make its word an answer. */
const WEAK_SENSE_TAGS = new Set([
  'form-of', 'alt-of', 'misspelling', 'abbreviation', 'short-form', 'obsolete', 'archaic', 'dialectal',
  'slang', 'vulgar', 'offensive', 'pejorative', 'informal', 'jargon', 'Internet', 'euphemistic', 'no-gloss',
  'rare', 'childish', 'humorous', 'vernacular',
]);
/** Categories that mark a word as insulting. */
const SENSITIVE_CATEGORY = /^Türkçe (aşağılayıcı|argo|kaba|küfür)/;
const GIVEN_NAME_CATEGORY = /^Türkçe (erkek adları|kız adları|kızadı adları)$/;
/** One such sense anywhere marks the whole word as sensitive: never an answer. */
const SENSITIVE_TAGS = new Set(['vulgar', 'offensive', 'pejorative', 'slang', 'euphemistic']);
/** Entry categories that keep an entry out of the answer pool. */
const NON_ANSWER_CATEGORY = [
  /^Türkçe çekimli /, // inflected forms ("Türkçe çekimli adlar")
  /^Türkçe kısaltmalar$/,
  /^Türkçe dilinde artık kullanılmayan sözcükler$/,
  /^Türkçe yanlış kullanımlar$/,
  /^Türkçe deyimler$/,
  /^Türkçe atasözleri$/,
  /^Türkçe sözcük grupları$/,
  /^Türkçe biçim birimleri$/,
  /^Türkçe son ekler$/,
  /^Jenerik markalar$/, // genericised brand names (fanta)
];

/**
 * Reads one wiktextract entry (Turkish Wiktionary edition). Returns what the pools need:
 *  - `word`: the clean source spelling or null
 *  - `answerLemma`: a noun/adjective/adverb lemma with at least one plain, glossed sense
 *  - `sensitive`: some sense is vulgar/offensive/pejorative/slang
 *  - `guessWords`: the word and its inflection-table forms that are clean (for accepted guesses)
 *  - `reason`: why the entry is not an answer lemma (for the report)
 * Proper nouns are entries of their own (`pos: "name"`); a common noun with the same spelling
 * (deniz, yağmur, güneş, umut) keeps its noun entry and stays eligible.
 */
function readEntry(entry) {
  const out = {
    word: null,
    answerLemma: false,
    sensitive: false,
    plainSenses: 0,
    /** Another entry reads the same spelling as an inflected form (adama = adam + -a) or as a name (Sibel). */
    formOf: false,
    name: false,
    /** Base words named by this entry's form-of senses (adama → adam, ada). */
    baseOf: [],
    guessWords: [],
    /** Clean inflection-table forms other than the word itself (yurt → yurdu, kokmak → kokan). */
    forms: [],
    reason: null,
    pos: entry && entry.pos,
    /** The entry's translation table has an English word (Vikisözlük "Çeviriler"). */
    hasEnglish: Boolean(entry && (entry.translations || []).some((t) => t && t.lang_code === 'en' && t.word)),
  };
  if (!entry || entry.lang_code !== 'tr' || typeof entry.word !== 'string') return { ...out, reason: 'not-turkish' };
  const raw = nfc(entry.word);
  const lower = raw.replace(/I/g, 'ı').replace(/İ/g, 'i').toLocaleLowerCase('tr');
  const categories = entry.categories || [];
  const senses = entry.senses || [];
  const cleanRaw = isCleanTurkishWord(raw);
  if (cleanRaw) out.word = raw;
  // Names and inflected forms are recorded under their lower-case spelling, so the common
  // word with the same letters can be told apart from them.
  if (isCleanTurkishWord(lower)) {
    out.homographOf = lower;
    // Only given names compete with a common word for frequency (Sibel, Özlem). Surnames and
    // place names are mostly ordinary words themselves (Kaplan, Zeytin, Liman, Merdiven).
    out.name = categories.some((c) => GIVEN_NAME_CATEGORY.test(c));
    out.formOf =
      categories.some((c) => /^Türkçe çekimli /.test(c)) || senses.some((s) => (s.tags || []).includes('form-of'));
    // "adam sözcüğünün yönelme tekil çekimi": the base word of an inflected-form entry.
    for (const sense of senses) {
      if (!(sense.tags || []).includes('form-of')) continue;
      const base = /^(\S+) sözcüğünün/.exec(String((sense.glosses || [])[0] || ''));
      if (base && isCleanTurkishWord(base[1]) && base[1] !== lower) out.baseOf.push(nfc(base[1]));
    }
  }
  if (!NON_WORD_POS.has(entry.pos)) {
    if (cleanRaw) out.guessWords.push(raw);
    for (const f of entry.forms || []) {
      if (!f || typeof f.form !== 'string' || !isCleanTurkishWord(f.form)) continue;
      const form = nfc(f.form);
      out.guessWords.push(form);
      if (form !== raw) out.forms.push(form);
    }
  }
  out.sensitive =
    senses.some((s) => (s.tags || []).some((t) => SENSITIVE_TAGS.has(t))) ||
    categories.some((c) => SENSITIVE_CATEGORY.test(c));
  if (!cleanRaw) return { ...out, reason: rejectReason(raw) || 'other-character' };
  if (!ANSWER_POS.has(entry.pos)) return { ...out, reason: `pos-${entry.pos}` };
  if (categories.some((c) => NON_ANSWER_CATEGORY.some((re) => re.test(c)))) return { ...out, reason: 'category' };
  out.plainSenses = senses.filter(
    (s) => (s.glosses || []).some((g) => String(g).trim()) && !(s.tags || []).some((t) => WEAK_SENSE_TAGS.has(t)),
  ).length;
  if (!out.plainSenses) return { ...out, reason: 'no-plain-sense' };
  if (out.sensitive) return { ...out, reason: 'sensitive-sense' };
  return { ...out, answerLemma: true };
}

/** Sense tags of English Wiktionary that make a sense unfit as the reason a word is a game target. */
const EN_RESTRICTED_TAGS = new Set(['dialectal', 'rare', 'misspelling', 'nonstandard', 'pejorative', 'derogatory', 'offensive', 'vulgar', 'slur', 'abbreviation', 'initialism', 'acronym']);
const EN_FORM_TAGS = new Set(['form-of', 'alt-of']);
/** "archaic"/"obsolete" in English Wiktionary often marks Ottoman register (tespit, nihai): only a rare such word is dropped. */
const EN_DATED_TAGS = new Set(['obsolete', 'archaic']);
/** Participle (-an/-en, -mayan/-meyen), future (-acak), evidential (-mış) and aorist (-r, -ar, -ır) endings. */
const VERB_ENDING = /(m[ae]y[ae]n|y?[ae]n|y?[ae]c[ae]k|m[ıiuü]ş|[aeıiuü]?r)$/;
/** Derivational suffixes: motorlu = motor + -lu, yetersiz, beraberlik. Case and verb endings are not here. */
const DERIVATIONAL = /(l[ıiuü]|s[ıiuü]z|l[ıiuü]k|[cç][ıiuü]|[cç][ıiuü]l[ıiuü]k|sal|sel|ca|ce|ça|çe)$/;

/**
 * A Turkish entry of English Wiktionary (kaikki "Turkish" extract): a second, independent
 * witness of what a spelling is. `lemma`: at least one ordinary sense; `formOf`: a sense says
 * it is an inflected or alternative form (örümcekler = plural of örümcek, bazan = bazen);
 * `restricted`: only obsolete/dialectal/pejorative… senses.
 */
function readEnglishWiktionaryEntry(entry) {
  if (!entry || entry.lang_code !== 'tr' || typeof entry.word !== 'string') return null;
  const word = nfc(entry.word);
  if (!isCleanTurkishWord(word)) return null;
  const out = { word, lemma: false, formOf: false, restricted: false, dated: false };
  for (const sense of entry.senses || []) {
    if (!(sense.glosses || []).some((g) => String(g).trim())) continue;
    const tags = sense.tags || [];
    // Restricted usage first (a "superseded spelling" is alt-of + archaic). A verbal noun
    // (yüzme "swimming", tagged noun-from-verb) and a plain alternative form (elbet, selvi) are
    // ordinary words; a plural or a case form (örümcekler) is not a target.
    if (tags.some((t) => EN_RESTRICTED_TAGS.has(t))) out.restricted = true;
    else if (tags.some((t) => EN_DATED_TAGS.has(t))) out.dated = true;
    else if (tags.includes('noun-from-verb') || (tags.includes('alt-of') && tags.includes('alternative'))) out.lemma = true;
    else if (tags.some((t) => EN_FORM_TAGS.has(t)) || sense.form_of || sense.alt_of) out.formOf = true;
    else out.lemma = true;
  }
  return out;
}

function mergeEnglishEntry(map, info) {
  if (!info) return;
  const m = map.get(info.word) || { lemma: false, formOf: false, restricted: false, dated: false };
  m.lemma ||= info.lemma;
  m.dated ||= info.dated;
  m.formOf ||= info.formOf;
  m.restricted ||= info.restricted;
  map.set(info.word, m);
}

/**
 * hunspell-tr: every SFX rule in this dictionary is "strip 0, add a literal suffix, any
 * condition". Returns flag -> { strip, add, condition } and fails on anything else, so a
 * changed upstream format can never be expanded wrongly.
 */
function parseAffixes(affText) {
  const rules = new Map();
  for (const line of affText.split(/\r?\n/)) {
    const p = line.trim().split(/\s+/);
    if (p[0] === 'PFX') throw new Error('hunspell-tr: prefix rules are not supported');
    if (p[0] !== 'SFX' || p.length < 5) continue;
    const [, flag, strip, add, condition] = p;
    if (strip !== '0' || condition !== '.') throw new Error(`hunspell-tr: unsupported rule ${line.trim()}`);
    if (rules.has(flag)) throw new Error(`hunspell-tr: flag ${flag} has more than one rule`);
    rules.set(flag, add === '0' ? '' : add.split('/')[0]);
  }
  return rules;
}

/**
 * Expands the dictionary into clean 3–10 letter forms (stem + suffix). Bare stems are kept
 * apart: in this dictionary a stem is often only a shared prefix ("çabal"), so a bare stem
 * counts only when another source confirms it.
 */
function expandHunspell(dicText, rules) {
  const forms = new Set();
  const stems = new Set();
  const lines = dicText.split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const slash = line.indexOf('/');
    const stem = nfc(slash < 0 ? line : line.slice(0, slash));
    if (isCleanTurkishWord(stem)) stems.add(stem);
    if (slash < 0) continue;
    for (const flag of line.slice(slash + 1).split(',')) {
      const add = rules.get(flag);
      if (add === undefined) throw new Error(`hunspell-tr: unknown flag ${flag}`);
      const word = nfc(stem + add);
      if (isCleanTurkishWord(word)) forms.add(word);
    }
  }
  return { forms, stems };
}

/** Minimal MessagePack decoder (the subset wordfreq's cBpack files use). */
function unpackMsgpack(buf) {
  let i = 0;
  const str = (n) => {
    const s = buf.toString('utf8', i, i + n);
    i += n;
    return s;
  };
  const arr = (n) => {
    const a = [];
    for (let k = 0; k < n; k++) a.push(read());
    return a;
  };
  const map = (n) => {
    const o = {};
    for (let k = 0; k < n; k++) o[read()] = read();
    return o;
  };
  function read() {
    const b = buf[i++];
    if (b <= 0x7f) return b;
    if (b <= 0x8f) return map(b & 0x0f);
    if (b <= 0x9f) return arr(b & 0x0f);
    if (b <= 0xbf) return str(b & 0x1f);
    if (b >= 0xe0) return b - 256;
    switch (b) {
      case 0xc0: return null;
      case 0xc2: return false;
      case 0xc3: return true;
      case 0xcc: return buf[i++];
      case 0xcd: { const v = buf.readUInt16BE(i); i += 2; return v; }
      case 0xce: { const v = buf.readUInt32BE(i); i += 4; return v; }
      case 0xd9: return str(buf[i++]);
      case 0xda: { const n = buf.readUInt16BE(i); i += 2; return str(n); }
      case 0xdb: { const n = buf.readUInt32BE(i); i += 4; return str(n); }
      case 0xdc: { const n = buf.readUInt16BE(i); i += 2; return arr(n); }
      case 0xdd: { const n = buf.readUInt32BE(i); i += 4; return arr(n); }
      case 0xde: { const n = buf.readUInt16BE(i); i += 2; return map(n); }
      default: throw new Error(`msgpack: unsupported type 0x${b.toString(16)}`);
    }
  }
  return read();
}

/** wordfreq cBpack: [header, bucket0, bucket1, …]; bucket k holds words at −k centibels. Returns word → Zipf. */
function parseCbPack(pack) {
  if (!Array.isArray(pack) || !pack[0] || pack[0].format !== 'cB') throw new Error('wordfreq: not a cBpack file');
  const zipf = new Map();
  pack.slice(1).forEach((bucket, cb) => {
    for (const w of bucket) if (!zipf.has(w)) zipf.set(nfc(w), Math.round((9 - cb / 100) * 100) / 100);
  });
  return zipf;
}

/**
 * Offensive words: the listed base word, its Wiktionary inflection forms and, for bases of
 * four letters or more, every word starting with it (Turkish suffixes attach at the end).
 * Short bases match exactly only, so they never catch innocent longer words. `allow` lists
 * ordinary words a prefix catches by accident; an entry ending in "*" allows every word that
 * starts with it (götür* — götürmek is "to take", not a form of the listed götü).
 */
function makeBlocklist(bases, formsOf, allow = []) {
  const exact = new Set();
  const prefixes = [];
  for (const raw of bases) {
    const base = nfc(String(raw).trim()).toLocaleLowerCase('tr');
    if (!base || !WORD_RE.test(base)) continue;
    exact.add(base);
    for (const f of formsOf.get(base) || []) exact.add(f);
    if (letters(base) >= 4) prefixes.push(base);
  }
  const lower = allow.map((w) => nfc(w).toLocaleLowerCase('tr'));
  const allowed = new Set(lower.filter((w) => !w.endsWith('*')));
  const allowedPrefixes = lower.filter((w) => w.endsWith('*')).map((w) => w.slice(0, -1));
  return (word) =>
    !allowed.has(word) &&
    (exact.has(word) || (prefixes.some((p) => word.startsWith(p)) && !allowedPrefixes.some((p) => word.startsWith(p))));
}

/**
 * @param {object} input
 * @param {Map<string, {answerLemma: boolean, sensitive: boolean, plainSenses: number, formOf: boolean, name: boolean}>} input.lemmas
 *   per clean lower-case spelling, merged over all its entries (see mergeEntry)
 * @param {Set<string>} input.wiktionaryWords  clean words and inflection forms from Wiktionary
 * @param {{forms: Set<string>, stems: Set<string>}} input.hunspell
 * @param {Map<string, number>} input.zipf
 * @param {(w: string) => boolean} input.blocked
 * @param {Set<string>} input.denyAnswers
 * @param {Set<string>} input.denyDaily
 * @param {Set<string>} input.answerAllow reviewed homographs that are first of all common words (kar, başarı)
 * @param {Set<string>} input.dailyAllow  reviewed homographs that may still be daily words (deniz, güneş)
 * @param {{answerMinZipf: number, dailyMinZipf: number, dailyLength: number}} input.rules
 */
function buildPools(input) {
  const { lemmas, wiktionaryWords, hunspell, zipf, blocked, denyAnswers, denyDaily, dailyAllow = new Set(), answerAllow = new Set(), rules, enWiktionary = null, scheduled = new Set() } = input;
  const report = Object.fromEntries(LENGTHS.map((n) => [n, { candidates: 0, answers: 0, reasons: {} }]));
  // A spelling that is also an inflected form (from an inflection table or a form-of entry) is
  // ambiguous when its base word is at least as frequent (yurt 4.9 ≥ yurdu 4.3, adam ≥ adama),
  // not when the base is rarer (kırmız → kırmızı, kale ≈ kalem, kelim → kelime).
  const tableHomograph = (w, info) =>
    [...(info.tableOf || [])].some((lemma) => (zipf.get(lemma) ?? 0) >= (zipf.get(w) ?? 0));
  // Turkish Wiktionary often gives a common word one sense, and many common words are also
  // given names (kar, deniz, sevgi). A name homograph is ambiguous only while the spelling is
  // rarer than nameMinZipf: below it the count mostly measures the name (sibel, özlem).
  const ambiguousReading = (w, info) =>
    !answerAllow.has(w) &&
    (tableHomograph(w, info) || (info.name && (zipf.get(w) ?? 0) < rules.nameMinZipf));
  const reject = (n, reason) => {
    report[n].reasons[reason] = (report[n].reasons[reason] || 0) + 1;
  };

  // Accepted: a spell-checked form that a second, independent source also has.
  const confirmed = (w) => wiktionaryWords.has(w) || zipf.has(w);
  const accepted = new Set();
  // A spelling Wiktionary only has capitalised (Ankara) is a proper noun, even when the spell
  // checker can also build it from other parts (anka + -ra) and the frequency list has it.
  const properOnly = (w) => Boolean(lemmas.get(w)?.proper) && !wiktionaryWords.has(w);
  const properNouns = new Set();
  for (const w of [...hunspell.forms, ...hunspell.stems]) {
    if (!confirmed(w) || blocked(w)) continue;
    if (properOnly(w)) properNouns.add(w);
    else accepted.add(w);
  }

  const answers = new Set();
  const secondWitness = [];
  const keep = (word, n) => {
    answers.add(word);
    accepted.add(word);
    report[n].answers++;
  };
  // Second witness (English Wiktionary's Turkish entries), when given: a target must be an
  // ordinary word there, or have an English translation in Vikisözlük and not share its
  // letters with a proper noun (Arjantin). Reviewed answer-allow words pass.
  const attested = (w) => Boolean(enWiktionary.get(w)?.lemma || lemmas.get(w)?.hasEnglish);
  const derivedFromAttested = (w) => {
    const m = DERIVATIONAL.exec(w);
    const base = m && w.slice(0, -m[0].length);
    return Boolean(base && letters(base) >= 3 && attested(base));
  };
  // A participle, future or aorist of a verb Wiktionary lists (değiş-meyen, sinirlen-en, eri-r):
  // only checked for words English Wiktionary has no entry for (kazan, yazar are lemmas there).
  const verbForm = (w) => {
    for (const m of [VERB_ENDING.exec(w)].filter(Boolean)) {
      const stem = w.slice(0, -m[0].length);
      if (letters(stem) >= 2 && (lemmas.get(`${stem}mek`)?.verb || lemmas.get(`${stem}mak`)?.verb)) return true;
    }
    return false;
  };
  const unattested = (w, info) => {
    if (!enWiktionary || answerAllow.has(w)) return null;
    const en = enWiktionary.get(w);
    if (en && !en.lemma) {
      if (en.formOf) return 'inflected-or-variant';
      if (en.restricted) return 'restricted-usage';
      return zipf.get(w) >= rules.datedMinZipf ? null : 'dated-and-rare';
    }
    if (en) return null;
    if (verbForm(w)) return 'verb-form';
    if (!info.hasEnglish) return derivedFromAttested(w) ? null : 'single-source';
    if (info.proper) return 'proper-noun-homograph';
    return null;
  };
  for (const [word, info] of lemmas) {
    if (!info.answerLemma) continue;
    const n = letters(word);
    report[n].candidates++;
    if (info.sensitive) reject(n, 'sensitive-sense');
    else if (ambiguousReading(word, info) && info.plainSenses < 2 && zipf.get(word) >= rules.answerMinZipf) {
      (report[n].homographs ||= []).push(word);
      reject(n, 'homograph-single-sense');
    }
    // The same letters are also a name (Sibel) or an inflected form (adama = adam + -a) and the
    // common word has a single sense: its frequency mostly measures the other reading.
    else if (ambiguousReading(word, info) && info.plainSenses < 2) reject(n, 'homograph-single-sense');
    else if (blocked(word)) reject(n, 'offensive-list');
    else if (denyAnswers.has(word)) reject(n, 'reviewed-deny');
    else if (!hunspell.forms.has(word) && !hunspell.stems.has(word)) reject(n, 'not-in-hunspell');
    else if (!zipf.has(word)) reject(n, 'no-frequency');
    else if (zipf.get(word) < rules.answerMinZipf) reject(n, 'too-rare');
    else if (unattested(word, info)) {
      const why = unattested(word, info);
      secondWitness.push([word, why, zipf.get(word)]);
      // Kept only when already in the published daily schedule (never silently changed); listed for review.
      if (scheduled.has(word)) {
        (report[n].scheduleFlagged ||= []).push(`${word}: ${why}`);
        keep(word, n);
      } else reject(n, why);
    } else keep(word, n);
  }

  // Daily words are seen by everyone on the same day: no homograph of a name or an inflected
  // form unless a reviewer allowed it (deniz, güneş, umut are common nouns as well as names).
  const dailyFit = (w) => {
    const info = lemmas.get(w);
    const ambiguous = ambiguousReading(w, info) && !dailyAllow.has(w);
    return letters(w) === rules.dailyLength && !denyDaily.has(w) && !ambiguous;
  };
  const daily = [...answers].filter((w) => dailyFit(w) && zipf.get(w) >= rules.dailyMinZipf);
  // Replacement candidates for reviewed future daily words: every daily-fit answer, most
  // frequent first (ties by spelling), so the pick is deterministic.
  const dailyReserve = [...answers]
    .filter((w) => dailyFit(w) && !scheduled.has(w))
    .sort((a, b) => (zipf.get(b) ?? 0) - (zipf.get(a) ?? 0) || (a < b ? -1 : a > b ? 1 : 0));
  // Proper nouns kept out of the guesses, per length (for the coverage report).
  for (const w of properNouns) if (!accepted.has(w)) report[letters(w)].properNounGuesses = (report[letters(w)].properNounGuesses || 0) + 1;
  return { accepted, answers, daily, dailyReserve, report, secondWitness };
}

/** Folds one readEntry result into the per-spelling metadata buildPools reads. */
function mergeEntry(lemmas, info) {
  const get = (w) => {
    if (!lemmas.has(w)) lemmas.set(w, { answerLemma: false, sensitive: false, plainSenses: 0, formOf: false, name: false });
    return lemmas.get(w);
  };
  if (info.homographOf) {
    const m = get(info.homographOf);
    // Only a capitalised entry (Ankara, Sibel): a proper noun unless a lower-case entry exists too.
    if (!info.word) m.proper = true;
    m.formOf ||= info.formOf;
    m.name ||= info.name;
    for (const base of info.baseOf || []) (m.tableOf ||= new Set()).add(base);
  }
  // A word that is also an inflected form of another lemma (yurt → yurdu). Which lemma matters:
  // only a common one makes it ambiguous (kırmızı is in the table of the rare noun kırmız).
  for (const form of info.forms || []) {
    const m = get(form);
    if (info.word && form !== info.word) (m.tableOf ||= new Set()).add(info.word);
  }
  if (info.word) {
    const m = get(info.word);
    m.sensitive ||= info.sensitive;
    m.hasEnglish ||= Boolean(info.answerLemma && info.hasEnglish);
    // A verb entry of its own (değişmek), not an inflected form: for the participle check.
    if (info.pos === 'verb' && /m[ae]k$/.test(info.word) && !info.formOf) m.verb = true;
    if (info.answerLemma) {
      m.answerLemma = true;
      m.plainSenses = Math.max(m.plainSenses, info.plainSenses);
    }
  }
}

/** Upper-cased (Turkish rules), sorted by code unit (the app binary-searches them), grouped by length. */
function groupByLength(words) {
  const groups = Object.fromEntries(LENGTHS.map((n) => [n, []]));
  for (const w of words) groups[letters(w)].push(upperTr(w));
  for (const n of LENGTHS) groups[n].sort();
  return groups;
}

function packGroups(groups) {
  return Object.fromEntries(LENGTHS.map((n) => [n, groups[n].join('')]));
}

function countByLength(groups) {
  return Object.fromEntries(LENGTHS.map((n) => [n, groups[n].length]));
}

/** Config lists: '#' comments, one or more words per line, NFC lower case (Turkish rules). */
/**
 * One entry per line (a line may hold a phrase): for the offensive list, where "otuz birci" is
 * one entry and must not block "otuz" (thirty). Phrases never match a single game word.
 */
function splitLines(text) {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/#.*/, '').trim())
    .filter((l) => l && !/\s/.test(l))
    .map((w) => nfc(w).replace(/I/g, 'ı').replace(/İ/g, 'i').toLocaleLowerCase('tr'));
}

function splitWords(text) {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/#.*/, '').trim())
    .filter(Boolean)
    .flatMap((l) => l.split(/\s+/))
    .map((w) => nfc(w).replace(/I/g, 'ı').replace(/İ/g, 'i').toLocaleLowerCase('tr'));
}

/**
 * Reviewed replacement of future daily words. Each entry names the day and the word
 * it replaces; days up to `after` have been published and never change. The new word is the
 * first unused candidate of the same length in `candidates` order (most frequent first), so a
 * rebuild gives the same schedule. Idempotent: an entry already applied is left as it is.
 * Returns the new word list and one record per entry.
 */
function replaceScheduled(words, start, replacements, candidates, after) {
  const out = [...words];
  const replaced = new Set(replacements.map((r) => r.word));
  const used = new Set(out);
  const records = [];
  for (const { day, word } of replacements) {
    if (!(day > after)) throw new Error(`day ${day} has been published (≤ ${after}); it cannot change`);
    const i = day - start;
    if (i < 0 || i >= out.length) throw new Error(`day ${day} is outside the schedule`);
    if (out[i] === word) {
      const n = [...word].length;
      const next = candidates.find((w) => [...w].length === n && !used.has(w) && !replaced.has(w));
      if (!next) throw new Error(`no unused ${n}-letter daily word to replace ${word}`);
      out[i] = next;
      used.add(next);
    } else if (out.includes(word)) {
      throw new Error(`${word} is scheduled on another day than ${day}`);
    }
    records.push({ day, replaced: word, by: out[i] });
  }
  return { words: out, records };
}

module.exports = {
  replaceScheduled,
  readEnglishWiktionaryEntry,
  mergeEnglishEntry,
  LENGTHS,
  LOWER,
  isCleanTurkishWord,
  upperTr,
  rejectReason,
  readEntry,
  parseAffixes,
  expandHunspell,
  unpackMsgpack,
  parseCbPack,
  makeBlocklist,
  buildPools,
  mergeEntry,
  groupByLength,
  packGroups,
  countByLength,
  splitLines,
  splitWords,
  shuffleSchedule: shared.shuffleSchedule,
  extendSchedule: shared.extendSchedule,
  sha256: shared.sha256,
};
