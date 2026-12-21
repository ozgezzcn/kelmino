import { AccessibilityInfo, Platform } from 'react-native';

type Focusable = { focus?: () => void } | null;

/**
 * Moves keyboard / screen-reader focus to a host view: DOM focus on web, an accessibility
 * focus event on iOS and Android. Missing nodes are ignored.
 */
export function focusElement(node: unknown): void {
  if (!node) return;
  if (Platform.OS === 'web') {
    (node as Focusable)?.focus?.();
    return;
  }
  try {
    AccessibilityInfo.sendAccessibilityEvent(node as Parameters<typeof AccessibilityInfo.sendAccessibilityEvent>[0], 'focus');
  } catch {
    // A view that unmounted in the meantime: nothing to focus.
  }
}
