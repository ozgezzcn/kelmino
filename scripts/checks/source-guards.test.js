/**
 * Architectural guards that read the app source. Behaviour is tested elsewhere (unit tests, web E2E);
 * React effect dependencies are enforced by the react-hooks/exhaustive-deps lint rule.
 */
const fs = require('node:fs');
const path = require('node:path');

const src = path.join(__dirname, '..', '..', 'src');
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) files.push(p);
  }
})(src);
const read = (p) => fs.readFileSync(p, 'utf8');

describe('source guards', () => {
  it('every link to the word details goes through wordHref (which always sets the language)', () => {
    const direct = files.filter((f) => !f.endsWith('wordHref.ts') && /pathname:\s*'\/word\/\[word\]'/.test(read(f)));
    expect(direct.map((f) => path.relative(src, f))).toEqual([]);
  });
});
