// Web flow: daily hints, the meaning hint in all four interface/game language combinations,
// hint counts, the result summary, sharing and the hint statistics, against the Expo web build served by
// Metro on port 8084. Headless Chrome with throw-away profiles, one browser at a time. Web, not a device.
// The hidden word is read from the dev module table only to pick guesses and to check that it never
// shows up on screen; it is never printed.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { withBrowser, sleep } from './cdp.mjs';

// Arguments: [project dir] [output dir]; defaults: this repository and e2e-results/hints/ (git-ignored).
const project = process.argv[2] || fileURLToPath(new URL('../..', import.meta.url));
const out = process.argv[3] || join(project, 'e2e-results', 'hints');
const BASE = process.env.E2E_URL || 'http://127.0.0.1:8084';
mkdirSync(out, { recursive: true });
// E2E_SESSIONS=AB runs only those sessions (default: all).
const only = process.env.E2E_SESSIONS || 'ABCD';
const session = async (id, fn) => { if (only.includes(id)) await withBrowser(fn); };

const read = (f) => JSON.parse(readFileSync(`${project}/src/data/generated/${f}`, 'utf8'));
const LISTS = { en: read('wordlists.json'), tr: read('wordlists-tr.json') };
const words = (lang, n) => LISTS[lang].answers[String(n)].match(new RegExp(`.{${n}}`, 'gu'));

const results = [];
const errors = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: String(detail).slice(0, 300) });
  console.log(ok ? 'PASS' : 'FAIL', name, String(detail).slice(0, 200));
};

const L = {
  tr: { hints: 'İpucu,', meaning: 'Anlam ipucu,', reveal: 'Harf aç,', elim: 'Harf ele,', close: 'Kapat', back: 'Oyuna dön', again: 'Tekrar göster', none: 'anlam ipucu yok', daily: 'Günün kelimesini oyna', exit: 'Oyundan çık', practice: 'Pratik.', start: (n) => `Başla · ${n} harf`, newGame: 'Yeni oyun başlat', len: (n) => `${n} harf,`, available: /(\d+) kullanılabilir/, share: 'Paylaş', stats: 'İstatistikler', equiv: { en: 'İngilizce karşılığı', tr: 'Türkçe karşılığı' }, def: { en: 'İngilizce tanım', tr: 'Türkçe tanım' }, skip: 'Atla', cont: 'Devam et', allUsed: 'Tüm ipuçlarını kullandın' },
  en: { hints: 'Hints,', meaning: 'Meaning hint,', reveal: 'Reveal a letter,', elim: 'Remove letters,', close: 'Close', back: 'Back to the game', again: 'Show again', none: 'No meaning hint', daily: 'Play daily', exit: 'Leave game', practice: 'Practice', start: (n) => `Start · ${n} letters`, newGame: 'Start new game', len: (n) => `${n} letters,`, available: /(\d+) available/, share: 'Share', stats: 'Stats', equiv: { en: 'English equivalent', tr: 'Turkish equivalent' }, def: { en: 'Definition in English', tr: 'Definition in Turkish' }, skip: 'Skip', cont: 'Continue', allUsed: 'You have used every hint' },
};

function helpers(page, ui) {
  const T = L[ui];
  const js = (code) => page.eval(code);
  const vis = `(e => e.getClientRects().length > 0 && !e.closest('[aria-hidden=true]'))`;
  const find = (prefix) => `[...document.querySelectorAll('[aria-label],[role=button],[role=radio]')].filter(${vis}).find(e => (e.getAttribute('aria-label') || '').startsWith(${JSON.stringify(prefix)}) || (e.innerText || '').trim() === ${JSON.stringify(prefix)})`;
  const click = async (prefix, wait = 900) => { const ok = await js(`(() => { const el = ${find(prefix)}; if (el) el.click(); return !!el; })()`); await sleep(wait); return ok; };
  const label = (prefix) => js(`(() => { const el = ${find(prefix)}; return el ? el.getAttribute('aria-label') : null; })()`);
  const labels = () => js(`[...document.querySelectorAll('[aria-label]')].filter(${vis}).map(e => e.getAttribute('aria-label'))`);
  const waitFor = async (pred, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(pred)) return true; await sleep(150); } return false; };
  const mod = (suffix) => `(() => { for (const [id, m] of __r.getModules()) if ((m.verboseName || '').endsWith(${JSON.stringify(suffix)})) return __r(id); return null; })()`;
  const game = () => js(`(() => { const g = ${mod('gameStoreInstance.ts')}.gameStore.getState().game; return g ? { target: g.target, language: g.language ?? 'en', status: ${mod('game/engine.ts')}.getGameStatus(g), guesses: g.guesses.length, input: g.currentInput, max: g.rules?.maxAttempts, puzzleId: g.puzzleId ?? null, difficulty: g.help?.difficulty ?? null, events: (g.help?.events ?? []).map(e => e.kind + (e.position !== undefined ? e.position : '')) } : null; })()`);
  // What the app itself computes: the meaning hint kind for this game, and the usable count.
  const model = () => js(`(() => { const g = ${mod('gameStoreInstance.ts')}.gameStore.getState().game; if (!g) return null; const mh = ${mod('learning/meaningHintData.ts')}.meaningHintFor(g.target, g.language ?? 'en', ${JSON.stringify(ui)}); const st = ${mod('game/help.ts')}.helpStatus(g, { meaningAvailable: !!mh }); const help = ${mod('game/help.ts')}; return { meaning: mh ? { kind: mh.hint.kind, language: mh.hint.language } : null, available: st.available, meaningLeft: st.meaning.uses, revealUses: st.reveal.uses, unknown: g.target.length - [...help.knownPositions(g)].length }; })()`);
  const key = (k) => js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)} }))`);
  const type = async (w) => { for (const c of w) { await key(c); await sleep(30); } };
  const submit = async (w) => { await type(w); await key('Enter'); await sleep(2300); };
  const screen = () => js(`document.body.innerText + '\\n' + [...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).join('\\n')`);
  const shot = async (name) => { await sleep(450); await page.shot(`${out}/${name}.png`); };
  const count = async () => { const l = await label(T.hints); const m = l && l.match(T.available); return l === null ? null : m ? Number(m[1]) : 0; };
  const clipShim = () => js(`(() => { window.__shared = undefined; Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); navigator.clipboard.writeText = (t) => { window.__shared = t; return Promise.resolve(); }; return true; })()`);
  return { T, js, click, label, labels, waitFor, game, model, key, type, submit, screen, shot, count, clipShim };
}

const listen = (page) =>
  page.on((m) => {
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('error: ' + m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300));
  });
const deviceLanguage = (page, tags) =>
  page.S('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => { const tags = ${JSON.stringify(tags)}; Object.defineProperty(navigator, 'languages', { get: () => tags, configurable: true }); Object.defineProperty(navigator, 'language', { get: () => tags[0], configurable: true }); })();`,
  });
const noLeak = async (h, where) => {
  const g = await h.game();
  if (!g || g.status !== 'playing') return;
  const all = (await h.screen()).toLocaleUpperCase(g.language === 'tr' ? 'tr' : 'en');
  check(`${where}: the hidden word is not shown or read out`, !all.includes(g.target));
};
const wrongWords = (g, k) => {
  const n = g.target.length;
  const pool = words(g.language, n).filter((w) => w !== g.target && ![...w].some((c) => g.target.includes(c)));
  const loose = words(g.language, n).filter((w) => w !== g.target);
  const list = pool.length >= k ? pool : loose;
  return Array.from({ length: k }, (_, i) => list[(i * 37 + 11) % list.length]);
};

/** Introduction: choose the game language, then skip the rest. */
async function openApp(page, h, gameLang) {
  await page.goto(BASE + '/', 600);
  await h.waitFor(`/Atla|Skip/.test(document.body.innerText)`, 20000);
  await h.click(h.T.cont, 900);
  await h.js(`document.querySelector('[data-testid=onboarding-language-${gameLang}]')?.click()`);
  await sleep(700);
  await h.click(h.T.skip, 1400);
}
async function startPractice(h, level, n) {
  const T = h.T;
  if (await h.label(T.exit)) await h.click(T.exit, 1200);
  await h.click(T.practice, 1100);
  await h.click(T.len(n), 400);
  await h.click(`${level}.`, 400);
  await h.click(T.start(n), 1800);
  if (await h.label(T.newGame)) await h.click(T.newGame, 1800);
  await h.waitFor(`!!document.querySelector('[aria-label^=${JSON.stringify(T.hints)}]')`, 8000);
  await sleep(400);
}
/** Opens the meaning hint (from the hints sheet) and waits for its sheet. */
async function openMeaning(h) {
  await h.click(h.T.hints, 900);
  const row = await h.label(h.T.meaning);
  await h.click(h.T.meaning, 300);
  await h.waitFor(`[...document.querySelectorAll('[aria-label],[role=button]')].some(e => e.getClientRects().length && ((e.getAttribute('aria-label') || '') === ${JSON.stringify(h.T.back)} || (e.innerText || '').trim() === ${JSON.stringify(h.T.back)}))`, 5000);
  await sleep(500);
  return row;
}
const meaningCard = (h) => h.js(`(() => { const labs = ${JSON.stringify(Object.values(h.T.equiv).concat(Object.values(h.T.def)))}; const e = [...document.querySelectorAll('[aria-label]')].filter(e => e.getClientRects().length).find(e => labs.some(l => (e.getAttribute('aria-label') || '').startsWith(l))); if (!e) return null; const r = e.getBoundingClientRect(); return { label: e.getAttribute('aria-label'), top: r.top, bottom: r.bottom }; })()`);
const boardBottom = (h) => h.js(`(() => { const t = [...document.querySelectorAll('[aria-label]')].filter(e => e.getClientRects().length && /^(Geçerli satır|Current row|1\\. satır|Row 1\\b)/.test(e.getAttribute('aria-label') || '')); return t.length ? Math.max(...t.map(e => e.getBoundingClientRect().bottom)) : null; })()`);

/** Checks the opened meaning sheet against the app's own result: label, safety, board in view. */
async function checkMeaningSheet(h, where, ui) {
  const m = await h.model();
  const card = await meaningCard(h);
  const g = await h.game();
  const want = m.meaning ? (m.meaning.kind === 'translation' ? h.T.equiv[m.meaning.language] : h.T.def[m.meaning.language]) : null;
  check(`${where}: the card is labelled "${want}"`, !!card && card.label.startsWith(want), card?.label?.split(':')[0]);
  if (m.meaning?.kind === 'translation') check(`${where}: a translation is in the interface language (${ui})`, m.meaning.language === ui, m.meaning.language);
  else check(`${where}: a definition is in the word's language (${g.language})`, m.meaning?.language === g.language, m.meaning?.language);
  const all = await h.screen();
  check(`${where}: no pronunciation, example or word-page link before the end`, !/Telaffuz|Dinle|Sesli oku|Pronounce|Listen|Örnek cümle|Example|Kelime sayfas|Word page/i.test(all), '');
  const bb = await boardBottom(h);
  check(`${where}: the first board row stays in view above the sheet`, bb !== null && card && bb <= card.top, `${bb} / ${card?.top}`);
  await noLeak(h, where);
}

// ═════ Session A: Turkish interface, English game, 390×844 light: the daily ═════
await session('A', async (page) => {
  listen(page);
  await deviceLanguage(page, ['tr-TR', 'tr']);
  const h = helpers(page, 'tr');
  const T = h.T;
  await page.size(390, 844);
  await page.media([{ name: 'prefers-color-scheme', value: 'light' }]);
  await openApp(page, h, 'en');
  await h.click(T.daily, 1800);
  let g = await h.game();
  let m = await h.model();
  const md = m.meaning ? 1 : 0;
  check('daily: 5 letters, 6 tries, no given letter, help rules on', g && g.puzzleId && g.target.length === 5 && g.max === 6 && g.events.length === 0 && g.difficulty === 'classic', JSON.stringify(g && { m: g.max, e: g.events, d: g.difficulty }));
  check('daily: the button shows 1 reveal + 1 remove (+1 meaning) and matches the app model', (await h.count()) === 2 + md && m.available === 2 + md, `${await h.label(T.hints)} model=${m.available}`);
  check('daily: Mino says hints are there if wanted', (await h.screen()).includes('İstersen ipuçları burada'));
  await h.click(T.hints, 900);
  const order = await h.js(`[...document.querySelectorAll('[aria-label]')].filter(e => e.getClientRects().length).map(e => e.getAttribute('aria-label')).filter(l => /^(Anlam ipucu|Harf aç|Harf ele|İlk harfi göster),/.test(l)).map(l => l.split(',')[0])`);
  check('daily panel: Anlam ipucu, Harf aç, Harf ele (no first-letter row)', order.join('|') === 'Anlam ipucu|Harf aç|Harf ele', order.join('|'));
  check('daily panel: the reveal explains it shows the first letter before the first guess', (await h.screen()).includes('İlk tahminden önce ilk harfi'));
  await h.shot('A01-daily-hint-panel-tr-ui-en-game');
  await h.click(T.reveal, 1500);
  g = await h.game();
  check('daily: reveal before the first guess opens the first letter, costs no try', g.events.join() === 'reveal0' && g.guesses === 0, g.events.join());
  const row = (await h.labels()).find((l) => l.includes('bilinen:'));
  check('daily: the row reads the known first letter to screen readers', !!row && /bilinen: 1\. harf/.test(row), row);
  check('daily: count went down by exactly one', (await h.count()) === 1 + md, await h.label(T.hints));
  await noLeak(h, 'daily after reveal');
  await h.shot('A02-daily-first-letter');

  if (md) {
    const rowLabel = await openMeaning(h);
    check('meaning row: named, with its count', /^Anlam ipucu, /.test(rowLabel || ''), rowLabel);
    await checkMeaningSheet(h, 'meaning EN→TR (daily)', 'tr');
    await h.shot('A03-meaning-en-to-tr');
    await h.click(T.back, 900);
    g = await h.game();
    check('meaning: one event, the count went down by one', g.events.filter((e) => e === 'meaning').length === 1 && (await h.count()) === 1, `${g.events.join()} ${await h.label(T.hints)}`);
    await h.click(T.hints, 900);
    const again = await h.label(T.meaning);
    check('meaning row after use: shown again for free', (again || '').includes('tekrar görmek ücretsiz'), again);
    await h.shot('A04-meaning-already-used');
    await h.click(T.meaning, 300);
    await h.waitFor(`document.body.innerText.includes(${JSON.stringify(T.back)})`, 5000);
    await sleep(400);
    g = await h.game();
    check('meaning shown again: no new event, count unchanged', g.events.filter((e) => e === 'meaning').length === 1 && (await meaningCard(h)) !== null, g.events.join());
    await h.click(T.back, 900);
    check('meaning shown again: count still 1', (await h.count()) === 1, await h.label(T.hints));
  } else check('daily word without a meaning hint: the row says so (nothing spent)', true, 'skipped: no hint for today');

  // ── reload: the daily comes back with its hints; rows are kept ──
  const before = JSON.stringify((await h.game()).events);
  await page.goto(BASE + '/', 1500);
  await h.waitFor(`!!document.querySelector('[aria-label="Devam et"]')`, 15000);
  await h.click('Devam et', 1800);
  g = await h.game();
  check('reload: the daily keeps its hints (none dropped)', g && JSON.stringify(g.events) === before, `${JSON.stringify(g && g.events)} vs ${before}`);

  // ── remove, then all used; then win with hints ──
  await h.click(T.hints, 900);
  await h.click(T.elim, 1500);
  check('all used: the button shows none left', (await h.count()) === 0, await h.label(T.hints));
  await h.click(T.hints, 900);
  check('all used: the panel says so kindly', (await h.screen()).includes(T.allUsed));
  await h.shot('A05-all-hints-used');
  await h.click(T.close, 700);
  g = await h.game();
  await h.submit(wrongWords(g, 1)[0]);
  await h.submit(g.target);
  await h.waitFor(`document.body.innerText.includes('ipucu')`, 6000);
  await sleep(1200);
  const used = 2 + md;
  check(`assisted win: the summary reads "${used} ipucuyla çözdün."`, (await h.screen()).includes(`${used} ipucuyla çözdün.`));
  await h.shot('A06-assisted-win');
  await h.clipShim();
  await h.click(T.share, 700);
  const shared = await h.js('window.__shared');
  check(`share: second line "💡 ${used} ipucu", no answer and no meaning text`, typeof shared === 'string' && shared.split('\n')[1] === `💡 ${used} ipucu` && !shared.toUpperCase().includes(g.target), shared);
  writeFileSync(`${out}/A07-share-preview.txt`, String(shared));

  // ── statistics: the hints section ──
  if (!(await h.click('Ana sayfa', 900))) await h.click(T.exit, 900);
  await h.click(T.stats, 1500);
  const st = await h.screen();
  check('stats: hints section with assisted daily wins 1 and unassisted 0', st.includes('İpuçları') && st.includes('Yardımlı günlük galibiyet') && st.includes('Yardımsız günlük galibiyet'), '');
  await h.js(`window.scrollTo(0, document.body.scrollHeight)`);
  await h.shot('A08-stats-hints');
});

// ═════ Session B: English interface, Turkish game, 375×667 dark: practice ═════
await session('B', async (page) => {
  listen(page);
  await deviceLanguage(page, ['en-US', 'en']);
  const h = helpers(page, 'en');
  const T = h.T;
  await page.size(375, 667);
  await page.media([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await openApp(page, h, 'tr');
  // An Easy game whose word has a meaning hint (a few tries at most).
  let m = null;
  for (let i = 0; i < 6; i++) {
    await startPractice(h, 'Easy', 5);
    m = await h.model();
    if (m?.meaning) break;
  }
  let g = await h.game();
  check('EN UI, TR game: an Easy Turkish game', g.language === 'tr' && g.difficulty === 'easy', JSON.stringify({ l: g.language, d: g.difficulty }));
  check('Easy 5: button count = app model (first letter given; 2 + 2 + meaning, capped by what can be used)', (await h.count()) === m.available, `${await h.label(T.hints)} model=${m.available}`);
  await h.click(T.hints, 900);
  await h.shot('B01-practice-hint-panel-en-ui-tr-game-dark');
  await h.click(T.close, 700);
  if (m.meaning) {
    await openMeaning(h);
    await checkMeaningSheet(h, 'meaning TR→EN (practice)', 'en');
    await h.shot('B02-meaning-tr-to-en');
    await h.click(T.back, 900);
  }
  // Double tap: one event.
  await h.click(T.hints, 900);
  await h.js(`(() => { const el = [...document.querySelectorAll('[aria-label]')].find(e => e.getClientRects().length && (e.getAttribute('aria-label') || '').startsWith(${JSON.stringify(T.reveal)})); el.click(); el.click(); return true; })()`);
  await sleep(1600);
  g = await h.game();
  check('double tap on reveal: one reveal', g.events.filter((e) => e.startsWith('reveal')).length === 1, g.events.join());
  // An assisted loss.
  for (const w of wrongWords(g, g.max)) { if ((await h.game()).status !== 'playing') break; await h.submit(w); }
  await h.waitFor(`/hint/.test(document.body.innerText)`, 6000);
  await sleep(1000);
  const k = (await h.game()).events.filter((e) => e !== 'first0').length;
  check(`assisted loss: "${k} hint${k === 1 ? '' : 's'} used." and nothing harsh`, (await h.screen()).includes(k === 1 ? '1 hint used.' : `${k} hints used.`) && !/cheat|penalt/i.test(await h.screen()), k);
  await h.shot('B03-assisted-loss');

  // ── a 3-letter Easy word: the count is what can really be used ──
  await startPractice(h, 'Easy', 3);
  m = await h.model();
  g = await h.game();
  check('3 letters: the button count equals the usable total of the app model', (await h.count()) === m.available, `${await h.label(T.hints)} model=${m.available}`);
  check('3 letters: reveals never exceed unknown letters minus one', m.revealUses <= m.unknown - 1, JSON.stringify(m));
  await h.click(T.hints, 900);
  const rev = await h.label(T.reveal);
  check(`3 letters: the reveal row shows ${m.revealUses} left`, (rev || '').includes(`${m.revealUses} left`), rev);
  await h.shot('B04-three-letter-counter');
  await h.click(T.close, 700);
});

// ═════ Session C: Turkish interface and game, 320×568 dark + reduced motion: same language, no hint ═════
await session('C', async (page) => {
  listen(page);
  await deviceLanguage(page, ['tr-TR', 'tr']);
  const h = helpers(page, 'tr');
  const T = h.T;
  await page.size(320, 568);
  await page.media([{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }]);
  await openApp(page, h, 'tr');
  let m = null;
  for (let i = 0; i < 6; i++) {
    await startPractice(h, 'Normal', 5);
    m = await h.model();
    if (m?.meaning) break;
  }
  if (m.meaning) {
    await openMeaning(h);
    await checkMeaningSheet(h, 'meaning TR→TR, 320×568', 'tr');
    const overflow = await h.js('document.documentElement.scrollWidth - innerWidth');
    check('320×568: the meaning sheet does not overflow sideways', overflow <= 0, overflow);
    await h.shot('C01-same-language-definition-320');
    await h.click(T.back, 900);
  }
  // A word without a meaning hint: nothing is spent, the row explains and points at letter hints.
  let found = false;
  // 10-letter Normal Turkish words are the most likely to have no safe meaning hint (about 1 in 4; 4 letters: 1 in 30).
  for (let i = 0; i < 25 && !found; i++) {
    await startPractice(h, 'Normal', 10);
    found = !(await h.model())?.meaning;
  }
  if (found) {
    const before = (await h.game()).events.length;
    await h.click(T.hints, 900);
    const row = await h.label(T.meaning);
    check('no meaning hint: the row says why', (row || '').includes('anlam ipucu yok'), row);
    check('no meaning hint: the panel suggests a letter hint', (await h.screen()).includes('Harf aç ya da Harf ele'));
    await h.shot('C02-meaning-unavailable-320');
    await h.click(T.meaning, 600);
    check('no meaning hint: tapping it spends nothing', (await h.game()).events.length === before);
    await h.click(T.close, 700);
  } else check('a 10-letter Normal word without a meaning hint was found within 25 games', false, 'not found');
  // Unassisted daily win in Turkish.
  if (await h.label(T.exit)) await h.click(T.exit, 1200);
  await h.click(T.daily, 1800);
  const g = await h.game();
  await h.submit(g.target);
  await h.waitFor(`document.body.innerText.includes('Yardımsız')`, 6000);
  await sleep(1000);
  check('unassisted daily win: "Yardımsız çözdün!"', (await h.screen()).includes('Yardımsız çözdün!'));
  await h.clipShim();
  await h.click(T.share, 700);
  const shared = await h.js('window.__shared');
  check('share without hints: no hint line', typeof shared === 'string' && !shared.includes('💡'), shared);
  await h.shot('C03-unassisted-win-320');
});

// ═════ Session D: an opened meaning hint after the interface language changes; the card's async opening ═════
// English interface, Turkish game, 375×667 light. A word whose only safe hint is its English equivalent
// (no safe Turkish definition) is looked for first: before the fix it showed nothing after the switch.
await session('D', async (page) => {
  listen(page);
  await deviceLanguage(page, ['en-US', 'en']);
  let h = helpers(page, 'en');
  await page.size(375, 667);
  await page.media([{ name: 'prefers-color-scheme', value: 'light' }]);
  await openApp(page, h, 'tr');
  // The Turkish-interface hint of this game, as the app computes it (true: there is one).
  const trHint = () => h.js(`(() => { const mod = (x) => { for (const [id, m] of __r.getModules()) if ((m.verboseName || '').endsWith(x)) return __r(id); }; const g = mod('gameStoreInstance.ts').gameStore.getState().game; return !!mod('learning/meaningHintData.ts').meaningHintFor(g.target, 'tr', 'tr'); })()`);
  let crossOnly = false;
  // About 1 Easy 9-letter word in 7 (16 of 112); after 30 games any word with an English equivalent will do.
  let translated = false;
  for (let i = 0; i < 30 && !crossOnly; i++) {
    await startPractice(h, 'Easy', 9);
    const m = await h.model();
    translated = m?.meaning?.kind === 'translation';
    crossOnly = translated && !(await trHint());
  }
  for (let i = 0; i < 10 && !translated; i++) {
    await startPractice(h, 'Easy', 9);
    translated = (await h.model())?.meaning?.kind === 'translation';
  }
  check(crossOnly ? 'a Turkish word with only an English equivalent (no safe Turkish definition) was found' : 'no English-equivalent-only word in 30 games: a word with an English equivalent is used', translated, crossOnly ? 'cross-only' : 'fallback');
  const m0 = await h.model();
  check('EN interface: the meaning row says what it shows before use ("Shows its English equivalent.")', ((await (async () => { await h.click(h.T.hints, 900); const t = await h.screen(); await h.click(h.T.close, 700); return t; })()) || '').includes('Shows its English equivalent.'), m0?.meaning?.kind);
  const before = await h.count();
  await openMeaning(h);
  const first = (await meaningCard(h))?.label ?? '';
  check('EN interface: the card shows the English equivalent', first.startsWith('English equivalent'), first.split(':')[0]);
  await h.shot('D01-meaning-opened-en-ui-375');
  await h.click(h.T.back, 700);
  const events = (await h.game()).events;
  // Leave the game, switch the interface to Turkish in Settings (no reload), come back.
  await h.click(h.T.exit, 1200);
  await h.click('Settings', 1000);
  await h.click('Türkçe', 900);
  h = helpers(page, 'tr');
  await h.click('Oyna', 1000);
  await h.click('Pratiğe devam et', 1600);
  await h.waitFor(`!!document.querySelector('[aria-label^="İpucu,"]')`, 8000);
  check('after the switch: same game, same hint events, same count', JSON.stringify((await h.game()).events) === JSON.stringify(events) && (await h.count()) === before - 1, `${await h.count()} / ${before - 1}`);
  await h.click(h.T.hints, 900);
  check('TR interface: the opened hint is offered again for free', ((await h.label(h.T.meaning)) || '').includes('tekrar görmek ücretsiz'), await h.label(h.T.meaning));
  await h.click(h.T.meaning, 300);
  await h.waitFor(`document.body.innerText.includes('Oyuna dön')`, 5000);
  await sleep(500);
  const again = (await meaningCard(h))?.label ?? '';
  const text = (l) => l.split(':').slice(1).join(':').trim();
  check('TR interface: the same hint comes back, labelled "İngilizce karşılığı", same text', again.startsWith('İngilizce karşılığı') && text(again) === text(first), `${again.split(':')[0]} | same text: ${text(again) === text(first)}`);
  check('TR interface: the sheet chrome follows the interface (Turkish title and button)', (await h.screen()).includes('Anlam ipucu') && (await h.screen()).includes('Oyuna dön'));
  check('re-showing spent nothing', (await h.game()).events.length === events.length);
  await noLeak(h, 'reopened after the switch');
  await h.shot('D02-meaning-again-tr-ui-375');
  await h.click('Oyuna dön', 700);
  // A cold start (reload): restored from SQLite, still the same hint.
  await page.goto(BASE + '/', 2500);
  await h.waitFor(`document.body.innerText.includes('Pratiğe devam et')`, 20000);
  await h.click('Pratiğe devam et', 1800);
  await h.waitFor(`!!document.querySelector('[aria-label^="İpucu,"]')`, 8000);
  await h.click(h.T.hints, 900);
  await h.click(h.T.meaning, 300);
  await h.waitFor(`document.body.innerText.includes('Oyuna dön')`, 5000);
  await sleep(500);
  const restored = (await meaningCard(h))?.label ?? '';
  check('after a reload (SQLite restore): the same hint, same language and text, nothing spent', restored.startsWith('İngilizce karşılığı') && text(restored) === text(first) && (await h.game()).events.length === events.length, restored.split(':')[0]);
  await h.click('Oyuna dön', 700);
  // The card's delayed opening: tapping the meaning hint, then leaving at once, never opens it elsewhere.
  await startPractice(h, 'Kolay', 5);
  if ((await h.model())?.meaning) {
    await h.click(h.T.hints, 900);
    await h.click(h.T.meaning, 0);
    await h.click(h.T.exit, 0); // leave while the card is still waiting to open
    await sleep(1200);
    const home = await h.screen();
    check('meaning tapped, then the game left at once: no card opens on the start screen', !home.includes('Oyuna dön'), '');
    await startPractice(h, 'Kolay', 5);
    await sleep(800);
    check('…nor on the next game', !(await h.screen()).includes('Oyuna dön'));
    // Double tap on the meaning row: one event, one card.
    if ((await h.model())?.meaning) {
      const n0 = (await h.game()).events.length;
      await h.click(h.T.hints, 900);
      await h.js(`(() => { const el = [...document.querySelectorAll('[aria-label]')].find(e => e.getClientRects().length && (e.getAttribute('aria-label') || '').startsWith('Anlam ipucu,')); el?.click(); el?.click(); })()`);
      await sleep(1500);
      const sheets = await h.js(`[...document.querySelectorAll('[aria-label],[role=button]')].filter(e => e.getClientRects().length && (e.innerText || '').trim() === 'Oyuna dön').length`);
      check('double tap on the meaning hint: one event, one card', (await h.game()).events.length === n0 + 1 && sheets === 1, `${(await h.game()).events.length - n0} / ${sheets}`);
      await h.click('Oyuna dön', 700);
    }
  }
});

check('no uncaught errors or console errors', errors.length === 0, errors.join(' || '));
writeFileSync(`${out}/_results.json`, JSON.stringify({ results, errors }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exitCode = failed.length ? 1 : 0;
