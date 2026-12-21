import { router, type Href } from 'expo-router';

/**
 * The Play tab. `(tabs)/index` is served at "/", but the generated typed routes only list
 * "/index" for it, so the one untyped href lives here.
 */
export const HOME_HREF = '/' as Href;

/** Back to the previous screen; to the Play tab when there is none (deep link, web reload). */
export function goBack(): void {
  if (router.canGoBack()) router.back();
  else router.replace(HOME_HREF);
}

/**
 * Leaves the game for the Play tab, whichever tab started it (e.g. "Play your first word"
 * on Stats): pushed screens above the tabs are dismissed, the tabs stay mounted.
 */
export function goHome(): void {
  if (router.canGoBack()) router.dismissTo(HOME_HREF);
  else router.replace(HOME_HREF);
}

/** Taps that open a screen within this window are one tap: a double tap never stacks two copies. */
export const PUSH_GUARD_MS = 600;
let lastPush = -Infinity;

/** router.push for links and cards: ignores a second push right after the first. */
export function pushOnce(href: Href, now: () => number = Date.now): boolean {
  const t = now();
  if (t - lastPush < PUSH_GUARD_MS) return false;
  lastPush = t;
  router.push(href);
  return true;
}
