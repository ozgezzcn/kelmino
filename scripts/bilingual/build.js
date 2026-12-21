#!/usr/bin/env node
/**
 * Reproducible bilingual learning-data build: Turkish definitions, English ↔ Turkish
 * equivalents and example translations for the game's answer words only.
 *
 *   node scripts/bilingual/build.js          verify pinned sources, build, write
 *   node scripts/bilingual/build.js --check  rebuild in memory, fail if committed output differs
 *
 * The three Wiktionary extracts (≈620 MB compressed) stay in .cache/ and are streamed one at a
 * time, never loaded whole. Only the processed entries of answer words reach the app:
 *   src/data/generated/bilingual-tr.json  Turkish words (Turkish definitions, English meanings)
 *   src/data/generated/bilingual-en.json  English words (Turkish equivalents, example translations)
 *   src/data/generated/bilingual-manifest.json  sources, rules, coverage (not imported by the app)
 * English definitions stay in learning.json (Open English WordNet, scripts/learning).
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const readline = require('node:readline');
const crypto = require('node:crypto');

const core = require('./core');

const ROOT = path.resolve(__dirname, '..', '..');
const GENERATED = path.join(ROOT, 'src', 'data', 'generated');
const OUT = {
  tr: path.join(GENERATED, 'bilingual-tr.json'),
  en: path.join(GENERATED, 'bilingual-en.json'),
  manifest: path.join(GENERATED, 'bilingual-manifest.json'),
  review: path.join(__dirname, 'report', 'samples.json'),
};
const CHECK = process.argv.includes('--check');
const MAX = { definitions: 3, meanings: 3, groups: 4, glosses: 2 };

function fail(message) {
  console.error(`build-bilingual: ${message}`);
  process.exit(1);
}

const stableJson = (value) => `${JSON.stringify(value)}\n`;
const prettyJson = (value) => `${JSON.stringify(value, null, 2)}\n`;

async function verify(source) {
  const file = path.join(ROOT, source.cache);
  if (!fs.existsSync(file)) fail(`${source.cache} missing: download ${source.url} to it (see sources.json)`);
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  const digest = hash.digest('hex');
  if (digest !== source.sha256) fail(`${source.cache}: sha256 ${digest} does not match pinned ${source.sha256}`);
  return file;
}

async function* jsonLines(file, keep) {
  const rl = readline.createInterface({ input: fs.createReadStream(file).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  for await (const line of rl) if (keep(line)) yield JSON.parse(line);
}

function unpack(groups, lower) {
  const out = [];
  for (const [n, packed] of Object.entries(groups)) for (let i = 0; i < packed.length; i += Number(n)) out.push(lower(packed.slice(i, i + Number(n))));
  return out;
}

const pos = (p) => core.POS[p] || null;

async function main() {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'sources.json'), 'utf8'));
  const byId = Object.fromEntries(config.sources.map((s) => [s.id, s]));

  // --- word sets (answers only) ---
  const enAnswers = unpack(require(path.join(GENERATED, 'wordlists.json')).answers, core.lowerEn).sort();
  const trAnswers = unpack(require(path.join(GENERATED, 'wordlists-tr.json')).answers, core.lowerTr).sort();
  const enDaily = [...new Set(require(path.join(GENERATED, 'daily-schedule.json')).words.map(core.lowerEn))];
  const trDaily = [...new Set(require(path.join(GENERATED, 'daily-schedule-tr.json')).words.map(core.lowerTr))];
  const enSet = new Set(enAnswers);
  const trSet = new Set(trAnswers);
  const oewn = require(path.join(GENERATED, 'learning.json')).words;

  // --- pass 1: Turkish Wiktionary ---
  const lexicon = new Set(); // Turkish words, for the "is this text Turkish?" check
  const trRaw = new Map(); // Turkish answer → { senses, translations }
  const enGlossRaw = new Map(); // English answer → Turkish-explained senses
  for await (const e of jsonLines(await verify(byId['wiktionary-tr']), (l) => l.includes('"lang_code": "tr"') || l.includes('"lang_code": "en"'))) {
    if (e.lang_code === 'tr') {
      if (typeof e.word === 'string') lexicon.add(core.lowerTr(e.word));
      for (const f of e.forms || []) if (f && typeof f.form === 'string') lexicon.add(core.lowerTr(f.form));
      if (e.word !== core.lowerTr(e.word) || !trSet.has(e.word)) continue;
      const r = trRaw.get(e.word) || { senses: [], translations: [], entries: 0 };
      const entry = r.entries++;
      (e.senses || []).forEach((s, index) => r.senses.push({ pos: e.pos, gloss: (s.glosses || [])[0], tags: s.tags || [], examples: s.examples || [], entry, index }));
      for (const t of e.translations || []) if (t && t.lang_code === 'en') r.translations.push({ pos: e.pos, word: t.word, sense: t.sense || null, entry });
      trRaw.set(e.word, r);
    } else if (enSet.has(e.word)) {
      const r = enGlossRaw.get(e.word) || [];
      for (const s of e.senses || []) r.push({ pos: e.pos, gloss: (s.glosses || [])[0], tags: s.tags || [], examples: s.examples || [] });
      enGlossRaw.set(e.word, r);
    }
  }
  for (const w of trAnswers) lexicon.add(w);
  for (const w of unpack(require(path.join(GENERATED, 'wordlists-tr.json')).accepted, core.lowerTr)) lexicon.add(w);

  // --- pass 2: English Wiktionary, Turkish entries ---
  const enMeaningRaw = new Map(); // Turkish answer → English-explained senses
  for await (const e of jsonLines(await verify(byId['wiktionary-en-tr']), (l) => l.includes('"lang_code": "tr"'))) {
    if (e.lang_code !== 'tr' || typeof e.word !== 'string') continue;
    lexicon.add(core.lowerTr(e.word));
    if (!trSet.has(e.word)) continue;
    const r = enMeaningRaw.get(e.word) || [];
    for (const s of e.senses || []) r.push({ pos: e.pos, gloss: (s.glosses || [])[0], tags: s.tags || [], examples: s.examples || [] });
    enMeaningRaw.set(e.word, r);
  }

  // --- pass 3: English Wiktionary, English entries (translation tables into Turkish) ---
  // Every English entry's Turkish items are kept (small), so a spelling variant among the
  // answers (humor, labor: "American spelling of humour") can use its main spelling's table.
  const allTrans = new Map(); // English word → [{pos, sense, word, tags}]
  const variantOf = new Map(); // English answer → main spellings
  const turkishTranslation = (t) => t && (t.lang_code === 'tr' || t.code === 'tr') && typeof t.word === 'string';
  // Only regional / alternative spellings of the same word (humor ↔ humour); never a
  // pronunciation spelling, eye dialect or misspelling ("cheer": pronunciation spelling of chair).
  const SPELLING_VARIANT = /^(American|British|Commonwealth|Canadian|Australian|Oxford British|US|UK|Alternative|Standard)( and \w+)? spelling of\b/i;
  const TOP = /"word": "([a-z]+)", "lang": "English", "lang_code": "en"/;
  const keepLine = (l) => l.includes('"tr"') || (l.includes('alt_of') && enSet.has((TOP.exec(l) || [])[1]));
  for await (const e of jsonLines(await verify(byId['wiktionary-en']), keepLine)) {
    if (e.lang_code !== 'en' || typeof e.word !== 'string' || !/^[a-z]+$/.test(e.word)) continue;
    const r = allTrans.get(e.word) || [];
    for (const t of e.translations || []) if (turkishTranslation(t)) r.push({ pos: e.pos, sense: t.sense || null, word: t.word, tags: t.tags || [] });
    for (const s of e.senses || []) for (const t of s.translations || []) if (turkishTranslation(t)) r.push({ pos: e.pos, sense: t.sense || (s.glosses || [])[0] || null, word: t.word, tags: t.tags || [] });
    if (r.length) allTrans.set(e.word, r);
    if (enSet.has(e.word))
      for (const s of e.senses || [])
        if (SPELLING_VARIANT.test((s.glosses || [])[0] || '') && (s.tags || []).includes('alt-of'))
          for (const t of s.alt_of || []) if (t && /^[a-z]+$/.test(t.word || '')) variantOf.set(e.word, [...(variantOf.get(e.word) || []), t.word]);
  }
  const enTransRaw = new Map(); // English answer → [{pos, sense, word, via}]
  for (const word of enAnswers) {
    const own = allTrans.get(word) || [];
    const main = own.length ? null : (variantOf.get(word) || []).find((t) => allTrans.has(t));
    enTransRaw.set(word, own.length ? own : main ? allTrans.get(main).map((t) => ({ ...t, via: main })) : []);
  }
  allTrans.clear();

  const filtered = { trDefinitions: {}, trMeanings: {}, enGlosses: {}, enTranslations: {} };
  const count = (bucket, reason) => (bucket[reason] = (bucket[reason] || 0) + 1);

  // --- Turkish words ---
  const trOut = {};
  const mainPosMoved = [];
  const trMain = new Map(
    fs.readFileSync(path.join(__dirname, 'config', 'tr-main-equivalent.txt'), 'utf8').split(/\r?\n/)
      .filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.split('|').map((x) => x.trim())),
  );
  const mainSenseReviewed = [];
  const mainSenseCandidates = [];
  const mainSense = new Map(
    fs.readFileSync(path.join(__dirname, 'config', 'tr-main-sense.txt'), 'utf8').split(/\r?\n/)
      .filter((l) => l.trim() && !l.startsWith('#')).map((l) => { const [w, p, ...rest] = l.trim().split(/\s+/); return [w, { pos: p, prefix: rest.join(' ') }]; }),
  );
  const trStats = new Map();
  for (const word of trAnswers) {
    const raw = trRaw.get(word) || { senses: [], translations: [] };
    // Turkish definitions (Vikisözlük): Turkish text, plain senses first.
    let defs = [];
    for (const s of raw.senses) {
      const p = pos(s.pos);
      // Up to 400 characters: some main senses are long (kömür, 268); 21 answer senses are 261–400.
      const cleaned = core.cleanText(s.gloss, { max: 400 });
      const gloss = cleaned && core.trimDangling(cleaned);
      if (!p || !gloss) { count(filtered.trDefinitions, p ? 'empty-or-markup' : `pos-${s.pos}`); continue; }
      const q = core.senseQualities(gloss, s.tags, true);
      if (!q.ok) { count(filtered.trDefinitions, q.reason); continue; }
      if (core.selfReferencing(gloss, word, true)) { count(filtered.trDefinitions, 'self-reference'); continue; }
      if (!core.isTurkishText(gloss, lexicon)) { count(filtered.trDefinitions, 'not-turkish'); continue; }
      const example = s.examples.map((x) => core.readExample(x, { textTr: true, translationTr: false, lexicon })).find(Boolean) || null;
      defs.push({ pos: p, text: gloss, example: example && example.text, entry: s.entry, index: s.index, ...q });
    }
    defs = core.orderSenses(core.dedupe(defs, (d) => core.lowerTr(d.text)));
    // When Vikisözlük leads with a part of speech English Wiktionary does not list for the word
    // at all (sakar: a noun sense about a horse's blaze; English Wiktionary has only "clumsy"),
    // Vikisözlük's first sense of English Wiktionary's main part of speech moves first.
    const firstEn = (enMeaningRaw.get(word) || []).find((x) => pos(x.pos) && core.senseQualities(String(x.gloss || ''), x.tags, false).ok);
    const mainPos = firstEn && pos(firstEn.pos);
    const enPos = new Set((enMeaningRaw.get(word) || []).filter((x) => core.senseQualities(String(x.gloss || ''), x.tags, false).ok).map((x) => pos(x.pos)));
    if (mainPos && defs[0] && !enPos.has(defs[0].pos)) {
      const i = defs.findIndex((d) => d.pos === mainPos && !d.topical);
      if (i > 0) {
        defs.unshift(...defs.splice(i, 1));
        mainPosMoved.push(word);
      }
    }
    if (mainSense.has(word)) {
      const want = mainSense.get(word);
      const i = defs.findIndex((d) => d.pos === want.pos && !d.topical && (!want.prefix || core.lowerTr(d.text).startsWith(core.lowerTr(want.prefix))));
      if (i < 0) fail(`tr-main-sense.txt: ${word} has no plain ${want.pos} sense${want.prefix ? ` starting "${want.prefix}"` : ''}`);
      if (i > 0) defs.unshift(...defs.splice(i, 1));
      mainSenseReviewed.push(word);
    } else if (mainPos && defs[0] && defs[0].pos !== mainPos && defs.some((d) => d.pos === mainPos && !d.topical)) {
      // English Wiktionary leads with another part of speech that Vikisözlük also has: review aid.
      mainSenseCandidates.push(word);
    }
    defs = defs.slice(0, MAX.definitions);
    const main = defs[0] || null;

    // English meanings of the Turkish word (English Wiktionary), each with its own example pair.
    let meanings = [];
    for (const s of enMeaningRaw.get(word) || []) {
      const p = pos(s.pos);
      const gloss = core.cleanText(s.gloss, { max: 160 });
      if (!p || !gloss) { count(filtered.trMeanings, p ? 'empty-or-markup' : `pos-${s.pos}`); continue; }
      const q = core.senseQualities(gloss, s.tags, false);
      if (!q.ok) { count(filtered.trMeanings, q.reason); continue; }
      if (!core.isEnglishText(gloss)) { count(filtered.trMeanings, 'not-english'); continue; }
      const pair = s.examples.map((x) => core.readExample(x, { textTr: true, translationTr: false, lexicon })).find((x) => x && x.translation) || null;
      meanings.push({ pos: p, text: gloss, example: pair && pair.text, exampleTranslation: pair && pair.translation, source: 'ew', ...q });
    }
    meanings = core.orderSenses(core.dedupe(meanings, (m) => core.lowerEn(m.text)));
    // Vikisözlük translation table (word level, with its own sense labels).
    const tableAll = raw.translations.map((t) => ({ pos: pos(t.pos), word: core.readEquivalent(t.word, { tr: false }), sense: t.sense, entry: t.entry })).filter((t) => t.pos && t.word);
    const tableWords = core.dedupe(tableAll, (t) => `${t.pos}|${core.lowerEn(t.word)}`);

    // Alignment with the main Turkish definition: the Vikisözlük translations that belong to it
    // (same part of speech; a sense label shared with the definition, or no label at all on a
    // one-sense word), confirmed when English Wiktionary gives the same English word.
    let aligned = null;
    if (main) {
      // Which Vikisözlük translations belong to the main definition:
      //  - a sense label sharing words with it (any part of speech: yüz "sayı" → hundred);
      //  - an unlabelled table of the main definition's own entry, when the main definition is
      //    that entry's first sense (Wiktionary: one unlabelled table = the headword's main sense);
      //  - a word listed under every label of the entry (gül → rose for both "çalı" and "çiçek").
      const sameEntry = tableAll.filter((t) => t.entry === main.entry);
      const labels = new Set(sameEntry.map((t) => t.sense).filter(Boolean));
      const underEveryLabel = (t) => labels.size > 1 && [...labels].every((label) => sameEntry.some((x) => x.sense === label && core.lowerEn(x.word) === core.lowerEn(t.word)));
      //  A label that is just the headword ("[gözlük] spectacles") says nothing more: unlabelled.
      const unlabelled = (t) => !t.sense || core.lowerTr(t.sense) === word;
      const byLabel = tableAll.filter((t) => !unlabelled(t) && (core.labelMatches(t.sense, main.text, true) || (t.entry === main.entry && underEveryLabel(t))));
      const byPlace = tableAll.filter((t) => !t.sense && t.entry === main.entry && main.index === 0);
      // A table labelled with the headword itself: used like an unlabelled one only when its
      // words name one English meaning; naming several (hesap: arithmetic, bill, account), it
      // covers several senses and cannot say which is the main definition's.
      // It names the word itself, so it may sit in any of the word's entries (gece, doğum, beş: the
      // "[gece] night" table is filed under another part of speech). Tried: same entry only
      // lost 18 good matches and fixed none of the wrong ones.
      let byHeadword = tableAll.filter((t) => t.sense && unlabelled(t) && main.index === 0);
      const headwordHeads = new Set(byHeadword.map((t) => core.lowerEn(t.word)));
      if (meanings.filter((m) => core.glossHeads(m.text).some((h) => headwordHeads.has(h))).length > 1) byHeadword = [];
      const forMain = core.dedupe([...byLabel, ...byPlace, ...byHeadword], (t) => core.lowerEn(t.word));
      // Same part of speech as the definition (a noun and a numeral name the same thing: yüz).
      const posOk = (p) => p === main.pos || (main.pos === 'noun' && p === 'numeral') || (main.pos === 'numeral' && p === 'noun');
      // Vikisözlük files tables under any entry (yüz: "sayı → hundred" sits in the adjective entry):
      // the part of speech is checked on the English meaning instead.
      // The strongest evidence decides first: a matching label, then the main entry's unlabelled
      // table, then a headword-labelled table (hesap: "[aritmetik] arithmetic" before "[hesap] bill").
      for (const source of [byLabel, byPlace, byHeadword]) {
        const heads = new Set(source.map((t) => core.lowerEn(t.word)));
        aligned = meanings.find((m) => posOk(m.pos) && core.glossHeads(m.text).some((h) => heads.has(h))) || null;
        if (aligned) break;
      }
      // One ordinary sense in each source, same part of speech: they describe the same thing.
      const trPlain = defs.length === 1 && raw.senses.filter((x) => pos(x.pos) && !(x.tags || []).some((t) => core.EXCLUDED_TAGS.has(t))).length === 1;
      if (!aligned && trPlain && meanings.length === 1 && meanings[0].pos === main.pos) aligned = meanings[0];
      const forMainSamePos = forMain.filter((t) => posOk(t.pos));
      if (!aligned && forMainSamePos.length) {
        aligned = { pos: main.pos, text: forMainSamePos.map((t) => t.word).slice(0, 3).join(', '), example: null, exampleTranslation: null, source: 'tw' };
      }
    }
    // Reviewed choice (config/tr-main-equivalent.txt): the English meaning that belongs to the
    // main Turkish definition, named exactly as English Wiktionary gives it.
    // "-": the source gives no right English equivalent (haçlı → "cruciferous", a botany term): none shown.
    const noEquivalent = trMain.get(word) === '-';
    // "~": the equivalents are right for the word but none belongs to its main definition (lama: blade / llama).
    const notAligned = trMain.get(word) === '~';
    if (main && trMain.has(word) && !noEquivalent && !notAligned) {
      const pick = meanings.find((m) => m.text === trMain.get(word) && m.pos === main.pos);
      if (!pick) fail(`tr-main-equivalent.txt: ${word} has no ${main.pos} meaning "${trMain.get(word)}"`);
      aligned = pick;
    }
    if (noEquivalent || notAligned) aligned = null;
    const rest = noEquivalent ? [] : meanings.filter((m) => m !== aligned);
    let wordLevel = noEquivalent ? [] : rest.length
      ? rest
      : tableWords.length && !aligned
        ? core.dedupe(tableWords, (t) => t.pos).map((t) => ({ pos: t.pos, text: tableWords.filter((x) => x.pos === t.pos).map((x) => x.word).slice(0, 3).join(', '), source: 'tw' }))
        : [];
    wordLevel = wordLevel.slice(0, aligned ? MAX.meanings - 1 : MAX.meanings);

    const record = {};
    if (defs.length) record.d = defs.map((d) => [d.pos, d.text, core.z(d.example)]);
    const e = [];
    if (aligned) e.push([aligned.pos, aligned.text, core.z(aligned.example), core.z(aligned.exampleTranslation), aligned.source, 1]);
    for (const m of wordLevel) e.push([m.pos, m.text, core.z(m.example), core.z(m.exampleTranslation), m.source, 0]);
    if (e.length) record.e = e;
    if (record.d || record.e) trOut[word] = record;
    trStats.set(word, {
      definition: defs.length > 0,
      example: Boolean(main && main.example) || e.some((x) => x[2]),
      translatedExample: e.some((x) => x[3]),
      aligned: Boolean(aligned),
      wordLevel: !aligned && e.length > 0,
      equivalents: e.length ? e[0][1].split(/[,;] /).length : 0,
      sensesTranslated: e.length,
      sourceHad: (enMeaningRaw.get(word) || []).length + raw.translations.length > 0,
    });
  }

  // --- English words ---
  const enOut = {};
  // Reviewed main-sense equivalents: "word | exact sense label".
  const enMain = new Map(
    fs.readFileSync(path.join(__dirname, 'config', 'en-main-equivalent.txt'), 'utf8').split(/\r?\n/)
      .filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.split('|').map((x) => x.trim())).map(([w, label]) => [w, label.toLowerCase()]),
  );
  const enStats = new Map();
  for (const word of enAnswers) {
    const wn = (oewn[word] || [])[0] || null; // [pos, definition, example, ref]
    const wnPos = wn ? { n: 'noun', v: 'verb', a: 'adjective', r: 'adverb' }[wn[0]] : null;
    // Turkish equivalents, grouped by the English Wiktionary sense label.
    const groups = new Map();
    for (const t of enTransRaw.get(word) || []) {
      const p = pos(t.pos);
      const text = core.readEquivalent(t.word, { tr: true, lexicon });
      if (!p || !text) { count(filtered.enTranslations, p ? 'not-turkish-or-markup' : `pos-${t.pos}`); continue; }
      if (t.tags.some((x) => core.EXCLUDED_TAGS.has(x))) { count(filtered.enTranslations, 'tag'); continue; }
      if (p === 'verb' && !core.isTurkishVerb(text)) { count(filtered.enTranslations, 'verb-not-a-turkish-verb'); continue; }
      const key = `${p}|${t.sense || ''}`;
      const g = groups.get(key) || { pos: p, sense: t.sense ? core.cleanText(t.sense, { max: 120 }) : null, words: [] };
      if (!g.words.some((w) => core.lowerTr(w) === core.lowerTr(text))) g.words.push(text);
      groups.set(key, g);
    }
    // Turkish explanations of English senses (Vikisözlük), with example pairs.
    let glosses = [];
    for (const s of enGlossRaw.get(word) || []) {
      const p = pos(s.pos);
      const cleaned = core.cleanText(s.gloss, { max: 200 });
      const gloss = cleaned && core.trimDangling(cleaned);
      if (!p || !gloss) { count(filtered.enGlosses, p ? 'empty-or-markup' : `pos-${s.pos}`); continue; }
      const q = core.senseQualities(gloss, s.tags, true);
      if (!q.ok) { count(filtered.enGlosses, q.reason); continue; }
      if (!core.isTurkishText(gloss, lexicon)) { count(filtered.enGlosses, 'not-turkish'); continue; }
      const pair = s.examples.map((x) => core.readExample(x, { textTr: false, translationTr: true, lexicon })).find((x) => x && x.translation) || null;
      glosses.push({ pos: p, text: gloss, example: pair && pair.text, exampleTranslation: pair && pair.translation, ...q });
    }
    glosses = core.orderSenses(core.dedupe(glosses, (g) => core.lowerTr(g.text)));

    // Alignment with the main English definition (Open English WordNet): same part of speech
    // and a sense label sharing content words with the definition. Without that, the
    // equivalents are word level only.
    // Two labels with the same equivalents are one group for the card (bank: banka twice).
    const list = core.dedupe([...groups.values()], (g) => `${g.pos}|${g.words.map(core.lowerTr).join(',')}`);
    let aligned = null;
    if (wn) {
      let best = 0;
      // A number is a noun in WordNet and a numeral in Wiktionary (ten).
      const posFits = (p) => p === wnPos || (wnPos === 'noun' && p === 'numeral');
      for (const g of list) {
        if (!posFits(g.pos) || !g.sense || !core.labelMatches(g.sense, wn[1], false)) continue;
        const score = core.overlap(g.sense, wn[1], false);
        if (score > best) {
          best = score;
          aligned = g;
        }
      }
      // Reviewed choice (config/en-main-equivalent.txt): the group whose label is named belongs to
      // the main definition, whatever the word overlap says.
      // "-" means none of them does (the groups stay word level).
      if (enMain.has(word) && enMain.get(word) === '-') aligned = null;
      else if (enMain.has(word)) {
        const pick = list.find((g) => posFits(g.pos) && g.sense && g.sense.toLowerCase() === enMain.get(word));
        if (!pick) fail(`en-main-equivalent.txt: ${word} has no "${enMain.get(word)}" group of its main part of speech`);
        aligned = pick;
      }
      // One usable WordNet sense and one translation group of that part of speech.
      const samePos = list.filter((g) => posFits(g.pos));
      if (!aligned && !enMain.has(word) && (oewn[word] || []).length === 1 && samePos.length === 1) aligned = samePos[0];
    }
    // A Vikisözlük explanation of the same sense: it contains one of the aligned equivalents.
    const sameSense = aligned
      ? glosses.find((g) => g.pos === aligned.pos && aligned.words.some((w) => core.tokens(g.text, true).includes(core.lowerTr(w))))
      : null;
    // Word-level groups closest to the definition first (stable: Wiktionary order otherwise).
    // Then the main definition's part of speech before others.
    const closeness = (g) => (wn && g.sense ? core.overlap(g.sense, wn[1], false) : 0);
    const posFirst = (g) => (wnPos && g.pos === wnPos ? 1 : 0);
    const wordLevel = list
      .filter((g) => g !== aligned)
      .map((g, i) => [g, i])
      .sort((x, y) => closeness(y[0]) - closeness(x[0]) || posFirst(y[0]) - posFirst(x[0]) || x[1] - y[1])
      .map(([g]) => g)
      .slice(0, aligned ? MAX.groups - 1 : MAX.groups);

    const record = {};
    const t = [];
    if (aligned) t.push([aligned.pos, aligned.words.slice(0, 4).join(', '), core.z(sameSense && sameSense.example), core.z(sameSense && sameSense.exampleTranslation), 'ew', 1]);
    for (const g of wordLevel) t.push([g.pos, g.words.slice(0, 4).join(', '), 0, 0, 'ew', 0]);
    // No English Wiktionary translations at all: Vikisözlük's own Turkish explanations (word level).
    // A figurative explanation alone is no equivalent of the English word (trivial: "(mecaz) kıçı kırık").
    if (!t.length) for (const g of glosses.filter((x) => !x.figurative).slice(0, MAX.glosses)) t.push([g.pos, g.text, core.z(g.example), core.z(g.exampleTranslation), 'tw', 0]);
    if (t.length) record.t = t;
    if (t.length) enOut[word] = record;
    enStats.set(word, {
      definition: Boolean(wn),
      example: Boolean(wn && wn[2]),
      translatedExample: t.some((x) => x[3]),
      aligned: Boolean(aligned),
      wordLevel: !aligned && t.length > 0,
      equivalents: t.length ? t[0][1].split(', ').length : 0,
      sensesTranslated: t.length,
      sourceHad: (enTransRaw.get(word) || []).length + (enGlossRaw.get(word) || []).length > 0,
    });
  }

  // --- coverage ---
  const report = (words, stats, definitionName) => {
    const s = (w) => stats.get(w);
    const c = core.coverage(words, {
      translated: (w) => s(w).sensesTranslated > 0,
      exact: (w) => s(w).equivalents === 1,
      multiple: (w) => s(w).equivalents > 1 || s(w).sensesTranslated > 1,
      senseAligned: (w) => s(w).aligned,
      wordLevel: (w) => s(w).wordLevel,
      [definitionName]: (w) => s(w).definition,
      example: (w) => s(w).example,
      translatedExample: (w) => s(w).translatedExample,
      missing: (w) => !s(w).sensesTranslated && !s(w).definition,
      filtered: (w) => s(w).sourceHad && !s(w).sensesTranslated,
      ambiguous: (w) => !s(w).aligned && s(w).sensesTranslated > 1,
    });
    return c;
  };
  const coverageReport = {
    note: 'Counts are words (numerator) of total (denominator). translated: at least one equivalent in the other language; senseAligned: the first equivalent belongs to the main definition; wordLevel: equivalents shown apart from the definition; missing: neither a definition nor an equivalent; filtered: the source had material, all of it was filtered out; ambiguous: several equivalent groups, none aligned.',
    enDailyToTr: report(enDaily, enStats, 'englishDefinition'),
    trDailyToEn: report(trDaily, trStats, 'turkishDefinition'),
    enAnswersToTr: report(enAnswers, enStats, 'englishDefinition'),
    trAnswersToEn: report(trAnswers, trStats, 'turkishDefinition'),
  };

  const trText = stableJson({ version: config.version, words: trOut });
  const enText = stableJson({ version: config.version, words: enOut });
  const manifest = {
    note: 'Generated by scripts/bilingual/build.js. Do not edit by hand. Not imported by the app.',
    version: config.version,
    rules: config.rules,
    sources: config.sources.map(({ id, name, url, version, sha256, license, licenseUrl, use }) => ({ id, name, url, version, sha256, license, licenseUrl, use })),
    coverage: coverageReport,
    filtered,
    mainSenseMovedByPartOfSpeech: mainPosMoved.length,
    mainSenseReviewed: mainSenseReviewed.length,
    outputs: {
      'bilingual-tr.json': { sha256: core.sha256(trText), bytes: Buffer.byteLength(trText), words: Object.keys(trOut).length },
      'bilingual-en.json': { sha256: core.sha256(enText), bytes: Buffer.byteLength(enText), words: Object.keys(enOut).length },
    },
  };
  const manifestText = prettyJson(manifest);

  const outputs = [
    [OUT.tr, trText],
    [OUT.en, enText],
    [OUT.manifest, manifestText],
  ];
  if (CHECK) {
    const stale = outputs.filter(([file, text]) => !fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text);
    if (stale.length) fail(`out of date: ${stale.map(([f]) => path.relative(ROOT, f)).join(', ')}`);
    console.log('check ok: committed bilingual data matches a fresh build');
    return;
  }
  for (const [file, text] of outputs) fs.writeFileSync(file, text);
  fs.mkdirSync(path.dirname(OUT.review), { recursive: true });
  fs.writeFileSync(OUT.review, prettyJson({ note: 'Build-time review aid; not shipped.', mainPosMoved, mainSenseReviewed, mainSenseCandidates: mainSenseCandidates.map((w) => [w, trDaily.includes(w) ? 'daily' : 'answer', trOut[w] || null]), trDaily: trDaily.slice(0, 40).map((w) => [w, trOut[w] || null]), enDaily: enDaily.slice(0, 40).map((w) => [w, enOut[w] || null]) }));
  console.log(JSON.stringify(coverageReport, null, 1));
  console.log(`tr ${Buffer.byteLength(trText)} bytes, en ${Buffer.byteLength(enText)} bytes`);
}

main().catch((e) => fail(e.stack || String(e)));
