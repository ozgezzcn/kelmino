/**
 * Width of a bar in percent of its track. Zero stays zero (no sliver of colour for 0% or
 * 0 wins); a positive value gets at least `minVisible` so it never disappears.
 */
export function barPercent(value: number, max: number, minVisible = 3): number {
  if (!(value > 0) || !(max > 0)) return 0;
  return Math.min(100, Math.max(minVisible, (value / max) * 100));
}
