import { createPackedDictionary, packedIncludes, PackedDictionaryError } from './packedDictionary';

const lists = {
  version: 'test-1',
  accepted: { 3: 'ABCCATDOG', 5: 'APPLECRANEHELLO' },
  answers: { 3: 'CATDOG', 5: 'CRANE' },
};

describe('packedIncludes (binary search over fixed-width strings)', () => {
  it('finds first, middle and last words and rejects neighbours', () => {
    for (const w of ['ABC', 'CAT', 'DOG']) expect(packedIncludes('ABCCATDOG', 3, w)).toBe(true);
    for (const w of ['AAA', 'CAS', 'DOH', 'ZZZ', 'BCC']) expect(packedIncludes('ABCCATDOG', 3, w)).toBe(false);
  });
  it('rejects words of a different width and handles empty lists', () => {
    expect(packedIncludes('ABCCATDOG', 3, 'CATS')).toBe(false);
    expect(packedIncludes('', 3, 'CAT')).toBe(false);
  });
  it('matches a linear scan on a larger sorted list', () => {
    const words = Array.from({ length: 500 }, (_, i) => String.fromCharCode(65 + (i % 26)) + String.fromCharCode(65 + Math.floor(i / 26)) + 'Q').sort();
    const unique = [...new Set(words)];
    const packed = unique.join('');
    for (let a = 0; a < 26; a++)
      for (let b = 0; b < 26; b++) {
        const w = String.fromCharCode(65 + a, 65 + b) + 'Q';
        expect(packedIncludes(packed, 3, w)).toBe(unique.includes(w));
      }
  });
});

describe('createPackedDictionary', () => {
  const d = createPackedDictionary(lists);
  it('answers are always accepted, and accepted words are not answers unless listed', () => {
    expect(d.isAccepted('CAT')).toBe(true);
    expect(d.isAnswer('ABC')).toBe(false);
    expect(d.isAccepted('ABC')).toBe(true);
    expect(d.isAccepted('XYZ')).toBe(false);
    expect(d.isAccepted('')).toBe(false);
  });
  it('splits answers lazily and caches them', () => {
    expect(d.answersOfLength(3)).toEqual(['CAT', 'DOG']);
    expect(d.answersOfLength(3)).toBe(d.answersOfLength(3));
    expect(d.answersOfLength(7)).toEqual([]);
  });
  it('rejects malformed packed data', () => {
    expect(() => createPackedDictionary({ ...lists, accepted: { 3: 'ABCD' } })).toThrow(PackedDictionaryError);
    expect(() => createPackedDictionary({ ...lists, answers: { 3: 'abc' } })).toThrow(PackedDictionaryError);
    expect(() => createPackedDictionary({ ...lists, answers: { 2: 'AB' } })).toThrow(PackedDictionaryError);
  });
});
