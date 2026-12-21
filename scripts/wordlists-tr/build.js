#!/usr/bin/env node
/**
 * Reproducible Turkish word-list build.
 *
 *   node scripts/wordlists-tr/build.js                    download (cached), verify, build, write
 *   node scripts/wordlists-tr/build.js --check            rebuild in memory, fail if the committed output differs
 *   node scripts/wordlists-tr/build.js --extend-schedule  append unused answers to the Turkish daily schedule
 *
 * Every source is pinned by URL and SHA-256 (sources.json). Raw sources stay in
 * .cache/wordlists-tr/ (git-ignored) and never reach the app: only the generated JSON in
 * src/data/generated is imported. The English lists and schedule are not touched.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const readline = require('node:readline');

const core = require('./core');

const ROOT = path.resolve(__dirname, '..', '..');
const HERE = __dirname;
const CACHE = path.join(ROOT, '.cache', 'wordlists-tr');
const OUT = path.join(ROOT, 'src', 'data', 'generated');
const FILES = {
  wordlists: path.join(OUT, 'wordlists-tr.json'),
  schedule: path.join(OUT, 'daily-schedule-tr.json'),
  manifest: path.join(OUT, 'manifest-tr.json'),
  review: path.join(HERE, 'report', 'answers-review.json'),
};

const args = new Set(process.argv.slice(2));
const CHECK = args.has('--check');
const EXTEND = args.has('--extend-schedule');

function fail(message) {
  console.error(`build-wordlists-tr: ${message}`);
  process.exit(1);
}

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

async function pinned({ id, url, file, sha256 }) {
  fs.mkdirSync(CACHE, { recursive: true });
  const target = path.join(CACHE, file);
  if (!fs.existsSync(target)) {
    if (CHECK) fail(`${id}: ${file} is not cached; run the build once without --check`);
    console.log(`downloading ${url}`);
    const response = await fetch(url, { redirect: 'follow' });
    if (!response.ok) fail(`${id}: HTTP ${response.status}`);
    fs.writeFileSync(target, Buffer.from(await response.arrayBuffer()));
  }
  const actual = sha(fs.readFileSync(target));
  if (actual !== sha256) fail(`${id}/${file}: sha256 ${actual} does not match pinned ${sha256}`);
  return target;
}

/** One member of a zip file (stored or deflated), via the central directory. */
function readZipMember(buffer, wanted) {
  let eocd = buffer.length - 22;
  while (eocd >= 0 && buffer.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) fail('zip: end of central directory not found');
  const count = buffer.readUInt16LE(eocd + 10);
  let p = buffer.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    const method = buffer.readUInt16LE(p + 10);
    const size = buffer.readUInt32LE(p + 20);
    const nameLength = buffer.readUInt16LE(p + 28);
    const extraLength = buffer.readUInt16LE(p + 30);
    const commentLength = buffer.readUInt16LE(p + 32);
    const local = buffer.readUInt32LE(p + 42);
    const name = buffer.toString('utf8', p + 46, p + 46 + nameLength);
    if (name === wanted) {
      const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      const data = buffer.subarray(start, start + size);
      if (method === 0) return data;
      if (method === 8) return zlib.inflateRawSync(data);
      fail(`zip: method ${method}`);
    }
    p += 46 + nameLength + extraLength + commentLength;
  }
  return fail(`zip: ${wanted} not found`);
}

const stableJson = (value) => `${JSON.stringify(value, null, 2)}\n`;
const readConfig = (name) => core.splitWords(fs.readFileSync(path.join(HERE, 'config', name), 'utf8'));

/** Streams English Wiktionary's Turkish entries once: per spelling, lemma / form-of / restricted. */
async function readEnglishWiktionary(file) {
  const map = new Map();
  const rl = readline.createInterface({ input: fs.createReadStream(file).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.includes('"lang_code": "tr"')) continue;
    core.mergeEnglishEntry(map, core.readEnglishWiktionaryEntry(JSON.parse(line)));
  }
  return map;
}

/** Streams the Wiktionary extract once: lemma flags, guess words and the forms of offensive bases. */
async function readWiktionary(file, offensiveBases) {
  const lemmas = new Map();
  const words = new Set();
  const formsOf = new Map();
  const reasons = {};
  let entries = 0;
  const rl = readline.createInterface({ input: fs.createReadStream(file).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.includes('"lang_code": "tr"')) continue;
    const entry = JSON.parse(line);
    if (entry.lang_code !== 'tr') continue;
    entries++;
    const info = core.readEntry(entry);
    for (const w of info.guessWords) words.add(w);
    core.mergeEntry(lemmas, info);
    if (info.word) {
      if (offensiveBases.has(info.word)) formsOf.set(info.word, [...(formsOf.get(info.word) || []), ...info.guessWords]);
    }
    if (info.reason) reasons[info.reason] = (reasons[info.reason] || 0) + 1;
  }
  return { lemmas, words, formsOf, entries, reasons };
}

async function main() {
  const config = JSON.parse(fs.readFileSync(path.join(HERE, 'sources.json'), 'utf8'));
  const byId = Object.fromEntries(config.sources.map((s) => [s.id, s]));

  // --- sources (pinned) ---
  const wikiFile = await pinned(byId['wiktionary-tr']);
  const hun = {};
  for (const f of byId['hunspell-tr'].files) hun[f.file] = fs.readFileSync(await pinned({ id: 'hunspell-tr', ...f }), 'utf8');
  const wheel = fs.readFileSync(await pinned(byId.wordfreq));
  const ldnoobw = fs.readFileSync(await pinned(byId['ldnoobw-tr']), 'utf8');
  const enWikiFile = await pinned(byId['wiktionary-en-tr']);

  // --- filters ---
  // LDNOOBW is one entry per line (phrases included); our extra list is words separated by spaces.
  const offensiveBases = new Set([...core.splitLines(ldnoobw), ...core.splitWords(fs.readFileSync(path.join(HERE, 'config', 'offensive-extra.txt'), 'utf8'))]);
  const wiki = await readWiktionary(wikiFile, offensiveBases);
  const blocked = core.makeBlocklist(offensiveBases, wiki.formsOf, readConfig('guess-allow.txt'));
  const hunspell = core.expandHunspell(hun['tr_TR.dic'], core.parseAffixes(hun['tr_TR.aff']));
  const enWiktionary = await readEnglishWiktionary(enWikiFile);
  // Reviewed replacements of future daily words (config/schedule-replace.txt): "after <day>"
  // protects published days; "<day> <word>" lines name the words to replace.
  const replaceLines = fs.readFileSync(path.join(HERE, 'config', 'schedule-replace.txt'), 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const publishedThrough = Number((replaceLines.find((l) => l.startsWith('after ')) || '').slice(6));
  if (!Number.isInteger(publishedThrough)) fail('schedule-replace.txt needs an "after <day>" line');
  const replacements = replaceLines.filter((l) => !l.startsWith('after ')).map((l) => { const [day, word] = l.split(/\s+/); return { day: Number(day), word: core.upperTr(word) }; });
  // Published daily words stay answers whatever later rules say (flagged in the report instead);
  // a word listed for replacement is no longer protected.
  const replacedWords = new Set(replacements.map((r) => r.word));
  const scheduled = fs.existsSync(FILES.schedule)
    ? new Set(JSON.parse(fs.readFileSync(FILES.schedule, 'utf8')).words.filter((w) => !replacedWords.has(w)).map((w) => w.replace(/I/g, 'ı').replace(/İ/g, 'i').toLocaleLowerCase('tr')))
    : new Set();
  const zipf = core.parseCbPack(core.unpackMsgpack(zlib.gunzipSync(readZipMember(wheel, byId.wordfreq.member))));

  const { accepted, answers, daily, dailyReserve, report, secondWitness } = core.buildPools({
    lemmas: wiki.lemmas,
    wiktionaryWords: wiki.words,
    hunspell,
    zipf,
    blocked,
    denyAnswers: new Set(readConfig('deny-answers.txt')),
    denyDaily: new Set(readConfig('deny-daily.txt')),
    dailyAllow: new Set(readConfig('daily-allow.txt')),
    answerAllow: new Set(readConfig('answer-allow.txt')),
    rules: config.rules,
    enWiktionary,
    scheduled,
  });
  const acceptedGroups = core.groupByLength(accepted);
  const answerGroups = core.groupByLength(answers);
  const wordlists = { version: config.wordlistVersion, accepted: core.packGroups(acceptedGroups), answers: core.packGroups(answerGroups) };
  const wordlistsText = stableJson(wordlists);

  // --- daily schedule: append-only, never regenerated from scratch ---
  const dailyUpper = daily.map(core.upperTr);
  const answerSet = new Set(Object.values(answerGroups).flat());
  let schedule;
  let scheduleReplacements = [];
  if (fs.existsSync(FILES.schedule)) {
    schedule = JSON.parse(fs.readFileSync(FILES.schedule, 'utf8'));
    const swapped = core.replaceScheduled(schedule.words, schedule.start, replacements, dailyReserve.map(core.upperTr), publishedThrough);
    schedule = { ...schedule, words: swapped.words };
    scheduleReplacements = swapped.records;
    const lost = schedule.words.filter((w) => !answerSet.has(w));
    if (lost.length) fail(`scheduled Turkish daily words are no longer answers: ${lost.join(', ')}`);
    if (EXTEND) schedule = { ...schedule, words: core.extendSchedule(schedule.words, dailyUpper, config.scheduleSeed) };
  } else {
    schedule = { version: config.scheduleVersion, start: config.scheduleStart, words: core.shuffleSchedule(dailyUpper, config.scheduleSeed) };
  }
  const repeats = schedule.words.length - new Set(schedule.words).size;
  if (repeats) fail(`schedule repeats ${repeats} words`);
  const scheduleText = stableJson(schedule);

  // --- review material: zipf of answers (for the human sample check; not imported by the app) ---
  const review = {
    note: 'Build-time review aid: answers with their wordfreq Zipf value. Not shipped and not imported by the app.',
    secondWitness: secondWitness.map(([w, why, z]) => `${w} ${why} ${z}`),
    answers: Object.fromEntries(core.LENGTHS.map((n) => [n, answerGroups[n].map((w) => [w, zipf.get(w.replace(/I/g, 'ı').replace(/İ/g, 'i').toLocaleLowerCase('tr'))])])),
  };
  const reviewText = stableJson(review);

  const count = (set) => Object.fromEntries(core.LENGTHS.map((n) => [n, [...set].filter((w) => [...w].length === n).length]));
  const manifest = {
    note: 'Generated by scripts/wordlists-tr/build.js. Do not edit by hand.',
    wordlistVersion: wordlists.version,
    scheduleVersion: schedule.version,
    rules: config.rules,
    sources: config.sources.map(({ id, name, version, url, files, sha256, license, use }) => ({ id, name, version, url, files, sha256, license, use })),
    counts: {
      wiktionaryTurkishEntries: wiki.entries,
      wiktionaryCleanWords: wiki.words.size,
      wiktionaryAnswerLemmasByLength: count([...wiki.lemmas].filter(([, v]) => v.answerLemma).map(([w]) => w)),
      hunspellFormsByLength: count(hunspell.forms),
      wordfreqWords: zipf.size,
      accepted: core.countByLength(acceptedGroups),
      answers: core.countByLength(answerGroups),
      dailyCandidates: daily.length,
      dailyScheduleDays: schedule.words.length,
      scheduleReplacements,
      answerReport: report,
      wiktionaryEntryReasons: wiki.reasons,
      englishWiktionaryTurkishSpellings: enWiktionary.size,
    },
    outputs: {
      'wordlists-tr.json': { sha256: core.sha256(wordlistsText), bytes: Buffer.byteLength(wordlistsText) },
      'daily-schedule-tr.json': { sha256: core.sha256(scheduleText), bytes: Buffer.byteLength(scheduleText) },
    },
  };
  const manifestText = stableJson(manifest);

  const outputs = [
    [FILES.wordlists, wordlistsText],
    [FILES.schedule, scheduleText],
    [FILES.manifest, manifestText],
    [FILES.review, reviewText],
  ];
  if (CHECK) {
    // The review report is a local aid (git-ignored): only the shipped files are compared.
    const stale = outputs.filter(([file]) => file !== FILES.review).filter(([file, text]) => !fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text);
    if (stale.length) fail(`out of date: ${stale.map(([f]) => path.relative(ROOT, f)).join(', ')}`);
    console.log('check ok: committed Turkish word lists match a fresh build');
    return;
  }
  fs.mkdirSync(path.dirname(FILES.review), { recursive: true });
  for (const [file, text] of outputs) fs.writeFileSync(file, text);
  console.log(JSON.stringify(manifest.counts.answers), JSON.stringify(manifest.counts.accepted), `daily ${schedule.words.length}`, `${Buffer.byteLength(wordlistsText)} bytes`);
}

main().catch((e) => fail(e.stack || String(e)));
