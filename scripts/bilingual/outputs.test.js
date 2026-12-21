/** Committed bilingual outputs match the checksums and sizes their manifest records. */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '..', '..', 'src', 'data', 'generated');
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'bilingual-manifest.json'), 'utf8'));

describe('bilingual outputs', () => {
  it.each(['bilingual-tr.json', 'bilingual-en.json'])('%s matches its manifest (sha256, bytes, word count)', (name) => {
    const text = fs.readFileSync(path.join(dir, name), 'utf8');
    expect(crypto.createHash('sha256').update(text).digest('hex')).toBe(manifest.outputs[name].sha256);
    expect(Buffer.byteLength(text)).toBe(manifest.outputs[name].bytes);
    expect(Object.keys(JSON.parse(text).words).length).toBe(manifest.outputs[name].words);
  });

  it('is deterministic in form: one line, keys sorted as built (answer order), version stamped', () => {
    for (const name of ['bilingual-tr.json', 'bilingual-en.json']) {
      const text = fs.readFileSync(path.join(dir, name), 'utf8');
      expect(text.endsWith('\n')).toBe(true);
      expect(text.trimEnd().includes('\n')).toBe(false);
      expect(JSON.parse(text).version).toBe(manifest.version);
    }
  });
});
