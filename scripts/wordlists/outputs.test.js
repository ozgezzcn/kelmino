const fs = require('node:fs');
const path = require('node:path');

const core = require('./core');

const dir = path.join(__dirname, '..', '..', 'src', 'data', 'generated');
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
const sources = JSON.parse(fs.readFileSync(path.join(__dirname, 'sources.json'), 'utf8'));

describe('generated word data', () => {
  it.each(Object.entries(manifest.outputs))('%s matches the checksum and size recorded by the build', (file, meta) => {
    const text = fs.readFileSync(path.join(dir, file), 'utf8');
    expect(core.sha256(text)).toBe(meta.sha256);
    expect(Buffer.byteLength(text)).toBe(meta.bytes);
  });

  it('records every pinned source with version, checksum and licence', () => {
    expect(manifest.sources.map((s) => s.id)).toEqual(sources.sources.map((s) => s.id));
    for (const s of manifest.sources) {
      expect(s.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(s.version && s.license && s.licenseUrl && s.url).toBeTruthy();
    }
  });

  it('ships the licence texts the sources require', () => {
    for (const f of ['SCOWL-Copyright.txt', '12dicts-and-AGID.txt', 'LDNOOBW-CC-BY-4.0.txt', 'README.md'])
      expect(fs.existsSync(path.join(__dirname, '..', '..', 'licenses', f))).toBe(true);
  });
});
