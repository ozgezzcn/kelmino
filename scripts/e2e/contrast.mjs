// Rendered-pixel text contrast audit of the learning, practice (levels, hints), meaning-hint, daily-hints and statistics screens, against the Expo web build served by Metro on port 8084
// (npm run web). Headless Chrome with throw-away profiles, one browser at a time. Web, not a device.
// For every visible text node: its computed colour (with alpha and ancestor opacity) is blended
// over each background pixel under the text box, sampled from a screenshot taken with all text
// made transparent. The worst pixel decides: gradients and images are measured where the text
// actually sits. Thresholds: 4.5:1, or 3:1 for large text (≥ 24 px, or ≥ 18.66 px bold).
// A screen FAILS when it measured nothing, when its expected texts are not on screen
// (the screen did not open), or when fewer than 60% of its visible texts could be measured.
// Before measuring: fonts loaded (document.fonts) and no running animation. The only exception
// is a text that is verified decorative: inside an <svg> and under aria-hidden (Mino's "?").
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { withBrowser, sleep } from './cdp.mjs';

// Arguments: [project dir] [report file]; defaults: this repository and e2e-results/contrast.json (git-ignored).
const project = process.argv[2] || fileURLToPath(new URL('../..', import.meta.url));
const out = process.argv[3] || join(project, 'e2e-results', 'contrast.json');
const BASE = process.env.E2E_URL || 'http://127.0.0.1:8084';

const report = [];
await withBrowser(async (page) => {
  const js = (c) => page.eval(c);
  const findEl = (label) => `(() => { const all = [...document.querySelectorAll('[aria-label],[role=button],[role=tab],[role=radio]')].filter(e => e.offsetParent !== null);
    return all.find(e => (e.getAttribute('aria-label') || '') === ${JSON.stringify(label)}) || all.find(e => (e.getAttribute('aria-label') || '').startsWith(${JSON.stringify(label)})) || all.find(e => (e.innerText || '').trim() === ${JSON.stringify(label)}); })()`;
  const click = async (l) => { const ok = await js(`(() => { const e = ${findEl(l)}; if (!e) return false; e.click(); return true; })()`); if (!ok) console.log('  (no element)', l); await sleep(700); };
  const scheme = (v) => page.media([{ name: 'prefers-color-scheme', value: v }]);

  async function audit(name, expected = []) {
    await sleep(400);
    // Fonts and animations settle first (a slide-in or a font swap would measure the wrong frame).
    await js(`document.fonts.ready.then(() => true)`);
    for (let i = 0; i < 30 && (await js(`document.getAnimations().filter(a => a.playState === 'running').length`)) > 0; i++) await sleep(100);
    await sleep(300);
    const body = await js('document.body.innerText');
    const missing = expected.filter((t) => !body.includes(t));
    const items = await js(`(() => {
      const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) {
        const n = w.currentNode; const t = n.textContent.trim(); const el = n.parentElement; if (!t || !el) continue;
        const r = document.createRange(); r.selectNodeContents(n);
        const rects = [...r.getClientRects()].filter(x => x.width > 1 && x.height > 1 && x.bottom > 0 && x.top < innerHeight && x.right > 0 && x.left < innerWidth);
        if (!rects.length) continue;
        const cs = getComputedStyle(el); if (cs.visibility === 'hidden') continue;
        let op = 1; for (let e = el; e; e = e.parentElement) op *= parseFloat(getComputedStyle(e).opacity);
        if (op < 0.05) continue;
        let flipped = false;
        for (let e = el; e; e = e.parentElement) { const s2 = getComputedStyle(e); if (s2.backfaceVisibility === 'hidden' && s2.transform && s2.transform !== 'none') { const m3 = s2.transform.match(/matrix3d\(([^)]+)\)/); if (m3) { const v = m3[1].split(',').map(Number); if (v[5] < 0) flipped = true; } } }
        if (flipped) continue;
        const pts = [];
        for (const x of rects) { const sx = Math.max(1, Math.floor(x.width / 12)), sy = Math.max(1, Math.floor(x.height / 6));
          for (let yy = x.top + 1; yy < x.bottom - 1; yy += sy) for (let xx = x.left + 1; xx < x.right - 1; xx += sx) {
            if (xx < 0 || yy < 0 || xx >= innerWidth || yy >= innerHeight) continue;
            const top = document.elementFromPoint(xx, yy); if (top && (el.contains(top) || top.contains(el))) pts.push([xx, yy]); } }
        const decorative = !!(el.closest('svg') && el.closest('[aria-hidden=true]'));
        out.push({ text: t.slice(0, 48), color: cs.color, size: parseFloat(cs.fontSize), weight: parseInt(cs.fontWeight) || 400, op, pts: decorative ? [] : pts, covered: !decorative && pts.length === 0, decorative });
      }
      return out; })()`);
    await js(`(() => { const s = document.createElement('style'); s.id = '__audit'; s.textContent = '*{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important}'; document.head.appendChild(s); return 1; })()`);
    await sleep(150);
    const { data } = await page.S('Page.captureScreenshot', { format: 'png' });
    await js(`document.getElementById('__audit').remove()`);
    const res = await js(`(async () => {
      const img = new Image(); img.src = 'data:image/png;base64,${data}'; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, c.width, c.height).data; const k = img.width / innerWidth;
      const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      const lum = (r, gg, b) => 0.2126 * lin(r) + 0.7152 * lin(gg) + 0.0722 * lin(b);
      const items = ${JSON.stringify(items)};
      return items.map(it => {
        const m = it.color.match(/[\\d.]+/g).map(Number); const a = (m[3] ?? 1) * it.op;
        let worst = 99, worstBg = null, n = 0;
        for (const [xx, yy] of it.pts) {
          {
            const X = Math.round(xx * k), Y = Math.round(yy * k); if (X < 0 || Y < 0 || X >= c.width || Y >= c.height) continue;
            const i = (Y * c.width + X) * 4; const br = px[i], bg = px[i + 1], bb = px[i + 2];
            const fr = m[0] * a + br * (1 - a), fg = m[1] * a + bg * (1 - a), fb = m[2] * a + bb * (1 - a);
            const L1 = lum(fr, fg, fb), L2 = lum(br, bg, bb); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
            n++; if (ratio < worst) { worst = ratio; worstBg = 'rgb(' + br + ',' + bg + ',' + bb + ')'; }
          }
        }
        const large = it.size >= 24 || (it.size >= 18.66 && it.weight >= 700);
        return { text: it.text, size: it.size, weight: it.weight, color: it.color, opacity: +it.op.toFixed(2), worst: +worst.toFixed(2), worstBg, samples: n, need: large ? 3 : 4.5, covered: it.covered, decorative: it.decorative };
      }); })()`);
    const fails = res.filter((r) => r.samples > 0 && r.worst < r.need);
    const decorative = res.filter((r) => r.decorative).map((r) => r.text);
    const unmeasured = res.filter((r) => r.samples === 0 && !r.covered && !r.decorative);
    const covered = res.filter((r) => r.covered).length;
    const measured = res.filter((r) => r.samples > 0).length;
    // Texts hidden behind an open modal (role=dialog, aria-modal) are not readable and not counted;
    // without a modal, covered texts stay in the denominator (a covered screen must not pass).
    const modal = await js(`!![...document.querySelectorAll('[aria-modal=true],[role=dialog]')].find(e => e.offsetParent || e.getClientRects().length)`);
    const visible = res.length - decorative.length - (modal ? covered : 0);
    const coverage = visible ? measured / visible : 0;
    const min = res.filter((r) => r.samples > 0).reduce((a, r) => (r.worst < a.worst ? r : a), { worst: 99 });
    const problems = [];
    if (measured === 0) problems.push('nothing measured');
    if (missing.length) problems.push('screen not open, missing: ' + missing.join(', '));
    if (coverage < 0.6) problems.push(`coverage ${Math.round(coverage * 100)}% < 60%`);
    const ok = fails.length === 0 && problems.length === 0;
    report.push({ screen: name, ok, measured, visibleTexts: visible, modalOpen: modal, coverage: +coverage.toFixed(2), coveredByOverlay: covered, decorativeExcluded: decorative, expected, missing, problems, failures: fails, unmeasured: unmeasured.map((u) => u.text), lowest: min });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${measured}/${visible} texts measured (${Math.round(coverage * 100)}%, ${covered} under ${modal ? 'the open modal' : 'overlays'}, ${decorative.length} decorative), lowest ${min.worst} (${min.text})${fails.length ? ' → ' + fails.map((f) => `${f.text} ${f.worst}<${f.need}`).join(' | ') : ''}${problems.length ? ' → ' + problems.join('; ') : ''}`);
  }

  await page.S('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator, 'languages', { get: () => ['tr-TR', 'tr'] }); Object.defineProperty(navigator, 'language', { get: () => 'tr-TR' });` });

  const wordPage = async (w, l) => { await page.goto(`${BASE}/word/${encodeURIComponent(w)}?language=${l}`, 1800); };
  const setUi = async (l) => { await page.goto(BASE + '/settings', 1500); await click(l === 'tr' ? 'Türkçe' : 'English'); await sleep(500); };
  await page.S('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator, 'languages', { get: () => ['tr-TR', 'tr'] }); Object.defineProperty(navigator, 'language', { get: () => 'tr-TR' });` });
  await page.size(390, 844);
  await scheme('light');
  await page.goto(BASE + '/', 5000);
  if ((await js('location.pathname')) === '/onboarding') await click('Tanıtımı atla');
  // Saved words of both languages, for the collection and the flashcards.
  await wordPage('gül', 'tr'); await click('gül kelimesini kelimelerine kaydet');
  await wordPage('yüz', 'tr'); await click('yüz kelimesini kelimelerine kaydet');
  await wordPage('bank', 'en'); await click('bank kelimesini kelimelerine kaydet');
  await wordPage('light', 'en'); await click('light kelimesini kelimelerine kaydet');
  for (const ui of ['tr', 'en']) {
    await setUi(ui);
    const T = ui === 'tr';
    for (const s of ['light', 'dark']) {
      await scheme(s);
      await wordPage('gül', 'tr');
      await audit(`${ui.toUpperCase()} UI ${s}: TR word card (gül)`, T ? ['gül', 'Kaynak'] : ['In English', 'rose', 'Definition in Turkish']);
      await wordPage('bank', 'en');
      await audit(`${ui.toUpperCase()} UI ${s}: EN word card (bank)`, T ? ['Olası karşılıklar', 'banka', 'İngilizce tanım'] : ['bank', 'Source']);
      await wordPage('yüz', 'tr');
      await audit(`${ui.toUpperCase()} UI ${s}: multiple meanings + equivalents (yüz)`, T ? ['yüz'] : ['Possible translations', 'face']);
      await page.goto(BASE + '/', 1500);
      await js(`(() => { const e = document.querySelector('[data-testid=game-language-tr]'); e && e.click(); })()`);
      await sleep(1200);
      await page.goto(BASE + '/words', 1800);
      await audit(`${ui.toUpperCase()} UI ${s}: My words (Turkish, with translations)`, T ? ['Kelimelerim', 'gül'] : ['My words', 'rose']);
      await page.goto(BASE + '/review', 1800);
      await click(T ? 'Anlamını göster' : 'Show meaning');
      await sleep(900);
      await audit(`${ui.toUpperCase()} UI ${s}: flashcard back (Turkish word)`, T ? ['Kart 1/'] : ['Card 1 of']);
      await page.goto(BASE + '/', 1500);
      await js(`(() => { const e = document.querySelector('[data-testid=game-language-en]'); e && e.click(); })()`);
      await sleep(1200);
    }
  }
  // Practice levels and hints: the level picker, an Easy game with its ghost letter, the hints
  // button, removed keys, and the open hints sheet. Turkish interface, light and dark.
  await setUi('tr');
  for (const s of ['light', 'dark']) {
    await scheme(s);
    await page.goto(BASE + '/', 1800);
    await click('Pratik.');
    await sleep(600);
    await click('Kolay.');
    await audit(`TR UI ${s}: practice sheet with levels`, ['Zorluk', 'Kolay', 'Normal', 'Zor']);
    await click('Başla · 5 harf');
    await sleep(1600);
    await click('Yeni oyun başlat');
    await sleep(1600);
    await click('İpucu,');
    await click('Harf ele,');
    await sleep(900);
    await audit(`TR UI ${s}: Easy game, ghost letter, hints button, removed keys`, ['İpucu']);
    await click('İpucu,');
    await audit(`TR UI ${s}: hints sheet`, ['İpuçları', 'Harf aç', 'Harf ele']);
    await click('Kapat');
  }
  // The meaning hint sheet, the daily hints sheet and the hints section of the statistics.
  // The hidden word is read from the dev module table only to finish the daily; it is never printed.
  const mod = (suffix) => `(() => { for (const [id, m] of __r.getModules()) if ((m.verboseName || '').endsWith(${JSON.stringify(suffix)})) return __r(id); return null; })()`;
  const hasMeaning = () => js(`(() => { const g = ${mod('gameStoreInstance.ts')}.gameStore.getState().game; return !!(g && ${mod('learning/meaningHintData.ts')}.meaningHintFor(g.target, g.language ?? 'en', 'tr')); })()`);
  const key = (k) => js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)} }))`);
  for (const s of ['light', 'dark']) {
    await scheme(s);
    for (let i = 0; i < 8; i++) {
      await page.goto(BASE + '/', 1800);
      await click('Pratik.');
      await sleep(600);
      await click('Başla · 5 harf');
      await sleep(1600);
      await click('Yeni oyun başlat');
      await sleep(1600);
      if (await hasMeaning()) break;
    }
    await click('İpucu,');
    await click('Anlam ipucu,');
    await sleep(1200);
    await audit(`TR UI ${s}: meaning hint sheet`, ['Anlam ipucu', 'Oyuna dön']);
    await click('Oyuna dön');
    await sleep(600);
    await page.goto(BASE + '/', 1800);
    await click('Günün kelimesini oyna');
    if (!(await js(`!!${mod('gameStoreInstance.ts')}.gameStore.getState().game?.puzzleId`))) await click('Devam et');
    await sleep(1600);
    if (s === 'light') {
      await click('İpucu,');
      await audit(`TR UI ${s}: daily hints sheet`, ['İpuçları', 'Anlam ipucu', 'Harf aç', 'Harf ele']);
      await click('Harf aç,');
      await sleep(1200);
      const t = await js(`${mod('gameStoreInstance.ts')}.gameStore.getState().game.target`);
      for (const c of t) { await key(c); await sleep(40); }
      await key('Enter');
      await sleep(3500);
    }
    await page.goto(BASE + '/stats', 2000);
    await js(`(() => { const e = [...document.querySelectorAll('div,span')].find(x => (x.innerText || '').trim() === 'Yardımlı günlük galibiyet'); e && e.scrollIntoView({ block: 'center' }); })()`);
    await sleep(700);
    await audit(`TR UI ${s}: statistics, hints section`, ['İpuçları', 'Yardımlı günlük galibiyet', 'İpucu kullanılan oyun']);
  }
  await scheme('light');
});
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(report, null, 1));
const fails = report.filter((r) => !r.ok);
console.log(`\n${report.length - fails.length}/${report.length} screens pass; texts measured: ${report.reduce((a, r) => a + r.measured, 0)} of ${report.reduce((a, r) => a + r.visibleTexts, 0)}`);
process.exitCode = fails.length ? 1 : 0;
