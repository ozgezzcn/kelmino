import { forwardRef, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import type { HostView } from '@/components/BottomSheet';
import { ChevronRightIcon, FlameIcon, FlameOutlineIcon, PlayIcon } from '@/components/icons';
import { Wordmark } from '@/components/Wordmark';
import { GAME_LANGUAGES, type GameLanguage } from '@/game/language';
import type { LetterFeedback } from '@/game/types';
import { useT } from '@/i18n';
import { MOTION, RADIUS, SPACE, TYPE } from '@/theme/tokens';
import type { Theme } from '@/theme/useTheme';

import type { ResumeCard as ResumeData } from './homeState';

// ── header ─────────────────────────────────────────────────────────────────────

export function HomeHeader({
  theme,
  streak,
  reduced,
  onStreakPress,
  language,
  onLanguage,
  busy,
}: {
  theme: Theme;
  streak: number | null;
  reduced: boolean;
  onStreakPress(): void;
  language: GameLanguage;
  onLanguage(language: GameLanguage): void;
  busy: boolean;
}) {
  return (
    <View style={styles.header}>
      <Wordmark theme={theme} height={30} />
      <View style={styles.headerEnd}>
        <GameLanguageSwitch theme={theme} value={language} onChange={onLanguage} disabled={busy} />
        {streak !== null && <StreakBadge theme={theme} value={streak} reduced={reduced} onPress={onStreakPress} />}
      </View>
    </View>
  );
}

/**
 * Compact EN · TR switch for the game language. Letters, not flags: a language is not a
 * country. Each option is a radio named in the interface language ("Turkish", "İngilizce").
 */
function GameLanguageSwitch({ theme, value, onChange, disabled }: { theme: Theme; value: GameLanguage; onChange(l: GameLanguage): void; disabled?: boolean }) {
  const m = useT();
  const p = theme.palette;
  return (
    <View
      style={[styles.switch, { backgroundColor: p.surface2, borderColor: p.line }]}
      accessibilityRole="radiogroup"
      accessibilityLabel={m.home.gameLanguageA11y(m.gameLanguages[value])}
      testID="game-language-switch"
    >
      {GAME_LANGUAGES.map((code) => {
        const on = code === value;
        return (
          <Pressable
            key={code}
            onPress={() => !on && onChange(code)}
            disabled={disabled}
            accessibilityRole="radio"
            aria-checked={on}
            accessibilityState={{ checked: on, disabled }}
            accessibilityLabel={m.gameLanguages[code]}
            accessibilityHint={on ? undefined : m.home.gameLanguageHint}
            hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
            style={[styles.switchItem, on && { backgroundColor: p.primary }]}
            testID={`game-language-${code}`}
          >
            <Text style={[styles.switchText, { color: on ? p.onPrimary : p.text2 }]} maxFontSizeMultiplier={1.3}>
              {code.toUpperCase()}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Current daily streak. Zero is shown calmly (outline flame, neutral surface) rather than as
 * a loss. When the value grows while Home is mounted (a new daily win) it pops once.
 */
function StreakBadge({ theme, value, reduced, onPress }: { theme: Theme; value: number; reduced: boolean; onPress(): void }) {
  const m = useT();
  const p = theme.palette;
  const lit = value > 0;
  const scale = useSharedValue(1);
  const previous = useRef(value);
  useEffect(() => {
    if (value > previous.current && !reduced) {
      scale.value = withSequence(withTiming(1.18, { duration: 170 }), withSpring(1, MOTION.spring.bouncy));
    }
    previous.current = value;
  }, [value, reduced, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={m.home.streak(value)}
      accessibilityHint={m.home.streakHint}
      hitSlop={6}
    >
      {({ pressed }) => (
        <Animated.View
          style={[
            styles.badge,
            { backgroundColor: lit ? p.streakSoft : p.surface2, borderColor: lit ? 'transparent' : p.line, opacity: pressed ? 0.8 : 1 },
            style,
          ]}
        >
          {lit ? <FlameIcon color={p.streakInk} inner={p.accent} size={20} /> : <FlameOutlineIcon color={p.text3} size={20} />}
          <Text style={[styles.badgeText, { color: lit ? p.text : p.text2 }]} maxFontSizeMultiplier={1.3}>
            {value}
          </Text>
        </Animated.View>
      )}
    </Pressable>
  );
}

// ── practice ───────────────────────────────────────────────────────────────────

/** Opens the length sheet. Forwarded ref: focus returns here when the sheet closes. */
export const PracticeCard = forwardRef<HostView, { theme: Theme; disabled: boolean; onPress(): void }>(function PracticeCard({ theme, disabled, onPress }, ref) {
  const m = useT();
  const p = theme.palette;
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={m.home.practiceA11y}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: p.surface, borderColor: p.line, borderBottomColor: p.lineStrong, transform: [{ translateY: pressed ? 2 : 0 }], borderBottomWidth: pressed ? 2 : 4 },
      ]}
    >
      <LengthArt theme={theme} />
      <View style={styles.grow}>
        <Text style={[styles.cardTitle, { color: p.text }]} maxFontSizeMultiplier={1.4}>{m.home.practiceTitle}</Text>
        <Text style={[styles.cardMeta, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>{m.home.practiceSub}</Text>
      </View>
      <View style={[styles.chip, { backgroundColor: p.primarySoft }]}>
        <Text style={[styles.chipText, { color: p.primaryInk }]} maxFontSizeMultiplier={1.3}>3–10</Text>
      </View>
      <ChevronRightIcon color={p.text3} />
    </Pressable>
  );
});

/** Three tiles of growing width: "short to long words", no letters. */
function LengthArt({ theme }: { theme: Theme }) {
  const p = theme.palette;
  return (
    <View style={[styles.art, { backgroundColor: p.primarySoft }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden>
      {[10, 16, 22].map((h, i) => (
        <View key={h} style={[styles.artBar, { height: h, backgroundColor: i === 2 ? p.primary : p.primaryInk, opacity: i === 2 ? 1 : 0.35 + i * 0.25 }]} />
      ))}
    </View>
  );
}

// ── resume ─────────────────────────────────────────────────────────────────────

export function ResumeCard({
  theme,
  title,
  meta,
  data,
  disabled,
  compact,
  onPress,
}: {
  theme: Theme;
  title: string;
  meta: string;
  data: ResumeData;
  disabled: boolean;
  /** Expired dailies: a smaller row, today's daily stays the priority. */
  compact?: boolean;
  onPress(): void;
}) {
  const p = theme.palette;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${meta}`}
      style={({ pressed }) => [
        styles.card,
        compact && styles.compact,
        { backgroundColor: pressed ? p.surface2 : p.surface, borderColor: p.line, borderBottomColor: p.lineStrong, borderBottomWidth: compact ? 1 : 4 },
      ]}
    >
      <View style={[styles.play, compact && styles.playSmall, { backgroundColor: compact ? p.surface2 : p.primary }]}>
        <PlayIcon color={compact ? p.text2 : p.onPrimary} size={compact ? 14 : 18} />
      </View>
      <View style={styles.grow}>
        {/* Wraps at 320 pt next to the mini board ("Continue practice" was cut). */}
        <Text style={[compact ? styles.compactTitle : styles.cardTitle, { color: p.text }]} maxFontSizeMultiplier={1.4} numberOfLines={2}>
          {title}
        </Text>
        <Text style={[styles.cardMeta, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
          {meta}
        </Text>
      </View>
      {!compact && <MiniBoard theme={theme} data={data} />}
    </Pressable>
  );
}

/**
 * Rows played so far as coloured cells only (the player's own feedback, no letters), the
 * rest as outlines. It cannot reveal the answer.
 */
function MiniBoard({ theme, data }: { theme: Theme; data: ResumeData }) {
  const p = theme.palette;
  const cell = data.wordLength > 7 ? 5 : 6;
  const colour = (f: LetterFeedback) => theme.tile[f].fill;
  return (
    <View style={styles.mini} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden>
      {Array.from({ length: data.maxAttempts }, (_, r) => (
        <View key={r} style={styles.miniRow}>
          {Array.from({ length: data.wordLength }, (_, c) => {
            const f = data.rows[r]?.[c];
            return (
              <View
                key={c}
                style={{
                  width: cell,
                  height: cell,
                  borderRadius: 1.5,
                  backgroundColor: f ? colour(f) : 'transparent',
                  borderWidth: f ? 0 : 1,
                  borderColor: p.lineStrong,
                }}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, gap: SPACE[2] },
  headerEnd: { flexDirection: 'row', alignItems: 'center', gap: SPACE[2] },
  switch: { flexDirection: 'row', borderRadius: RADIUS.pill, borderWidth: 1, padding: 2 },
  switchItem: { minWidth: 40, minHeight: 36, paddingHorizontal: 8, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center' },
  switchText: { ...TYPE.label, fontSize: 13, letterSpacing: 0.5 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: SPACE[3], minHeight: 40, borderRadius: RADIUS.pill, borderWidth: 1 },
  badgeText: { ...TYPE.headline, fontVariant: ['tabular-nums'] },
  card: { flexDirection: 'row', alignItems: 'center', gap: SPACE[3], borderRadius: RADIUS.lg, borderWidth: 1, padding: SPACE[4], minHeight: 76 },
  compact: { minHeight: 56, paddingVertical: SPACE[3] },
  grow: { flex: 1, gap: 2 },
  cardTitle: { ...TYPE.headline, fontFamily: TYPE.button.fontFamily, fontSize: 17 },
  compactTitle: { ...TYPE.label, fontSize: 14 },
  cardMeta: { ...TYPE.caption, fontSize: 13 },
  chip: { borderRadius: RADIUS.pill, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { ...TYPE.label },
  art: { width: 48, height: 48, borderRadius: RADIUS.sm, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 4, paddingBottom: 12 },
  artBar: { width: 8, borderRadius: 3 },
  play: { width: 44, height: 44, borderRadius: RADIUS.sm, alignItems: 'center', justifyContent: 'center' },
  playSmall: { width: 32, height: 32 },
  mini: { gap: 2 },
  miniRow: { flexDirection: 'row', gap: 2 },
});
