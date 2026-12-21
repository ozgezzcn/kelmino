import { useEffect, type RefObject } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { BottomSheet, type HostView } from '@/components/BottomSheet';
import { PlayIcon } from '@/components/icons';
import { TactileButton } from '@/components/TactileButton';
import { DIFFICULTIES, helpAllowance, type Difficulty } from '@/game/difficulty';
import { attemptsForLength, SUPPORTED_WORD_LENGTHS } from '@/game/rules';
import { useT } from '@/i18n';
import { MOTION, RADIUS, SPACE, TYPE } from '@/theme/tokens';
import type { Theme } from '@/theme/useTheme';
import { haptics } from '@/utils/haptics';


interface PracticeSheetProps {
  visible: boolean;
  theme: Theme;
  selected: number;
  /** Difficulty chosen for the current game language. */
  difficulty: Difficulty;
  reduced: boolean;
  busy: boolean;
  returnFocusRef: RefObject<HostView | null>;
  onSelect(length: number): void;
  onDifficulty(difficulty: Difficulty): void;
  onStart(length: number): void;
  onClose(): void;
}

export function PracticeSheet({ visible, theme, selected, difficulty, reduced, busy, returnFocusRef, onSelect, onDifficulty, onStart, onClose }: PracticeSheetProps) {
  const p = theme.palette;
  const m = useT();
  const s = m.practiceSheet;
  const allowance = helpAllowance(difficulty, selected);
  const info = s.levelInfo(difficulty, allowance.firstLetter, allowance.reveal, allowance.eliminate, allowance.meaning);
  return (
    <BottomSheet visible={visible} title={m.practiceSheet.title} theme={theme} onClose={onClose} returnFocusRef={returnFocusRef}>
      <Text style={[styles.hint, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
        {m.practiceSheet.sub}
      </Text>
      <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel={m.practiceSheet.lengthA11y}>
        {SUPPORTED_WORD_LENGTHS.map((n) => (
          <LengthOption
            key={n}
            length={n}
            on={n === selected}
            theme={theme}
            reduced={reduced}
            onPress={() => {
              haptics.key();
              onSelect(n);
            }}
          />
        ))}
      </View>
      <View style={styles.levelBlock}>
        <Text style={[styles.levelTitle, { color: p.text }]} maxFontSizeMultiplier={1.4}>
          {s.difficultyTitle}
        </Text>
        <View style={[styles.segments, { backgroundColor: p.surface2 }]} accessibilityRole="radiogroup" accessibilityLabel={s.difficultyTitle}>
          {DIFFICULTIES.map((level) => {
            const on = level === difficulty;
            const a = helpAllowance(level, selected);
            return (
              <Pressable
                key={level}
                onPress={() => {
                  haptics.key();
                  onDifficulty(level);
                }}
                accessibilityRole="radio"
                aria-checked={on}
                accessibilityLabel={s.levelA11y(s.levels[level] ?? level, s.levelInfo(level, a.firstLetter, a.reveal, a.eliminate, a.meaning))}
                style={[styles.segment, on && { backgroundColor: p.primary, boxShadow: `0px 2px 0px ${p.primaryEdge}` }]}
              >
                <Text style={[styles.segmentText, { color: on ? p.onPrimary : p.text }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                  {s.levels[level] ?? level}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[styles.levelInfo, { color: p.text2 }]} maxFontSizeMultiplier={1.4} accessibilityLiveRegion="polite">
          {info}
        </Text>
      </View>
      <TactileButton
        label={m.practiceSheet.start(selected)}
        theme={theme}
        onPress={() => onStart(selected)}
        disabled={busy}
        icon={<PlayIcon color={p.onPrimary} />}
        size="large"
      />
    </BottomSheet>
  );
}

function LengthOption({ length, on, theme, reduced, onPress }: { length: number; on: boolean; theme: Theme; reduced: boolean; onPress(): void }) {
  const p = theme.palette;
  const m = useT();
  const tries = attemptsForLength(length);
  const scale = useSharedValue(1);
  useEffect(() => {
    if (on && !reduced) scale.value = withSequence(withTiming(1.06, { duration: 110 }), withSpring(1, MOTION.spring.pop));
  }, [on, reduced, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const face = on ? p.primary : p.surface;
  const edge = on ? p.primaryEdge : p.lineStrong;
  const ink = on ? p.onPrimary : p.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={m.practiceSheet.optionA11y(length, tries)}
      aria-checked={on}
      style={styles.optionHit}
    >
      <Animated.View style={[styles.option, { backgroundColor: edge }, style]}>
        <View style={[styles.optionFace, { backgroundColor: face, borderColor: on ? p.primary : p.line }]}>
          <Text style={[styles.number, { color: ink }]} maxFontSizeMultiplier={1.25}>
            {length}
          </Text>
          <View style={styles.cells}>
            {Array.from({ length }, (_, i) => (
              <View key={i} style={[styles.cell, { backgroundColor: on ? 'rgba(255,255,255,0.75)' : p.lineStrong }]} />
            ))}
          </View>
          <Text style={[styles.tries, { color: on ? p.onPrimary : p.text2 }]} maxFontSizeMultiplier={1.25}>
            {tries} {m.practiceSheet.triesUnit(tries)}
          </Text>
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hint: { ...TYPE.callout, marginTop: -SPACE[2] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE[2] },
  optionHit: { flexBasis: '22%', flexGrow: 1 },
  option: { borderRadius: RADIUS.md, paddingBottom: 4 },
  optionFace: { borderRadius: RADIUS.md, borderWidth: 1, alignItems: 'center', paddingVertical: SPACE[2], gap: 3, minHeight: 76, justifyContent: 'center' },
  number: { fontFamily: TYPE.button.fontFamily, fontSize: 26, lineHeight: 30 },
  cells: { flexDirection: 'row', gap: 1.5, height: 5 },
  cell: { width: 4, height: 5, borderRadius: 1 },
  tries: { ...TYPE.caption },
  levelBlock: { gap: SPACE[2] },
  levelTitle: { ...TYPE.headline },
  segments: { flexDirection: 'row', borderRadius: RADIUS.md, padding: 3, gap: 3 },
  segment: { flex: 1, minHeight: 40, borderRadius: RADIUS.sm, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  segmentText: { ...TYPE.button, fontSize: 15 },
  levelInfo: { ...TYPE.callout, minHeight: 40 },
});
