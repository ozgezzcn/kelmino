/* global __dirname */
// Test-only helpers for reading repository files from Jest (the app has no Node types).
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const root = join(__dirname, '..', '..', '..');

/** A repository file as text with LF line endings, trimmed. */
function readRepoFile(path) {
  return readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n').trim();
}

/** Runs `node scripts/licenses/build.js --check`; throws if licenses.json is out of date. */
function checkLicensesUpToDate() {
  execFileSync(process.execPath, [join(root, 'scripts', 'licenses', 'build.js'), '--check'], { stdio: 'pipe' });
}

module.exports = { readRepoFile, checkLicensesUpToDate };
