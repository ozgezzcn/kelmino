/**
 * Colour pairs of the learning screens (learning cards, My words, flashcards, onboarding). Text needs 4.5:1;
 * graphics that carry meaning (progress, selected state, example rule, status glyphs) 3:1.
 * Gradient and image backgrounds are measured on rendered pixels by the web audit instead.
 */
import { statusColors } from '@/features/words/StatusMark';

import { getThemeColors, type ColorScheme } from './tokens';

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r = 0, g = 0, b = 0] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe.each(['light', 'dark'] as ColorScheme[])('%s theme', (scheme) => {
  const theme = { ...getThemeColors(scheme, false), accessible: false };
  const p = theme.palette;
  const toastAction = scheme === 'dark' ? p.primaryEdge : p.accent;

  it.each([
    ['word / card', p.text, p.surface],
    ['definition / card', p.text, p.surface],
    ['example / card', p.text2, p.surface],
    ['source line / card', p.text3, p.surface],
    ['part of speech / chip', p.primaryInk, p.primarySoft],
    ['eyebrow / card', p.text2, p.surface],
    ['no-definition text / panel', p.text2, p.surface2],
    ['Saved label / saved button', p.primaryInk, p.primarySoft],
    ['Save word label / button', p.onPrimary, p.primary],
    ['Remove / card', p.danger, p.surface],
    ['search placeholder / field', p.text3, p.surface],
    ['selected filter chip', p.onPrimary, p.primary],
    ['unselected filter chip', p.text, p.surface],
    ['Next word link / bg', p.primaryInk, p.bg],
    ['review progress label / bg', p.text, p.bg],
    ['undo action / toast', toastAction, p.text],
    ['toast text', p.bg, p.text],
    ['guess summary label / panel', p.text2, p.surface2],
    ['onboarding explanation / panel', p.text, p.surface2],
    ['streak pill text', p.text, p.streakSoft],
    ['countdown pill text', p.text, p.surface2],
  ])('%s ≥ 4.5', (_n, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['saved', 'learning', 'mastered'] as const)('status "%s": label and glyph ≥ 4.5 on its chip', (status) => {
    const c = statusColors(status, theme);
    expect(contrast(c.fg, c.bg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['saved', 'learning', 'mastered'] as const)('status "%s" selected outline ≥ 3 against the card', (status) => {
    expect(contrast(statusColors(status, theme).fg, p.surface)).toBeGreaterThanOrEqual(3);
  });

  it.each([
    ['speaker icon / its button', p.primaryInk, p.primarySoft],
    ['example rule / card', p.primary, p.surface],
    ['review progress bar / track', p.primaryInk, p.line],
    ['selected chip fill / screen', p.primary, p.bg],
    ['onboarding current step dot / bg', p.primary, p.bg],
    ['streak flame / pill', p.streakInk, p.streakSoft],
    ['streak flame / card', p.streakInk, p.surface],
    ['active tab icon / pill', p.primaryInk, p.primarySoft],
    ['inactive tab icon / bar', p.text2, p.surface],
  ])('%s ≥ 3', (_n, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(3);
  });
});
