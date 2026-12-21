import { memo, useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { FeedbackMark } from '@/components/FeedbackMark';
import type { LetterFeedback } from '@/game/types';
import { DEPTH, FONT, MOTION, type StateColors } from '@/theme/tokens';
import type { Theme } from '@/theme/useTheme';

/** future: a row not reached yet; empty/active/filled: cells of the row being typed. */
export type TileState = 'future' | 'empty' | 'active' | 'filled' | LetterFeedback;

interface TileProps {
  letter: string;
  state: TileState;
  size: number;
  fontSize: number;
  /** Delay before this tile turns when its feedback arrives (row stagger). */
  revealDelay: number;
  flipDuration: number;
  /** Set on the winning row: delay before this tile hops. */
  waveDelay: number | null;
  reduced: boolean;
  theme: Theme;
  /** A known letter shown faintly while this cell of the typing row is empty (never typed). */
  ghost?: string | null;
}

const isFeedback = (s: TileState): s is LetterFeedback => s === 'correct' || s === 'present' || s === 'absent';
const radiusFor = (size: number) => Math.round(size * 0.24);

interface FaceProps {
  colors: StateColors;
  letter: string;
  size: number;
  fontSize: number;
  outline: number;
  raised: boolean;
}

function Face({ colors, letter, size, fontSize, outline, raised }: FaceProps) {
  const radius = radiusFor(size);
  return (
    <View style={StyleSheet.absoluteFill}>
      {raised && <View style={[styles.edge, { backgroundColor: colors.edge, borderRadius: radius, top: DEPTH.tile }]} />}
      <View
        style={[
          styles.face,
          { backgroundColor: colors.fill, borderRadius: radius, bottom: raised ? DEPTH.tile : 0 },
          outline > 0 && { borderWidth: outline, borderColor: colors.edge },
        ]}
      >
        {/* Fixed line box equal to the font size keeps capitals optically centred on every platform. */}
        <Text style={[styles.letter, { color: colors.text, fontSize, lineHeight: Math.round(fontSize * 1.18) }]} allowFontScaling={false}>
          {letter}
        </Text>
      </View>
    </View>
  );
}

/**
 * One board cell. The pre-reveal face and the feedback face are two layers turned
 * back-to-back; revealing rotates them half a turn, so the colour changes exactly at the
 * midpoint and the letter is never mirrored. All motion runs on the UI thread; no JS
 * callback is needed for the game to continue.
 */
function TileComponent({ letter, state, size, fontSize, revealDelay, flipDuration, waveDelay, reduced, theme, ghost = null }: TileProps) {
  const revealed = isFeedback(state);
  const flip = useSharedValue(revealed ? 1 : 0);
  const scale = useSharedValue(1);
  const lift = useSharedValue(0);
  const previousLetter = useRef(letter);
  const previousGhost = useRef(ghost);
  const initialWave = useRef(waveDelay);

  useEffect(() => {
    if (!revealed) {
      cancelAnimation(flip);
      flip.value = 0;
      return;
    }
    if (flip.value === 1) return; // mounted already revealed: no animation
    flip.value = reduced ? 1 : withDelay(revealDelay, withTiming(1, { duration: flipDuration }));
  }, [revealed, reduced, revealDelay, flipDuration, flip]);

  // Typing pops only the cell that changed; deleting gives a quick shrink. The letter
  // itself is already gone from state, so it can never reappear after the animation.
  useEffect(() => {
    const before = previousLetter.current;
    previousLetter.current = letter;
    if (reduced || revealed || before === letter) return;
    scale.value = letter
      ? withSequence(withTiming(1.1, { duration: MOTION.duration.pop / 2 }), withSpring(1, MOTION.spring.pop))
      : withSequence(withTiming(0.9, { duration: MOTION.duration.remove / 2 }), withTiming(1, { duration: MOTION.duration.remove / 2 }));
  }, [letter, reduced, revealed, scale]);

  // A letter given by a hint pops in once; under Reduce Motion it simply appears.
  useEffect(() => {
    const before = previousGhost.current;
    previousGhost.current = ghost;
    if (reduced || revealed || letter || !ghost || before === ghost) return;
    scale.set(withSequence(withTiming(1.14, { duration: MOTION.duration.pop }), withSpring(1, MOTION.spring.pop)));
  }, [ghost, letter, reduced, revealed, scale]);

  useEffect(() => {
    if (waveDelay === null || waveDelay === initialWave.current) return; // only a fresh win hops
    initialWave.current = waveDelay;
    if (reduced) return;
    lift.value = withDelay(
      waveDelay,
      withSequence(withTiming(-size * 0.28, { duration: MOTION.duration.wave * 0.35 }), withSpring(0, MOTION.spring.bouncy)),
    );
  }, [waveDelay, reduced, lift, size]);

  const front = useAnimatedStyle(() => ({
    transform: [{ perspective: 600 }, { translateY: lift.value }, { scale: scale.value }, { rotateX: `${flip.value * 180}deg` }],
  }));
  const back = useAnimatedStyle(() => ({
    transform: [{ perspective: 600 }, { translateY: lift.value }, { rotateX: `${flip.value * 180 - 180}deg` }],
  }));

  const preState = revealed ? 'filled' : state;
  const showGhost = !revealed && !letter && !!ghost && (state === 'empty' || state === 'active');
  const pre = showGhost ? { ...theme.tile[preState], text: theme.tile.ghost.text } : theme.tile[preState];
  const outline = preState === 'active' ? Math.max(2, Math.round(size * 0.05)) : preState === 'filled' ? 2 : preState === 'future' ? 1.5 : 2;
  const post = revealed ? theme.tile[state] : pre;
  const markSize = Math.max(7, Math.round(size * 0.2));

  return (
    <View style={{ width: size, height: size }}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.hidden, front]}>
        <Face colors={pre} letter={showGhost ? (ghost ?? '') : letter} size={size} fontSize={fontSize} outline={outline} raised={false} />
        {preState === 'active' && !showGhost && (
          <View
            style={[styles.cursor, { backgroundColor: pre.edge, left: size * 0.33, width: size * 0.34, height: Math.max(2, size * 0.06), bottom: size * 0.16 }]}
            pointerEvents="none"
          />
        )}
      </Animated.View>
      {revealed && (
        <Animated.View style={[StyleSheet.absoluteFill, styles.hidden, back]}>
          <Face colors={post} letter={letter} size={size} fontSize={fontSize} outline={0} raised />
          {theme.accessible && <FeedbackMark state={state} size={markSize} color={post.text} inset={size * 0.05} />}
        </Animated.View>
      )}
    </View>
  );
}

export const Tile = memo(TileComponent);

const styles = StyleSheet.create({
  hidden: { backfaceVisibility: 'hidden' },
  edge: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  face: { position: 'absolute', left: 0, right: 0, top: 0, alignItems: 'center', justifyContent: 'center' },
  letter: { fontFamily: FONT.displayBold, includeFontPadding: false, textAlign: 'center', textAlignVertical: 'center' },
  cursor: { position: 'absolute', borderRadius: 2 },
});
