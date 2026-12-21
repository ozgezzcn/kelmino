#!/usr/bin/env node
/**
 * Practice difficulty tiers for both game languages.
 *
 *   node scripts/difficulty/build.js          build and write src/data/generated/difficulty.json
 *   node scripts/difficulty/build.js --check  rebuild in memory, fail if the committed file differs
 *
 * Inputs: the shipped answer lists (wordlists.json, wordlists-tr.json), the shipped definitions
 * (learning.json for English, bilingual-tr.json for Turkish) and wordfreq 3.1.1, pinned in
 * scripts/wordlists-tr/sources.json (the same wheel; English uses its large_en list). The word
 * lists themselves are only read: the output is one digit per answer, in list order.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

const core = require('./core');
const trCore = require('../wordlists-tr/core');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT_DIR = path.join(ROOT, 'src', 'data', 'generated');
const OUT = path.join(OUT_DIR, 'difficulty.json');
const CACHE = path.join(ROOT, '.cache', 'wordlists-tr');
const CHECK = process.argv.includes('--check');
const VERSION = 'difficulty-3';
const MEMBERS = { en: 'wordfreq/data/large_en.msgpack.gz', tr: 'wordfreq/data/small_tr.msgpack.gz' };

function fail(message) {
  console.error(`build-difficulty: ${message}`);
  process.exit(1);
}

const readJson = (file) => JSON.parse(fs.readFileSync(path.join(OUT_DIR, file), 'utf8'));
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

async function wordfreqWheel() {
  const sources = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'wordlists-tr', 'sources.json'), 'utf8'));
  const source = sources.sources.find((s) => s.id === 'wordfreq');
  if (!source) fail('wordfreq is not pinned in scripts/wordlists-tr/sources.json');
  const file = path.join(CACHE, source.file);
  if (!fs.existsSync(file)) {
    if (CHECK) fail(`${source.file} is not cached; run the build once without --check`);
    console.log(`downloading ${source.url}`);
    const response = await fetch(source.url, { redirect: 'follow' });
    if (!response.ok) fail(`wordfreq: HTTP ${response.status}`);
    fs.mkdirSync(CACHE, { recursive: true });
    fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  const buffer = fs.readFileSync(file);
  if (sha(buffer) !== source.sha256) fail(`wordfreq: sha256 does not match the pinned ${source.sha256}`);
  return buffer;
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

async function main() {
  const wheel = await wordfreqWheel();
  const zipf = (member) => trCore.parseCbPack(trCore.unpackMsgpack(zlib.gunzipSync(readZipMember(wheel, member))));
  const lists = { en: readJson('wordlists.json'), tr: readJson('wordlists-tr.json') };
  const learning = readJson('learning.json').words;
  const bilingualTr = readJson('bilingual-tr.json').words;
  const definition = {
    en: (w) => learning[w]?.[0]?.[1] ?? null,
    tr: (w) => bilingualTr[w]?.d?.[0]?.[1] ?? null,
  };

  const output = {
    version: VERSION,
    note: 'Practice difficulty: one digit per answer, in the order of the answer lists (1 Easy, 2 Normal, 3 Hard only). Pools nest: Easy ⊆ Normal ⊆ Hard. Built by scripts/difficulty/build.js; derived in part from wordfreq 3.1.1 (CC BY-SA 4.0).',
    rules: core.RULES,
    languages: {},
  };
  for (const language of ['en', 'tr']) {
    const frequencies = zipf(MEMBERS[language]);
    const built = core.buildTiers(lists[language].answers, language, (w) => ({ zipf: frequencies.get(w) ?? 0, definition: definition[language](w) }));
    output.languages[language] = { wordlistVersion: lists[language].version, totals: built.totals, counts: built.counts, tiers: built.tiers };
    console.log(`${language}: easy ${built.totals.easy}, normal ${built.totals.normal}, hard ${built.totals.hard}`);
  }

  const text = `${JSON.stringify(output, null, 1)}\n`;
  if (CHECK) {
    const committed = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (committed !== text) fail('src/data/generated/difficulty.json is out of date; run npm run build:difficulty');
    console.log('difficulty.json is up to date');
    return;
  }
  fs.writeFileSync(OUT, text);
  console.log(`wrote ${path.relative(ROOT, OUT)} (${Buffer.byteLength(text)} bytes)`);
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
