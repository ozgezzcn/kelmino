// Minimal Chrome DevTools Protocol driver (Node >= 22 built-in WebSocket).
// Uses the locally installed Chrome with an isolated temporary profile.
import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// CHROME_PATH overrides the browser; otherwise the usual Chrome / Edge locations on Windows.
const CHROME = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean).find(existsSync);

export async function withBrowser(fn) {
  const profile = mkdtempSync(join(tmpdir(), 'kelmino-e2e-'));
  const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let port;
    for (let i = 0; i < 150 && !port; i++) { const f = join(profile, 'DevToolsActivePort'); try { if (existsSync(f)) port = readFileSync(f, 'utf8').split('\n')[0]; } catch {} if (!port) await sleep(100); }
    const ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    ws = new WebSocket(ver.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r, { once: true }));
    let seq = 0; const pending = new Map(); const listeners = [];
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.rej(new Error(m.method + ' ' + m.error.message)); else p.res(m.result); }
      else if (m.method) listeners.forEach((l) => l(m));
    });
    const send = (method, params = {}, sessionId) => { const id = ++seq; ws.send(JSON.stringify({ id, method, params, sessionId })); return new Promise((res, rej) => pending.set(id, { res, rej })); };
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const S = (m, p) => send(m, p, sessionId);
    await S('Page.enable'); await S('Runtime.enable');
    // Main-thread tasks over 50 ms, kept per document: printed when a page stops answering.
    await S('Page.addScriptToEvaluateOnNewDocument', { source: `window.__e2eLongTasks = []; try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__e2eLongTasks.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true }); } catch {}` });
    const loads = [];
    listeners.push((m) => { if (m.method === 'Page.loadEventFired' && m.sessionId === sessionId) loads.push(Date.now()); });
    const page = {
      S, on: (fn) => listeners.push(fn),
      async size(w, h, mobile = true, dpr = 2) {
        await S('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile });
        await S('Emulation.setTouchEmulationEnabled', { enabled: mobile });
      },
      /**
       * Loads `url` and returns once the new document has loaded and the app has rendered with its
       * fonts, then waits `wait` ms more for screen transitions. Never evaluates in the old document.
       */
      async goto(url, wait = 900) {
        const start = Date.now();
        const seen = loads.length;
        await S('Page.navigate', { url });
        while (loads.length === seen) {
          if (Date.now() - start > 60000) throw new Error('TIMEOUT load event: ' + url);
          await sleep(50);
        }
        const ready = `(document.fonts ? document.fonts.status === 'loaded' : true) && !!document.querySelector('#root [role], #root [aria-label]')`;
        while (!(await page.eval(ready))) {
          if (Date.now() - start > 60000) throw new Error('TIMEOUT app render: ' + url);
          await sleep(50);
        }
        page.lastLoadMs = Date.now() - start;
        if (page.lastLoadMs > 5000) {
          // Where the time went: long main-thread tasks, and slow requests (document, bundle, worker).
          const why = await page.eval(`JSON.stringify({ longTasks: window.__e2eLongTasks || [], slowRequests: performance.getEntriesByType('navigation').concat(performance.getEntriesByType('resource')).filter((e) => e.duration > 1000).map((e) => [e.name.split('?')[0].slice(-60), Math.round(e.startTime), Math.round(e.duration)]) })`);
          console.log(`  (slow load ${page.lastLoadMs} ms: ${url}) ${why}`);
        }
        await sleep(wait);
      },
      /** Long main-thread tasks of the current document, [start ms, duration ms]. */
      longTasks: () => page.eval('JSON.stringify(window.__e2eLongTasks || [])'),
      async eval(expression) {
        const r = await S('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
        return r.result.value;
      },
      async shot(out, clip) {
        mkdirSync(dirname(out), { recursive: true });
        const r = await S('Page.captureScreenshot', clip ? { format: 'png', captureBeyondViewport: true, clip: { ...clip, scale: 1 } } : { format: 'png' });
        writeFileSync(out, Buffer.from(r.data, 'base64'));
      },
      async media(features) { await S('Emulation.setEmulatedMedia', { features }); }
    };
    return await fn(page);
  } finally {
    try { ws && ws.close(); } catch {}
    proc.kill(); await sleep(400);
    // Chrome may still hold the profile for a moment after exiting: retry, and say so if it stays.
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch (e) { console.log('  (temporary profile left: ' + e.code + ')'); }
  }
}
