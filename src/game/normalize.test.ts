import { normalizeLetter, normalizeWord } from './normalize';

describe('normalizeWord', () => {
  it('upper-cases, trims and accepts A–Z', () => {
    expect(normalizeWord('  Bloom ')).toEqual({ ok: true, value: 'BLOOM' });
    expect(normalizeWord('abcdefghijklmnopqrstuvwxyz')).toEqual({ ok: true, value: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' });
    expect(normalizeWord('')).toEqual({ ok: true, value: '' });
  });
  it.each(['blo om', 'bl00m', 'café', 'naïve', 'i̇ce', 'İCE', 'ıce', 'b-loom', 'ｂloom', '😀'])('rejects %p', (input) => {
    expect(normalizeWord(input)).toEqual({ ok: false, error: 'INVALID_CHARACTER' });
  });
});

describe('Turkish locale safety', () => {
  const original = {
    upper: String.prototype.toUpperCase,
    localeUpper: String.prototype.toLocaleUpperCase,
  };
  beforeAll(() => {
    // Simulate a device whose case mapping follows Turkish rules (i → İ).
    // eslint-disable-next-line no-extend-native
    String.prototype.toUpperCase = function toUpperCase(this: string) {
      return original.upper.call(this.replace(/i/g, 'İ'));
    };
    // eslint-disable-next-line no-extend-native
    String.prototype.toLocaleUpperCase = String.prototype.toUpperCase;
  });
  afterAll(() => {
    // eslint-disable-next-line no-extend-native
    String.prototype.toUpperCase = original.upper;
    // eslint-disable-next-line no-extend-native
    String.prototype.toLocaleUpperCase = original.localeUpper;
  });

  it('maps i to I regardless of the runtime case mapping', () => {
    expect('i'.toUpperCase()).toBe('İ'); // the simulation is active
    expect(normalizeWord('light')).toEqual({ ok: true, value: 'LIGHT' });
    expect(normalizeLetter('i')).toBe('I');
  });
  it('rejects dotted and dotless Turkish i forms', () => {
    expect(normalizeLetter('İ')).toBeNull();
    expect(normalizeLetter('ı')).toBeNull();
  });
});

describe('normalizeLetter', () => {
  it('handles single ASCII letters only', () => {
    expect(normalizeLetter('a')).toBe('A');
    expect(normalizeLetter('Z')).toBe('Z');
    expect(normalizeLetter('@')).toBeNull(); // just below A
    expect(normalizeLetter('[')).toBeNull(); // just above Z
    expect(normalizeLetter('`')).toBeNull(); // just below a
    expect(normalizeLetter('{')).toBeNull(); // just above z
    expect(normalizeLetter('ab')).toBeNull();
    expect(normalizeLetter('')).toBeNull();
  });
});
