/**
 * Kelmino design tokens (the approved design direction):
 * - light: concept E "Premium Playful", values unchanged;
 * - dark: concept F "Midnight Magic" navy surfaces and text
 *   carrying E's colour roles (violet primary, yellow accent, mint correct, coral streak);
 * - type: F's balanced pairing, Sora for display/tiles + Inter for text, Fraunces italic
 *   for the solved-word highlight.
 * Pure data: no React Native imports, so the contrast tests run in plain Jest.
 */

export type ColorScheme = 'light' | 'dark';
export type ThemePreference = 'system' | ColorScheme;

export interface Palette {
  readonly bg: string;
  readonly bg2: string;
  readonly surface: string;
  readonly surface2: string;
  readonly line: string;
  readonly lineStrong: string;
  readonly text: string;
  readonly text2: string;
  readonly text3: string;
  readonly primary: string;
  readonly primaryEdge: string;
  readonly primarySoft: string;
  readonly primaryInk: string;
  readonly onPrimary: string;
  readonly accent: string;
  readonly accentEdge: string;
  readonly onAccent: string;
  readonly streak: string;
  readonly streakSoft: string;
  /** Flame and streak numbers on light surfaces: the coral darkened to keep 3:1 (graphics) and large-text contrast. */
  readonly streakInk: string;
  readonly onStreak: string;
  readonly mint: string;
  readonly danger: string;
  readonly onDanger: string;
  readonly focus: string;
}

/** Colours for one tile or key state: fill, the darker 3D edge under it, and the letter. */
export interface StateColors {
  readonly fill: string;
  readonly edge: string;
  readonly text: string;
}

export interface TileColors {
  /** Rows not reached yet: the calmest outline. */
  readonly future: StateColors;
  /** Empty cells of the row being typed. */
  readonly empty: StateColors;
  /** The cell the next letter goes into; `edge` is the violet focus outline. */
  readonly active: StateColors;
  /** Typed but not yet submitted; `edge` is the outline. */
  readonly filled: StateColors;
  readonly correct: StateColors;
  readonly present: StateColors;
  readonly absent: StateColors;
  /** An empty cell of the typing row showing a known letter faintly (not typed). */
  readonly ghost: StateColors;
}

export interface KeyColors {
  readonly unused: StateColors;
  readonly correct: StateColors;
  readonly present: StateColors;
  readonly absent: StateColors;
  /** Removed by a hint: flat and dim, with a corner cross (never colour alone); still typeable. */
  readonly eliminated: StateColors;
  readonly action: StateColors;
  /** Enter once the row is full. */
  readonly actionReady: StateColors;
}

export interface ThemeColors {
  readonly scheme: ColorScheme;
  readonly palette: Palette;
  readonly tile: TileColors;
  readonly key: KeyColors;
}

const LIGHT_PALETTE: Palette = {
  bg: '#FBF8F3',
  bg2: '#F3EEFF',
  surface: '#FFFFFF',
  surface2: '#F6F3FC',
  line: '#E7E1F2',
  lineStrong: '#D3CBE6',
  text: '#1E1446',
  text2: '#5B5380',
  text3: '#6E6791',
  primary: '#6A4DF4',
  primaryEdge: '#4A2FD0',
  primarySoft: '#EEE9FF',
  primaryInk: '#4B30D6',
  onPrimary: '#FFFFFF',
  accent: '#FFC83D',
  accentEdge: '#E0A100',
  onAccent: '#3A2800',
  streak: '#FF6B57',
  streakSoft: '#FFE7E2',
  streakInk: '#D2412D',
  onStreak: '#3A0D05',
  mint: '#2BC995',
  danger: '#D32F3F',
  onDanger: '#FFFFFF',
  focus: '#6A4DF4',
};

const DARK_PALETTE: Palette = {
  bg: '#0B1026',
  bg2: '#10173A',
  surface: '#141B40',
  surface2: '#1A2250',
  line: '#232C5C',
  lineStrong: '#36427E',
  text: '#EEF1FF',
  text2: '#B9C0E2',
  text3: '#9AA3CC',
  primary: '#7454F0',
  primaryEdge: '#4B32B8',
  primarySoft: '#221F57',
  primaryInk: '#B3A0FF',
  onPrimary: '#FFFFFF',
  accent: '#FFD25E',
  accentEdge: '#C99400',
  onAccent: '#2E1F00',
  streak: '#FF8573',
  streakSoft: '#3D2230',
  streakInk: '#FF8573',
  onStreak: '#2A0A05',
  mint: '#3EDBA6',
  danger: '#FF7A85',
  onDanger: '#2A0508',
  focus: '#7FE3F0',
};

const LIGHT: ThemeColors = {
  scheme: 'light',
  palette: LIGHT_PALETTE,
  tile: {
    future: { fill: '#FDFCFF', edge: '#E6E0F2', text: '#1E1446' },
    empty: { fill: '#FFFFFF', edge: '#C9C0E0', text: '#1E1446' },
    active: { fill: '#FFFFFF', edge: '#6A4DF4', text: '#1E1446' },
    filled: { fill: '#FFFFFF', edge: '#5B5086', text: '#1E1446' },
    correct: { fill: '#2BC995', edge: '#15946C', text: '#06321F' },
    present: { fill: '#FFC83D', edge: '#DA9C00', text: '#3A2800' },
    absent: { fill: '#736D90', edge: '#575274', text: '#FFFFFF' },
    ghost: { fill: '#FFFFFF', edge: '#C9C0E0', text: '#736B98' },
  },
  key: {
    unused: { fill: '#FFFFFF', edge: '#D6CFE8', text: '#1E1446' },
    correct: { fill: '#2BC995', edge: '#15946C', text: '#06321F' },
    present: { fill: '#FFC83D', edge: '#DA9C00', text: '#3A2800' },
    absent: { fill: '#736D90', edge: '#575274', text: '#FFFFFF' },
    eliminated: { fill: '#E9E5F2', edge: '#CFC8E0', text: '#5B5380' },
    action: { fill: '#EEE9FF', edge: '#D3CBE6', text: '#4B30D6' },
    actionReady: { fill: '#6A4DF4', edge: '#4A2FD0', text: '#FFFFFF' },
  },
};

/**
 * Dark keys: unused keys are a lifted navy (#2A3470) while eliminated keys sink to
 * near-background (#0E1330) with dimmed text, so the two read apart at a glance
 * (design review: eliminated keys were hard to tell apart on dark).
 */
const DARK: ThemeColors = {
  scheme: 'dark',
  palette: DARK_PALETTE,
  tile: {
    future: { fill: '#0F1532', edge: '#1F2852', text: '#EEF1FF' },
    empty: { fill: '#121A3E', edge: '#3A4580', text: '#EEF1FF' },
    active: { fill: '#121A3E', edge: '#B3A0FF', text: '#EEF1FF' },
    filled: { fill: '#121A3E', edge: '#A9B3EE', text: '#EEF1FF' },
    correct: { fill: '#33D49E', edge: '#16946B', text: '#04261A' },
    present: { fill: '#FFD25E', edge: '#C99400', text: '#2E1F00' },
    absent: { fill: '#2E3768', edge: '#222A55', text: '#C3C9EA' },
    ghost: { fill: '#121A3E', edge: '#3A4580', text: '#8792C6' },
  },
  key: {
    unused: { fill: '#2A3470', edge: '#151B47', text: '#EEF1FF' },
    correct: { fill: '#33D49E', edge: '#16946B', text: '#04261A' },
    present: { fill: '#FFD25E', edge: '#C99400', text: '#2E1F00' },
    absent: { fill: '#0E1330', edge: '#080B20', text: '#7C88BC' },
    eliminated: { fill: '#161D45', edge: '#0B102C', text: '#9AA3D0' },
    action: { fill: '#3B3F8F', edge: '#1F2360', text: '#EEF1FF' },
    actionReady: { fill: '#7454F0', edge: '#4B32B8', text: '#FFFFFF' },
  },
};

/**
 * Accessible colour mode: correct and present move to an orange/blue pair that stays
 * distinct for red-green colour blindness; tiles also show shape marks in this mode.
 */
const ACCESSIBLE_FEEDBACK = {
  correct: { fill: '#F5793A', edge: '#C25414', text: '#1F0D00' },
  present: { fill: '#85C0F9', edge: '#4F8FD0', text: '#06223F' },
} as const;

export function getThemeColors(scheme: ColorScheme, accessible: boolean): ThemeColors {
  const base = scheme === 'dark' ? DARK : LIGHT;
  if (!accessible) return base;
  return {
    ...base,
    tile: { ...base.tile, ...ACCESSIBLE_FEEDBACK },
    key: { ...base.key, ...ACCESSIBLE_FEEDBACK },
  };
}

export function resolveScheme(preference: ThemePreference, system: ColorScheme | null | undefined): ColorScheme {
  if (preference !== 'system') return preference;
  return system === 'dark' ? 'dark' : 'light';
}

/** Font family names as registered with expo-font (see src/theme/fonts.ts). */
export const FONT = {
  display: 'Sora_600SemiBold',
  displayBold: 'Sora_700Bold',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemiBold: 'Inter_600SemiBold',
  word: 'Fraunces_500Medium_Italic',
} as const;

export interface TextStyleToken {
  readonly fontFamily: string;
  readonly fontSize: number;
  readonly lineHeight: number;
}

/** F's type scale (size / line height in pt). */
export const TYPE = {
  display: { fontFamily: FONT.display, fontSize: 32, lineHeight: 38 },
  title1: { fontFamily: FONT.display, fontSize: 26, lineHeight: 32 },
  title2: { fontFamily: FONT.display, fontSize: 20, lineHeight: 26 },
  headline: { fontFamily: FONT.display, fontSize: 16, lineHeight: 22 },
  body: { fontFamily: FONT.body, fontSize: 15, lineHeight: 22 },
  callout: { fontFamily: FONT.bodyMedium, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: FONT.bodySemiBold, fontSize: 13, lineHeight: 16 },
  caption: { fontFamily: FONT.bodyMedium, fontSize: 12, lineHeight: 16 },
  button: { fontFamily: FONT.displayBold, fontSize: 17, lineHeight: 22 },
  word: { fontFamily: FONT.word, fontSize: 44, lineHeight: 52 },
} as const satisfies Record<string, TextStyleToken>;

export const SPACE = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 7: 32, 8: 40 } as const;

export const RADIUS = { xs: 8, sm: 12, md: 16, lg: 22, xl: 28, pill: 999 } as const;

/** Height of the 3D edge under tactile buttons, tiles and keys. */
export const DEPTH = { button: 4, key: 3, tile: 3 } as const;

/** CSS box-shadow strings (React Native `boxShadow` style, new architecture). */
export const SHADOW: Record<ColorScheme, { readonly card: string; readonly raised: string; readonly glow: string }> = {
  light: {
    card: '0px 2px 6px rgba(40, 24, 110, 0.06)',
    raised: '0px 12px 32px rgba(40, 24, 110, 0.16)',
    glow: '0px 8px 24px rgba(106, 77, 244, 0.35)',
  },
  dark: {
    card: '0px 2px 8px rgba(0, 0, 0, 0.3)',
    raised: '0px 18px 48px rgba(0, 0, 0, 0.55)',
    glow: '0px 6px 24px rgba(116, 84, 240, 0.45)',
  },
};

/**
 * Motion tokens from concept E (ms). Springs use the same {mass, stiffness, damping}
 * as Reanimated's withSpring. Under Reduce Motion, durations collapse to 0.
 */
export const MOTION = {
  duration: { instant: 80, fast: 140, base: 220, slow: 360, flip: 380, pop: 140, remove: 110, shake: 380, wave: 520, winHold: 1300 },
  /** Upper bound for a full row reveal (ms). */
  revealBudget: 960,
  stagger: { short: 150 },
  spring: {
    press: { mass: 1, stiffness: 700, damping: 30 },
    bouncy: { mass: 1, stiffness: 320, damping: 14 },
    pop: { mass: 1, stiffness: 520, damping: 18 },
  },
} as const;

export interface RevealTiming {
  /** One tile's half-turn; the colour switches at its midpoint. */
  readonly flip: number;
  /** Delay between neighbouring tiles. */
  readonly stagger: number;
  /** First tile start to last tile end. */
  readonly total: number;
}

/**
 * Sequential reveal sized so a whole row lands in roughly 0.75–1 s at every length:
 * 10 letters must not keep the player waiting twice as long as 5.
 */
export function revealTiming(wordLength: number): RevealTiming {
  const n = Math.max(1, wordLength);
  const flip = n <= 5 ? MOTION.duration.flip : n <= 8 ? 340 : 300;
  const budget = MOTION.revealBudget - flip;
  const stagger = n === 1 ? 0 : Math.min(MOTION.stagger.short, Math.floor(budget / (n - 1)));
  return { flip, stagger, total: flip + stagger * (n - 1) };
}

/** Winning wave: each tile hops after the previous one. */
export function waveTiming(wordLength: number): { readonly step: number; readonly total: number } {
  const step = wordLength <= 5 ? 90 : wordLength <= 8 ? 70 : 55;
  return { step, total: step * Math.max(0, wordLength - 1) + MOTION.duration.wave };
}
