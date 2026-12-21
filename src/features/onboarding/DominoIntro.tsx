import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { Wordmark, WordmarkTile } from '@/components/Wordmark';
import { useT } from '@/i18n';
import { FONT } from '@/theme/tokens';
import type { Theme } from '@/theme/useTheme';

/** Total length of the chain: short enough to never hold anyone up (Skip is always there). */
const DOMINO_MS = 1200;
const LETTERS = ['K', 'e', 'l', 'm', 'i', 'n'] as const;
/** Each letter tips within its own window of the timeline; windows overlap like a falling chain. */
const STEP = 0.085;
const TIP = 0.22;
const O_START = LETTERS.length * STEP;
/** The O lands with a small overshoot, like a tile settling. */
const landing = Easing.bezier(0.3, 0, 0.2, 1.25).factory();

/** Where tile `i` is in its tip: 0 before, peaks at 1 halfway, back to 0 (upright) after. */
function tipAmount(t: number, i: number): number {
  'worklet';
  const local = (t - i * STEP) / TIP;
  if (local <= 0 || local >= 1) return 0;
  return Math.sin(Math.PI * local);
}

function DominoLetter({ letter, index, t, color, fontSize, height }: { letter: string; index: number; t: SharedValue<number>; color: string; fontSize: number; height: number }) {
  const style = useAnimatedStyle(() => {
    const tip = tipAmount(t.value, index);
    // Letters appear as the chain reaches them, then knock forward and settle upright.
    const shown = interpolate(t.value, [index * STEP - 0.04, index * STEP + 0.04], [0, 1], 'clamp');
    return {
      opacity: shown,
      transform: [{ translateY: (1 - shown) * -10 }, { rotateZ: `${tip * 16}deg` }],
    };
  });
  return (
    <Animated.Text style={[styles.letter, { color, fontSize, lineHeight: height, transformOrigin: 'right bottom' }, style]} allowFontScaling={false}>
      {letter}
    </Animated.Text>
  );
}

/**
 * The domino intro (onboarding screen 1 only; it never runs on a normal launch): the
 * letters of "Kelmin" stand up one after another and knock the next one, and the chain
 * ends by tipping the last tile over, which lands as the purple O of the wordmark.
 * The final frame is exactly the wordmark. Under Reduce Motion the wordmark is shown at once.
 * Tapping the logo plays it again.
 */
export function DominoIntro({ theme, reduced, height = 44 }: { theme: Theme; reduced: boolean; height?: number }) {
  const m = useT();
  const t = useSharedValue(reduced ? 1 : 0);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (reduced) {
      cancelAnimation(t);
      t.value = 1;
      return;
    }
    t.value = 0;
    t.value = withTiming(1, { duration: DOMINO_MS, easing: Easing.linear });
    return () => cancelAnimation(t);
  }, [reduced, run, t]);

  const fontSize = Math.round(height * 0.84);
  const tile = Math.round(height * 0.74);
  // The O: knocked by the last letter, it falls from upright-and-plain onto its tilted face.
  const oStyle = useAnimatedStyle(() => {
    const k = interpolate(t.value, [O_START, 1], [0, 1], 'clamp');
    const fall = landing(k);
    return {
      opacity: interpolate(t.value, [O_START - 0.06, O_START], [0, 1], 'clamp'),
      transform: [{ rotateZ: `${(1 - fall) * 70}deg` }, { scale: 0.8 + 0.2 * fall }],
    };
  });

  if (reduced) {
    return (
      <View style={styles.static}>
        <Wordmark theme={theme} height={height} />
      </View>
    );
  }

  return (
    <Pressable
      onPress={() => setRun((r) => r + 1)}
      accessibilityRole="button"
      accessibilityLabel={m.brand.name}
      accessibilityHint={m.onboarding.replayAnimation}
      style={styles.row}
      testID="domino-intro"
    >
      {LETTERS.map((l, i) => (
        <DominoLetter key={i} letter={l} index={i} t={t} color={theme.palette.text} fontSize={fontSize} height={height} />
      ))}
      <Animated.View style={[{ transformOrigin: 'left bottom' }, oStyle]}>
        <WordmarkTile theme={theme} size={tile} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  static: { minHeight: 48, justifyContent: 'center' },
  letter: { fontFamily: FONT.displayBold, letterSpacing: -1 },
});
