#!/usr/bin/env node
/**
 * Reproducible word-list build.
 *
 *   node scripts/wordlists/build.js          download (cached), verify, build, write
 *   node scripts/wordlists/build.js --check  rebuild in memory, fail if the committed output differs
 *   node scripts/wordlists/build.js --extend-schedule   append unused answers to the daily schedule
 *
 * Sources are pinned by URL and SHA-256 in sources.json; a changed upstream file stops the
 * build instead of silently changing the word lists. Raw sources stay in .cache/ (git-ignored)
 * and never reach the app bundle: only the generated JSON in src/data/generated is imported.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

const core = require('./core');

const ROOT = path.resolve(__dirname, '..', '..');
const HERE = __dirname;
const CACHE = path.join(ROOT, '.cache', 'wordlists');
const OUT = path.join(ROOT, 'src', 'data', 'generated');
const FILES = {
  wordlists: path.join(OUT, 'wordlists.json'),
  schedule: path.join(OUT, 'daily-schedule.json'),
  manifest: path.join(OUT, 'manifest.json'),
};

const args = new Set(process.argv.slice(2));
const CHECK = args.has('--check');
const EXTEND = args.has('--extend-schedule');

function fail(message) {
  console.error(`build-wordlists: ${message}`);
  process.exit(1);
}

function fileSha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

async function fetchPinned(source) {
  fs.mkdirSync(CACHE, { recursive: true });
  const file = path.join(CACHE, source.file);
  if (!fs.existsSync(file)) {
    console.log(`downloading ${source.url}`);
    const response = await fetch(source.url, { redirect: 'follow' });
    if (!response.ok) fail(`${source.id}: HTTP ${response.status}`);
    fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  const actual = fileSha256(file);
  if (actual !== source.sha256) fail(`${source.id}: sha256 ${actual} does not match pinned ${source.sha256}`);
  return fs.readFileSync(file);
}

/** Minimal ustar reader: returns the requested members as latin1 text. */
function readTarGz(buffer, wanted) {
  const tar = zlib.gunzipSync(buffer);
  const out = new Map();
  for (let offset = 0; offset + 512 <= tar.length; ) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;
    const field = (start, length) => header.toString('latin1', start, start + length).replace(/\0.*$/s, '');
    const name = [field(345, 155), field(0, 100)].filter(Boolean).join('/');
    const size = parseInt(field(124, 12).trim() || '0', 8);
    const type = field(156, 1);
    if ((type === '0' || type === '') && wanted.has(name)) {
      out.set(name, tar.toString('latin1', offset + 512, offset + 512 + size));
    }
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

/** Minimal zip reader (stored or deflated members) via the central directory. */
function readZip(buffer, wanted) {
  let eocd = buffer.length - 22;
  while (eocd >= 0 && buffer.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) fail('zip: end of central directory not found');
  const count = buffer.readUInt16LE(eocd + 10);
  let pointer = buffer.readUInt32LE(eocd + 16);
  const out = new Map();
  for (let i = 0; i < count; i++) {
    const method = buffer.readUInt16LE(pointer + 10);
    const compressedSize = buffer.readUInt32LE(pointer + 20);
    const nameLength = buffer.readUInt16LE(pointer + 28);
    const extraLength = buffer.readUInt16LE(pointer + 30);
    const commentLength = buffer.readUInt16LE(pointer + 32);
    const localOffset = buffer.readUInt32LE(pointer + 42);
    const name = buffer.toString('utf8', pointer + 46, pointer + 46 + nameLength);
    if (wanted.has(name)) {
      const localName = buffer.readUInt16LE(localOffset + 26);
      const localExtra = buffer.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localName + localExtra;
      const data = buffer.subarray(start, start + compressedSize);
      const raw = method === 0 ? data : method === 8 ? zlib.inflateRawSync(data) : fail(`zip: method ${method}`);
      out.set(name, raw.toString('latin1'));
    }
    pointer += 46 + nameLength + extraLength + commentLength;
  }
  return out;
}

function need(map, name) {
  const value = map.get(name);
  if (value === undefined) fail(`missing source member ${name}`);
  return value;
}

function readConfigList(name) {
  return core.splitWords(fs.readFileSync(path.join(HERE, 'config', name), 'utf8'));
}

function stableJson(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

async function main() {
  const config = JSON.parse(fs.readFileSync(path.join(HERE, 'sources.json'), 'utf8'));
  const byId = Object.fromEntries(config.sources.map((s) => [s.id, s]));

  // --- SCOWL: word files only (names, abbreviations, contractions live in separate files) ---
  const scowl = byId.scowl;
  const scowlNames = [];
  for (const variety of scowl.acceptedVarieties)
    for (const level of scowl.levels.filter((l) => l <= scowl.maxAcceptedLevel))
      scowlNames.push(`${scowl.root}/final/${variety}-words.${level}`);
  const scowlFiles = readTarGz(await fetchPinned(scowl), new Set(scowlNames));
  const acceptedSources = [];
  const commonUs = new Set();
  for (const name of scowlFiles.keys()) {
    const words = core.cleanWords(core.splitLines(scowlFiles.get(name)));
    acceptedSources.push(...words);
    const [, variety, level] = /\/([a-z_]+)-words\.(\d+)$/.exec(name);
    if (scowl.answerVarieties.includes(variety) && Number(level) <= scowl.maxAnswerLevel)
      words.forEach((w) => commonUs.add(w));
  }

  // --- 12dicts: game list widens guesses; frequency-banded lemmas choose answers ---
  const dicts = byId['12dicts'];
  const dictFiles = readZip(await fetchPinned(dicts), new Set([dicts.gameList, dicts.frequencyList]));
  acceptedSources.push(...core.cleanWords(core.splitLines(need(dictFiles, dicts.gameList))));
  const bands = core.parseFrequencyBands(need(dictFiles, dicts.frequencyList));

  // --- Offensive-word filter (build-time input only; never shipped) ---
  const offensive = [
    ...core.splitLines((await fetchPinned(byId.ldnoobw)).toString('utf8')),
    ...readConfigList('offensive-extra.txt'),
  ];

  const pools = core.buildPools({
    acceptedSources,
    commonUs,
    bands,
    maxAnswerBand: config.rules.maxAnswerBand,
    offensive,
    guessAllow: readConfigList('guess-allow.txt'),
    denyAnswers: readConfigList('deny-answers.txt'),
  });

  const accepted = core.groupByLength(pools.accepted);
  const answers = core.groupByLength(pools.answers);
  const wordlists = {
    version: config.wordlistVersion,
    accepted: core.packGroups(accepted),
    answers: core.packGroups(answers),
  };
  const wordlistsText = stableJson(wordlists);

  // --- Daily schedule: append-only, never regenerated from scratch ---
  const denyDaily = new Set(readConfigList('deny-daily.txt'));
  const dailyCandidates = answers[5].filter(
    (w) => (bands.get(w.toLowerCase()) ?? Infinity) <= config.rules.maxDailyBand && !denyDaily.has(w.toLowerCase()),
  );
  let schedule;
  if (fs.existsSync(FILES.schedule)) {
    schedule = JSON.parse(fs.readFileSync(FILES.schedule, 'utf8'));
    const answerSet = new Set(answers[5]);
    const lost = schedule.words.filter((w) => !answerSet.has(w));
    if (lost.length) fail(`scheduled daily words are no longer answers: ${lost.join(', ')}`);
    if (EXTEND) schedule = { ...schedule, words: core.extendSchedule(schedule.words, dailyCandidates, config.scheduleSeed) };
  } else {
    schedule = { version: config.scheduleVersion, words: core.shuffleSchedule(dailyCandidates, config.scheduleSeed) };
  }
  const scheduleText = stableJson(schedule);

  const manifest = {
    note: 'Generated by scripts/wordlists/build.js. Do not edit by hand.',
    wordlistVersion: config.wordlistVersion,
    scheduleVersion: schedule.version,
    rules: config.rules,
    sources: config.sources.map(({ id, name, version, url, sha256, license, licenseUrl, homepage, use }) => ({
      id, name, version, url, sha256, license, licenseUrl, homepage, use,
    })),
    counts: {
      accepted: core.countByLength(accepted),
      answers: core.countByLength(answers),
      acceptedTotal: pools.accepted.size,
      answersTotal: pools.answers.size,
      dailyScheduleDays: schedule.words.length,
    },
    outputs: {
      'wordlists.json': { sha256: core.sha256(wordlistsText), bytes: Buffer.byteLength(wordlistsText) },
      'daily-schedule.json': { sha256: core.sha256(scheduleText), bytes: Buffer.byteLength(scheduleText) },
    },
  };
  const manifestText = stableJson(manifest);

  if (CHECK) {
    const differs = [
      [FILES.wordlists, wordlistsText],
      [FILES.schedule, scheduleText],
      [FILES.manifest, manifestText],
    ].filter(([file, text]) => !fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text);
    if (differs.length) fail(`output differs from a fresh build: ${differs.map(([f]) => path.basename(f)).join(', ')}`);
    console.log('check ok: committed word lists match a fresh build');
    return;
  }

  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(FILES.wordlists, wordlistsText);
  fs.writeFileSync(FILES.schedule, scheduleText);
  fs.writeFileSync(FILES.manifest, manifestText);
  console.log(JSON.stringify(manifest.counts, null, 2));
}

main().catch((error) => fail(error.stack ?? String(error)));
