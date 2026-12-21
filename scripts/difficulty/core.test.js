const { RULES, TIER, buildTiers, definitionNamesWord, neighbourCounts, splitPacked, textWords, tierOf } = require('./core');

describe('difficulty tiers (build rules)', () => {
  it('reviewed answers whose first meaning is a rare one are never Easy, but stay in Normal (and Hard)', () => {
    const easyOtherwise = { zipf: 5, definition: 'lie obliquely', lowerWord: 'slant', language: 'en', neighbours: 0 };
    expect(tierOf(easyOtherwise)).toBe(TIER.normal);
    expect(tierOf({ ...easyOtherwise, lowerWord: 'ace', definition: 'the smallest whole number' })).toBe(TIER.normal);
    expect(tierOf({ zipf: 5, definition: 'sakal demeti', lowerWord: 'favori', language: 'tr', neighbours: 0 })).toBe(TIER.normal);
    // Per language: the same spelling in the other language is not affected.
    expect(tierOf({ ...easyOtherwise, lowerWord: 'favori' })).toBe(TIER.easy);
    // Without a definition or too rare, still Hard.
    expect(tierOf({ ...easyOtherwise, definition: null })).toBe(TIER.hard);
  });

  it('rules are the approved ones', () => {
    expect(RULES).toEqual({
      easyMinZipf: 4,
      normalMinZipf: 3,
      normalMinZipfByLanguage: { tr: 3.4 },
      easyMaxNeighbours: 4,
      easyNeighbourRuleUpTo: 5,
      notEasy: { en: ['ace', 'breed', 'galaxy', 'generic', 'plate', 'slant', 'still'], tr: ['favori', 'halife'] },
    });
  });

  it('tier of one answer: Hard without a definition or below Zipf 3; Easy needs Zipf 4, a safe definition and few look-alikes', () => {
    const base = { zipf: 4.5, definition: 'a large bird', lowerWord: 'crane', language: 'en', neighbours: 2 };
    expect(tierOf(base)).toBe(TIER.easy);
    expect(tierOf({ ...base, definition: null })).toBe(TIER.hard);
    expect(tierOf({ ...base, zipf: 2.99 })).toBe(TIER.hard);
    expect(tierOf({ ...base, zipf: 3.5 })).toBe(TIER.normal);
    expect(tierOf({ ...base, definition: 'a crane that flies' })).toBe(TIER.normal);
    expect(tierOf({ ...base, neighbours: 5 })).toBe(TIER.normal);
    expect(tierOf({ ...base, lowerWord: 'cranes', neighbours: 9 })).toBe(TIER.easy); // look-alike limit only up to 5 letters
  });

  it('Turkish Normal needs Zipf 3.4; English keeps 3.0, Easy is unchanged in both', () => {
    const tr = { zipf: 3.2, definition: 'büyük bir kuş', lowerWord: 'turna', language: 'tr', neighbours: 1 };
    expect(tierOf(tr)).toBe(TIER.hard);
    expect(tierOf({ ...tr, zipf: 3.39 })).toBe(TIER.hard);
    expect(tierOf({ ...tr, zipf: 3.4 })).toBe(TIER.normal);
    expect(tierOf({ ...tr, zipf: 4 })).toBe(TIER.easy);
    expect(tierOf({ ...tr, language: 'en', definition: 'a large bird', lowerWord: 'crane', zipf: 3.2 })).toBe(TIER.normal);
  });

  it('definition check is by whole word and Turkish-aware (I/İ)', () => {
    expect(definitionNamesWord('Cranes fly south', 'crane', 'en')).toBe(false);
    expect(definitionNamesWord('a CRANE', 'crane', 'en')).toBe(true);
    expect(textWords('İKİ ırmak', 'tr')).toEqual(['iki', 'ırmak']);
    expect(definitionNamesWord('İki kişi', 'iki', 'tr')).toBe(true);
  });

  it('look-alikes: words one letter apart, counted per word', () => {
    expect(neighbourCounts(['CAT', 'BAT', 'HAT', 'DOG'])).toEqual([2, 2, 2, 0]);
    expect(splitPacked('CATBATHAT', 3)).toEqual(['CAT', 'BAT', 'HAT']);
  });

  it('buildTiers: one digit per answer in list order, with nested counts', () => {
    const lookup = (w) => ({ cat: { zipf: 5, definition: 'a pet' }, bat: { zipf: 3.2, definition: 'a club' }, hat: { zipf: 4.2, definition: null } })[w] ?? { zipf: 0, definition: null };
    const r = buildTiers({ 3: 'CATBATHATZZZ' }, 'en', lookup);
    expect(r.tiers).toEqual({ 3: '1233' });
    expect(r.totals).toEqual({ easy: 1, normal: 2, hard: 4 });
  });
});
