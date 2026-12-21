import { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

const PIECES = 26;
const DURATION_MS = 1900;

interface Piece {
  readonly x: number; // 0..1 start position across the width
  readonly drift: number; // horizontal drift in points
  readonly delay: number; // 0..0.25 share of the timeline
  readonly spin: number; // turns
  readonly size: number;
  readonly color: number;
  readonly round: boolean;
}

/** Fixed pseudo-random layout (no Math.random at render), so every win looks the same and renders are pure. */
const LAYOUT: readonly Piece[] = Array.from({ length: PIECES }, (_, i) => {
  const r = (k: number) => {
    const v = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  return {
    x: (i + r(1) * 0.8) / PIECES,
    drift: (r(2) - 0.5) * 80,
    delay: r(3) * 0.25,
    spin: 1 + r(4) * 2,
    size: 7 + r(5) * 5,
    color: i % 4,
    round: r(6) > 0.6,
  };
});

const ConfettiPiece = memo(function ConfettiPiece({ piece, progress, width, height, colors }: { piece: Piece; progress: SharedValue<number>; width: number; height: number; colors: readonly string[] }) {
  const style = useAnimatedStyle(() => {
    const t = Math.min(1, Math.max(0, (progress.value - piece.delay) / (1 - piece.delay)));
    return {
      opacity: t <= 0 ? 0 : t > 0.8 ? (1 - t) * 5 : 1,
      transform: [
        { translateX: piece.x * width + piece.drift * t },
        { translateY: -20 + t * height * 0.85 },
        { rotate: `${piece.spin * 360 * t}deg` },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        styles.piece,
        { width: piece.size, height: piece.round ? piece.size : piece.size * 0.5, borderRadius: piece.round ? piece.size : 1.5, backgroundColor: colors[piece.color] },
        style,
      ]}
    />
  );
});

/**
 * Light celebration: 26 small views driven by one shared value on the UI thread. Plays
 * once per win; not rendered at all under Reduce Motion.
 */
export function Confetti({ width, height, colors }: { width: number; height: number; colors: readonly string[] }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withTiming(1, { duration: DURATION_MS, easing: Easing.out(Easing.quad) });
  }, [progress]);
  return (
    <View testID="confetti" style={[StyleSheet.absoluteFill, styles.clip]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      {LAYOUT.map((piece, i) => (
        <ConfettiPiece key={i} piece={piece} progress={progress} width={width} height={height} colors={colors} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ clip: { overflow: 'hidden' }, piece: { position: 'absolute', left: 0, top: 0 } });
