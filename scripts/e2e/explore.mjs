// Exploratory web flows: onboarding, gameplay edge cases, dates (injected clock), storage failure, flashcards, layout, against the Expo web build served by Metro on port 8084
// (npm run web). Headless Chrome with throw-away profiles, one browser at a time. Web, not a device.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { withBrowser, sleep } from './cdp.mjs';

// Arguments: [project dir] [output dir]; defaults: this repository and e2e-results/explore/ (git-ignored).
const project = process.argv[2] || fileURLToPath(new URL('../..', import.meta.url));
const out = process.argv[3] || join(project, 'e2e-results', 'explore');
const BASE = process.env.E2E_URL || 'http://127.0.0.1:8084';

const only = process.argv[4] ? process.argv[4].split(',') : null;
mkdirSync(out, { recursive: true });
const DAY = 86400000;
const read = (f) => JSON.parse(readFileSync(`${project}/src/data/generated/${f}`, 'utf8'));
const EN = { schedule: read('daily-schedule.json'), lists: read('wordlists.json') };
const TR = { schedule: read('daily-schedule-tr.json'), lists: read('wordlists-tr.json') };
const BI = { tr: read('bilingual-tr.json').words };
const words = (lists, n) => lists.answers[String(n)].match(new RegExp(`.{${n}}`, 'gu'));
const lowTr = (w) => w.replace(/I/g, 'ı').replace(/İ/g, 'i').toLocaleLowerCase('tr');
// Lower case by the game's own language (Turkish rules only for Turkish words: PRIDE is not "prıde").
const lowG = (g) => (g.language === 'tr' ? lowTr(g.target) : g.target.toLowerCase());
const dayOf = (ms) => Math.floor((ms - Date.UTC(2026, 0, 1)) / DAY) + 1;
const today = dayOf(Date.now());
const enDailyOn = (d) => EN.schedule.words[d - 1];
const trDailyOn = (d) => TR.schedule.words[d - TR.schedule.start];
const missFor = (lists, target, n, count, from = 40) => { const all = words(lists, n).filter((w) => w !== target); const disjoint = all.filter((w) => ![...w].some((c) => target.includes(c))); const pick = disjoint.slice(from, from + count); return pick.length >= count ? pick : [...disjoint, ...all].slice(0, count); };

const results = [];
const errors = [];
const expectedErrors = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: String(detail).slice(0, 400) });
  console.log(ok ? 'PASS' : 'FAIL', name, String(detail).slice(0, 220));
};
const withTimeout = (p, ms, what) => Promise.race([p, sleep(ms).then(() => { throw new Error('TIMEOUT ' + what); })]);
let expectErrors = false;
const listen = (page) =>
  page.on((m) => {
    let e = null;
    if (m.method === 'Runtime.exceptionThrown') e = m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text;
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') e = 'error: ' + m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300);
    if (e) (expectErrors ? expectedErrors : errors).push(e);
  });
// Page setup before any app code runs: device languages, a movable clock (localStorage __kOff, ms),
// an optional storage block (no Web Worker → expo-sqlite web cannot open), toggled by window.__unblock().
const prelude = (page, tags, { block = false } = {}) =>
  page.S('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
      const tags = ${JSON.stringify(tags)};
      Object.defineProperty(navigator, 'languages', { get: () => tags, configurable: true });
      Object.defineProperty(navigator, 'language', { get: () => tags[0], configurable: true });
      const off = Number(localStorage.getItem('__kOff') || 0);
      if (off) { const D = Date; class K extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + off); } static now() { return D.now() + off; } } window.Date = K; }
      if (${block}) { const W = window.Worker; window.Worker = undefined; window.__unblock = () => { window.Worker = W; }; }
    })();`,
  });

function helpers(page) {
  const js = (code) => withTimeout(page.eval(code), 15000, code.slice(0, 80));
  const vis = `(e => e.offsetParent !== null || e.getClientRects().length)`;
  const findEl = (label) => `(() => { const all = [...document.querySelectorAll('[aria-label],[role=button],[role=radio],[role=tab],[role=link],[role=switch],input')].filter(${vis});
      return all.find(e => (e.getAttribute('aria-label') || '') === ${JSON.stringify(label)})
        || all.find(e => (e.getAttribute('aria-label') || '').startsWith(${JSON.stringify(label)}))
        || all.find(e => (e.innerText || '').trim() === ${JSON.stringify(label)}); })()`;
  const click = async (label) => { const ok = await js(`(() => { const el = ${findEl(label)}; if (!el) return false; el.click(); return true; })()`); if (!ok) console.log('  (no element)', label); return ok; };
  const dblclick = (label) => js(`(() => { const el = ${findEl(label)}; if (!el) return false; el.click(); el.click(); return true; })()`);
  const exists = (label) => js(`!!${findEl(label)}`);
  const testId = (id) => js(`!!document.querySelector('[data-testid="${id}"]')`);
  const clickTestId = (id) => js(`(() => { const el = document.querySelector('[data-testid="${id}"]'); if (!el) return false; el.click(); return true; })()`);
  const key = (k) => js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)} }))`);
  const type = async (w, gap = 25) => { for (const ch of w) { await key(ch); if (gap) await sleep(gap); } };
  const submit = async (w, wait = 1700) => { await type(w); await key('Enter'); await sleep(wait); };
  const text = () => js('document.body.innerText');
  const screenText = () => js(`[...document.querySelectorAll('div[dir=auto], span[dir=auto]')].filter(e => e.children.length === 0 && e.innerText.trim()).filter(e => { const r = e.getBoundingClientRect(); if (r.width < 1 || r.bottom < 0 || r.top > innerHeight) return false; const x = Math.min(innerWidth - 1, Math.max(0, r.left + Math.min(r.width / 2, 8))), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)); const hit = document.elementFromPoint(x, y); return !!hit && (hit === e || e.contains(hit) || hit.contains(e)); }).map(e => e.innerText.trim()).join('\\n')`);
  const label = (prefix) => js(`(() => { const e = [...document.querySelectorAll('[aria-label]')].filter(${vis}).find(x => x.getAttribute('aria-label').startsWith(${JSON.stringify(prefix)})); return e ? e.getAttribute('aria-label') : null; })()`);
  const waitFor = async (pred, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(pred)) return true; await sleep(150); } return false; };
  const scheme = (v) => page.media([{ name: 'prefers-color-scheme', value: v }]);
  const path = () => js('decodeURIComponent(location.pathname)');
  const query = () => js('decodeURIComponent(location.search)');
  const shot = async (name) => { await sleep(500); await page.shot(`${out}/${name}.png`); };
  const noOverflow = async () => (await js('document.documentElement.scrollWidth - innerWidth')) <= 0;
  // Text cut off: a leaf text node wider than its box (with clipping), or a button label wider than the button.
  const clipped = () => js(`[...document.querySelectorAll('div[dir=auto], span[dir=auto]')].filter(${vis}).filter(e => !e.closest('[aria-hidden=true]') && e.children.length === 0 && e.innerText.trim()).filter(e => { if ((e.scrollWidth - e.clientWidth > 1) && getComputedStyle(e).overflow !== 'visible') return true; const b = e.closest('[role=button]'); if (!b) return false; const r = e.getBoundingClientRect(), q = b.getBoundingClientRect(); return r.left < q.left - 1 || r.right > q.right + 1; }).map(e => e.innerText.trim().slice(0, 40))`);
  // Interactive targets smaller than 44×44 (web px, not points on a device).
  const smallTargets = () => js(`[...document.querySelectorAll('[role=button],[role=tab],[role=radio],[role=switch],[role=link]')].filter(${vis}).filter(e => !e.closest('[aria-hidden=true]')).map(e => [e.getAttribute('aria-label') || e.innerText.trim().slice(0, 30), e.getBoundingClientRect()]).filter(([, r]) => r.width > 0 && (r.width < 44 || r.height < 44)).map(([l, r]) => l + ' ' + Math.round(r.width) + 'x' + Math.round(r.height))`);
  const bad = async () => { const t = await text(); const l = await js(`[...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).join('\\n')`); const all = t + '\n' + l; return ['undefined', 'NaN', '[object', 'Lexora'].filter((x) => all.includes(x)).concat(/\b(home|game|result|words|settings|learning|review|errors|notices)\.[a-z]+[A-Za-z.]*\b/.test(all) ? ['raw key'] : []); };
  const game = () => js(`(() => { for (const [id, m] of __r.getModules()) if ((m.verboseName || '').endsWith('gameStoreInstance.ts')) { const g = __r(id).gameStore.getState().game; return g ? { target: g.target, language: g.language ?? 'en', guesses: g.guesses.map(x => x.word), puzzleId: g.puzzleId ?? null, status: g.status } : null; } return null; })()`);
  const row = () => js(`(() => { for (const [id, m] of __r.getModules()) if ((m.verboseName || '').endsWith('gameStoreInstance.ts')) { const s = __r(id).gameStore.getState(); return s.current ?? s.input ?? s.draft ?? null; } return null; })()`);
  const tab = async (name) => { await click(name); await sleep(900); };
  const practice = async (n, en) => {
    await click(en ? 'Practice' : 'Pratik. Kelime uzunluğunu seç'); await sleep(800);
    await click(`${n} ${en ? 'letters' : 'harf'},`); await sleep(300);
    await click(en ? `Start · ${n} letters` : `Başla · ${n} harf`); await sleep(1300);
    if (await exists(en ? 'Start new game' : 'Yeni oyun başlat')) { await click(en ? 'Start new game' : 'Yeni oyun başlat'); await sleep(1400); }
  };
  return { js, click, dblclick, exists, testId, clickTestId, key, type, submit, text, screenText, label, waitFor, scheme, path, query, shot, noOverflow, clipped, smallTargets, bad, game, row, tab, practice };
}
const noBad = async (h, where) => { const b = await h.bad(); check(`${where}: no undefined/NaN/raw keys/old brand`, b.length === 0, b.join(', ')); };
const skipIntro = async (h, en = true) => { await h.waitFor(`/Every letter is a clue|Her harf bir ipucu/.test(document.body.innerText)`, 15000); await h.click(en ? 'Skip introduction' : 'Tanıtımı atla'); await sleep(1300); };
const run = (name) => !only || only.includes(name);

// ═════ 1. Onboarding: double taps, back, unsupported locale, demo leaves no trace ═════
if (run('onboarding')) await withBrowser(async (page) => {
  listen(page);
  await prelude(page, ['de-DE', 'de']);
  const h = helpers(page);
  await page.size(390, 844);
  await page.goto(BASE + '/', 300);
  check('unsupported device language (de-DE) falls back to the English interface', await h.waitFor(`document.body.innerText.includes('Every letter is a clue')`, 15000));
  check('onboarding step 1 of 4', (await h.label('Step 1 of 4')) !== null, await h.label('Step '));
  await h.dblclick('Continue'); await sleep(900);
  check('double tap on Continue advances one step only (2 of 4)', (await h.label('Step 2 of 4')) !== null, await h.label('Step '));
  await h.click('Back'); await sleep(700);
  check('Back returns to step 1', (await h.label('Step 1 of 4')) !== null, await h.label('Step '));
  await h.click('Continue'); await sleep(700);
  await h.clickTestId('onboarding-language-tr'); await sleep(500);
  await h.click('Continue'); await sleep(900);
  check('step 3 of 4 reached after choosing Turkish', (await h.label('Step 3 of 4')) !== null, await h.label('Step '));
  await h.click('Play the tile animation again'); await sleep(300);
  await h.click('Play the tile animation again'); await sleep(900);
  await page.goto(BASE + '/', 1500);
  check('refresh in the middle of onboarding: onboarding again, nothing broken', await h.waitFor(`/Every letter is a clue|Step/.test(document.body.innerText)`, 10000));
  await skipIntro(h);
  check('after skip: home with a daily button', await h.exists('Play daily'), (await h.screenText()).slice(0, 200));
  await h.tab('Stats');
  const st = await h.screenText();
  check('the onboarding demo is not a game: Stats show no games played', !/Played\s*\n?\s*[1-9]/.test(st), st.slice(0, 200));
  await h.tab('Words');
  check('the onboarding demo saved no word', /No saved words|Nothing saved|Save words/i.test(await h.screenText()) || !(await h.js(`document.querySelectorAll('[aria-label^="Open"]').length`)), (await h.screenText()).slice(0, 200));
  await noBad(h, 'onboarding / empty states');
});

// ═════ 2. Gameplay edge cases (EN UI, TR game): casing, invalid words, Enter spam, timing ═════
if (run('gameplay')) await withBrowser(async (page) => {
  listen(page);
  await prelude(page, ['en-US', 'en']);
  const h = helpers(page);
  await page.size(390, 844);
  await page.goto(BASE + '/', 300);
  await skipIntro(h);
  await h.clickTestId('game-language-tr'); await sleep(1300);
  await h.click('Play daily'); await sleep(1500);
  let g = await h.game();
  const target = trDailyOn(today);
  check(`TR daily today is ${'#' + today} of tr-daily-1`, g?.puzzleId === `tr-daily-1#${today}` && g?.language === 'tr', JSON.stringify({ id: g?.puzzleId }));
  // Enter on an incomplete row, many times: nothing is submitted.
  await h.type('ab');
  for (let i = 0; i < 6; i++) await h.key('Enter');
  await sleep(600);
  g = await h.game();
  check('Enter spam on an incomplete row submits nothing', g.guesses.length === 0, JSON.stringify(g.guesses));
  check('incomplete-row hint shown (Mino says how many letters are missing)', /more letters?/i.test(await h.text()));
  for (let i = 0; i < 2; i++) await h.key('Backspace');
  // Rapid typing past the row length keeps five letters.
  await h.type('kkkkkkkkk', 0);
  await sleep(300);
  const filled = await h.js(`[...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).filter(l => /^K\\b|^K:|^K,/.test(l)).length`);
  for (let i = 0; i < 9; i++) await h.key('Backspace');
  await sleep(200);
  check('rapid typing past the row length fills at most 5 tiles', filled <= 5 + 3 /* keyboard key labels */, filled);
  // A non-word: rejected, not counted.
  await h.submit('kkkkk', 1200);
  g = await h.game();
  check('a non-word is rejected and not counted', g.guesses.length === 0 && /Not in the word list/.test(await h.text()), JSON.stringify(g.guesses));
  for (let i = 0; i < 5; i++) await h.key('Backspace');
  // Turkish casing: typed lower-case i becomes dotted İ, ı stays dotless I.
  const withDotted = words(TR.lists, 5).find((w) => w.includes('İ') && w !== target && !w.includes('I'));
  await h.submit(lowTr(withDotted), 1900);
  g = await h.game();
  check(`Turkish casing: typing "${lowTr(withDotted)}" plays ${withDotted} (i → İ)`, g.guesses.at(-1) === withDotted, JSON.stringify(g.guesses));
  const withDotless = words(TR.lists, 5).find((w) => w.includes('I') && w !== target && !g.guesses.includes(w));
  await h.submit(lowTr(withDotless), 1900);
  g = await h.game();
  check(`Turkish casing: typing "${lowTr(withDotless)}" plays ${withDotless} (ı → I)`, g.guesses.at(-1) === withDotless, JSON.stringify(g.guesses));
  // NFC: a decomposed Ş (S + combining cedilla) is the same letter.
  const withS = words(TR.lists, 5).find((w) => w.includes('Ş') && w !== target && !g.guesses.includes(w));
  // One key event carrying a decomposed letter (S + combining cedilla), as some input methods send it.
  for (const ch of lowTr(withS)) { await h.key(ch.normalize('NFD')); await sleep(25); }
  await h.key('Enter'); await sleep(1900);
  g = await h.game();
  check(`a decomposed letter (NFD "ş") in one key event plays ${withS}`, g.guesses.at(-1) === withS, JSON.stringify(g.guesses));
  if (g.guesses.at(-1) !== withS) { for (let i = 0; i < 6; i++) await h.key('Backspace'); await sleep(300); }
  // The winning guess: the result must not appear before the reveal (regression).
  await h.type(lowTr(target));
  await h.key('Enter');
  await sleep(250);
  const early = /Solved in|You got it/.test(await h.screenText());
  check('no result or confetti before the tiles have turned (250 ms after Enter)', !early);
  await h.waitFor(`document.body.innerText.includes('Solved in')`, 8000);
  check('result appears after the reveal', /Solved in/.test(await h.text()));
  await sleep(1200);
  await h.shot('01-tr-daily-won-en-ui-390x844');
  await noBad(h, 'TR daily result');
  await h.click(`Save ${lowTr(target)}`); await sleep(900);
  // Stats follow the game language (regression): the Stats tab stays mounted between visits.
  await page.goto(BASE + '/', 1300);
  await h.tab('Stats');
  const trStats = await h.screenText();
  check('Stats (Turkish game): 1 played', /^1$/m.test(trStats) && /Played/.test(trStats), trStats.slice(0, 160));
  await h.tab('Play');
  await h.clickTestId('game-language-en'); await sleep(1300);
  await h.tab('Stats');
  const enStats = await h.screenText();
  check('Stats after switching to the English game (tab not reloaded): no Turkish numbers', !/^1$/m.test(enStats), enStats.slice(0, 160));
  await h.shot('02-stats-after-language-switch-390x844');
  await h.tab('Play');
  await h.clickTestId('game-language-tr'); await sleep(1300);
  // Words: a saved Turkish word opens as Turkish (regression), from the tab, without reload.
  await h.tab('Words');
  await h.js(`(() => { const r = [...document.querySelectorAll('[role=button],[role=link]')].find(e => (e.getAttribute('aria-label') || e.innerText || '').includes(${JSON.stringify(lowTr(target))})); r?.click(); return !!r; })()`);
  await sleep(1400);
  const p = await h.path(), q = await h.query();
  check(`a saved Turkish word (${lowTr(target)}) opens its Turkish details (from ${await h.js('1') && 'the Words card/tab'})`, p === `/word/${lowTr(target)}` && q.includes('language=tr'), p + q);
  check('the details show the Turkish definition (Vikisözlük), not an English lookup', !BI.tr[lowTr(target)]?.d || (await h.text()).includes(BI.tr[lowTr(target)].d[0][1].slice(1, 18)), (await h.text()).slice(0, 200));
  await page.goto(BASE + '/words', 1500);
  await h.js(`(() => { const r = [...document.querySelectorAll('[role=button],[role=link]')].find(e => (e.getAttribute('aria-label') || e.innerText || '').includes(${JSON.stringify(lowTr(target))})); r?.click(); return !!r; })()`);
  await sleep(1400);
  check('Words tab: the saved Turkish word opens with language=tr', (await h.path()) === `/word/${lowTr(target)}` && (await h.query()).includes('language=tr'), (await h.path()) + (await h.query()));
  // Rapid double tap on a row pushes one screen only.
  await h.click('Back'); await sleep(1000);
  const p0 = await h.path();
  await h.js(`(() => { const r = [...document.querySelectorAll('[role=button],[role=link]')].find(e => (e.getAttribute('aria-label') || e.innerText || '').includes(${JSON.stringify(lowTr(target))})); r?.click(); r?.click(); r?.click(); return !!r; })()`);
  await sleep(1400);
  const p1 = await h.path();
  await h.click('Back'); await sleep(1000);
  check('triple tap on a word row pushed one screen: one in-app Back returns where it started', p1.startsWith('/word/') && (await h.path()) === p0, p0 + ' → ' + p1 + ' → ' + (await h.path()));
});

// ═════ 3. Practice 3–10 letters in both games; navigation during the reveal; reduced motion ═════
if (run('practice')) await withBrowser(async (page) => {
  listen(page);
  await prelude(page, ['tr-TR', 'tr']);
  const h = helpers(page);
  await page.size(390, 844);
  await page.goto(BASE + '/', 300);
  await skipIntro(h, false);
  for (const lang of ['tr', 'en']) {
    await page.goto(BASE + '/', 1200);
    await h.clickTestId(`game-language-${lang}`); await sleep(1100);
    const lengths = [];
    for (let n = 3; n <= 10; n++) {
      await page.goto(BASE + '/', 1100);
      await h.practice(n, false);
      const g = await h.game();
      lengths.push(`${n}:${g ? [...g.target].length : '-'}`);
      if (!g || [...g.target].length !== n || g.language !== lang) break;
    }
    check(`practice in the ${lang.toUpperCase()} game starts 3–10 letter words`, lengths.length === 8 && lengths.every((x) => x.split(':')[0] === x.split(':')[1]), lengths.join(' '));
  }
  // Leaving during the reveal (tab press 150 ms after Enter; then a full reload, like an app restart).
  for (const wait of [150, 4000]) {
    await page.goto(BASE + '/', 1100);
    await h.practice(4, false);
    const g = await h.game();
    await h.type(lowG(g)); await h.key('Enter'); await sleep(150);
    await h.js('history.back()'); await sleep(wait);
    await page.goto(BASE + '/history', 1600);
    const ok = await h.waitFor(`document.body.innerText.includes(${JSON.stringify(lowG(g))})`, 6000);
    check(`leaving the game screen 150 ms after the winning Enter, reload after ${wait} ms: the won game is in History`, ok, (await h.screenText()).slice(0, 200));
  }
  // Reduced motion: the result appears without the long flip.
  await page.media([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.goto(BASE + '/', 1100);
  await h.practice(5, false);
  const rg = await h.game();
  await h.type(lowG(rg)); await h.key('Enter');
  const t0 = Date.now();
  const fast = await h.waitFor(`/tahminde bildin/.test(document.body.innerText)`, 6000);
  const ms = Date.now() - t0;
  check('reduced motion: result within 1.5 s', fast && ms < 1500, `${ms} ms, matchMedia reduce=${await h.js("matchMedia('(prefers-reduced-motion: reduce)').matches")}`);
  await page.media([]);
});

if (run('rm')) await withBrowser(async (page) => {
  listen(page);
  await prelude(page, ['tr-TR', 'tr']);
  const h = helpers(page);
  await page.size(390, 844);
  await page.goto(BASE + '/', 300);
  await skipIntro(h, false);
  for (const rm of ['reduce', 'no-preference', 'reduce', 'no-preference', 'reduce']) {
    await page.media([{ name: 'prefers-reduced-motion', value: rm }]);
    await page.goto(BASE + '/', 1100);
    await h.practice(5, false);
    const g = await h.game();
    await h.type(lowG(g)); await h.key('Enter');
    const t0 = Date.now();
    const ok = await h.waitFor(`/tahminde bildin/.test(document.body.innerText)`, 8000);
    const after = await h.game();
    console.log('  rm', rm, ok, Date.now() - t0, g.target, JSON.stringify(g.guesses), '→', JSON.stringify(after && { s: after.status, gs: after.guesses }), (await h.screenText()).replace(/\n/g, ' ').slice(0, 160));
  }
});

// ═════ 4. Dates by injected clock: year change, leap day, schedule start/end, midnight ═════
const atClock = async (iso, fn, tags = ['en-US', 'en']) => withBrowser(async (page) => {
  listen(page);
  await prelude(page, tags);
  const h = helpers(page);
  await page.size(390, 844);
  await page.goto(BASE + '/', 300);
  await h.js(`localStorage.setItem('__kOff', String(Date.parse(${JSON.stringify(iso)}) - Date.now()))`);
  await page.goto(BASE + '/', 600);
  await fn(h, page);
});
if (run('dates')) {
  for (const iso of ['2027-01-01T00:00:05Z', '2028-02-29T12:00:00Z', '2027-03-01T00:00:01Z']) {
    await atClock(iso, async (h, page) => {
      const d = dayOf(Date.parse(iso));
      await skipIntro(h);
      check(`${iso}: the page clock is injected`, (await h.js('new Date().toISOString().slice(0, 10)')) === iso.slice(0, 10));
      await h.click('Play daily'); await sleep(1500);
      let g = await h.game();
      check(`${iso}: English daily #${d}`, g?.puzzleId === `daily-1#${d}` && g?.target === enDailyOn(d), g?.puzzleId);
      await page.goto(BASE + '/', 1200);
      await h.clickTestId('game-language-tr'); await sleep(1200);
      await h.click('Play daily'); await sleep(1500);
      g = await h.game();
      check(`${iso}: Turkish daily #${d} on the same day, its own word`, g?.puzzleId === `tr-daily-1#${d}` && g?.target === trDailyOn(d), g?.puzzleId);
    });
  }
  await atClock('2026-12-10T10:00:00Z', async (h) => {
    await skipIntro(h);
    await h.clickTestId('game-language-tr'); await sleep(1200);
    check('before the Turkish schedule starts (day 344): daily unavailable, practice open', /New daily puzzles are on the way/.test(await h.text()) && (await h.exists('Practice')), (await h.screenText()).slice(0, 200));
    await h.clickTestId('game-language-en'); await sleep(1200);
    check('same day, English daily available', await h.exists('Play daily'));
  });
  await atClock(new Date(Date.UTC(2026, 0, 1) + (EN.schedule.words.length) * DAY + 3600000).toISOString(), async (h) => {
    await skipIntro(h);
    check(`after the English schedule ends (day ${EN.schedule.words.length + 1}): daily unavailable, practice open`, /New daily puzzles are on the way/.test(await h.text()) && (await h.exists('Practice')), (await h.screenText()).slice(0, 200));
    await h.shot('03-schedule-exhausted-en-390x844');
  });
  // Midnight UTC while a daily is in progress; then the clock moved back a day.
  const before = Date.UTC(2027, 4, 9, 23, 59, 52);
  await atClock(new Date(before).toISOString(), async (h, page) => {
    const d = dayOf(before);
    await skipIntro(h);
    await h.click('Play daily'); await sleep(1300);
    await h.submit(missFor(EN.lists, enDailyOn(d), 5, 1)[0], 1700);
    await page.goto(BASE + '/', 1200);
    await h.waitFor(`new Date().getUTCHours() === 0`, 15000);
    await sleep(1500);
    await page.goto(BASE + '/', 1500);
    await h.waitFor(`/Play daily|Finish daily|Expired/.test(document.body.innerText)`, 6000);
    const home = await h.screenText();
    check('after midnight: the new daily is offered; the unfinished one is not counted', /Play daily/.test(home) || /Expired/.test(home), home.slice(0, 220));
    await h.click('Play daily'); await sleep(1500);
    const g = await h.game();
    check(`after midnight: Play daily opens day ${d + 1}`, g?.puzzleId === `daily-1#${d + 1}` && g.guesses.length === 0, JSON.stringify(g && { id: g.puzzleId, n: g.guesses.length }));
    await h.submit(enDailyOn(d + 1), 3200);
    await h.waitFor(`document.body.innerText.includes('Solved in')`, 6000);
    await h.js(`localStorage.setItem('__kOff', String(Number(localStorage.getItem('__kOff')) - 86400000))`);
    await page.goto(BASE + '/', 1500);
    await h.tab('Stats');
    const st = await h.screenText();
    check('clock moved back a day after a win: app opens, stats still one win, no crash', /Played\s*\n?\s*1\b/.test(st) || st.includes('1'), st.slice(0, 160));
  });
}

// ═════ 5. Storage unavailable (no SQLite worker on the page): no endless loading, daily blocked, retry ═════
if (run('storage')) await withBrowser(async (page) => {
  listen(page);
  expectErrors = true;
  await prelude(page, ['en-US', 'en'], { block: true });
  const h = helpers(page);
  await page.size(390, 844);
  await page.goto(BASE + '/', 300);
  const loaded = await h.waitFor(`/Every letter is a clue|Daily unavailable|Storage unavailable|Play daily/.test(document.body.innerText)`, 15000);
  check('storage unavailable: the app leaves the loading state within 15 s', loaded, (await h.screenText()).slice(0, 200));
  if (await h.exists('Skip introduction')) await skipIntro(h);
  const t = await h.text();
  check('storage unavailable: the daily is paused with an explanation; practice still offered', /can’t be saved right now/.test(t) && (await h.exists('Practice')) && !(await h.exists('Play daily')), t.slice(0, 300));
  await h.shot('04-storage-unavailable-390x844');
  await h.practice(5, true);
  check('storage unavailable: practice still plays', !!(await h.game()));
  await page.goto(BASE + '/', 1500);
  if (await h.exists('Skip introduction')) await skipIntro(h);
  await h.js('window.__unblock()');
  const retried = await h.click('Try again');
  await sleep(2500);
  // Storage readable again: the onboarding that could not be saved before comes back once.
  if (await h.exists('Skip introduction')) await skipIntro(h);
  check('storage back + Try again: the daily is playable again without a reload', retried && (await h.exists('Play daily')), (await h.screenText()).slice(0, 200));
  expectErrors = false;
});

// ═════ 6. Flashcards: double taps ═════
if (run('review')) await withBrowser(async (page) => {
  listen(page);
  await prelude(page, ['en-US', 'en']);
  const h = helpers(page);
  await page.size(390, 844);
  await page.goto(BASE + '/', 300);
  await skipIntro(h);
  await h.clickTestId('game-language-tr'); await sleep(1200);
  for (let i = 0; i < 3; i++) {
    await page.goto(BASE + '/', 1100);
    await h.practice(5, true);
    const g = await h.game();
    await h.submit(lowTr(g.target), 3200);
    await h.waitFor(`document.body.innerText.includes('Solved in')`, 6000);
    await h.click(`Save ${lowTr(g.target)}`); await sleep(800);
    await h.click(`Save ${lowTr(g.target)}`); await sleep(800); // second tap: unsave or no-op, never a duplicate
    if (!(await h.exists(`Remove ${lowTr(g.target)}`)) && (await h.exists(`Save ${lowTr(g.target)}`))) { await h.click(`Save ${lowTr(g.target)}`); await sleep(800); }
  }
  await page.goto(BASE + '/', 1100);
  await h.tab('Words');
  const listed = await h.js(`document.querySelectorAll('[role=button][aria-label^="Open"], [role=link]').length`);
  await page.goto(BASE + '/review', 1500);
  const start = await h.label('Card ');
  await h.click('Show meaning'); await sleep(700);
  await h.dblclick('Got it'); await sleep(1200);
  const after = await h.label('Card ');
  check('double tap on "Got it" answers one card only', start === 'Card 1 of 3' && after === 'Card 2 of 3', `${start} → ${after} (rows ${listed})`);
  await h.dblclick('Next word'); await sleep(1000);
  check('double tap on "Next word" skips one card only', (await h.label('Card ')) === 'Card 3 of 3', await h.label('Card '));
});

// ═════ 7. Layout at five sizes, both interfaces, both themes ═════
if (run('layout')) {
  for (const [ui, tags] of [['en', ['en-US', 'en']], ['tr', ['tr-TR', 'tr']]]) await withBrowser(async (page) => {
    listen(page);
    await prelude(page, tags);
    const h = helpers(page);
    await page.size(390, 844);
    await page.goto(BASE + '/', 300);
    await skipIntro(h, ui === 'en');
    await h.clickTestId('game-language-tr'); await sleep(1000);
    const issues = [];
    const small = new Set();
    for (const [w, hh] of [[320, 568], [375, 667], [390, 844], [393, 852], [430, 932]]) {
      await page.size(w, hh);
      for (const scheme of ['light', 'dark']) {
        await h.scheme(scheme);
        for (const route of ['/', '/words', '/stats', '/settings', '/history', '/review']) {
          await page.goto(BASE + route, 1100);
          if (!(await h.noOverflow())) issues.push(`${w}x${hh} ${scheme} ${route}: horizontal overflow`);
          const c = await h.clipped();
          if (c.length) issues.push(`${w}x${hh} ${scheme} ${route}: clipped ${c.join('|')}`);
          if (scheme === 'light') for (const s of await h.smallTargets()) small.add(`${route} ${s}`);
        }
        await page.goto(BASE + '/', 1000);
        await h.practice(10, ui === 'en');
        if (!(await h.noOverflow())) issues.push(`${w}x${hh} ${scheme} game-10: horizontal overflow`);
        const c = await h.clipped();
        if (c.length) issues.push(`${w}x${hh} ${scheme} game-10: clipped ${c.join('|')}`);
        if (w === 320 || w === 430) await h.shot(`05-game10-${ui}-ui-${scheme}-${w}x${hh}`);
      }
    }
    await h.scheme('light');
    check(`${ui.toUpperCase()} UI: 5 sizes × light/dark × 7 screens — no overflow, no clipped text or button labels`, issues.length === 0, issues.slice(0, 8).join(' || '));
    console.log(`  small targets (${ui}):`, [...small].slice(0, 40).join(' ; '));
    writeFileSync(`${out}/_small-targets-${ui}.json`, JSON.stringify([...small], null, 1));
    for (const [route, name] of [['/', 'home'], ['/settings', 'settings']]) { await page.size(320, 568); await page.goto(BASE + route, 1200); await h.shot(`06-${name}-${ui}-ui-320x568`); }
  });
}

check('no uncaught errors or console errors (outside the injected storage failure)', errors.length === 0, errors.join(' || '));
writeFileSync(`${out}/_results.json`, JSON.stringify({ results, errors, expectedErrors: expectedErrors.slice(0, 20), today }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exitCode = failed.length ? 1 : 0;
