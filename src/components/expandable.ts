/**
 * Whether a clamped text really hides something: the full text, laid out at the same width and
 * font scale, is taller than the clamped one by more than rounding. Short texts get no button.
 */
export function overflowsClamp(fullHeight: number, clampedHeight: number): boolean {
  return fullHeight > 0 && clampedHeight > 0 && fullHeight - clampedHeight > 2;
}
