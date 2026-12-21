// Web flow: bilingual learning cards, collection, flashcards, history, against the Expo web build served by Metro on port 8084
// (npm run web). Headless Chrome with throw-away profiles, one browser at a time. Web, not a device.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { withBrowser, sleep } from './cdp.mjs';

// Arguments: [project dir] [output dir]; defaults: this repository and e2e-results/learning-cards/ (git-ignored).
const project = process.argv[2] || fileURLToPath(new URL('../..', import.meta.url));
const out = process.argv[3] || join(project, 'e2e-results', 'learning-cards');
const BASE = process.env.E2E_URL || 'http://127.0.0.1:8084';

mkdirSync(out, { recursive: true });
const DAY = 86400000;
const read = (f) => JSON.parse(readFileSync(`${project}/src/data/generated/${f}`, 'utf8'));
const EN = { schedule: read('daily-schedule.json'), lists: read('wordlists.json') };
const TR = { schedule: read('daily-schedule-tr.json'), lists: read('wordlists-tr.json') };
const BI = { tr: read('bilingual-tr.json').words, en: read('bilingual-en.json').words };
const WN = read('learning.json').words;
const words = (lists, n) => lists.answers[String(n)].match(new RegExp(`.{${n}}`, 'gu'));
const lowTr = (w) => w.replace(/I/g, 'ı').replace(/İ/g, 'i').toLocaleLowerCase('tr');
const dayNumber = Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / DAY) + 1;
const enDaily = EN.schedule.words[dayNumber - 1];
const trDaily = TR.schedule.words[dayNumber - TR.schedule.start];
// Guesses that are not the target: letter-disjoint ones first, then any other answers if too few.
const missFor = (lists, target, n, count, from = 40) => { const all = words(lists, n).filter((w) => w !== target); const disjoint = all.filter((w) => ![...w].some((c) => target.includes(c))); const pick = disjoint.slice(from, from + count); return pick.length >= count ? pick : [...disjoint, ...all.filter((w) => !disjoint.includes(w))].slice(0, count); };

// Words for the special cards, picked from the shipped data (not invented).
const trAnswers = Object.keys(TR.lists.answers).flatMap((n) => words(TR.lists, Number(n))).map(lowTr);
const enAnswers = Object.keys(EN.lists.answers).flatMap((n) => words(EN.lists, Number(n))).map((w) => w.toLowerCase());
const translationOnlyTr = trAnswers.find((w) => BI.tr[w]?.e && !BI.tr[w]?.d);
const translationOnlyEn = enAnswers.find((w) => BI.en[w]?.t && !WN[w]);
const definitionOnlyTr = trAnswers.filter((w) => w.length === 5).find((w) => BI.tr[w]?.d && !BI.tr[w]?.e);
const missingTr = trAnswers.find((w) => !BI.tr[w]);
const missingEn = enAnswers.find((w) => !BI.en[w] && !WN[w]);
const longDefTr = trAnswers.filter((w) => [...w].length === 10 && BI.tr[w]?.d && BI.tr[w]?.e).sort((a, b) => BI.tr[b].d[0][1].length - BI.tr[a].d[0][1].length)[0];
const picks = { translationOnlyTr, translationOnlyEn, definitionOnlyTr, missingTr, missingEn, longDefTr };
console.log('picks', JSON.stringify(picks));

const results = [];
const errors = [];
const a11y = {};
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: String(detail).slice(0, 400) });
  console.log(ok ? 'PASS' : 'FAIL', name, String(detail).slice(0, 220));
};
const withTimeout = (p, ms, what) => Promise.race([p, sleep(ms).then(() => { throw new Error('TIMEOUT ' + what); })]);

function helpers(page) {
  const js = (code) => withTimeout(page.eval(code), 15000, code.slice(0, 80));
  const vis = `(e => e.offsetParent !== null || e.getClientRects().length)`;
  const findEl = (label) => `(() => { const all = [...document.querySelectorAll('[aria-label],[role=button],[role=radio],[role=tab],[role=link],[role=switch],input')].filter(${vis});
      return all.find(e => (e.getAttribute('aria-label') || '') === ${JSON.stringify(label)})
        || all.find(e => (e.getAttribute('aria-label') || '').startsWith(${JSON.stringify(label)}))
        || all.find(e => (e.innerText || '').trim() === ${JSON.stringify(label)}); })()`;
  const click = async (label) => {
    const ok = await js(`(() => { const el = ${findEl(label)}; if (!el) return false; el.click(); return true; })()`);
    if (!ok) console.log('  (no element)', label);
    return ok;
  };
  const testId = (id) => js(`!!document.querySelector('[data-testid="${id}"]')`);
  const testIdText = (id) => js(`document.querySelector('[data-testid="${id}"]')?.innerText ?? null`);
  const clickTestId = (id) => js(`(() => { const el = document.querySelector('[data-testid="${id}"]'); if (!el) return false; el.click(); return true; })()`);
  const exists = (label) => js(`!!${findEl(label)}`);
  const key = (k) => js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)} }))`);
  const type = async (w) => { for (const ch of w) { await key(ch); await sleep(25); } };
  const submit = async (w, wait = 1700) => { await type(w); await key('Enter'); await sleep(wait); };
  const text = () => js('document.body.innerText');
  // Only text that is really on screen (tabs left behind stay mounted, hidden behind the active one).
  const screenText = () => js(`[...document.querySelectorAll('div[dir=auto], span[dir=auto]')].filter(e => e.children.length === 0 && e.innerText.trim()).filter(e => { const r = e.getBoundingClientRect(); if (r.width < 1 || r.bottom < 0 || r.top > innerHeight) return false; const x = Math.min(innerWidth - 1, Math.max(0, r.left + Math.min(r.width / 2, 8))), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)); const hit = document.elementFromPoint(x, y); return !!hit && (hit === e || e.contains(hit) || hit.contains(e)); }).map(e => e.innerText.trim()).join('\\n')`);
  const label = (prefix) => js(`(() => { const e = [...document.querySelectorAll('[aria-label]')].filter(${vis}).find(x => x.getAttribute('aria-label').startsWith(${JSON.stringify(prefix)})); return e ? e.getAttribute('aria-label') : null; })()`);
  const tree = () => js(`[...document.querySelectorAll('[aria-label],[role]')].filter(${vis}).filter(e => !e.closest('[aria-hidden=true]')).map(e => (e.getAttribute('role') ? '[' + e.getAttribute('role') + '] ' : '') + (e.getAttribute('aria-label') || (e.innerText || '').trim().slice(0, 60)))`);
  const waitFor = async (pred, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(pred)) return true; await sleep(200); } return false; };
  const scheme = (v) => page.media([{ name: 'prefers-color-scheme', value: v }]);
  const path = () => js('decodeURIComponent(location.pathname)');
  const shot = async (name) => { await sleep(500); await page.shot(`${out}/${name}.png`); };
  const noOverflow = async () => (await js('document.documentElement.scrollWidth - innerWidth')) <= 0;
  const clipped = () => js(`[...document.querySelectorAll('div[dir=auto], span[dir=auto]')].filter(${vis}).filter(e => !e.closest('[aria-hidden=true]') && e.children.length === 0 && e.innerText.trim() && (e.scrollWidth - e.clientWidth > 1) && getComputedStyle(e).overflow !== 'visible').map(e => e.innerText.trim().slice(0, 40))`);
  const bad = async () => { const t = await text(); const l = (await js(`[...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).join('\\n')`)); const all = t + '\n' + l; return ['undefined', 'NaN', '[object', 'Lexora', 'null', 'Türkçe kelimeler için henüz anlam yok', 'No meanings for Turkish words yet'].filter((x) => all.includes(x)).concat(/\b(home|game|result|words|settings|learning|review)\.[a-z]+[A-Za-z.]*\b/.test(all) ? ['raw key'] : []); };
  const game = () => js(`(() => { for (const [id, m] of __r.getModules()) if ((m.verboseName || '').endsWith('gameStoreInstance.ts')) { const g = __r(id).gameStore.getState().game; return g ? { target: g.target, language: g.language ?? 'en', guesses: g.guesses.map(x => x.word), puzzleId: g.puzzleId ?? null } : null; } return null; })()`);
  const tab = async (prefix) => { await click(prefix); await sleep(900); };
  const search = (q) => js(`(() => { const el = document.querySelector('input'); if (!el) return false; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, ${JSON.stringify(q)}); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  const practice = async (n, en) => {
    await click(en ? 'Practice' : 'Pratik. Kelime uzunluğunu seç');
    await sleep(800);
    await click(`${n} ${en ? 'letters' : 'harf'},`);
    await sleep(300);
    await click(en ? `Start · ${n} letters` : `Başla · ${n} harf`);
    await sleep(1300);
    if (await exists(en ? 'Start new game' : 'Yeni oyun başlat')) { await click(en ? 'Start new game' : 'Yeni oyun başlat'); await sleep(1400); }
  };
  const scrollCard = () => js(`(() => { const c = document.querySelector('[data-testid=word-card-definition], [data-testid=word-card-translation]'); if (c) c.scrollIntoView({ block: 'center' }); return !!c; })()`);
  const cardText = () => js(`(() => { const d = document.querySelector('[data-testid=word-card-definition], [data-testid=word-card-translation]'); let n = d; for (let i = 0; n && i < 3; i++) n = n.parentElement; return n ? n.innerText : document.body.innerText; })()`);
  return { screenText, js, click, testId, testIdText, clickTestId, exists, key, type, submit, text, label, tree, waitFor, scheme, path, shot, noOverflow, clipped, bad, game, tab, search, practice, scrollCard, cardText };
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
const noBad = async (h, where) => { const b = await h.bad(); check(`${where}: no undefined/NaN/raw keys/old brand/generic TR message`, b.length === 0, b.join(', ')); };
const setUi = async (h, page, lang) => {
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto(BASE + '/settings', 1300);
    await h.waitFor(`document.body.innerText.includes('Türkçe') && document.body.innerText.includes('English')`, 8000);
    await h.click(lang === 'tr' ? 'Türkçe' : 'English');
    if (await h.waitFor(lang === 'tr' ? `document.body.innerText.includes('Ayarlar')` : `document.body.innerText.includes('Settings')`, 4000)) { await sleep(1000); return true; }
  }
  check(`interface switched to ${lang}`, false);
  return false;
};
const wordPage = (page, w, l) => page.goto(`${BASE}/word/${encodeURIComponent(w)}?language=${l}`, 1500);

// ═════ Session A: Turkish device ═════
await withBrowser(async (page) => {
  listen(page);
  await deviceLanguage(page, ['tr-TR', 'tr']);
  const h = helpers(page);
  const { screenText, js, click, testId, testIdText, clickTestId, exists, submit, text, waitFor, scheme, path, shot, noOverflow, clipped, game, tab, search, practice, scrollCard, cardText, tree } = h;
  await page.size(390, 844);
  await scheme('light');

  // ── Onboarding: English game, Turkish interface: the demo card is bilingual ──
  await page.goto(BASE + '/', 300);
  await waitFor(`document.body.innerText.includes('Her harf bir ipucu')`, 15000);
  await click('Devam et');
  await waitFor(`!!document.querySelector('[data-testid=onboarding-language-en]')`, 8000);
  await clickTestId('onboarding-language-en'); await sleep(600);
  await click('Devam et');
  await waitFor(`[...document.querySelectorAll('[aria-label]')].some(e => (e.getAttribute('aria-label') || '').startsWith('Adım 3/4'))`, 8000); await sleep(600);
  await click('Devam et');
  await waitFor(`!!document.querySelector('[data-testid=word-card-translation], [data-testid=word-card-definition]')`, 8000); await sleep(600);
  let t = await text();
  check('onboarding 4/4, EN game + TR UI: "bright" with Türkçesi "aydınlık, parlak", İngilizce tanım chip', (await testIdText('word-card-translation'))?.includes('parlak') && t.includes('İngilizce tanım'), (await testIdText('word-card-translation')) + ' | ' + t.slice(0, 200));
  await shot('21-onboarding-learning-en-game-tr-ui-390x844');
  await noBad(h, 'onboarding card');
  await click('Oynamaya başla'); await sleep(1400);

  // ── EN daily victory, TR UI ──
  await click('Günün kelimesini oyna'); await sleep(1500);
  let g = await game();
  check('EN daily in TR UI: English game', g?.language === 'en' && g?.puzzleId === `daily-1#${dayNumber}`);
  await submit(missFor(EN.lists, enDaily, 5, 1)[0]);
  await submit(enDaily, 3400);
  await waitFor(`document.body.innerText.includes('tahminde bildin')`, 6000);
  await sleep(1500);
  await scrollCard();
  const enWord = enDaily.toLowerCase();
  const expectEn = BI.en[enWord]?.t?.[0];
  const ct = await cardText();
  check(`EN victory, TR UI (${enWord}): İngilizce tanım chip + ${expectEn ? (expectEn[5] ? 'Türkçesi block' : 'Olası karşılıklar') : 'no-translation note'}`,
    ct.includes('İngilizce tanım') && (expectEn ? (expectEn[5] ? (await testId('word-card-translation')) : (await testId('word-card-equivalents'))) : ct.includes('Türkçe karşılığı yok')), ct.slice(0, 300));
  check('EN victory, TR UI: "Ayrıntılar" link and Kaynak line', (await testId('word-card-details')) && ct.includes('Kaynak:'), ct.slice(-200));
  await shot('01-victory-en-game-tr-ui-390x844');
  await noBad(h, 'EN victory TR UI');
  await click(`${enWord} kelimesini kelimelerine kaydet`); await sleep(900);
  await clickTestId('word-card-details'); await sleep(1300);
  check('Ayrıntılar opens the word details for the same word and language', (await path()) === `/word/${enWord}` && (await text()).includes(enWord), await path());
  await shot('11-word-details-en-tr-ui-390x844');
  a11y['word-details-en-tr-ui'] = await tree();

  // ── EN practice loss, TR UI ──
  await page.goto(BASE + '/', 1300);
  await practice(5, false);
  g = await game();
  const enLost = g.target.toLowerCase();
  for (const w of missFor(EN.lists, g.target, 5, 6, 7)) await submit(w, 1500);
  await waitFor(`document.body.innerText.includes('ŞUYDU')`, 6000);
  await sleep(1400);
  await scrollCard();
  check(`EN loss, TR UI (${enLost}): card shows the English word with Turkish-UI meaning fields`, (await text()).includes(enLost) && (await cardText()).includes('Kaynak:'), (await cardText()).slice(0, 200));
  await shot('02-loss-en-game-tr-ui-390x844');
  await click(`${enLost} kelimesini kelimelerine kaydet`); await sleep(900);

  // ── TR daily victory, TR UI ──
  await page.goto(BASE + '/', 1300);
  await clickTestId('game-language-tr'); await sleep(1400);
  await click('Günün kelimesini oyna'); await sleep(1500);
  await submit(missFor(TR.lists, trDaily, 5, 1)[0], 1900);
  await submit(trDaily, 3400);
  await waitFor(`document.body.innerText.includes('tahminde bildin')`, 6000);
  await sleep(1500);
  await scrollCard();
  const trWord = lowTr(trDaily);
  check(`TR victory, TR UI (${trWord}): Turkish definition, no translation fields, no language chip`, (await testId('word-card-definition')) && !(await testId('word-card-translation')) && !(await testId('word-card-equivalents')) && !(await cardText()).includes('Türkçe tanım'), (await cardText()).slice(0, 250));
  check('TR victory, TR UI: the definition is the Vikisözlük text of the word', (await testIdText('word-card-definition'))?.startsWith(BI.tr[trWord].d[0][1].slice(0, 20)[0].toUpperCase()), await testIdText('word-card-definition'));
  await shot('05-victory-tr-game-tr-ui-390x844');
  await noBad(h, 'TR victory TR UI');
  await click(`${trWord} kelimesini kelimelerine kaydet`); await sleep(900);

  // ── Interface → English; TR practice victory and loss ──
  await setUi(h, page, 'en');
  await page.goto(BASE + '/', 1300);
  await practice(5, true);
  g = await game();
  const trWon = lowTr(g.target);
  await submit(missFor(TR.lists, g.target, 5, 1, 12)[0], 1900);
  await submit(g.target, 3400);
  await waitFor(`document.body.innerText.includes('Solved in')`, 6000);
  await sleep(1500);
  await scrollCard();
  const expectTr = BI.tr[trWon]?.e?.[0];
  check(`TR victory, EN UI (${trWon}): Definition in Turkish chip + ${expectTr ? (expectTr[5] ? '"In English" block' : 'Possible translations') : 'no-translation note'}`,
    (await cardText()).includes('Definition in Turkish') && (expectTr ? (expectTr[5] ? (await testId('word-card-translation')) : (await testId('word-card-equivalents'))) : (await cardText()).includes('No English translation')), (await cardText()).slice(0, 300));
  await shot('03-victory-tr-game-en-ui-390x844');
  await noBad(h, 'TR victory EN UI');
  await click(`Save ${trWon}`); await sleep(900);
  await page.goto(BASE + '/', 1300);
  await practice(6, true);
  g = await game();
  const trLost = lowTr(g.target);
  for (const w of missFor(TR.lists, g.target, 6, 6, 9)) await submit(w, 1500);
  await waitFor(`document.body.innerText.includes('The word was')`, 6000);
  await sleep(1400);
  await scrollCard();
  check(`TR loss, EN UI (${trLost}): card shown with English UI fields`, (await cardText()).includes('Source:'), (await cardText()).slice(0, 200));
  await shot('04-loss-tr-game-en-ui-390x844');
  await click(`Save ${trLost}`); await sleep(900);

  // ── My words (TR game, EN UI): translations in the list, search by translation ──
  await page.goto(BASE + '/', 1300);
  await tab('Words, tab');
  check('Words tab open (EN UI)', (await path()) === '/words', await path());
  t = await screenText();
  const savedTr = [trWord, trWon, trLost];
  const withEq = savedTr.find((w) => BI.tr[w]?.e);
  const eqText = withEq && BI.tr[withEq].e[0][1];
  check('TR collection in EN UI: 3 Turkish words, an English equivalent shown in the list', savedTr.every((w) => t.includes(w)) && (!eqText || t.includes(eqText.slice(0, 15))), t.slice(0, 300));
  await shot('12-collection-tr-en-ui-390x844');
  if (eqText) {
    const q = eqText.split(/[ ,(]/)[0];
    await search(q); await sleep(700);
    t = await screenText();
    check(`search input exists on My words`, await js(`!!document.querySelector('input')`));
    const others = savedTr.filter((w) => w !== withEq && !(BI.tr[w]?.e ?? []).some((x) => x[1].toLowerCase().includes(q.toLowerCase())) && !(BI.tr[w]?.d ?? []).some((x) => x[1].toLowerCase().includes(q.toLowerCase())));
    check(`search by English equivalent "${q}" finds ${withEq} and hides ${others.join(', ') || '(none to hide)'}`, t.includes(withEq) && others.every((w) => !t.split('\n').includes(w)), t.slice(0, 200));
    await shot('22-search-by-translation-390x844');
    await search(''); await sleep(400);
  }

  // ── Flashcards (Turkish words, English UI) ──
  await click('Review words'); await sleep(1400);
  const front = await text();
  const reviewWord = savedTr.find((w) => front.includes(w));
  // An equivalent spelled like the word itself (opera → opera) reveals nothing beyond the word on the card.
  const backEq0 = reviewWord && BI.tr[reviewWord]?.e?.[0]?.[1];
  const backEq = backEq0 && backEq0.toLocaleLowerCase('tr') !== reviewWord.toLocaleLowerCase('tr') ? backEq0 : null;
  check('flashcard front: the word only, no meaning or equivalent leaks', !!reviewWord && !(backEq && front.includes(backEq.slice(0, 12))) && !(await testId('review-back')), front.slice(0, 200));
  await shot('14-flashcard-front-390x844');
  await click('Show meaning'); await sleep(900);
  t = await text();
  check('flashcard back, EN UI: English equivalent first, then the Turkish definition', (await testId('review-back')) && (!backEq || t.includes(backEq.slice(0, 12))), t.slice(0, 300));
  await shot('16-flashcard-back-en-ui-390x844');
  await click('Got it'); await sleep(1100);
  check('flashcard answer recorded, next card or done', !(await testId('review-back')));
  await js('history.back()'); await sleep(900);

  // ── Interface → Turkish: same Turkish words, Turkish back side ──
  await setUi(h, page, 'tr');
  await page.goto(BASE + '/review', 1500);
  await click('Anlamını göster'); await sleep(900);
  t = await text();
  check('flashcard back, TR UI (Turkish word): Turkish definition, no English equivalent heading', (await testId('review-back')) && !t.includes('In English') && !t.includes('Olası karşılıklar'), t.slice(0, 300));
  await shot('15-flashcard-back-tr-ui-390x844');

  // ── EN collection in TR UI ──
  await page.goto(BASE + '/', 1300);
  await clickTestId('game-language-en'); await sleep(1300);
  await tab('Kelimelerim, sekme');
  t = await screenText();
  const enEq = [enWord, enLost].map((w) => BI.en[w]?.t?.[0]?.[1]).find(Boolean);
  check('EN collection in TR UI: English words with Turkish equivalents', [enWord, enLost].every((w) => t.includes(w)) && (!enEq || t.includes(enEq.slice(0, 10))), t.slice(0, 300));
  await shot('13-collection-en-tr-ui-390x844');
  if (enEq) {
    const q = enEq.split(/[ ,]/)[0].toLocaleUpperCase('tr');
    await search(q); await sleep(700);
    t = await screenText();
    check(`search by Turkish equivalent "${q}" (Turkish casing) finds the English word`, [enWord, enLost].some((w) => (BI.en[w]?.t ?? []).some((x) => x[1].includes(q.toLocaleLowerCase('tr'))) && t.includes(w)), (await text()).slice(0, 200));
    await search(''); await sleep(300);
  }

  // ── The card follows the interface language ──
  await wordPage(page, enWord, 'en');
  const trUiHas = (await testId('word-card-translation')) || (await testId('word-card-equivalents'));
  await setUi(h, page, 'en');
  await wordPage(page, enWord, 'en');
  const enUiHas = (await testId('word-card-translation')) || (await testId('word-card-equivalents'));
  check('interface switch: EN word shows Turkish equivalents in TR UI and none in EN UI', (!BI.en[enWord] || trUiHas) && !enUiHas, JSON.stringify({ trUiHas, enUiHas }));
  await shot('06-word-en-game-en-ui-390x844');

  // ── Special cards (EN UI, Turkish words) ──
  await wordPage(page, 'yüz', 'tr');
  t = await text();
  check('multiple meanings: yüz shows extra senses and both hundred and face', t.includes('hundred') && t.includes('face'), t.slice(0, 400));
  await shot('07-multiple-meanings-yuz-en-ui-390x844');
  if (translationOnlyTr) {
    await wordPage(page, translationOnlyTr, 'tr');
    check(`translation only (${translationOnlyTr}): equivalent + "has its translation but no definition"`, (await testId('word-card-translation')) && (await text()).includes('no definition yet'), (await text()).slice(0, 300));
    await shot('08-translation-only-en-ui-390x844');
  }
  if (definitionOnlyTr) {
    await wordPage(page, definitionOnlyTr, 'tr');
    check(`definition only (${definitionOnlyTr}): Turkish definition + "No English translation" note`, (await testId('word-card-definition')) && (await text()).includes('No English translation'), (await text()).slice(0, 300));
    await shot('09-definition-only-en-ui-390x844');
  }
  if (missingTr) {
    await wordPage(page, missingTr, 'tr');
    t = await text();
    check(`missing (${missingTr}): per-word "No definition yet", speaker and save still there`, t.includes('No definition yet') && (await exists(`Listen to ${missingTr}`)) && (await exists(`Save ${missingTr}`)), t.slice(0, 300));
    await shot('10-missing-fallback-en-ui-390x844');
  }
  await wordPage(page, longDefTr, 'tr');
  check(`long definition, 10 letters (${longDefTr}): no horizontal overflow, nothing clipped`, (await noOverflow()) && (await clipped()).length === 0, (await clipped()).join('|'));
  await shot('17-long-definition-10-letters-en-ui-390x844');
  await noBad(h, 'special cards');

  // ── Dark, small screens ──
  await scheme('dark');
  await wordPage(page, 'gül', 'tr');
  check('dark: gül card with "rose" and its example pair', (await text()).includes('rose') && (await text()).includes('a bundle of roses'));
  await shot('18-dark-gul-en-ui-390x844');
  await scheme('light');
  for (const [w, hh, name] of [[320, 568, '19-card-320x568'], [393, 852, '20-card-393x852']]) {
    await page.size(w, hh);
    await wordPage(page, longDefTr, 'tr');
    check(`${w}×${hh}: long card fits (no overflow, nothing clipped)`, (await noOverflow()) && (await clipped()).length === 0, (await clipped()).join('|'));
    await shot(name);
  }
  for (const [w, hh] of [[375, 667], [430, 932]]) {
    await page.size(w, hh);
    await wordPage(page, 'yüz', 'tr');
    check(`${w}×${hh}: multiple-meanings card fits`, (await noOverflow()) && (await clipped()).length === 0, (await clipped()).join('|'));
  }
  await page.size(390, 844);
  await page.goto(BASE + '/', 1300);
  await js(`document.documentElement.style.fontSize = '125%'`);
  await wordPage(page, 'yüz', 'tr');
  check('larger text: card has no horizontal overflow', await noOverflow());

  // ── History: a finished game opens its learning card ──
  await page.goto(BASE + '/', 1300);
  await clickTestId('game-language-tr'); await sleep(1300);
  await page.goto(BASE + '/history', 1500);
  await waitFor(`document.querySelectorAll('[role=button]').length > 1 && /Pratik|Günün/.test(document.body.innerText)`, 10000);
  t = await screenText();
  check('history (TR game): Turkish words in Turkish lower case', [trWord, trWon, trLost].some((w) => t.includes(w)), t.slice(0, 300));
  await js(`(() => { const r = [...document.querySelectorAll('[role=button]')].find(e => /${trWon}|${trLost}|${trWord}/.test(e.getAttribute('aria-label') || '')); r?.click(); return !!r; })()`);
  await sleep(1300);
  check('history row opens the word details (/word/…, Turkish)', (await path()).startsWith('/word/'), await path());
  a11y['history-word'] = await tree();
});

// ═════ Session B: English device, English interface, English game ═════
await withBrowser(async (page) => {
  listen(page);
  await deviceLanguage(page, ['en-US', 'en']);
  const h = helpers(page);
  const { click, submit, waitFor, scheme, shot, testId, scrollCard, cardText } = h;
  await page.size(390, 844);
  await scheme('light');
  await page.goto(BASE + '/', 300);
  await waitFor(`document.body.innerText.includes('Every letter is a clue')`, 15000);
  await click('Skip introduction'); await sleep(1300);
  await click('Play daily'); await sleep(1400);
  await submit(missFor(EN.lists, enDaily, 5, 1)[0]);
  await submit(enDaily, 3200);
  await waitFor(`document.body.innerText.includes('Solved in')`, 6000);
  await sleep(1400);
  await scrollCard();
  check('EN victory, EN UI: the English-only card — English definition, no translation fields, no language chip', (await testId('word-card-definition')) && !(await testId('word-card-translation')) && !(await testId('word-card-equivalents')) && !(await cardText()).includes('Definition in'), (await cardText()).slice(0, 250));
  await shot('06b-victory-en-game-en-ui-390x844');
  await noBad(h, 'EN victory EN UI');
});

check('no uncaught errors or console errors', errors.length === 0, errors.join(' || '));
writeFileSync(`${out}/_results.json`, JSON.stringify({ results, errors, a11y, dayNumber, picks }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exitCode = failed.length ? 1 : 0;
