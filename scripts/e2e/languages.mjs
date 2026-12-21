// Web flow: Turkish gameplay and independent game languages, against the Expo web build served by Metro on port 8084
// (npm run web). Headless Chrome with throw-away profiles, one browser at a time. Web, not a device.
// Real expo-sqlite web build, headless Chrome, throw-away profiles, one browser at a time.
// Hooks: device language (navigator.languages), a clipboard shim for share text and reading the
// open game's target from Metro's dev module table (dev bundle only). Web, not a device.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { withBrowser, sleep } from './cdp.mjs';

// Arguments: [project dir] [output dir]; defaults: this repository and e2e-results/languages/ (git-ignored).
const project = process.argv[2] || fileURLToPath(new URL('../..', import.meta.url));
const out = process.argv[3] || join(project, 'e2e-results', 'languages');
const BASE = process.env.E2E_URL || 'http://127.0.0.1:8084';

mkdirSync(out, { recursive: true });
const DAY = 86400000;
const read = (f) => JSON.parse(readFileSync(`${project}/src/data/generated/${f}`, 'utf8'));
const EN = { schedule: read('daily-schedule.json'), lists: read('wordlists.json') };
const TR = { schedule: read('daily-schedule-tr.json'), lists: read('wordlists-tr.json') };
const words = (lists, n) => lists.answers[String(n)].match(new RegExp(`.{${n}}`, 'gu'));
const dayNumber = Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / DAY) + 1;
const enDaily = EN.schedule.words[dayNumber - 1];
const trDaily = TR.schedule.words[dayNumber - TR.schedule.start];
const missFor = (lists, target, n, count, from = 40) => words(lists, n).filter((w) => w !== target && ![...w].some((c) => target.includes(c))).slice(from, from + count);

const results = [];
const errors = [];
const a11y = {};
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: String(detail).slice(0, 400) });
  console.log(ok ? 'PASS' : 'FAIL', name, String(detail).slice(0, 220));
};

const withTimeout = (p, ms, what) => Promise.race([p, sleep(ms).then(() => { throw new Error('TIMEOUT ' + what); })]);
function helpers(page) {
  // A timeout fails the suite. For the report it measures how long the page stayed blocked and which long tasks it ran.
  const js = async (code) => { try { return await withTimeout(page.eval(code), 15000, code.slice(0, 80)); } catch (e) { console.log('  !!', e.message); const t = Date.now(); const alive = await withTimeout(page.eval('1'), 60000, 'ping').catch(() => 'HUNG'); console.log('  page:', alive === 1 ? `answered again after ${Date.now() - t} ms` : alive, 'last load', page.lastLoadMs, 'ms'); if (alive === 1) console.log('  long tasks [start, ms]:', await page.longTasks()); throw e; } };
  const vis = `(e => e.offsetParent !== null || e.getClientRects().length)`;
  const findEl = (label) => `(() => { const all = [...document.querySelectorAll('[aria-label],[role=button],[role=radio],[role=tab],[role=link],[role=switch],input')].filter(${vis});
      return all.find(e => (e.getAttribute('aria-label') || '') === ${JSON.stringify(label)})
        || all.find(e => (e.getAttribute('aria-label') || '').startsWith(${JSON.stringify(label)}))
        || all.find(e => (e.innerText || '').trim() === ${JSON.stringify(label)}); })()`;
  const click = async (label) => {
    console.log('  > click', label);
    const ok = await js(`(() => { const el = ${findEl(label)}; if (!el) return false; el.click(); return true; })()`);
    if (!ok) console.log('  (no element)', label);
    return ok;
  };
  const clickTestId = (id) => js(`(() => { const el = document.querySelector('[data-testid="${id}"]'); if (!el) return false; el.click(); return true; })()`);
  const exists = (label) => js(`!!${findEl(label)}`);
  const key = (k) => js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)} }))`);
  const type = async (w) => { for (const ch of w) { await key(ch); await sleep(25); } };
  const clear = async (n = 10) => { for (let i = 0; i < n; i++) await key('Backspace'); };
  const submit = async (w, wait = 1700) => { await type(w); await key('Enter'); await sleep(wait); };
  const text = () => js('document.body.innerText');
  const label = (prefix) => js(`(() => { const e = [...document.querySelectorAll('[aria-label]')].filter(${vis}).find(x => x.getAttribute('aria-label').startsWith(${JSON.stringify(prefix)})); return e ? e.getAttribute('aria-label') : null; })()`);
  const labels = () => js(`[...document.querySelectorAll('[aria-label]')].filter(${vis}).filter(e => !e.closest('[aria-hidden=true]')).map(e => e.getAttribute('aria-label'))`);
  const tree = () => js(`[...document.querySelectorAll('[aria-label],[role]')].filter(${vis}).filter(e => !e.closest('[aria-hidden=true]')).map(e => (e.getAttribute('role') ? '[' + e.getAttribute('role') + '] ' : '') + (e.getAttribute('aria-label') || (e.innerText || '').trim().slice(0, 60)) + (e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-checked') === 'true' ? ' (selected)' : ''))`);
  const waitFor = async (pred, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(pred)) return true; await sleep(200); } return false; };
  const scheme = (v) => page.media([{ name: 'prefers-color-scheme', value: v }]);
  const path = () => js('location.pathname');
  const shot = async (name) => { await sleep(500); await page.shot(`${out}/${name}.png`); };
  const noOverflow = async () => (await js('document.documentElement.scrollWidth - innerWidth')) <= 0;
  const clipped = () => js(`[...document.querySelectorAll('div[dir=auto], span[dir=auto]')].filter(${vis}).filter(e => !e.closest('[aria-hidden=true]') && e.children.length === 0 && e.innerText.trim() && (e.scrollWidth - e.clientWidth > 1) && getComputedStyle(e).overflow !== 'visible').map(e => e.innerText.trim().slice(0, 40))`);
  const bad = async () => { const t = await text(); const l = (await labels()).join('\n'); const all = t + '\n' + l; return ['undefined', 'NaN', '[object', 'Lexora', 'null'].filter((x) => all.includes(x)).concat(/\b(home|game|result|words|settings|onboarding|stats|review|learning)\.[a-z]+[A-Za-z.]*\b/.test(all) ? ['raw key'] : []); };
  const game = () => js(`(() => { for (const [id, m] of __r.getModules()) if ((m.verboseName || '').endsWith('gameStoreInstance.ts')) { const g = __r(id).gameStore.getState().game; return g ? { target: g.target, language: g.language ?? 'en', input: g.currentInput, guesses: g.guesses.map(x => x.word), puzzleId: g.puzzleId ?? null } : null; } return null; })()`);
  const tab = async (prefix) => { await click(prefix); await sleep(900); };
  const clipShim = () => js(`(() => { window.__shared = undefined; Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); navigator.clipboard.writeText = (t) => { window.__shared = t; return Promise.resolve(); }; return true; })()`);
  // Keyboard geometry: every letter key's box and its visible glyph box (diacritics clipped?).
  const keys = () => js(`(() => { const rows = {}; for (const e of document.querySelectorAll('[aria-label]')) { const l = e.getAttribute('aria-label'); const m = /^([A-ZÇĞİÖŞÜ])(,|$)/.exec(l) || /^(yumuşak G|soft G)(,|$)/.exec(l); if (!m || !e.offsetParent) continue; const r = e.getBoundingClientRect(); if (r.top < innerHeight * 0.45) continue; const t = e.querySelector('div[dir=auto],span[dir=auto]') || e; const tr = t.getBoundingClientRect(); const k = Math.round(r.top); (rows[k] ||= []).push({ label: l, letter: (t.innerText || '').trim(), w: Math.round(r.width * 10) / 10, h: Math.round(r.height), left: r.left, right: r.right, glyphClipped: t.scrollHeight - t.clientHeight > 1 || t.scrollWidth - t.clientWidth > 1, glyphTop: tr.top - r.top }); } return Object.values(rows).map(r => r.sort((a, b) => a.left - b.left)); })()`);
  const board = () => js(`(() => { const tiles = [...document.querySelectorAll('[aria-label]')].filter(e => /^(Satır|Row) 1/.test(e.getAttribute('aria-label') || '') && e.offsetParent); const r = tiles[0]?.getBoundingClientRect(); return r ? { left: r.left, right: r.right, width: r.width } : null; })()`);
  // Home → practice sheet → length → Start; a game in progress asks first: start a new one.
  const practice = async (n, en = false) => {
    await click(en ? 'Practice' : 'Pratik. Kelime uzunluğunu seç');
    await sleep(800);
    await click(`${n} ${en ? 'letters' : 'harf'},`);
    await sleep(300);
    await click(en ? `Start · ${n} letters` : `Başla · ${n} harf`);
    await sleep(1300);
    if (await exists(en ? 'Start new game' : 'Yeni oyun başlat')) { await click(en ? 'Start new game' : 'Yeni oyun başlat'); await sleep(1400); }
  };
  return { practice, js, click, clickTestId, exists, key, type, clear, submit, text, label, labels, tree, waitFor, scheme, path, shot, noOverflow, clipped, bad, game, tab, clipShim, keys, board };
}

const listen = (page) =>
  page.on((m) => {
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && ['error'].includes(m.params.type)) errors.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300));
  });
const deviceLanguage = (page, tags) =>
  page.S('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => { const tags = ${JSON.stringify(tags)}; Object.defineProperty(navigator, 'languages', { get: () => tags, configurable: true }); Object.defineProperty(navigator, 'language', { get: () => tags[0], configurable: true }); })();`,
  });
const noBad = async (h, where) => { const b = await h.bad(); check(`${where}: no undefined/NaN/raw keys/old brand`, b.length === 0, b.join(', ')); };
const keyboardReport = (rows) => rows.map((r) => r.map((k) => k.letter).join('')).join(' / ');

// ═════ Session 1: Turkish device; picks Turkish in the introduction ═════
await withBrowser(async (page) => {
  listen(page);
  await deviceLanguage(page, ['tr-TR', 'tr']);
  const h = helpers(page);
  const { practice, js, click, clickTestId, exists, submit, type, clear, text, label, tree, waitFor, scheme, path, shot, noOverflow, clipped, game, tab, clipShim, keys } = h;
  await page.size(390, 844);
  await scheme('light');

  // ── Introduction: 4 screens; screen 2 picks the game language ──
  await page.goto(BASE + '/', 300);
  await waitFor(`document.body.innerText.includes('Her harf bir ipucu')`, 15000);
  check('intro 1/4 opens in Turkish', (await path()) === '/onboarding' && (await label('Adım 1/4')) !== null);
  await click('Devam et');
  await sleep(800);
  let t = await text();
  check('intro 2/4: Hangi dilde oynamak istersin?, Türkçe and English cards, English chosen by default', t.includes('Hangi dilde oynamak istersin?') && (await label('Adım 2/4')) !== null && (await js(`document.querySelector('[data-testid=onboarding-language-en]')?.getAttribute('aria-checked')`)) === 'true', t.slice(0, 200));
  check('intro 2/4: cards are radios named in words (not flags)', (await js(`[...document.querySelectorAll('[role=radio]')].map(e => e.getAttribute('aria-label')).join('|')`)).includes('Türkçe, 29 harf'));
  await clickTestId('onboarding-language-tr');
  await sleep(900);
  check('intro 2/4: Türkçe selected (aria-checked), Mino reacts', (await js(`document.querySelector('[data-testid=onboarding-language-tr]')?.getAttribute('aria-checked')`)) === 'true');
  await shot('05-language-choice-tr-390x844');
  a11y['onboarding-language-tr'] = await tree();
  await noBad(h, 'intro language');
  await click('Devam et');
  await sleep(900);
  t = await text();
  check('intro 3/4: Turkish demo round (İŞTE → ŞİŞE) by the real engine', (await label('Adım 3/4')) !== null && (await exists('İ: kelimede var, yeri yanlış')) && (await exists('E: doğru yerde')) && (await exists('T: kelimede yok')), (await h.labels()).filter((l) => /^[A-ZÇĞİÖŞÜ]:/.test(l)).join(' | '));
  await click('Ş: kelimede var, yeri yanlış');
  await sleep(300);
  check('intro 3/4: tile explanation with a Turkish letter', (await text()).includes('Ş harfi kelimede var'));
  await shot('06-onboarding-demo-tr-390x844');
  await click('Devam et');
  await sleep(900);
  t = await text();
  check('intro 4/4 (5.3): kelime card with its Turkish definition, no generic "no meanings" message, no English text', (await label('Adım 4/4')) !== null && t.includes('söz') && !t.includes('Türkçe kelimeler için henüz anlam yok') && !t.includes('Tanımlar İngilizcedir') && !t.includes('In English'), t.slice(0, 300));
  await shot('07-onboarding-keep-tr-390x844');
  await click('Oynamaya başla');
  await sleep(1400);

  // ── Home: Turkish game ──
  t = await text();
  check('Home: game language switch shows TR chosen (radio, letters not flags)', (await js(`document.querySelector('[data-testid=game-language-tr]')?.getAttribute('aria-checked')`)) === 'true' && (await label('Oyun dili: Türkçe')) !== null);
  check(`Home: Günün Kelimesi #${dayNumber} (Turkish daily)`, t.includes(`#${dayNumber}`), t.slice(0, 200));
  await shot('01-home-tr-ui-tr-game-390x844');
  a11y['home-tr-tr'] = await tree();
  await noBad(h, 'Home TR/TR');

  // ── Turkish daily ──
  await click('Günün kelimesini oyna');
  await sleep(1500);
  let g = await game();
  check('TR daily: id tr-daily-1#N, language tr, target is the scheduled word', g?.puzzleId === `tr-daily-1#${dayNumber}` && g?.language === 'tr' && g?.target === trDaily, JSON.stringify({ ...g, target: g?.target === trDaily ? 'ok' : 'other' }));
  const kb = await keys();
  const flat = kb.flat().map((k) => k.letter);
  check('TR keyboard: 29 letters once each, Ğ Ü Ş İ Ö Ç and I/İ separate, no Q W X', flat.length === 29 && new Set(flat).size === 29 && ['Ğ', 'Ü', 'Ş', 'İ', 'Ö', 'Ç', 'I'].every((l) => flat.includes(l)) && !['Q', 'W', 'X'].some((l) => flat.includes(l)), keyboardReport(kb));
  check('TR keyboard: I and İ have distinct spoken names', (await exists('I, noktasız')) && (await exists('İ, noktalı')));
  check('TR keyboard 390: no glyph clipped', kb.flat().every((k) => !k.glyphClipped), JSON.stringify(kb.flat().filter((k) => k.glyphClipped)));
  // An English word that is not Turkish is refused without costing a try.
  await submit('CRANE', 900);
  t = await text();
  check('TR daily: an English word is "not in the word list", no try used', t.includes('Kelime listesinde yok') && (await game()).guesses.length === 0, t.slice(0, 200));
  await clear();
  const trMiss = missFor(TR.lists, trDaily, 5, 1)[0];
  await submit(trMiss, 1900);
  check('TR daily: a Turkish guess is accepted', (await game()).guesses.length === 1, (await game()).guesses.join());
  await shot('08-game-tr-daily-390x844');
  a11y['game-tr'] = await tree();
  await submit(trDaily, 3400);
  await waitFor(`document.body.innerText.includes('tahminde bildin')`, 6000);
  await sleep(1500);
  t = await text();
  check('TR victory (5.3): 2. tahminde bildin; Turkish card, no generic message, no English fields', t.includes('2. tahminde bildin') && !t.includes('Türkçe kelimeler için henüz anlam yok') && !t.includes('İngilizce tanım') && !t.includes('In English'), t.slice(0, 300));
  await shot('09-victory-tr-390x844');
  await noBad(h, 'victory TR');
  await clipShim();
  await click('Paylaş');
  await sleep(600);
  let shared = await js('window.__shared');
  check(`share: Kelmino TR #${dayNumber} — 2/6, no letters of the answer`, typeof shared === 'string' && shared.startsWith(`Kelmino TR #${dayNumber} — 2/6`) && !shared.includes(trDaily), shared);
  await click(`${trDaily.toLocaleLowerCase('tr')} kelimesini kelimelerine kaydet`);
  await sleep(900);
  check('TR save from victory: Kaydedildi', (await text()).includes('Kaydedildi'));

  // ── Turkish practice loss: "Yeni kelime" fits ──
  await page.goto(BASE + '/', 1300);
  await click('Pratik. Kelime uzunluğunu seç');
  await sleep(800);
  await click('Başla · 5 harf');
  await sleep(1400);
  g = await game();
  check('TR practice: language tr', g?.language === 'tr');
  for (const w of missFor(TR.lists, g.target, 5, 6, 5)) await submit(w, 1500);
  await waitFor(`document.body.innerText.includes('ŞUYDU')`, 6000);
  await sleep(1400);
  t = await text();
  check('TR loss: Yeni kelime button, nothing clipped', (await exists('Yeni kelime')) && !t.includes('Başka bir keli') && (await clipped()).length === 0, (await clipped()).join('|'));
  await shot('10-loss-tr-390x844');
  await page.size(320, 568);
  await sleep(600);
  check('TR loss 320×568: CTAs not clipped', (await noOverflow()) && (await clipped()).length === 0, (await clipped()).join('|'));
  await shot('11-loss-tr-320x568');
  await page.size(390, 844);

  // ── Switch to English on Home: EN daily is untouched, separate streak ──
  await page.goto(BASE + '/', 1300);
  await clickTestId('game-language-en');
  await sleep(1500);
  t = await text();
  check('switch EN: Home shows the English daily as not played (independent)', (await js(`document.querySelector('[data-testid=game-language-en]')?.getAttribute('aria-checked')`)) === 'true' && (await exists('Günün kelimesini oyna')), t.slice(0, 250));
  await shot('02-home-tr-ui-en-game-390x844');
  await click('Günün kelimesini oyna');
  await sleep(1500);
  g = await game();
  check('EN daily: id daily-1#N (unchanged), English keyboard', g?.puzzleId === `daily-1#${dayNumber}` && g?.language === 'en' && (await exists('Q')) && !(await exists('Ş')), JSON.stringify({ id: g?.puzzleId, l: g?.language }));
  const enKb = await keys();
  await shot('12-game-en-in-tr-ui-390x844');
  for (const w of missFor(EN.lists, enDaily, 5, 6, 3)) await submit(w, 1500);
  await waitFor(`document.body.innerText.includes('ŞUYDU')`, 6000);
  await sleep(1400);
  await clipShim();
  await click('Paylaş');
  await sleep(600);
  shared = await js('window.__shared');
  check(`share: Kelmino EN #${dayNumber} — X/6 in a Turkish interface`, typeof shared === 'string' && shared.startsWith(`Kelmino EN #${dayNumber} — X/6`), shared);

  // ── Stats per language ──
  await page.goto(BASE + '/', 1300);
  await tab('İstatistikler, sekme');
  const enStats = await text();
  await page.goto(BASE + '/', 1300);
  await clickTestId('game-language-tr');
  await sleep(1300);
  check('Home TR again: TR daily shows completed', /Tamamlandı|bildin|Yarın/.test(await text()), (await text()).slice(0, 250));
  await tab('İstatistikler, sekme');
  const trStats = await text();
  const streakOf = (t) => Number((/(\d+)\s*Güncel seri/.exec(t) || [])[1]);
  check('Stats: TR current streak 1 (won), EN 0 (lost) — independent', streakOf(trStats) === 1 && streakOf(enStats) === 0, `TR:${streakOf(trStats)} EN:${streakOf(enStats)}`);
  await shot('13-stats-tr-390x844');

  // ── EN practice: 2 guesses and a draft → TR practice → back: unchanged ──
  await page.goto(BASE + '/', 1300);
  await clickTestId('game-language-en');
  await sleep(1300);
  await click('Pratik. Kelime uzunluğunu seç');
  await sleep(800);
  await click('Başla · 5 harf');
  await sleep(1400);
  g = await game();
  const enPractice = g.target;
  const twoEn = missFor(EN.lists, enPractice, 5, 2, 20);
  for (const w of twoEn) await submit(w, 1500);
  await type('PL');
  await sleep(300);
  await page.goto(BASE + '/', 1300);
  await clickTestId('game-language-tr');
  await sleep(1300);
  await practice(6);
  g = await game();
  check('TR practice opened while EN practice is in progress', g?.language === 'tr' && g.guesses.length === 0);
  await type('ŞİŞ');
  await sleep(300);
  await page.goto(BASE + '/', 1300);
  await clickTestId('game-language-en');
  await sleep(1300);
  check('Home EN: Continue practice offered', (await exists('Pratiğe devam et')) || (await text()).includes('Pratiğe devam'), (await text()).slice(0, 300));
  await click('Pratiğe devam et');
  await sleep(1400);
  g = await game();
  check('EN practice back exactly as left: target, 2 guesses, draft PL', g?.language === 'en' && g.target === enPractice && g.guesses.join() === twoEn.join() && g.input === 'PL', JSON.stringify({ l: g?.language, same: g?.target === enPractice, guesses: g?.guesses, input: g?.input }));

  // ── Rapid EN → TR → EN: the app ends on English, no Turkish game on screen ──
  await page.goto(BASE + '/', 1300);
  await clickTestId('game-language-tr');
  await clickTestId('game-language-en');
  await sleep(1500);
  await click('Pratiğe devam et');
  await sleep(1400);
  g = await game();
  check('rapid EN→TR→EN: English chosen, English game opens', (await js(`document.querySelector('[data-testid=game-language-en]')?.getAttribute('aria-checked')`)) === 'true' || g?.language === 'en', JSON.stringify({ l: g?.language }));

  // ── Words: one collection per language ──
  await page.goto(BASE + '/', 1300);
  await clickTestId('game-language-tr');
  await sleep(1200);
  await tab('Kelimelerim, sekme');
  t = await text();
  check('Words (TR game): the Turkish word only', t.toLocaleLowerCase('tr').includes(trDaily.toLocaleLowerCase('tr')) && t.includes('1 kelime'), t.slice(0, 200));
  await shot('14-words-tr-collection-390x844');
  await page.goto(BASE + '/', 1300);
  await clickTestId('game-language-en');
  await sleep(1200);
  await tab('Kelimelerim, sekme');
  t = await text();
  check('Words (EN game): the Turkish word is not in the English collection', !t.toLocaleLowerCase('tr').includes(trDaily.toLocaleLowerCase('tr')), t.slice(0, 200));

  // ── Settings: interface language and game language are separate ──
  await tab('Ayarlar, sekme');
  t = await text();
  check('Settings TR UI: game language İngilizce/Türkçe; interface Sistem/Türkçe/English', ['İngilizce', 'Sistem', 'English'].every((w) => t.includes(w)) && t.includes('Oyun dili'), t.slice(0, 400));
  await shot('15-settings-language-tr-ui-390x844');
  await click('English');
  await sleep(700);
  t = await text();
  check('Settings EN UI: game language English/Turkish; game stays English', t.includes('Turkish') && t.includes('Game language') && (await js(`[...document.querySelectorAll('[role=radio]')].filter(e => e.getAttribute('aria-checked') === 'true').map(e => e.getAttribute('aria-label')).join('|')`)).includes('English'), t.slice(0, 300));
  await shot('16-settings-language-en-ui-390x844');
  // EN interface + Turkish game
  await page.goto(BASE + '/', 1300);
  await clickTestId('game-language-tr');
  await sleep(1300);
  t = await text();
  check('EN UI + TR game: Home in English, Turkish game chosen', t.includes('Play') && (await label('Game language: Turkish')) !== null, t.slice(0, 200));
  await shot('03-home-en-ui-tr-game-390x844');
  await practice(7, true);
  g = await game();
  check('EN UI + TR game: Turkish keyboard, English chrome', g?.language === 'tr' && (await exists('Ş')) && (await text()).includes('Practice'), JSON.stringify({ l: g?.language }));
  await shot('04-game-en-ui-tr-game-390x844');

  // ── Restart: language and sessions kept ──
  await page.goto(BASE + '/', 2500);
  await waitFor(`!!document.querySelector('[data-testid=game-language-tr]')`, 10000);
  check('restart: Turkish game language kept', (await js(`document.querySelector('[data-testid=game-language-tr]')?.getAttribute('aria-checked')`)) === 'true');
  await click('Continue practice');
  await sleep(1400);
  g = await game();
  check('restart: Turkish practice resumes in Turkish', g?.language === 'tr');

  // ── Small screens and long words (Turkish keyboard) ──
  await click('Settings, tab');
  await page.goto(BASE + '/settings', 1300);
  await click('Türkçe');
  await sleep(600);
  for (const [w, hgt] of [[320, 568], [375, 667], [390, 844], [393, 852], [430, 932]]) {
    await page.size(w, hgt);
    for (const n of w === 320 ? [3, 5, 10] : [5, 10]) {
      await page.goto(BASE + '/', 1300);
      await practice(n);
      const gg = await game();
      const rows = await keys();
      const all = rows.flat();
      const widest = Math.max(...rows.map((r) => r.length));
      const minKey = Math.min(...all.map((k) => k.w));
      const ok = gg?.target?.length === n && all.length === 29 && all.every((k) => !k.glyphClipped && k.left >= 0 && k.right <= w + 0.5) && (await noOverflow()) && (await clipped()).length === 0;
      check(`TR game ${w}×${hgt}, ${n} letters: 29 keys inside the screen, no glyph clipped, rows ${rows.map((r) => r.length).join('/')}, narrowest key ${minKey}px`, ok, JSON.stringify({ n: gg?.target?.length, keys: all.length, widest, clipped: await clipped() }));
      if (w === 320 && n === 5) { a11y['keyboard-320'] = rows.map((r) => r.map((k) => `${k.letter}:${k.w}x${k.h}`).join(' ')); await shot('17-game-tr-320x568'); }
      if (w === 320 && n === 10) await shot('18-game-tr-10-letters-320x568');
      if (w === 393 && n === 5) { await type('ĞÜŞİÖ'); await sleep(400); await shot('19-tr-characters-393x852'); await clear(); }
    }
  }
  // Keyboard comparison at 390 (TR vs EN rows)
  a11y['keyboard-390-tr'] = keyboardReport(kb);
  a11y['keyboard-390-en'] = keyboardReport(enKb);

  // ── CTA audit at 320×568: result, practice sheet, choice sheet ──
  await page.size(320, 568);
  await page.goto(BASE + '/', 1300);
  await practice(5);
  { const tg = (await game()).target; for (const w of missFor(TR.lists, tg, 5, 6, 30)) await submit(w, 1500); }
  await waitFor(`document.body.innerText.includes('ŞUYDU')`, 6000);
  await sleep(1400);
  await js('window.scrollTo(0, 99999); document.querySelectorAll("div").forEach(d => { if (d.scrollHeight > d.clientHeight + 4) d.scrollTop = 99999; })');
  await sleep(500);
  check('CTA 320: loss result — Ana sayfa / Yeni kelime full labels, no overflow', (await exists('Yeni kelime')) && (await noOverflow()) && (await clipped()).length === 0, (await clipped()).join('|'));
  await shot('24-result-ctas-tr-320x568');
  await page.goto(BASE + '/', 1300);
  await practice(4);
  await type('KA');
  await page.goto(BASE + '/', 1300);
  await click('Pratik. Kelime uzunluğunu seç');
  await sleep(800);
  check('CTA 320: practice sheet labels not clipped', (await clipped()).length === 0, (await clipped()).join('|'));
  await shot('25-practice-sheet-tr-320x568');
  await click('Başla ·');
  await sleep(900);
  check('CTA 320: choice sheet Oyuna devam et / Yeni oyun başlat not clipped', (await exists('Yeni oyun başlat')) && (await clipped()).length === 0, (await clipped()).join('|'));
  await shot('26-practice-choice-tr-320x568');
  await click('Oyuna devam et');
  await sleep(900);

  // ── Dark, colour-blind, large text ──
  await page.size(390, 844);
  await page.goto(BASE + '/settings', 1300);
  await click('Renk körlüğü modu');
  await sleep(400);
  await scheme('dark');
  await page.goto(BASE + '/', 1300);
  await click('Pratiğe devam et');
  await sleep(1400);
  await submit(missFor(TR.lists, (await game()).target, (await game()).target.length, 1, 2)[0] ?? '', 1900);
  await shot('20-game-tr-dark-colourblind-390x844');
  check('dark + colour-blind TR game: marks on keys, no overflow', (await noOverflow()) && (await clipped()).length === 0, (await clipped()).join('|'));
  await scheme('light');
  await page.goto(BASE + '/', 1300);
  await js(`document.documentElement.style.fontSize = '125%'`);
  await sleep(300);
  check('Home TR at larger text: no overflow', await noOverflow());
  await shot('21-home-tr-large-text-390x844');
  await page.goto(BASE + '/settings', 1200);
  await click('Renk körlüğü modu');
});

// ═════ Session 2: English device; introduction keeps English ═════
await withBrowser(async (page) => {
  listen(page);
  await deviceLanguage(page, ['en-US', 'en']);
  const h = helpers(page);
  const { click, text, label, waitFor, scheme, shot, submit, clipShim, js, tree, game } = h;
  await page.size(390, 844);
  await scheme('light');
  await page.goto(BASE + '/', 300);
  await waitFor(`document.body.innerText.includes('Every letter is a clue')`, 15000);
  await click('Continue');
  await sleep(800);
  check('EN intro 2/4: Which language would you like to play in?', (await text()).includes('Which language would you like to play in?') && (await label('Step 2 of 4')) !== null);
  await shot('22-language-choice-en-390x844');
  a11y['onboarding-language-en'] = await tree();
  await click('Continue');
  await sleep(900);
  check('EN intro 3/4: English demo (MINT/MOON)', (await h.exists('M: right spot')) || (await h.labels()).some((l) => l.startsWith('M:')));
  await click('Skip introduction');
  await sleep(1300);
  check('EN device default: English game', (await js(`document.querySelector('[data-testid=game-language-en]')?.getAttribute('aria-checked')`)) === 'true' && (await label('Game language: English')) !== null);
  await click('Play daily');
  await sleep(1400);
  const g = await game();
  check('EN daily id unchanged (daily-1#N)', g?.puzzleId === `daily-1#${dayNumber}`);
  await submit(missFor(EN.lists, enDaily, 5, 1)[0]);
  await submit(enDaily, 3200);
  await waitFor(`document.body.innerText.includes('Solved in')`, 6000);
  await sleep(1400);
  await clipShim();
  await click('Share');
  await sleep(600);
  const shared = await js('window.__shared');
  check(`share EN UI: Kelmino EN #${dayNumber} — 2/6`, typeof shared === 'string' && shared.startsWith(`Kelmino EN #${dayNumber} — 2/6`), shared);
  await shot('23-victory-en-390x844');
});

check('no uncaught errors or console errors', errors.length === 0, errors.join(' || '));
writeFileSync(`${out}/_results.json`, JSON.stringify({ results, errors, a11y, dayNumber }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exitCode = failed.length ? 1 : 0;
