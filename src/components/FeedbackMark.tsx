import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { KeyState } from '@/game/types';

/**
 * Colour-blind mode shape marks, shared by tiles and keys: a check for "correct",
 * a dot for "present", nothing for "absent". Meaning never relies on colour alone.
 */
export function FeedbackMark({ state, size, color, inset }: { state: KeyState; size: number; color: string; inset: number }) {
  if (state !== 'correct' && state !== 'present') return null;
  return (
    <View style={[styles.mark, { top: inset, right: inset }]} pointerEvents="none">
      <Svg width={size} height={size} viewBox="0 0 10 10">
        {state === 'correct' ? (
          <Path d="M1.5 5.2 L4 7.6 L8.6 2.6" stroke={color} strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <Path d="M5 2.5 a2.5 2.5 0 1 0 0.01 0Z" fill={color} />
        )}
      </Svg>
    </View>
  );
}

/**
 * A small cross in the top-left corner for a key a hint removed. It sits beside the letter, never
 * over it, so the letter keeps its full contrast, and it does not rely on colour alone.
 */
export function RemovedMark({ size, color, inset }: { size: number; color: string; inset: number }) {
  return (
    <View style={[styles.mark, { top: inset, left: inset }]} pointerEvents="none">
      <Svg width={size} height={size} viewBox="0 0 10 10">
        <Path d="M2.2 2.2 L7.8 7.8 M7.8 2.2 L2.2 7.8" stroke={color} strokeWidth={1.8} fill="none" strokeLinecap="round" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({ mark: { position: 'absolute' } });
