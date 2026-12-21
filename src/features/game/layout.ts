import { languageProfile, type GameLanguage } from '@/game/language';

/**
 * Pure layout maths for the game screen: no React, so every device size and word
 * length can be tested directly. All values are in points.
 */

export interface Insets {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

export interface GameLayoutInput {
  readonly width: number;
  readonly height: number;
  readonly insets: Insets;
  readonly wordLength: number;
  readonly attempts: number;
  /** System text scale (PixelRatio.getFontScale()). */
  readonly fontScale: number;
  /** Letter keys per row of the game language's keyboard (default: English QWERTY 10/9/7). */
  readonly keyboardShape?: KeyboardShape;
}

export interface KeyboardShape {
  readonly widestRow: number;
  readonly bottomRowLetters: number;
}

export type Density = 'regular' | 'compact';

export interface KeyboardLayout {
  readonly keyWidth: number;
  readonly keyHeight: number;
  /** Space between keys; each key's touch area extends half a gap each side, so touch areas meet but never overlap. */
  readonly gap: number;
  readonly rowGap: number;
  readonly sidePadding: number;
  /** Width of Enter and Backspace on the bottom row. */
  readonly actionKeyWidth: number;
  /** Too narrow for the word "Enter": show the return icon instead. */
  readonly enterLabel: 'text' | 'icon';
  readonly bottomPadding: number;
  readonly height: number;
}

export interface BoardLayout {
  /** Spare height above the board; the rest goes below Mino's bubble, never between board and bubble. */
  readonly offsetTop: number;
  readonly tileSize: number;
  readonly gap: number;
  readonly width: number;
  readonly height: number;
  readonly fontSize: number;
}

export interface GameLayout {
  readonly density: Density;
  readonly headerHeight: number;
  readonly helperHeight: number;
  /** Mino's bubble: one line on compact screens at normal text size, otherwise two. */
  readonly helperLines: 1 | 2;
  /** Font scale the helper text may use (it is allowed to grow further than the header). */
  readonly helperFontScale: number;
  readonly sectionGap: number;
  readonly sidePadding: number;
  readonly available: { readonly width: number; readonly height: number };
  readonly board: BoardLayout;
  readonly keyboard: KeyboardLayout;
}

export const LAYOUT = {
  /** Screens shorter than this use the compact density (iPhone SE and 8 class). */
  compactBelowHeight: 700,
  narrowBelowWidth: 360,
  sidePadding: { regular: 16, compact: 12 },
  sectionGap: { regular: 12, compact: 6 },
  headerHeight: { regular: 52, compact: 44 },
  /** Mino's bubble: line height and vertical padding; the compact screen shows the short tip. */
  helper: { lineHeight: 16, padding: 10, singleLineUpToScale: 1.15 },
  /** Header text may grow up to this factor with the system text size. */
  maxChromeFontScale: 1.35,
  /** Mino's helper text may grow further: it is the main guidance on screen. */
  maxHelperFontScale: 1.6,
  /**
   * Share of the free height placed above the board. Mino's bubble stays right under the
   * board; the rest of the free height goes between the bubble and the keyboard.
   */
  boardTopShare: 0.5,
  tile: {
    max: 62,
    minGap: 3,
    gapRatioShort: 0.12,
    gapRatioLong: 0.08,
    longWordFrom: 7,
    fontRatio: 0.5,
    /** Small tiles (long words, small phones) get a larger letter so 10 letters stay legible. */
    smallTileBelow: 40,
    smallFontRatio: 0.56,
  },
  keyboard: {
    rows: 3,
    keysInWidestRow: 10,
    lettersInBottomRow: 7,
    sidePadding: 4,
    gap: { regular: 6, narrow: 4 },
    rowGap: { regular: 8, compact: 6 },
    heightRatio: 0.066,
    minKeyHeight: 40,
    maxKeyHeight: 56,
    topPadding: 6,
    minBottomPadding: 8,
    minEnterTextWidth: 56,
    /** On compact screens, keys may grow by up to this much using height the board cannot use. */
    maxSlackGrowth: 6,
  },
} as const;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** The keyboard's shape for a game language: its widest row and the letters beside Enter and Delete. */
export function keyboardShape(language?: GameLanguage): KeyboardShape {
  const rows = languageProfile(language).keyboardRows;
  return { widestRow: Math.max(...rows.map((r) => r.length)), bottomRowLetters: rows[rows.length - 1]?.length ?? 0 };
}

export function computeKeyboardLayout(
  width: number,
  height: number,
  insets: Insets,
  shape: KeyboardShape = { widestRow: LAYOUT.keyboard.keysInWidestRow, bottomRowLetters: LAYOUT.keyboard.lettersInBottomRow },
): KeyboardLayout {
  const k = { ...LAYOUT.keyboard, keysInWidestRow: shape.widestRow, lettersInBottomRow: shape.bottomRowLetters };
  const compact = height < LAYOUT.compactBelowHeight;
  const gap = width < LAYOUT.narrowBelowWidth ? k.gap.narrow : k.gap.regular;
  const rowGap = compact ? k.rowGap.compact : k.rowGap.regular;
  const usable = Math.max(0, width - insets.left - insets.right - 2 * k.sidePadding);
  const keyWidth = Math.max(0, Math.floor(((usable - (k.keysInWidestRow - 1) * gap) / k.keysInWidestRow) * 10) / 10);
  const keyHeight = clamp(Math.round(height * k.heightRatio), k.minKeyHeight, k.maxKeyHeight);
  // Bottom row: Enter + its letters (7 in English) + Backspace.
  const actionKeyWidth = Math.max(
    0,
    Math.floor(((usable - k.lettersInBottomRow * keyWidth - (k.lettersInBottomRow + 1) * gap) / 2) * 10) / 10,
  );
  const bottomPadding = Math.max(insets.bottom, k.minBottomPadding);
  return {
    keyWidth,
    keyHeight,
    gap,
    rowGap,
    sidePadding: k.sidePadding,
    actionKeyWidth,
    enterLabel: actionKeyWidth >= k.minEnterTextWidth ? 'text' : 'icon',
    bottomPadding,
    height: k.topPadding + k.rows * keyHeight + (k.rows - 1) * rowGap + bottomPadding,
  };
}

/** Largest tile (and its gap) that fits `count` tiles into `space`. */
function fitTiles(space: number, count: number, ratio: number): { tile: number; gap: number } {
  const { minGap } = LAYOUT.tile;
  let tile = Math.floor(space / (count + (count - 1) * ratio));
  let gap = Math.max(minGap, Math.round(tile * ratio));
  while (tile > 0 && tile * count + gap * (count - 1) > space) {
    tile -= 1;
    gap = Math.max(minGap, Math.round(tile * ratio));
  }
  return { tile: Math.max(0, tile), gap };
}

export function computeGameLayout(input: GameLayoutInput): GameLayout {
  const { width, height, insets, wordLength, attempts } = input;
  const density: Density = height < LAYOUT.compactBelowHeight ? 'compact' : 'regular';
  const chromeScale = clamp(input.fontScale, 1, LAYOUT.maxChromeFontScale);
  const headerHeight = Math.round(LAYOUT.headerHeight[density] * chromeScale);
  const helperFontScale = clamp(input.fontScale, 1, LAYOUT.maxHelperFontScale);
  const h = LAYOUT.helper;
  const helperLines: 1 | 2 = density === 'compact' && helperFontScale <= h.singleLineUpToScale ? 1 : 2;
  const helperHeight = Math.ceil(helperLines * h.lineHeight * helperFontScale + h.padding);
  const sectionGap = LAYOUT.sectionGap[density];
  const sidePadding = LAYOUT.sidePadding[density];
  const baseKeyboard = computeKeyboardLayout(width, height, insets, input.keyboardShape);

  const availableWidth = Math.max(0, width - insets.left - insets.right - 2 * sidePadding);
  const heightFor = (kb: KeyboardLayout) =>
    Math.max(0, height - insets.top - headerHeight - helperHeight - kb.height - 2 * sectionGap);

  const t = LAYOUT.tile;
  const ratio = wordLength >= t.longWordFrom ? t.gapRatioLong : t.gapRatioShort;
  const byWidth = fitTiles(availableWidth, wordLength, ratio);
  const byHeight = fitTiles(heightFor(baseKeyboard), attempts, ratio);
  const tileSize = Math.min(byWidth.tile, byHeight.tile, t.max);
  const gap = Math.max(t.minGap, Math.round(tileSize * ratio));
  const boardHeight = tileSize * attempts + gap * (attempts - 1);

  // Width-limited boards (long words) leave height unused: on compact screens give it to the keys.
  const k = LAYOUT.keyboard;
  const growth =
    density === 'compact'
      ? clamp(Math.floor((heightFor(baseKeyboard) - boardHeight) / k.rows), 0, k.maxSlackGrowth)
      : 0;
  const keyboard: KeyboardLayout =
    growth === 0
      ? baseKeyboard
      : { ...baseKeyboard, keyHeight: baseKeyboard.keyHeight + growth, height: baseKeyboard.height + growth * k.rows };
  const availableHeight = heightFor(keyboard);

  return {
    density,
    headerHeight,
    helperHeight,
    helperLines,
    helperFontScale,
    sectionGap,
    sidePadding,
    available: { width: availableWidth, height: availableHeight },
    board: {
      offsetTop: Math.floor(Math.max(0, availableHeight - boardHeight) * LAYOUT.boardTopShare),
      tileSize,
      gap,
      width: tileSize * wordLength + gap * (wordLength - 1),
      height: boardHeight,
      fontSize: Math.round(tileSize * (tileSize < t.smallTileBelow ? t.smallFontRatio : t.fontRatio)),
    },
    keyboard,
  };
}
