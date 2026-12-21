import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { useSettings } from '@/store/settingsStore';

/**
 * Haptics never affect game flow: they are a no-op on web or when switched off, and
 * any failure (unsupported hardware, simulator) is swallowed on purpose.
 */
const supported = Platform.OS !== 'web';
const ignore = () => undefined;

function run(effect: () => Promise<void>): void {
  if (!supported || !useSettings.getState().hapticsEnabled) return;
  try {
    effect().catch(ignore);
  } catch {
    // A synchronous throw from a native module must not break input handling either.
  }
}

export const haptics = {
  /** Typing a letter: the lightest tick. */
  key: () => run(() => Haptics.selectionAsync()),
  /** Buttons and action keys. */
  button: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** Rejected guess: a controlled warning, not an error buzz. */
  invalid: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Round lost: a soft bump rather than an alarm. */
  lost: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)),
  /** A word added to the collection: one light tap. */
  saved: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
};
