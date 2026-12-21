/** The committed Turkish daily schedule: only reviewed future days differ from what was published. */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '..', '..', 'src', 'data', 'generated');
const text = fs.readFileSync(path.join(dir, 'daily-schedule-tr.json'), 'utf8');
const schedule = JSON.parse(text);
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest-tr.json'), 'utf8'));
// SHA-256 of daily-schedule-tr.json as first published (tr-1 manifest).
const PUBLISHED_TR1 = 'a24679c688c0e6b69c94b5ce7cfd7251b2c11778f5e456c206ebcf70b58e3a69';

describe('Turkish daily schedule', () => {
  const records = manifest.counts.scheduleReplacements;
  it('differs from the published tr-1 schedule only on the reviewed days (undo them → same bytes)', () => {
    let undone = text;
    for (const r of records) undone = undone.split(`"${r.by}"`).join(`"${r.replaced}"`);
    expect(crypto.createHash('sha256').update(undone).digest('hex')).toBe(PUBLISHED_TR1);
  });
  it('replaced only future days, same id scheme and start, no repeats, same length', () => {
    expect(records.map((r) => r.day)).toEqual([507, 695, 1520, 1838]);
    expect(records.every((r) => r.day > 351)).toBe(true);
    for (const r of records) expect(schedule.words[r.day - schedule.start]).toBe(r.by);
    expect(schedule.version).toBe('tr-daily-1');
    expect(schedule.start).toBe(350);
    expect(schedule.words).toHaveLength(1522);
    expect(new Set(schedule.words).size).toBe(1522);
  });
  it('matches the checksum its manifest records', () => {
    expect(crypto.createHash('sha256').update(text).digest('hex')).toBe(manifest.outputs['daily-schedule-tr.json'].sha256);
  });
});
