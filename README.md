<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.png">
  <img alt="Kelmino: Find the word. Keep the word. Three phone screens: the home screen, a daily puzzle with a faint revealed letter, and the learning card for a solved word" src="docs/images/hero-light.png">
</picture>

# Kelmino

Kelmino is an offline-first word puzzle and vocabulary learning app built with React Native, Expo and TypeScript. Play a daily word in English or Turkish, practise at three difficulty levels with optional hints, and keep every word you solve as a learning card for later review.

**[Live demo](https://kelmino.kesfiyat.workers.dev)** · runs in the browser, no account needed. Progress is stored in your browser.

## What it does

- **Daily challenge.** One five-letter word a day per game language, with six attempts. Every player gets the same word on the same UTC day.
- **Practice at three levels.** Words of 3 to 10 letters, with six to eight attempts depending on length. Easy uses common words, Normal widens the pool, Hard plays the full answer list.
- **Hints you choose to use.** Reveal a letter, remove up to three letters from the keyboard, or read a meaning hint. Hints are free, limited per game and never used automatically.
- **Mino.** A small mascot comments on what the board already shows, points out a hint when you seem stuck, and explains faint letters the first time they appear. It never gives away a hidden letter.
- **Two independent languages.** The interface and the game can each be English or Turkish, in any combination. A Turkish speaker can play English words with Turkish hints and cards, and the other way round.
- **Keep the word.** The result screen shows a learning card: the meaning in your interface language, a definition, an example and its translation where the data has them. Save the word with one tap.
- **Flashcards.** Saved words come back as flashcards. Words you are still learning come first, then the ones you have not seen for the longest time.
- **Statistics and streaks** for each game language, plus game history and a spoiler-free result to share.
- **Works offline.** Word lists, daily schedules, definitions and translations ship with the app. There are no accounts, no network requests during play and no analytics.

## Screenshots

Captured from the running app on Expo web in a 390 × 844 phone viewport. They are not native device screenshots.

<p>
  <img src="docs/images/home-light.png" width="250" alt="Home screen with today's puzzle, practice levels and saved words">
  <img src="docs/images/hints-panel.png" width="250" alt="The hints panel during a daily puzzle: reveal a letter, remove letters and a meaning hint, with what each one does">
  <img src="docs/images/reveal-faint-letter.png" width="250" alt="A revealed letter shown faintly in the row being typed, and Mino explaining that faint letters should be typed too">
</p>
<p>
  <img src="docs/images/meaning-hint.png" width="250" alt="Meaning hint for a Turkish word: its Turkish definition, with the interface in English">
  <img src="docs/images/game-turkish.png" width="250" alt="A Turkish daily puzzle with the Turkish keyboard, including Ç, Ğ, I, İ, Ö, Ş and Ü">
  <img src="docs/images/card-turkish-word.png" width="250" alt="Result screen for the Turkish word güneş with its English equivalent, Turkish definition and a translated example">
</p>
<p>
  <img src="docs/images/practice-levels.png" width="250" alt="Practice sheet with Easy, Normal and Hard levels and word lengths from 3 to 10">
  <img src="docs/images/words.png" width="250" alt="Saved words with meanings, search and filters">
  <img src="docs/images/review.png" width="250" alt="A flashcard showing the meaning of a saved word">
</p>
<p>
  <img src="docs/images/stats.png" width="250" alt="Statistics with streaks, win rate and guess distribution">
  <img src="docs/images/home-dark-turkish-ui.png" width="250" alt="Home screen in dark mode with the Turkish interface">
</p>

## How a game works

Each guess colours its letters: right letter in the right place, right letter in another place, or not in the word. Repeated letters are counted exactly. For the answer `SPEED` and the guess `EERIE`, the first two E's are marked as present and the third as absent, because the answer has only two.

| | Daily | Easy | Normal | Hard |
|---|---|---|---|---|
| Words | the day's word | common words | wider pool | full answer list |
| First letter | — | given at the start (3–7 letters), offered free (8–10) | — | — |
| Reveal a letter | 1 | 2 up to 5 letters, then 1 | 1 | — |
| Remove letters (up to 3 each) | 1 | 2 up to 5 letters, then 1 | 1 | — |
| Meaning hint | 1 | 1 | 1 | — |

A revealed or already-correct letter appears faintly in the row you are typing. It is a reminder, not part of the guess: you still type the whole word. Hint use is shown on the result screen and in the statistics, never as a penalty.

The meaning hint is a short equivalent or definition. When the game and interface languages differ, it is a translation into the interface language where a reliable one exists; otherwise it is a definition in the word's own language, with the answer masked. Before you use it, the hints panel tells you which kind you will get, without showing the content. Once opened, it shows the same text again for that game, even if you change the interface language later.

## Architecture

```mermaid
flowchart TD
  UI["Screens and components<br/>src/app, src/components"]
  F["Feature services and hooks<br/>src/features"]
  S["State<br/>src/store (Zustand)"]
  P["Persistence<br/>src/persistence (SQLite)"]
  D["Offline data access<br/>src/data"]
  E["Game engine<br/>src/game (pure TypeScript)"]
  G[("Generated data<br/>src/data/generated")]
  B["Data pipeline<br/>scripts/ (Node, build time)"]

  UI --> F
  UI --> S
  UI --> D
  UI --> E
  UI -. types only .-> P
  F --> S
  F --> P
  F --> D
  F --> E
  S --> E
  S --> D
  P --> E
  D --> E
  D --> G
  B -. generates .-> G
```

Arrows point from a module to the modules it imports. The game engine in `src/game` is plain TypeScript, and an ESLint rule keeps React, Expo, Zustand and the rest of the app out of it. Feature services connect the engine, the stores and SQLite; screens work through those services and hooks. Persistence depends on the engine at runtime, because stored games are validated and their letter feedback is re-derived when they load. The data pipeline runs at build time only.

**Game engine.** Rules, evaluation, the daily schedule, streaks, statistics and hints are pure functions with no I/O ([`src/game`](src/game)). Turkish case mapping (`i/İ`, `ı/I`) and NFC normalisation are handled per language ([`src/game/language.ts`](src/game/language.ts)).

**Deterministic daily schedule.** A puzzle number counts UTC days from a fixed epoch, so it means the same day on every device and in every time zone. Schedules are frozen, versioned word lists, and the version is part of each puzzle id ([`src/game/daily.ts`](src/game/daily.ts)).

**SQLite persistence (schema v4).** One connection and one queue serialise every statement. Each migration runs in a transaction with its `PRAGMA user_version` bump, and a guess is written in the same transaction as the result it produces. A game in progress is saved after every guess with a reserved revision number, so a slower, older write never overwrites a newer state ([`src/persistence`](src/persistence)).

**Hint events.** Every hint is stored as an event in its own table, with the help-rules version of the game. When a game loads, its events are replayed against those rules and only the valid ones are kept: a damaged or out-of-order event is ignored, never deleted, and the game screen, result, share text and statistics all count the same valid set ([`src/game/help.ts`](src/game/help.ts)).

**Language isolation.** Each game language has its own service instance over the shared store and database. Games, drafts, streaks, statistics and saved words are kept per language, a result arriving after the player switched language changes nothing on screen, and a meaning hint is tied to the answer it was opened for ([`src/features/game`](src/features/game)).

**Offline vocabulary.** Definitions, examples and translations are bundled as pre-processed JSON and loaded on first use. When something is missing, the card says so instead of guessing. Long definitions are clamped with "Read more" only when they really overflow ([`src/features/learning`](src/features/learning)).

**Reproducible data.** Every word list and dictionary file is generated from pinned sources with recorded versions and SHA-256 checksums. `npm run validate:data` rebuilds them and fails if a committed file differs ([`scripts`](scripts)).

**Accessibility.** Controls are labelled for screen readers, each board row reads out its letters and their feedback, and text follows the system font size except the tiles and keyboard. Colour-blind mode adds a shape mark to every tile, and reduced motion removes flips and confetti. End-to-end checks measure the rendered text contrast in both themes.

## Technology

| Area | Choice |
|---|---|
| Framework | Expo SDK 58, React Native 0.88, React 19.3 |
| Language | TypeScript 6, strict mode |
| Navigation | Expo Router, typed routes |
| State | Zustand 5 |
| Storage | `expo-sqlite` (OPFS-backed on the web) with versioned migrations |
| Animation and graphics | React Native Reanimated 4, `react-native-svg` |
| Speech | `expo-speech` (system voices) |
| Testing | Jest 30 with `jest-expo`, real SQLite in tests via `node:sqlite`; browser end-to-end suites over the Chrome DevTools Protocol |
| Web hosting | Cloudflare Workers static assets |

## Getting started

Requirements: Node.js 22.13+, 24.3+ or 26+, npm, and Expo Go on a phone (or Xcode / Android Studio for simulators).

```bash
npm ci
npm start          # Metro on port 8084; scan the QR code with Expo Go
npm run web        # in the browser
npm run ios        # iOS simulator (macOS)
```

The generated word and dictionary files are committed, so running, testing and building need no downloads.

## Scripts

| Command | What it does |
|---|---|
| `npm run typecheck` | TypeScript, strict |
| `npm run lint` | ESLint for the app and the scripts, no warnings allowed |
| `npm test` | Jest unit and integration tests |
| `npm run test:coverage` | the same, with coverage |
| `npm run validate:data` | rebuilds the generated data and licence files and compares them (needs the raw sources) |
| `npm run e2e` | browser end-to-end suites against `npm run web` |
| `npm run build:web` | static web export to `dist/` |
| `npm run deploy:web` | export and deploy the web build to Cloudflare Workers |

## Testing

Last full run on a fresh clone (Windows 11, Node 24):

| Check | Result |
|---|---|
| Jest | 70 suites, 1,299 tests passed |
| Coverage | 95.0% statements, 89.5% branches, 96.8% functions, 98.0% lines |
| TypeScript, ESLint | no errors, no warnings |
| `expo-doctor`, `expo install --check` | all checks passed |
| Data and licence validation | 6 of 6 checks passed, rebuilt from the archived raw sources |
| `expo export` | iOS, Android and web bundles build |
| End-to-end (Chrome, 320 to 430 px wide) | 264 checks in languages, learning cards, gameplay, hints and exploratory flows, plus a contrast audit of 31 screens |
| Live web demo (Chrome, HTTPS) | 35 flows at 11 window sizes from 320 × 568 to 1920 × 1080 |

The end-to-end suites run against the web build. The app has not yet been tested as a store build.

## Offline data

| | English | Turkish |
|---|---|---|
| Possible answers (3 to 10 letters) | 10,143 | 8,200 |
| Easy / Normal / Hard practice pools | 2,615 / 8,876 / 10,143 | 2,674 / 6,089 / 8,200 |
| Accepted guesses | 87,707 | 229,051 |
| Daily schedule | 1,201 days (until 15 April 2029) | 1,522 days (until 14 February 2031) |

Not every word has a translation or an example. Translations come from Wiktionary translation tables; when one is not tied to the main sense, it is listed separately as a possible translation.

## Data sources and licences

The word lists, definitions and translations are derived from third-party data under their own licences. The sources, the changes made and the attribution texts are in [`licenses/README.md`](licenses/README.md), and the licence texts are in [`licenses/`](licenses). The app shows the same notices in Settings.

| Source | Licence | Used for |
|---|---|---|
| SCOWL (Kevin Atkinson) | SCOWL copyright notice | English accepted guesses and spelling filter |
| 12dicts (Alan Beale), incl. AGID | Public domain, AGID notice | English answers and accepted guesses |
| Open English WordNet, based on Princeton WordNet | CC BY 4.0, WordNet licence | English definitions and examples |
| English and Turkish Wiktionary via kaikki.org / wiktextract | CC BY-SA 4.0 | Turkish answers, definitions, examples and translations |
| hunspell-tr (tdd-ai) | MPL 2.0 | Turkish accepted guesses |
| wordfreq (Robyn Speer) | CC BY-SA 4.0 (data) | frequency ranking and difficulty levels, build time |
| LDNOOBW | CC BY 4.0 | offensive-word filter, build time |

Data adapted from CC BY-SA 4.0 sources is offered under CC BY-SA 4.0. The modified hunspell-tr word list is shipped in source form as [`src/data/generated/wordlists-tr.json`](src/data/generated/wordlists-tr.json) and stays under the [MPL 2.0](licenses/hunspell-tr-MPL-2.0.txt). The Sora, Inter and Fraunces fonts are under the SIL Open Font License 1.1.

**Application code:** no licence is granted. The source code is published for portfolio review; all rights are reserved. The third-party data above keeps its own licences. This section is a summary, not legal advice.

## Known limitations

- English and Turkish only. The daily schedules are finite (see above); extending them means a new schedule version.
- Some first definitions come from a rare sense of a common word. A small reviewed set is kept out of Easy, but the data is not hand-curated.
- Translation and example coverage is incomplete, as described above.
- Pronunciation uses the device's voices; some devices have no Turkish voice. There is no haptic feedback on the web.
- On the web, progress lives in the browser's storage (SQLite in the origin private file system). Clearing site data removes it, and storage may be unavailable in some private-browsing modes, in which case the app says so and practice still works without saving.
- On the web, one tab at a time can save progress. A second tab of the site opens with the same notice instead of saving.
- The web build has been tested in Chromium. Safari has not been tested.
- Not yet published to an app store or tested on a wide range of physical devices.
- Some internal identifiers (the app id `app.lexora.game`, the URL scheme, the database file name) keep the project's earlier working name, so saved data and the daily schedule stay stable.
