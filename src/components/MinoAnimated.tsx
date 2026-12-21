import { useEffect, useRef, useState } from 'react';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import type { ColorScheme } from '@/theme/tokens';
import { MOTION } from '@/theme/tokens';
import { useAppActive } from '@/utils/useAppActive';

import { Mino, type MinoExpression } from './Mino';

interface MinoAnimatedProps {
  expression: MinoExpression;
  size: number;
  scheme: ColorScheme;
  icon?: boolean;
  /** Changes whenever Mino "says" something new: triggers a small reaction. */
  reactKey: string;
  reduced: boolean;
}

const BLINK_EVERY_MS = 4200;
const BLINK_MS = 130;

/**
 * Mino with a gentle idle float, an occasional blink and a small hop when the message
 * changes. The float is the only continuous animation on the game screen; it and the
 * blink timer stop when the screen loses focus, the app goes to the background, or
 * motion is reduced.
 */
export function MinoAnimated({ expression, size, scheme, icon, reactKey, reduced }: MinoAnimatedProps) {
  const active = useAppActive();
  const ambient = active && !reduced;
  const float = useSharedValue(0);
  const hop = useSharedValue(0);
  const scale = useSharedValue(1);
  const [blink, setBlink] = useState(false);
  const firstKey = useRef(reactKey);

  useEffect(() => {
    if (!ambient) {
      cancelAnimation(float);
      float.value = withTiming(0, { duration: MOTION.duration.fast });
      return;
    }
    float.value = withRepeat(
      withSequence(
        withTiming(-size * 0.05, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
    );
    return () => cancelAnimation(float);
  }, [ambient, float, size]);

  useEffect(() => {
    if (!ambient) return;
    let close: ReturnType<typeof setTimeout> | undefined;
    const timer = setInterval(() => {
      setBlink(true);
      close = setTimeout(() => setBlink(false), BLINK_MS);
    }, BLINK_EVERY_MS);
    return () => {
      clearInterval(timer);
      if (close) clearTimeout(close);
      setBlink(false);
    };
  }, [ambient]);

  useEffect(() => {
    if (reduced || reactKey === firstKey.current) return;
    firstKey.current = reactKey;
    const big = expression === 'celebrating';
    hop.value = withSequence(withTiming(-size * (big ? 0.22 : 0.08), { duration: 120 }), withSpring(0, MOTION.spring.bouncy));
    scale.value = withSequence(withTiming(big ? 1.12 : 1.06, { duration: 120 }), withSpring(1, MOTION.spring.pop));
  }, [reactKey, expression, reduced, hop, scale, size]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: float.value + hop.value }, { scale: scale.value }],
  }));

  return (
    <Animated.View style={style}>
      <Mino expression={expression} size={size} scheme={scheme} icon={icon} blink={blink && expression !== 'celebrating'} />
    </Animated.View>
  );
}
