const core = require('./core');

describe('word pipeline core', () => {
  it('keeps only clean lower-case source words (names, digits, hyphens, apostrophes, spaces, non-ASCII out)', () => {
    const input = ['apple', 'Apple', 'NASA', "don't", 'e-mail', 'ice cream', 'r2d2', 'café', 'ab', 'abcdefghijk', 'zebra', 'apple'];
    expect(core.cleanWords(input)).toEqual(['apple', 'zebra']);
  });

  it('splits config lists with comments and several words per line', () => {
    expect(core.splitWords('# comment\nfoo bar\n\n  Baz  \n')).toEqual(['foo', 'bar', 'baz']);
  });

  it('parses 12dicts frequency bands: lemmas only, first band wins, 3-10 letters', () => {
    const text = ['----- 1 -----', 'be', '    am, are', 'the', '----- 2 -----', 'apple', '    apples', 'the', 'I', '----- 3 -----', 'zebra'].join('\n');
    expect([...core.parseFrequencyBands(text)]).toEqual([['the', 1], ['apple', 2], ['zebra', 3]]);
  });

  it('expands blocked words with regular inflections', () => {
    expect([...core.expandBlocked(['rude', 'two words'])]).toEqual(['rude', 'rudes', 'rudees', 'rudeed', 'rudeing', 'rudeer', 'rudeers']);
  });

  const input = {
    acceptedSources: ['apple', 'apples', 'crane', 'butt', 'butter', 'darn', 'slur', 'cats', 'cat', 'zesty', 'rare'],
    commonUs: new Set(['apple', 'crane', 'butter', 'cat', 'cats', 'zesty', 'darn', 'slur']),
    bands: new Map([['apple', 3], ['crane', 9], ['butter', 8], ['cat', 2], ['cats', 2], ['zesty', 20], ['darn', 9], ['slur', 9], ['rare', 4]]),
    maxAnswerBand: 15,
    offensive: ['butt', 'slur'],
    guessAllow: ['butt'],
    denyAnswers: ['darn'],
  };

  it('builds pools: answers ⊂ accepted; offensive words out; allow-list keeps ordinary words as guesses only', () => {
    const { accepted, answers } = core.buildPools(input);
    for (const w of answers) expect(accepted.has(w)).toBe(true);
    expect(accepted.has('slur')).toBe(false); // offensive: neither pool
    expect(accepted.has('butt')).toBe(true); // allow-listed guess...
    expect(answers.has('butt')).toBe(false); // ...never an answer
    expect(answers.has('butter')).toBe(true); // not collateral damage of "butt"
    expect(answers.has('darn')).toBe(false); // manual deny
    expect(answers.has('zesty')).toBe(false); // too rare (band 20)
    expect(answers.has('rare')).toBe(false); // not a common US spelling
    expect(answers.has('cats')).toBe(false); // plain plural of another answer
    expect([...answers].sort()).toEqual(['apple', 'butter', 'cat', 'crane']);
  });

  it('copes with empty input', () => {
    const empty = core.buildPools({ ...input, acceptedSources: [], commonUs: new Set(), bands: new Map() });
    expect(empty.accepted.size).toBe(0);
    expect(empty.answers.size).toBe(0);
    expect(core.packGroups(core.groupByLength([]))).toEqual({ 3: '', 4: '', 5: '', 6: '', 7: '', 8: '', 9: '', 10: '' });
  });

  it('groups, upper-cases, sorts and packs by length', () => {
    const groups = core.groupByLength(['pear', 'apple', 'fig', 'kiwi']);
    expect(groups[4]).toEqual(['KIWI', 'PEAR']);
    expect(core.packGroups(groups)[4]).toBe('KIWIPEAR');
    expect(core.countByLength(groups)[5]).toBe(1);
  });

  it('shuffles the schedule deterministically, independent of input order, with no repeats', () => {
    const words = Array.from({ length: 200 }, (_, i) => `W${String(i).padStart(4, '0')}`);
    const a = core.shuffleSchedule(words, 'seed');
    const b = core.shuffleSchedule([...words].reverse(), 'seed');
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(200);
    expect(a).not.toEqual([...words].sort());
    expect(core.shuffleSchedule(words, 'other')).not.toEqual(a);
  });

  it('extends a published schedule without touching assigned days', () => {
    const published = ['CRANE', 'APPLE'];
    const next = core.extendSchedule(published, ['APPLE', 'BRAVE', 'CRANE', 'ZESTY'], 's');
    expect(next.slice(0, 2)).toEqual(published);
    expect([...next.slice(2)].sort()).toEqual(['BRAVE', 'ZESTY']);
  });

  it('hashes and seeds deterministically', () => {
    expect(core.hashSeed('abc')).toBe(core.hashSeed('abc'));
    const r1 = core.seededRandom(42), r2 = core.seededRandom(42);
    const x = [r1(), r1(), r1()];
    expect([r2(), r2(), r2()]).toEqual(x);
    x.forEach((v) => expect(v >= 0 && v < 1).toBe(true));
    expect(core.sha256('a')).toBe('ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb');
  });
});
