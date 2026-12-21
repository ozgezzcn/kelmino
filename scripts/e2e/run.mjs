// Runs the web E2E suites one after another (one browser at a time) against the app served on
// port 8084: start it first with `npm run web` (or `npm start`). Usage: npm run e2e [-- suite …]
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SUITES = ['languages', 'learning-cards', 'explore', 'gameplay', 'hints', 'contrast'];
const base = process.env.E2E_URL || 'http://127.0.0.1:8084';
const chosen = process.argv.slice(2).length ? process.argv.slice(2) : SUITES;

try {
  await fetch(`${base}/status`);
} catch {
  console.error(`No app at ${base}. Start it with "npm run web" and try again.`);
  process.exit(1);
}
let failed = 0;
for (const suite of chosen) {
  if (!SUITES.includes(suite)) { console.error(`unknown suite: ${suite} (${SUITES.join(', ')})`); process.exit(1); }
  console.log(`\n=== ${suite}`);
  const r = spawnSync(process.execPath, [fileURLToPath(new URL(`./${suite}.mjs`, import.meta.url))], { stdio: 'inherit' });
  if (r.status !== 0) failed++;
}
process.exit(failed ? 1 : 0);
