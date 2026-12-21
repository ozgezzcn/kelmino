// Web flow: practice difficulty levels and hints (counts per help rules 2, meaning hint included), against the Expo web build served by Metro on
// port 8084 (npm run web). Headless Chrome with throw-away profiles, one browser at a time. Web, not a device.
// The hidden word is read from the dev module table only to pick wrong guesses and to check that it never
// shows up on screen; it is never printed.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { withBrowser, sleep } from './cdp.mjs';

// Arguments: [project dir] [output dir]; defaults: this repository and e2e-results/gameplay/ (git-ignored).
const project = process.argv[2] || fileURLToPath(new URL('../..', import.meta.url));
const out = process.argv[3] || join(project, 'e2e-results', 'gameplay');
const BASE = process.env.E2E_URL || 'http://127.0.0.1:8084';
mkdirSync(out, { recursive: true });

const read = (f) => JSON.parse(readFileSync(`${project}/src/data/generated/${f}`, 'utf8'));
const LISTS = { en: read('wordlists.json'), tr: read('wordlists-tr.json') };
const words = (lang, n) => LISTS[lang].answers[String(n)].match(new RegExp(`.{${n}}`, 'gu'));

const results = [];
const errors = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: String(detail).slice(0, 300) });
  console.log(ok ? 'PASS' : 'FAIL', name, String(detail).slice(0, 200));
};

function helpers(page) {
  const js = (code) => page.eval(code);
  const vis = `(e => e.getClientRects().length > 0 && !e.closest('[aria-hidden=true]'))`;
  const find = (prefix) => `[...document.querySelectorAll('[aria-label],[role=button],[role=radio]')].filter(${vis}).find(e => (e.getAttribute('aria-label') || '').startsWith(${JSON.stringify(prefix)}) || (e.innerText || '').trim() === ${JSON.stringify(prefix)})`;
  const click = async (prefix, wait = 900) => { const ok = await js(`(() => { const el = ${find(prefix)}; if (el) el.click(); return !!el; })()`); await sleep(wait); return ok; };
  const label = (prefix) => js(`(() => { const el = ${find(prefix)}; return el ? el.getAttribute('aria-label') : null; })()`);
  const labels = () => js(`[...document.querySelectorAll('[aria-label]')].filter(${vis}).map(e => e.getAttribute('aria-label'))`);
  const waitFor = async (pred, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(pred)) return true; await sleep(150); } return false; };
  const mod = (suffix) => `(() => { for (const [id, m] of __r.getModules()) if ((m.verboseName || '').endsWith(${JSON.stringify(suffix)})) return __r(id); return null; })()`;
  const game = () => js(`(() => { const g = ${mod('gameStoreInstance.ts')}.gameStore.getState().game; return g ? { target: g.target, language: g.language ?? 'en', status: ${mod('game/engine.ts')}.getGameStatus(g), guesses: g.guesses.length, input: g.currentInput, max: g.rules?.maxAttempts ?? g.maxAttempts, puzzleId: g.puzzleId ?? null, difficulty: g.help?.difficulty ?? null, events: (g.help?.events ?? []).map(e => e.kind) } : null; })()`);
  const key = (k) => js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)} }))`);
  const type = async (w) => { for (const c of w) { await key(c); await sleep(30); } };
  const submit = async (w) => { await type(w); await key('Enter'); await sleep(2300); };
  const screen = () => js(`document.body.innerText + '\\n' + [...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).join('\\n')`);
  const shot = async (name) => { await sleep(400); await page.shot(`${out}/${name}.png`); };
  return { js, click, label, labels, waitFor, game, key, type, submit, screen, shot };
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
// The target word must never be on screen or in an accessibility label while the game is open.
const noLeak = async (h, where) => {
  const g = await h.game();
  if (!g || g.status !== 'playing') return;
  const all = (await h.screen()).toLocaleUpperCase(g.language === 'tr' ? 'tr' : 'en');
  check(`${where}: the hidden word is not shown or read out`, !all.includes(g.target));
};
const wrongWords = (g, n, k) => {
  const pool = words(g.language, n).filter((w) => w !== g.target && ![...w].some((c, i) => c === g.target[i]));
  return Array.from({ length: k }, (_, i) => pool[(i * 37 + 11) % pool.length]);
};

const T = {
  practice: 'Pratik.',
  start: (n) => `Başla · ${n} harf`,
  newGame: 'Yeni oyun başlat',
  hints: 'İpucu,',
  reveal: 'Harf aç,',
  elim: 'Harf ele,',
  first: 'İlk harfi göster,',
  meaning: 'Anlam ipucu,',
};

async function openApp(page, h) {
  await page.goto(BASE + '/', 600);
  await h.waitFor(`/Atla|Skip/.test(document.body.innerText)`, 20000);
  await h.click('Atla', 1300);
}
async function startPractice(h, { level, n }) {
  if (!(await h.label(T.practice))) { await h.click('Ana sayfa', 1200); }
  await h.click(T.practice, 1100);
  if (n) await h.click(`${n} harf,`, 400);
  if (level) await h.click(`${level}.`, 400);
  await h.click(T.start(n ?? 5), 1800);
  if (await h.label(T.newGame)) await h.click(T.newGame, 1800);
  await h.waitFor(`!!document.querySelector('[aria-label^="İpucu,"]') || document.body.innerText.includes('tahmin')`, 8000);
  await sleep(500);
}
// 1 when this word has a meaning hint the player can still open, else 0 (read from the sheet, then closed).
const meaningOn = async (h) => {
  await h.click(T.hints, 900);
  const l = (await h.label(T.meaning)) || '';
  await h.click('Kapat', 600);
  return /anlam ipucu yok|Tekrar göster|Hakkın bitti/.test(l) || !l ? 0 : 1;
};
const hintCount = async (h) => { const l = await h.label(T.hints); const m = l && l.match(/(\d+) kullanılabilir/); return l === null ? null : m ? Number(m[1]) : 0; };

// ═════ Session A: Turkish device, levels, hints, persistence ═════
await withBrowser(async (page) => {
  listen(page);
  await deviceLanguage(page, ['tr-TR', 'tr']);
  const h = helpers(page);
  await page.size(390, 844);
  await openApp(page, h);

  // ── practice sheet: three levels, Easy and 5 letters by default ──
  await h.click(T.practice, 1100);
  const radios = await h.js(`[...document.querySelectorAll('[role=radio]')].filter(e => e.getClientRects().length).map(e => (e.getAttribute('aria-label') || '') + '|' + e.getAttribute('aria-checked'))`);
  const levels = radios.filter((r) => /^(Kolay|Normal|Zor)\./.test(r));
  check('practice sheet: three levels Kolay/Normal/Zor with a description each', levels.length === 3 && levels.every((r) => r.split('|')[0].length > 12), levels.join(' ; '));
  check('practice sheet: Kolay is selected by default', levels.some((r) => r.startsWith('Kolay.') && r.endsWith('|true')), levels.join(' ; '));
  check('practice sheet: 5 letters is selected by default', radios.some((r) => r.startsWith('5 harf') && r.endsWith('|true')), radios.join(' ; ').slice(0, 200));
  await h.shot('01-difficulty-sheet');
  await h.click('Kapat', 600);

  // ── Easy, 5 letters: the first letter is a ghost, not input ──
  await startPractice(h, { level: 'Kolay', n: 5 });
  let g = await h.game();
  check('Easy 5: a practice game with the easy level and the first letter given', g && g.difficulty === 'easy' && g.events[0] === 'first' && g.puzzleId === null, JSON.stringify(g && { d: g.difficulty, e: g.events }));
  check('Easy 5: the given letter is not typed input', g && g.input === '', g && g.input.length);
  const row = (await h.labels()).find((l) => l.includes('bilinen:'));
  check('Easy 5: the current row reads the known first letter to screen readers', !!row && /bilinen: 1\. harf/.test(row), row);
  const m = await meaningOn(h);
  check('Easy 5: the hints button shows 4 (+1 meaning when the word has one): 2 reveal + 2 remove', (await hintCount(h)) === 4 + m, `${await h.label(T.hints)} m=${m}`);
  check('Easy 5: Mino tells the player to type the whole word', (await h.screen()).includes('Kelimenin tamamını yaz'));
  await noLeak(h, 'Easy start');
  await h.shot('02-easy-first-letter');

  // ── a different word can be typed over the ghost letter ──
  const [w1, w2] = wrongWords(g, 5, 2);
  await h.submit(w1);
  g = await h.game();
  check('Easy 5: a word not starting with the given letter is accepted', g.guesses === 1, w1 === undefined ? 'no word' : '');
  check('Easy 5: no extra tries (5 letters → 6)', g.max === 6, g.max);
  check('faint letters: Mino explains them the first time one shows in the typing row', (await h.screen()).includes('Soluk harfler ipucun. Yazarken onları da ekle!'));

  // ── Mino opens the same sheet as the button ──
  await h.click('Mino, ipuçlarını aç', 900);
  check('tapping Mino opens the hints sheet', !!(await h.label(T.reveal)) && !!(await h.label(T.elim)) && !!(await h.label(T.meaning)));
  const order = await h.js(`[...document.querySelectorAll('[aria-label]')].filter(e => e.getClientRects().length).map(e => e.getAttribute('aria-label')).filter(l => /^(Anlam ipucu|Harf aç|Harf ele),/.test(l)).map(l => l.split(',')[0])`);
  check('hints sheet order: Anlam ipucu, Harf aç, Harf ele', order.join('|') === 'Anlam ipucu|Harf aç|Harf ele', order.join('|'));
  await h.shot('03-hint-sheet');
  await h.click('Kapat', 700);

  // ── reveal keeps the typed letters and costs no try ──
  await h.type(w2.slice(0, 2));
  await h.click(T.hints, 900);
  await h.click(T.reveal, 1500);
  g = await h.game();
  check('reveal: recorded, the typed letters are kept, no try used', g.events.filter((e) => e === 'reveal').length === 1 && g.input === w2.slice(0, 2) && g.guesses === 1, JSON.stringify({ e: g.events, i: g.input.length, gu: g.guesses }));
  check('reveal: the button now shows one less (3 + meaning)', (await hintCount(h)) === 3 + m, await h.label(T.hints));
  await noLeak(h, 'after reveal');
  await h.shot('04-after-reveal');
  await h.key('Backspace'); await h.key('Backspace'); await sleep(200);

  // ── remove: keys are marked (not by colour only) and still typeable ──
  await h.click(T.hints, 900);
  await h.click(T.elim, 1500);
  g = await h.game();
  const struck = (await h.labels()).filter((l) => l.endsWith(', ipucuyla elendi'));
  check('remove: up to 3 keys are read as removed by a hint', struck.length >= 1 && struck.length <= 3, struck.join(' ; '));
  const removedKey = struck[0]?.split(',')[0] ?? '';
  const keyChar = removedKey.length === 1 ? removedKey : null;
  if (keyChar) {
    await h.key(keyChar); await sleep(200);
    const typed = (await h.game()).input;
    check('remove: a removed key can still be typed', typed.length === 1, typed.length);
    await h.key('Backspace'); await sleep(200);
  }
  check('remove: the button now shows one less (2 + meaning)', (await hintCount(h)) === 2 + m, await h.label(T.hints));
  await h.shot('05-after-remove');

  // ── double tap spends one hint ──
  await h.click(T.hints, 900);
  await h.js(`(() => { const el = [...document.querySelectorAll('[aria-label]')].find(e => e.getClientRects().length && (e.getAttribute('aria-label') || '').startsWith('Harf aç,')); el.click(); el.click(); return true; })()`);
  await sleep(1600);
  g = await h.game();
  check('double tap on reveal spends one hint', g.events.filter((e) => e === 'reveal').length === 2 && (await hintCount(h)) === 1 + m, JSON.stringify(g.events));

  // ── restore after reload: hints and level come back ──
  const before = JSON.stringify((await h.game()).events);
  await page.goto(BASE + '/', 1500);
  await h.waitFor(`document.body.innerText.includes('Pratiğe devam et')`, 15000);
  await h.click('Pratiğe devam et', 1800);
  await h.waitFor(`!!document.querySelector('[aria-label^="İpucu,"]')`, 8000);
  g = await h.game();
  check('reload: the open game comes back with the same hints and level', g && JSON.stringify(g.events) === before && g.difficulty === 'easy', JSON.stringify(g && g.events));
  check('reload: the hints button count is kept (1 + meaning)', (await hintCount(h)) === 1 + m, await h.label(T.hints));
  check('reload: the header shows the level', (await h.screen()).includes('Kolay'));
  await h.shot('06-restored');

  // ── a changed level does not touch the open game ──
  await h.click('Oyundan çık', 1200);
  await h.click(T.practice, 1100);
  await h.click('Zor.', 500);
  await h.click('Kapat', 600);
  await h.click('Pratiğe devam et', 1500);
  g = await h.game();
  check('changing the level keeps the open game on its level', g && g.difficulty === 'easy');

  // ── Hard: no hints button, no given letter ──
  await h.click('Oyundan çık', 1200);
  await startPractice(h, { level: 'Zor', n: 5 });
  g = await h.game();
  check('Hard: the game is hard, no given letter', g.difficulty === 'hard' && g.events.length === 0, JSON.stringify(g.events));
  check('Hard: no hints button', (await h.label(T.hints)) === null);
  await noLeak(h, 'Hard start');
  await h.shot('07-hard');

  // ── Normal: no given letter, 1 reveal + 1 remove ──
  await h.click('Oyundan çık', 1200);
  await startPractice(h, { level: 'Normal', n: 5 });
  g = await h.game();
  const mn = await meaningOn(h);
  check('Normal: no given letter, 1 reveal + 1 remove (+1 meaning)', g.difficulty === 'normal' && g.events.length === 0 && (await hintCount(h)) === 2 + mn, await h.label(T.hints));

  // ── Easy 8: optional free first letter, separate from reveal ──
  await h.click('Oyundan çık', 1200);
  await startPractice(h, { level: 'Kolay', n: 8 });
  g = await h.game();
  check('Easy 8: no automatic first letter', g.difficulty === 'easy' && g.events.length === 0 && g.max === 7, JSON.stringify({ e: g.events, m: g.max }));
  await h.click(T.hints, 900);
  check('Easy 8: the sheet offers the free first letter', !!(await h.label(T.first)), await h.label(T.first));
  await h.shot('08-easy-8-sheet');
  await h.click(T.first, 1500);
  g = await h.game();
  const m8 = await meaningOn(h);
  check('Easy 8: free first letter recorded, reveal and remove still 1 + 1 (+meaning)', g.events.join() === 'first_free' && (await hintCount(h)) === 2 + m8, `${g.events.join()} ${await h.label(T.hints)}`);
  check('faint letters: the explanation is not repeated in a later game', !(await h.screen()).includes('Soluk harfler ipucun'));
  await h.click(T.hints, 900);
  check('Easy 8: the free first letter is gone from the sheet once used', (await h.label(T.first)) === null);
  await h.click('Kapat', 600);
  await noLeak(h, 'Easy 8');

  // ── Daily: optional hints, no given letter, no level ──
  await h.click('Oyundan çık', 1200);
  await h.click('Günün kelimesini oyna', 1800);
  g = await h.game();
  const md = await meaningOn(h);
  check('Daily: no given letter; 1 reveal + 1 remove (+1 meaning) offered', g && g.puzzleId !== null && g.difficulty === 'classic' && g.events.length === 0 && g.max === 6 && (await hintCount(h)) === 2 + md, JSON.stringify(g && { p: !!g.puzzleId, d: g.difficulty, e: g.events, c: await h.label(T.hints) }));
});

// ═════ Session B: level saved per game language, across a restart ═════
await withBrowser(async (page) => {
  listen(page);
  await deviceLanguage(page, ['tr-TR', 'tr']);
  const h = helpers(page);
  await page.size(320, 568);
  await openApp(page, h);
  await h.click(T.practice, 1100);
  await h.click('Normal.', 400);
  await h.click('7 harf,', 400);
  await h.click('Kapat', 600);
  const lang = await h.js(`(() => { for (const [id, m] of __r.getModules()) if ((m.verboseName || '').endsWith('store/settingsStore.ts')) return __r(id).useSettings.getState().gameLanguage; return null; })()`);
  await h.click('Ayarlar', 1000);
  await h.js(`(() => { const el = [...document.querySelectorAll('[role=radio],[aria-label]')].filter(e => e.getClientRects().length).find(e => /Oyun dili|kelimeler/i.test(e.closest('[role=radiogroup]')?.getAttribute('aria-label') || '') && (e.getAttribute('aria-label') || '').startsWith(${JSON.stringify(lang === 'tr' ? 'İngilizce' : 'Türkçe')})); if (el) el.click(); return !!el; })()`);
  await sleep(800);
  await page.goto(BASE + '/', 1500);
  await h.waitFor(`!!document.querySelector('[aria-label^="Pratik."]')`, 15000);
  await h.click(T.practice, 1100);
  const radios = await h.js(`[...document.querySelectorAll('[role=radio]')].filter(e => e.getClientRects().length).map(e => (e.getAttribute('aria-label') || '') + '|' + e.getAttribute('aria-checked'))`);
  const nowLang = await h.js(`(() => { for (const [id, m] of __r.getModules()) if ((m.verboseName || '').endsWith('store/settingsStore.ts')) return __r(id).useSettings.getState(); return null; })()`).then((s) => s && { g: s.gameLanguage, en: s.difficultyEn, tr: s.difficultyTr, len: s.practiceLength });
  check('after a restart: the level chosen for one game language is kept for it', nowLang && nowLang[lang] === 'normal', JSON.stringify(nowLang));
  if (nowLang && nowLang.g !== lang) check('the other game language keeps its own level (Kolay)', radios.some((r) => r.startsWith('Kolay.') && r.endsWith('|true')), radios.join(' ; ').slice(0, 200));
  check('after a restart: the last length (7) is kept', nowLang && nowLang.len === 7, JSON.stringify(nowLang));
  const overflow = await h.js('document.documentElement.scrollWidth - innerWidth');
  check('320×568: the practice sheet does not overflow sideways', overflow <= 0, overflow);
  await h.shot('09-sheet-320');
});

check('no uncaught errors or console errors', errors.length === 0, errors.join(' || '));
writeFileSync(`${out}/_results.json`, JSON.stringify({ results, errors }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exitCode = failed.length ? 1 : 0;
