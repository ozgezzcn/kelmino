/** The shipped difficulty data matches the shipped word lists and leaves the daily schedules alone. */
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '..', '..', 'src', 'data', 'generated');
const load = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const data = load('difficulty.json');
const lists = { en: load('wordlists.json'), tr: load('wordlists-tr.json') };

describe('difficulty.json', () => {
  it('is versioned and stores the rules it was built with', () => {
    expect(data.version).toBe('difficulty-3');
    expect(data.rules).toEqual({
      easyMinZipf: 4,
      normalMinZipf: 3,
      normalMinZipfByLanguage: { tr: 3.4 },
      easyMaxNeighbours: 4,
      easyNeighbourRuleUpTo: 5,
      notEasy: { en: ['ace', 'breed', 'galaxy', 'generic', 'plate', 'slant', 'still'], tr: ['favori', 'halife'] },
    });
  });

  it.each(['en', 'tr'])('%s: one digit (1–3) per answer of the same word-list version, Easy ⊆ Normal ⊆ Hard', (lang) => {
    const entry = data.languages[lang];
    const list = lists[lang];
    expect(entry.wordlistVersion).toBe(list.version);
    for (const [len, packed] of Object.entries(list.answers)) {
      expect(entry.tiers[len]).toMatch(/^[123]*$/);
      expect(entry.tiers[len].length * Number(len)).toBe(packed.length);
    }
    const sum = (d) => Object.values(entry.tiers).reduce((n, s) => n + [...s].filter(d).length, 0);
    expect({ easy: sum((c) => c === '1'), normal: sum((c) => c !== '3'), hard: sum(() => true) }).toEqual(entry.totals);
  });

  it('reference counts: EN 2615 / 8876 / 10143, TR 2674 / 6089 / 8200 (5 + 2 reviewed words moved from Easy to Normal)', () => {
    expect(data.languages.en.totals).toEqual({ easy: 2615, normal: 8876, hard: 10143 });
    expect(data.languages.tr.totals).toEqual({ easy: 2674, normal: 6089, hard: 8200 });
  });
});
