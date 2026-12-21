/**
 * The first time faint letters (given or already right) appear in the row being typed, Mino
 * explains them once: on that row only, then never again (the "seen" flag is a setting).
 */
export function showGhostTip(o: {
  /** The row being typed shows at least one faint letter. */
  ghosts: boolean;
  playing: boolean;
  /** Before any guess, and no letter revealed: the only faint letter is the first letter an Easy game
   * starts with (its own line explains it). Removing letters does not add a faint letter. */
  startLetterOnly?: boolean;
  /** The tip was shown before (saved). */
  seen: boolean;
  /** The row the tip was shown on in this run ("session:guesses"), if any. */
  shownAt: string | null;
  rowKey: string;
}): boolean {
  if (!o.ghosts || !o.playing || o.startLetterOnly) return false;
  return !o.seen || o.shownAt === o.rowKey;
}
