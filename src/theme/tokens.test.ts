import { getThemeColors, resolveScheme, revealTiming, waveTiming, type ColorScheme, type StateColors } from './tokens';

/** WCAG 2.x relative luminance and contrast ratio. */
function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const channels = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const [r = 0, g = 0, b = 0] = channels;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const SCHEMES: ColorScheme[] = ['light', 'dark'];

describe('contrast (WCAG AA)', () => {
  it('helper is correct', () => {
    expect(contrast('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  });

  describe.each(SCHEMES.flatMap((s) => [[s, false], [s, true]] as const))('%s theme, accessible=%p', (scheme, accessible) => {
    const { palette: p, tile, key } = getThemeColors(scheme, accessible);
    it.each([
      ['text / bg', p.text, p.bg],
      ['text2 / bg', p.text2, p.bg],
      ['text3 / bg', p.text3, p.bg],
      ['text2 / surface', p.text2, p.surface],
      ['text3 / surface', p.text3, p.surface],
      ['onPrimary / primary', p.onPrimary, p.primary],
      ['onAccent / accent', p.onAccent, p.accent],
      ['onStreak / streak', p.onStreak, p.streak],
      ['primaryInk / surface', p.primaryInk, p.surface],
      ['primaryInk / primarySoft', p.primaryInk, p.primarySoft],
      ['onDanger / danger', p.onDanger, p.danger],
    ])('%s ≥ 4.5', (_n, fg, bg) => {
      expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
    });

    const states: [string, StateColors][] = [
      ...Object.entries(tile).map(([n, c]) => [`tile.${n}`, c] as [string, StateColors]),
      ...Object.entries(key).map(([n, c]) => [`key.${n}`, c] as [string, StateColors]),
    ];
    it.each(states)('%s letter ≥ 4.5', (_n, c) => {
      expect(contrast(c.text, c.fill)).toBeGreaterThanOrEqual(4.5);
    });

    it('ghost letters are readable yet clearly lighter than typed letters', () => {
      expect(contrast(tile.ghost.text, tile.ghost.fill)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(tile.ghost.text, tile.empty.fill)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(tile.filled.text, tile.filled.fill) / contrast(tile.ghost.text, tile.ghost.fill)).toBeGreaterThanOrEqual(1.8);
    });
    it('a removed key reads apart from unused and absent keys (it also carries a corner cross)', () => {
      expect(key.eliminated.fill).not.toBe(key.unused.fill);
      expect(key.eliminated.fill).not.toBe(key.absent.fill);
      expect(contrast(key.eliminated.text, key.eliminated.fill)).toBeGreaterThanOrEqual(4.5);
    });
    it('typed-tile outline is visible (≥ 3:1 against the tile)', () => {
      expect(contrast(tile.filled.edge, tile.filled.fill)).toBeGreaterThanOrEqual(3);
    });
    it('the active cell outline is a visible focus indicator (≥ 3:1) and differs from typed tiles', () => {
      expect(contrast(tile.active.edge, tile.active.fill)).toBeGreaterThanOrEqual(3);
      expect(contrast(tile.active.edge, p.bg)).toBeGreaterThanOrEqual(3);
      expect(tile.active.edge).not.toBe(tile.filled.edge);
    });
    it('rows ahead are calmer than the row being typed', () => {
      expect(contrast(tile.future.edge, tile.future.fill)).toBeLessThan(contrast(tile.empty.edge, tile.empty.fill));
      expect(contrast(tile.empty.edge, tile.empty.fill)).toBeLessThan(contrast(tile.filled.edge, tile.filled.fill));
    });
    it('feedback colours are distinguishable from each other and from empty tiles', () => {
      const fills = [tile.correct.fill, tile.present.fill, tile.absent.fill, tile.empty.fill];
      expect(new Set(fills).size).toBe(4);
      expect(contrast(tile.correct.fill, tile.absent.fill)).toBeGreaterThanOrEqual(1.5);
      expect(contrast(tile.present.fill, tile.absent.fill)).toBeGreaterThanOrEqual(1.5);
    });
    it('eliminated keys stand apart from unused keys', () => {
      expect(contrast(key.unused.fill, key.absent.fill)).toBeGreaterThanOrEqual(1.4);
      expect(key.absent.text).not.toBe(key.unused.text);
    });
  });

  it('accessible mode swaps correct/present only', () => {
    const normal = getThemeColors('light', false);
    const acc = getThemeColors('light', true);
    expect(acc.tile.correct).not.toEqual(normal.tile.correct);
    expect(acc.tile.absent).toEqual(normal.tile.absent);
    expect(acc.palette).toBe(normal.palette);
  });
});

describe('resolveScheme', () => {
  it.each([
    ['system', 'dark', 'dark'],
    ['system', 'light', 'light'],
    ['system', null, 'light'],
    ['system', undefined, 'light'],
    ['light', 'dark', 'light'],
    ['dark', 'light', 'dark'],
  ] as const)('%s + system %p → %s', (pref, system, expected) => {
    expect(resolveScheme(pref, system)).toBe(expected);
  });
});

describe('reveal timing (a full row lands in about 0.6-1 s)', () => {
  const lengths = [3, 4, 5, 6, 7, 8, 9, 10];

  it.each(lengths)('%i letters: total between 600 and 1000 ms', (n) => {
    const t = revealTiming(n);
    expect(t.total).toBeGreaterThanOrEqual(600);
    expect(t.total).toBeLessThanOrEqual(1000);
    expect(t.total).toBe(t.flip + t.stagger * (n - 1));
  });

  it('never makes long words slower than the 5-letter daily', () => {
    for (const n of lengths.filter((x) => x > 5)) expect(revealTiming(n).total).toBeLessThanOrEqual(revealTiming(5).total);
  });

  it('shortens the per-tile delay as words get longer', () => {
    const staggers = lengths.map((n) => revealTiming(n).stagger);
    for (let i = 1; i < staggers.length; i++) expect(staggers[i]).toBeLessThanOrEqual(staggers[i - 1]!);
    expect(revealTiming(10).stagger).toBeGreaterThan(0);
  });

  it('keeps the winning wave short at every length', () => {
    for (const n of lengths) expect(waveTiming(n).total).toBeLessThanOrEqual(1100);
  });
});
