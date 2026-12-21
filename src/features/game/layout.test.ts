import { getRulesForLength, SUPPORTED_WORD_LENGTHS } from '@/game/rules';

import { computeGameLayout, computeKeyboardLayout, LAYOUT, type Insets } from './layout';

interface Device {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly insets: Insets;
}

/** Reference screens with their real portrait safe areas. */
const DEVICES: readonly Device[] = [
  { name: '320x568', width: 320, height: 568, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
  { name: '375x667', width: 375, height: 667, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
  { name: '390x844', width: 390, height: 844, insets: { top: 47, bottom: 34, left: 0, right: 0 } },
  { name: '393x852', width: 393, height: 852, insets: { top: 59, bottom: 34, left: 0, right: 0 } },
  { name: '430x932', width: 430, height: 932, insets: { top: 59, bottom: 34, left: 0, right: 0 } },
];

const attemptsFor = (len: number) => {
  const r = getRulesForLength(len);
  if (!r.ok) throw new Error('bad length');
  return r.value.maxAttempts;
};

const CASES = DEVICES.flatMap((device) =>
  SUPPORTED_WORD_LENGTHS.flatMap((len) =>
    [1, 1.35].map((fontScale) => ({ device, len, attempts: attemptsFor(len), fontScale })),
  ),
);

function layoutFor(device: Device, len: number, fontScale = 1, insets: Insets = device.insets) {
  return computeGameLayout({ width: device.width, height: device.height, insets, wordLength: len, attempts: attemptsFor(len), fontScale });
}

describe('computeGameLayout — every reference screen × length × attempts', () => {
  it.each(CASES.map((c) => [c.device.name, c.len, c.attempts, c.fontScale, c] as const))(
    '%s, %i letters, %i rows, font ×%p fits',
    (_name, len, attempts, fontScale, { device }) => {
      const l = layoutFor(device, len, fontScale);
      const all = [l.headerHeight, l.helperHeight, l.available.width, l.available.height, l.board.tileSize, l.board.gap, l.board.width, l.board.height];
      all.forEach((v) => expect(v).toBeGreaterThanOrEqual(0));

      // board fits the space left after the safe areas, header, helper and keyboard
      expect(l.board.width).toBeLessThanOrEqual(l.available.width);
      expect(l.board.height).toBeLessThanOrEqual(l.available.height);
      expect(l.board.width).toBe(l.board.tileSize * len + l.board.gap * (len - 1));
      expect(l.board.height).toBe(l.board.tileSize * attempts + l.board.gap * (attempts - 1));

      // vertical budget adds up to the screen height
      const used = device.insets.top + l.headerHeight + l.sectionGap + l.board.height + l.sectionGap + l.helperHeight + l.keyboard.height;
      expect(used).toBeLessThanOrEqual(device.height);

      // readable tiles even at 10 letters on 320 pt; no giant tiles on short words
      expect(l.board.tileSize).toBeGreaterThanOrEqual(26);
      expect(l.board.tileSize).toBeLessThanOrEqual(LAYOUT.tile.max);
      expect(l.board.gap).toBeGreaterThanOrEqual(LAYOUT.tile.minGap);
      expect(l.board.fontSize).toBeGreaterThanOrEqual(13);
    },
  );

  it('uses the compact density only on short screens', () => {
    expect(DEVICES.map((d) => layoutFor(d, 5).density)).toEqual(['compact', 'compact', 'regular', 'regular', 'regular']);
  });

  it('caps short words at the maximum tile size on large phones', () => {
    expect(layoutFor(DEVICES[4] as Device, 3).board.tileSize).toBe(LAYOUT.tile.max);
  });

  it('records the critical 320x568 / 10-letter tile size', () => {
    expect(layoutFor(DEVICES[0] as Device, 10).board.tileSize).toBe(26);
  });

  it('caps chrome growth from large system text', () => {
    const d = DEVICES[2] as Device;
    expect(layoutFor(d, 5, 3).headerHeight).toBe(layoutFor(d, 5, LAYOUT.maxChromeFontScale).headerHeight);
    expect(layoutFor(d, 5, 0.8).headerHeight).toBe(layoutFor(d, 5, 1).headerHeight);
  });
});

describe('safe area variations', () => {
  const variants: Insets[] = [
    { top: 0, bottom: 0, left: 0, right: 0 },
    { top: 59, bottom: 34, left: 0, right: 0 },
    { top: 24, bottom: 21, left: 44, right: 44 }, // unusual side insets
  ];
  it.each(variants.map((v) => [JSON.stringify(v), v] as const))('insets %s still fit at 320x568 and 430x932', (_label, insets) => {
    for (const device of [DEVICES[0], DEVICES[4]] as Device[]) {
      for (const len of SUPPORTED_WORD_LENGTHS) {
        const l = layoutFor(device, len, 1, insets);
        expect(l.board.width).toBeLessThanOrEqual(device.width - insets.left - insets.right);
        expect(l.board.height).toBeLessThanOrEqual(l.available.height);
        expect(l.keyboard.bottomPadding).toBeGreaterThanOrEqual(insets.bottom);
      }
    }
  });

  it('never returns negative sizes on an absurdly small screen', () => {
    const l = computeGameLayout({ width: 100, height: 200, insets: { top: 40, bottom: 40, left: 0, right: 0 }, wordLength: 10, attempts: 8, fontScale: 1 });
    [l.available.width, l.available.height, l.board.tileSize, l.board.width, l.keyboard.keyWidth, l.keyboard.actionKeyWidth].forEach((v) =>
      expect(v).toBeGreaterThanOrEqual(0),
    );
  });
});

describe('computeKeyboardLayout', () => {
  it.each(DEVICES.map((d) => [d.name, d] as const))('%s: rows fit the width and touch areas do not overlap', (_n, d) => {
    const k = computeKeyboardLayout(d.width, d.height, d.insets);
    const usable = d.width - d.insets.left - d.insets.right - 2 * k.sidePadding;
    // top row: 10 keys and 9 gaps
    expect(10 * k.keyWidth + 9 * k.gap).toBeLessThanOrEqual(usable);
    // bottom row: Enter + 7 letters + Backspace and 8 gaps
    expect(2 * k.actionKeyWidth + 7 * k.keyWidth + 8 * k.gap).toBeLessThanOrEqual(usable);
    // touch area = key + one gap (half on each side): 10 areas fit side by side
    expect(10 * (k.keyWidth + k.gap)).toBeLessThanOrEqual(usable + k.gap);
    expect(k.keyHeight).toBeGreaterThanOrEqual(LAYOUT.keyboard.minKeyHeight);
    expect(k.keyWidth).toBeGreaterThanOrEqual(27);
    expect(k.actionKeyWidth).toBeGreaterThan(k.keyWidth);
  });

  it('shows the Enter icon where the word would be cramped', () => {
    const labels = DEVICES.map((d) => computeKeyboardLayout(d.width, d.height, d.insets).enterLabel);
    expect(labels).toEqual(['icon', 'icon', 'icon', 'icon', 'text']);
  });

  it('keeps the keyboard above the home indicator', () => {
    const d = DEVICES[2] as Device;
    expect(computeKeyboardLayout(d.width, d.height, d.insets).bottomPadding).toBe(34);
    expect(computeKeyboardLayout(320, 568, { top: 20, bottom: 0, left: 0, right: 0 }).bottomPadding).toBe(LAYOUT.keyboard.minBottomPadding);
  });
});

describe('layout refinements', () => {
  it.each(CASES.map((c) => [c.device.name, c.len, c.fontScale, c] as const))(
    '%s, %i letters, font ×%p: keys, offset and helper stay in budget',
    (_n, len, fontScale, { device }) => {
      const l = layoutFor(device, len, fontScale);
      const base = computeKeyboardLayout(device.width, device.height, device.insets);
      // keys only ever grow, only on compact screens, and never past the cap
      expect(l.keyboard.keyHeight).toBeGreaterThanOrEqual(base.keyHeight);
      expect(l.keyboard.keyHeight - base.keyHeight).toBeLessThanOrEqual(l.density === 'compact' ? LAYOUT.keyboard.maxSlackGrowth : 0);
      expect(l.keyboard.height - base.height).toBe((l.keyboard.keyHeight - base.keyHeight) * LAYOUT.keyboard.rows);
      // the board plus its top offset still fits; it sits at or above the centre
      expect(l.board.offsetTop + l.board.height).toBeLessThanOrEqual(l.available.height);
      expect(l.board.offsetTop).toBeLessThanOrEqual((l.available.height - l.board.height) / 2);
      // the helper bubble has room for its lines at the scaled text size
      expect(l.helperHeight).toBeGreaterThanOrEqual(l.helperLines * LAYOUT.helper.lineHeight * l.helperFontScale);
    },
  );

  it('gives 10-letter boards a legible letter and bigger keys on 320x568', () => {
    const l = layoutFor(DEVICES[0]!, 10);
    expect(l.board.fontSize).toBeGreaterThanOrEqual(15);
    expect(l.keyboard.keyHeight).toBeGreaterThanOrEqual(44);
  });

  it('lets the helper grow past the header cap and switch to two lines on compact screens', () => {
    const small = layoutFor(DEVICES[0]!, 5, 1);
    const big = layoutFor(DEVICES[0]!, 5, 1.6);
    expect(small.helperLines).toBe(1);
    expect(big.helperLines).toBe(2);
    expect(big.helperFontScale).toBeGreaterThan(LAYOUT.maxChromeFontScale);
  });
});
