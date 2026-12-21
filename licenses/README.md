# Word list sources and licences

Kelmino's English word lists (`src/data/generated/wordlists.json`, `daily-schedule.json`) are
derived by `scripts/wordlists/build.js` from the pinned sources below and filtered by
Kelmino. The exact URLs, versions and SHA-256 checksums are in
`scripts/wordlists/sources.json` and `src/data/generated/manifest.json`.

| Source | Version | Licence | Used for | Licence text |
|---|---|---|---|---|
| SCOWL, Kevin Atkinson — http://wordlist.aspell.net/ | 2020.12.07 | SCOWL copyright notice (permission to use, copy, modify, distribute and sell; notices must be kept) incl. sub-source notices (Moby, WordNet 1.6, ENABLE, UKACD, Ispell…) | Accepted guesses; US-spelling filter for answers | `SCOWL-Copyright.txt` |
| 12dicts, Alan Beale — http://wordlist.aspell.net/12dicts/ | 6.0.2 | Public domain, acknowledgment requested; the 2+2+3 lists carry the AGID notice | Accepted guesses (3of6game); answer selection by frequency band (2+2+3frq) | `12dicts-and-AGID.txt` |
| LDNOOBW (en) — github.com/LDNOOBW | commit 5faf2ba | CC BY 4.0 | Build-time filter only; the list is not shipped | `LDNOOBW-CC-BY-4.0.txt` |

Modifications: words were restricted to A–Z, 3–10 letters, upper-cased; names,
abbreviations and contractions excluded via the source files' own categories; offensive
and sensitive words removed; answers chosen by frequency band. This is a modified
version of the original lists.

## In-app attribution text

> Word lists derived from SCOWL (© 2000–2018 Kevin Atkinson and contributors) and
> 12dicts by Alan Beale, including AGID (© 2000 Kevin Atkinson), and filtered with the
> LDNOOBW list (CC BY 4.0). Modified by Kelmino. Full notices: licenses/.

Not legal advice: have the notices reviewed before a commercial release.

## Turkish word lists

Kelmino's Turkish lists (`src/data/generated/wordlists-tr.json`, `daily-schedule-tr.json`)
are derived by `scripts/wordlists-tr/build.js` (`npm run build:wordlists:tr`) from the
pinned sources below. URLs, versions, SHA-256 checksums and every filter rule are in
`scripts/wordlists-tr/sources.json` and `src/data/generated/manifest-tr.json`. Only the
processed lists ship; no raw source file is in the app.

| Source | Version | Licence | Used for | Licence text |
|---|---|---|---|---|
| Turkish Wiktionary (Vikisözlük) contributors, via kaikki.org / wiktextract `tr-extract.jsonl.gz` | pinned SHA-256 (see sources.json) | CC BY-SA 4.0 (Wiktionary text licence) | Answer candidates: headword, part of speech, categories, sense tags, inflection-table forms. (Definition text ships separately in the bilingual data, below.) | `CC-BY-SA-4.0.txt` |
| English Wiktionary contributors, via kaikki.org / wiktextract `kaikki.org-dictionary-Turkish.jsonl.gz` | pinned SHA-256 (see sources.json) | CC BY-SA 4.0 | Build-time second check of answers: inflected forms, variant spellings, usage labels, single-source words. Nothing of it ships in the word lists. | `CC-BY-SA-4.0.txt` |
| hunspell-tr, tdd-ai — github.com/tdd-ai/hunspell-tr | commit 7302eca | MPL 2.0 | Accepted guesses (expanded word forms) | `hunspell-tr-MPL-2.0.txt` |
| wordfreq 3.1.1, Robyn Speer — `small_tr` data | 3.1.1 | CC BY-SA 4.0 (data) | Build-time frequency ranking; frequency values are not shipped. Also used for the practice levels (see *Practice difficulty data* below). | `CC-BY-SA-4.0.txt` |
| LDNOOBW (tr) — github.com/LDNOOBW | commit 5faf2ba | CC BY 4.0 | Build-time offensive-word filter only; not shipped | `LDNOOBW-CC-BY-4.0.txt` |

Modifications: NFC; Turkish lower/upper case (i/İ, ı/I); only the 29 letters of the
Turkish alphabet, 3–10 letters; phrases, apostrophes, hyphens and circumflex spellings
(â, î, û) excluded, never flattened; proper nouns, abbreviations, inflected-form entries,
obsolete and sensitive senses excluded; offensive words removed; reviewed deny/allow lists
in `scripts/wordlists-tr/config/`. Accepted guesses are hunspell-tr forms that a second
source (Wiktionary or wordfreq) also has. This is a modified version of the original data.

ShareAlike: the Turkish answer list and daily schedule are adapted from CC BY-SA 4.0 data
and are offered under CC BY-SA 4.0. MPL 2.0: the modified hunspell-tr word list is the
"Source Code Form" of a Covered Work; it ships in the app as `wordlists-tr.json`, and the
same file is published in this repository at `src/data/generated/wordlists-tr.json`, so
recipients can obtain it in that form.

### In-app attribution text (Turkish)

> Turkish word lists derived from Vikisözlük (Turkish Wiktionary, CC BY-SA 4.0), hunspell-tr
> by the Turkish Data Depository (tdd-ai, MPL 2.0) and wordfreq by Robyn Speer (CC BY-SA 4.0),
> filtered with the LDNOOBW list (CC BY 4.0). Modified by Kelmino. (Same text in the app:
> Settings → About, from `WORD_LIST_CREDITS`.)

## Practice difficulty data

`src/data/generated/difficulty.json` is built by `scripts/difficulty/build.js`
(`npm run build:difficulty`, checked by `npm run check:difficulty`). For every answer of the
English and Turkish word lists it stores one digit: 1 Easy, 2 Normal, 3 Hard only. Words are not
stored again; the digits follow the order of the answer lists. No frequency value ships.

| Source | Version | Licence | Used for | Licence text |
|---|---|---|---|---|
| wordfreq 3.1.1, Robyn Speer — `large_en` and `small_tr` data (pinned wheel, SHA-256 in `scripts/wordlists-tr/sources.json`) | 3.1.1 | CC BY-SA 4.0 (data) | Zipf frequency thresholds: Easy ≥ 4.0, Normal ≥ 3.0 | `CC-BY-SA-4.0.txt` |
| Open English WordNet, 2026 edition (learning data, below) | 2026 | CC BY 4.0 | Easy and Normal need an English definition that does not name the word itself | `OEWN-CC-BY-4.0.txt` |
| Vikisözlük (bilingual data, below) | pinned | CC BY-SA 4.0 | Easy and Normal need a Turkish definition that does not name the word itself | `CC-BY-SA-4.0.txt` |

wordfreq's English data comes from Wikipedia, OPUS OpenSubtitles 2018 (OpenSubtitles.org),
SUBTLEX-US and SUBTLEX-UK (Marc Brysbaert et al.; SUBTLEX is freely available data,
crr.ugent.be/programs-data/subtitle-frequencies), NewsCrawl, GlobalVoices, Google Books Ngrams
(books.google.com/ngrams), the Leeds Internet Corpus, OSCAR, ParaCrawl, Twitter and Reddit; its
Turkish data from Wikipedia, OpenSubtitles, web text and Twitter. wordfreq's code is Apache 2.0;
only data is used here.

ShareAlike: the level digits are adapted from CC BY-SA 4.0 data and are offered under
CC BY-SA 4.0. Easy also avoids answers with more than four same-length answers one letter apart
(3–5 letters). The rules and the version (`difficulty-1`) are inside the file.

## Bilingual learning data

Kelmino's meaning data for answer words (`src/data/generated/bilingual-tr.json`,
`bilingual-en.json`) is built by `scripts/bilingual/build.js` (`npm run build:bilingual`)
from three pinned Wiktionary extracts. URLs, versions, SHA-256 checksums, filter rules and
the coverage report are in `scripts/bilingual/sources.json` and
`src/data/generated/bilingual-manifest.json`. Only processed entries of answer words ship;
no raw extract is in the app. English definitions stay Open English WordNet (`learning.json`).

| Source | Version | Licence | Used for | Licence text |
|---|---|---|---|---|
| Vikisözlük (Turkish Wiktionary) contributors, via kaikki.org / wiktextract `tr-extract.jsonl.gz` | kaikki.org extract, pinned SHA-256 | CC BY-SA 4.0 | Turkish definitions and examples of Turkish words; Turkish explanations (with example translations) of English words; tr→en translation tables | `CC-BY-SA-4.0.txt` |
| English Wiktionary contributors, via kaikki.org / wiktextract `kaikki.org-dictionary-Turkish.jsonl.gz` | kaikki.org, Last-Modified 2026-10-30 | CC BY-SA 4.0 | English meanings of Turkish words with Turkish example sentences and their English translations; second check of Turkish answers | `CC-BY-SA-4.0.txt` |
| English Wiktionary contributors, via kaikki.org / wiktextract `kaikki.org-dictionary-English.jsonl.gz` | kaikki.org, Last-Modified 2026-10-30 | CC BY-SA 4.0 | Turkish translations of English words (translation tables, by sense) | `CC-BY-SA-4.0.txt` |

Wiktionary text is dual-licensed CC BY-SA 4.0 and GFDL; Kelmino uses it under CC BY-SA 4.0.
Wiktextract (the extraction software) is not distributed with the app.

Modifications: answer words only; reviewed main-sense order for a few words
(`scripts/bilingual/config/tr-main-sense.txt`); at most three senses or four translation groups per
word; obsolete, archaic, dialectal, rare, pejorative, offensive, slang, form-of and pointer
senses removed; markup, broken Unicode, self-references and text in the wrong language
removed; senses reordered (plain before figurative before technical); translations grouped
by sense and marked as belonging to the shown definition only where the senses agree
(otherwise shown apart as word-level equivalents); whitespace normalised. Texts are otherwise
unchanged. This is a modified version of the original data.

ShareAlike: `bilingual-tr.json` and `bilingual-en.json` are adapted from CC BY-SA 4.0 material
and are offered under CC BY-SA 4.0 (the licence of the data files, not of the app's code).

### Which file carries which licence

| File in the app | Licence |
|---|---|
| `src/data/generated/wordlists.json`, `daily-schedule.json` | SCOWL notice, 12dicts / AGID notice (`SCOWL-Copyright.txt`, `12dicts-and-AGID.txt`) |
| `src/data/generated/learning.json` | CC BY 4.0 + WordNet License (`OEWN-CC-BY-4.0.txt`, `WordNet-License.txt`) |
| `src/data/generated/wordlists-tr.json` | MPL 2.0 (hunspell-tr forms; `hunspell-tr-MPL-2.0.txt`) and CC BY-SA 4.0 (Vikisözlük-derived answers) |
| `src/data/generated/daily-schedule-tr.json` | CC BY-SA 4.0 |
| `src/data/generated/bilingual-tr.json`, `bilingual-en.json` | CC BY-SA 4.0 |
| `src/data/generated/difficulty.json` (practice levels) | CC BY-SA 4.0 (adapted from wordfreq data; `CC-BY-SA-4.0.txt`) |
| Fonts (`assets/fonts`) | SIL OFL 1.1 (`assets/fonts/licenses/`) |

### In-app attribution text (meanings)

> Turkish definitions and examples come from Vikisözlük (Turkish Wiktionary); English meanings
> of Turkish words, Turkish equivalents of English words and example translations come from
> English Wiktionary and Vikisözlük (Wiktionary contributors, CC BY-SA 4.0, extracted with
> Wiktextract by kaikki.org). … These adapted meanings are shared under CC BY-SA 4.0.
> (Settings → Licences → Credits → Definitions; full licence text under Word list sources.)
