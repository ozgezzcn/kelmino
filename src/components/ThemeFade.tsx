import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { MOTION } from '@/theme/tokens';
import { useReduceMotion } from '@/theme/useReduceMotion';

/**
 * Smooths a theme switch: the screen briefly takes the *new* background colour and the
 * recoloured content fades in under it. Switching to dark therefore never flashes white,
 * nothing is remounted, and no state is touched. Skipped with Reduce Motion.
 */
export function ThemeFade({ background }: { background: string }) {
  const reduced = useReduceMotion();
  const [shown, setShown] = useState(background);
  const [fading, setFading] = useState(false);
  const opacity = useSharedValue(0);

  // Adjusting state while rendering (not in an effect): the overlay is there in the very
  // first frame drawn with the new colours.
  if (shown !== background) {
    setShown(background);
    if (!reduced) setFading(true);
  }

  useEffect(() => {
    if (!fading) return;
    opacity.set(1);
    opacity.set(
      withTiming(0, { duration: MOTION.duration.slow }, (done) => {
        if (done) scheduleOnRN(setFading, false);
      }),
    );
  }, [fading, shown, opacity]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  if (!fading) return null;
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: background, opacity: 1 }, style]} />;
}
