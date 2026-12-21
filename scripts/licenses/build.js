#!/usr/bin/env node
/**
 * Bundles every licence notice the app must carry into src/data/generated/licenses.json,
 * so the Settings → Licences screen can show the full texts offline.
 *
 *   node scripts/licenses/build.js          write the file
 *   node scripts/licenses/build.js --check  fail if the file is out of date
 *
 * Sources: licenses/ (word lists), assets/fonts/licenses/ (fonts) and the LICENSE file of
 * every runtime dependency in package.json, read from node_modules. Nothing is fetched.
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const out = path.join(root, 'src', 'data', 'generated', 'licenses.json');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8').replace(/\r\n/g, '\n').trim();

const wordLists = [
  {
    id: 'scowl',
    name: 'SCOWL',
    by: 'Kevin Atkinson and contributors',
    licence: 'SCOWL copyright notice (incl. Moby, WordNet, ENABLE, UKACD, Ispell notices)',
    use: 'Accepted guesses; spelling filter for answers',
    text: read('licenses', 'SCOWL-Copyright.txt'),
  },
  {
    id: '12dicts',
    name: '12dicts and AGID',
    by: 'Alan Beale; AGID © 2000 Kevin Atkinson',
    licence: 'Public domain (12dicts), AGID notice',
    use: 'Accepted guesses and answer selection',
    text: read('licenses', '12dicts-and-AGID.txt'),
  },
  {
    id: 'ldnoobw',
    name: 'LDNOOBW (English)',
    by: 'LDNOOBW contributors',
    licence: 'CC BY 4.0',
    use: 'Build-time filter only; the list itself is not included in the app',
    text: read('licenses', 'LDNOOBW-CC-BY-4.0.txt'),
  },
  {
    id: 'oewn',
    name: 'Open English WordNet 2026',
    by: 'The Open English WordNet team; derived from Princeton WordNet 3.1',
    licence: 'CC BY 4.0 and the WordNet License',
    use: 'Definitions and examples on result cards and in My words. Changes: only senses of game answers are kept, at most three per word, reordered and filtered for suitability; definitions are otherwise unchanged.',
    text: read('licenses', 'OEWN-CC-BY-4.0.txt') + '\n\n' + read('licenses', 'WordNet-License.txt'),
  },
  {
    id: 'wiktionary-tr',
    name: 'Vikisözlük (Turkish Wiktionary), via Wiktextract / kaikki.org',
    by: 'Vikisözlük contributors; extraction by Tatu Ylonen (Wiktextract)',
    licence: 'CC BY-SA 4.0',
    use: 'Turkish answers and daily words (headwords, parts of speech, categories); Turkish definitions and examples of Turkish answers; Turkish explanations and example translations of English answers; Vikisözlük translation tables. Changes: answers restricted to nouns, adjectives and adverbs of 3–10 Turkish letters, names, abbreviations, inflected forms and sensitive words removed, selected by frequency; meanings kept for answer words only, at most three senses, obsolete, dialectal, pejorative and similar senses removed, senses reordered, texts otherwise unchanged. The Turkish answer list, daily order and the meaning data built from it (src/data/generated/bilingual-tr.json, bilingual-en.json) are shared under CC BY-SA 4.0. Source: https://tr.wiktionary.org/ — https://kaikki.org/dictionary/downloads/tr/',
    text: read('licenses', 'CC-BY-SA-4.0.txt'),
  },
  {
    id: 'wiktionary-en',
    name: 'English Wiktionary, via Wiktextract / kaikki.org',
    by: 'Wiktionary contributors; extraction by Tatu Ylonen (Wiktextract)',
    licence: 'CC BY-SA 4.0',
    use: 'English meanings of Turkish answers with Turkish example sentences and their English translations (Turkish entries); Turkish translations of English answers (English entries, translation tables); second check of Turkish answers (inflected forms, variant spellings, usage labels). Changes: answer words only, at most three senses or four translation groups, obsolete, dialectal, pejorative and similar senses removed, translations grouped by sense and matched to the shown definition where the senses agree, texts otherwise unchanged. Shared under CC BY-SA 4.0 (src/data/generated/bilingual-tr.json, bilingual-en.json). Sources: https://en.wiktionary.org/ — https://kaikki.org/dictionary/Turkish/ — https://kaikki.org/dictionary/English/',
    text: read('licenses', 'CC-BY-SA-4.0.txt'),
  },
  {
    id: 'hunspell-tr',
    name: 'hunspell-tr (Turkish Data Depository)',
    by: 'Ali Safaya, Arda Göktoğan, Deniz Yuret, Emirhan Kurtuluş, Taner Sezer',
    licence: 'MPL 2.0',
    use: 'Turkish accepted guesses. Changes: suffix rules expanded into whole words, restricted to 3–10 Turkish letters, kept only when Vikisözlük or wordfreq also lists the word, offensive words removed. The modified list is covered by MPL 2.0; its source form is the file src/data/generated/wordlists-tr.json of Kelmino. Original source: https://github.com/tdd-ai/hunspell-tr',
    text: read('licenses', 'hunspell-tr-MPL-2.0.txt'),
  },
  {
    id: 'wordfreq',
    name: 'wordfreq 3.1.1 (English and Turkish frequencies)',
    by:
      'Robyn Speer; data from Wikipedia, OPUS OpenSubtitles 2018 (OpenSubtitles.org), SUBTLEX-US and SUBTLEX-UK by Marc Brysbaert et al. ' +
      '(freely available data, crr.ugent.be/programs-data/subtitle-frequencies), NewsCrawl, GlobalVoices, Google Books Ngrams ' +
      '(books.google.com/ngrams), the Leeds Internet Corpus, OSCAR, ParaCrawl, Twitter and Reddit',
    licence: 'CC BY-SA 4.0',
    use:
      'Turkish answers chosen by frequency and accepted guesses confirmed at build time. Practice levels (Easy, Normal, Hard): ' +
      'src/data/generated/difficulty.json ships one level digit per answer for English and Turkish, derived from wordfreq Zipf ' +
      'frequencies (large_en, small_tr) and from whether the learning data has a definition for the word; no frequency values ' +
      'ship. This adapted data is shared under CC BY-SA 4.0. Source: https://github.com/rspeer/wordfreq (doi:10.5281/zenodo.7199437)',
    text: read('licenses', 'CC-BY-SA-4.0.txt'),
  },
  {
    id: 'ldnoobw-tr',
    name: 'LDNOOBW (Turkish)',
    by: 'LDNOOBW contributors',
    licence: 'CC BY 4.0',
    use: 'Build-time filter only; the list itself is not included in the app',
    text: read('licenses', 'LDNOOBW-CC-BY-4.0.txt'),
  },
];

const fonts = [
  { id: 'sora', name: 'Sora', file: 'Sora-OFL.txt', use: 'Headings and tiles' },
  { id: 'inter', name: 'Inter', file: 'Inter-OFL.txt', use: 'Text' },
  { id: 'fraunces', name: 'Fraunces', file: 'Fraunces-OFL.txt', use: 'Solved-word highlight' },
].map((f) => ({ id: f.id, name: f.name, by: '', licence: 'SIL Open Font License 1.1', use: f.use, text: read('assets', 'fonts', 'licenses', f.file) }));

function packageEntry(name) {
  const dir = path.join(root, 'node_modules', ...name.split('/'));
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const file = fs.readdirSync(dir).find((f) => /^licen[sc]e(\.(md|txt))?$/i.test(f));
  return { id: `npm-${name}`, name, version: pkg.version, licence: pkg.license, text: file ? read('node_modules', ...name.split('/'), file) : null };
}

const deps = Object.keys(JSON.parse(read('package.json')).dependencies).sort();
const expoMit = packageEntry('expo').text;
const software = deps.map((name) => {
  const e = packageEntry(name);
  // expo-router ships without a LICENSE file; it is MIT by the same copyright holder as expo.
  const text = e.text ?? (e.licence === 'MIT' && name.startsWith('expo') ? expoMit : null);
  if (!text) throw new Error(`No licence text for ${name}`);
  return { id: e.id, name: `${name} ${e.version}`, by: '', licence: e.licence, use: '', text };
});
software.push(
  {
    id: 'react-navigation',
    name: 'React Navigation (bundled inside expo-router)',
    by: 'React Navigation contributors',
    licence: 'MIT',
    use: 'Navigation',
    text: expoMit.replace(/Copyright \(c\)[^\n]*/, 'Copyright (c) 2017 React Navigation Contributors'),
  },
  {
    id: 'wa-sqlite',
    name: 'wa-sqlite (bundled inside expo-sqlite, web only)',
    by: 'Roy T. Hashimoto',
    licence: 'MIT',
    use: 'Saving progress in the web version',
    text: expoMit.replace(/Copyright \(c\)[^\n]*/, 'Copyright (c) 2021–2023 Roy T. Hashimoto'),
  },
  {
    id: 'sqlite',
    name: 'SQLite',
    by: 'D. Richard Hipp and the SQLite developers',
    licence: 'Public domain',
    use: 'Saving progress on this device',
    text: 'The author disclaims copyright to this source code. In place of a legal notice, here is a blessing:\n\n    May you do good and not evil.\n    May you find forgiveness for yourself and forgive others.\n    May you share freely, never taking more than you give.\n\nSQLite is in the public domain. See https://sqlite.org/copyright.html',
  },
);

const data = {
  note: 'Generated by scripts/licenses/build.js. Do not edit.',
  modifications:
    'Kelmino’s word lists are a modified version of the lists above. English: restricted to A–Z words of 3–10 letters, upper-cased, names, abbreviations and contractions removed, offensive and sensitive words removed, and answers chosen by frequency band. Turkish: restricted to the 29 Turkish letters and 3–10 letters, upper-cased by Turkish rules, words with â, î or û left out, names, abbreviations and inflected forms removed from answers, offensive and sensitive words removed, and answers chosen by frequency.',
  groups: [
    { title: 'Word lists', items: wordLists },
    { title: 'Fonts', items: fonts },
    { title: 'Open-source software', items: software },
  ],
};
const json = `${JSON.stringify(data, null, 1)}\n`;

if (process.argv.includes('--check')) {
  const current = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
  if (current !== json) {
    console.error('licenses.json is out of date: run node scripts/licenses/build.js');
    process.exit(1);
  }
  console.log('licenses.json is up to date');
} else {
  fs.writeFileSync(out, json);
  console.log(`wrote ${path.relative(root, out)} (${json.length} bytes, ${data.groups.reduce((n, g) => n + g.items.length, 0)} notices)`);
}
