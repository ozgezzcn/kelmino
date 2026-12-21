import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { BookmarkIcon } from '@/components/icons';
import { languageProfile, type GameLanguage } from '@/game/language';
import { useT } from '@/i18n';
import { MOTION, RADIUS, TYPE } from '@/theme/tokens';
import { useReduceMotion } from '@/theme/useReduceMotion';
import type { Theme } from '@/theme/useTheme';

import { useWords, wordsService } from '../words/service';

interface SaveWordButtonProps {
  word: string;
  /** The word's game language: Turkish and English words are separate entries. */
  language?: GameLanguage;
  sourceSessionId?: string | null;
  theme: Theme;
  /** Onboarding demo: looks and moves the same, but writes nothing. */
  demo?: { saved: boolean; onSave(): void };
  /** Fills the row (result card) instead of hugging its content. */
  grow?: boolean;
}

/**
 * Save word ⇄ Saved. The Saved state comes only from the database (or the demo flag),
 * never from the tap itself, so a failed write never looks saved.
 */
export function SaveWordButton({ word, language = 'en', sourceSessionId = null, theme, demo, grow }: SaveWordButtonProps) {
  const p = theme.palette;
  const m = useT();
  const reduced = useReduceMotion();
  // The stored key: lower case by the word's own language (IŞIK → ışık, never "işik").
  const profile = languageProfile(language);
  const normalized = profile.normalizeWord(word);
  const key = normalized.ok ? profile.toLower(normalized.value) : '';
  const storedSaved = useWords((s) => s.words.some((w) => w.word === key && w.language === language));
  const unavailable = useWords((s) => s.status === 'unavailable');
  const saved = demo ? demo.saved : storedSaved;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const pop = useSharedValue(1);
  const fly = useSharedValue(0);
  const wasSaved = useRef(saved);

  useEffect(() => {
    if (saved && !wasSaved.current && !reduced) {
      pop.set(withSequence(withTiming(1.25, { duration: MOTION.duration.fast }), withSpring(1, MOTION.spring.pop)));
      fly.set(0);
      fly.set(withTiming(1, { duration: 700 }));
    }
    wasSaved.current = saved;
  }, [saved, reduced, pop, fly]);

  const press = async () => {
    if (saved || busy) return;
    setError(false);
    if (demo) {
      demo.onSave();
      return;
    }
    setBusy(true);
    const result = await wordsService.save(key, sourceSessionId, language);
    setBusy(false);
    if (result === 'failed') setError(true);
  };

  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  // A small bookmark rises toward the Words tab and fades: "it went to your collection".
  const flyStyle = useAnimatedStyle(() => ({
    opacity: fly.value > 0 && fly.value < 1 ? 1 - fly.value : 0,
    transform: [{ translateY: -46 * fly.value }, { translateX: 18 * fly.value }, { scale: 1 - 0.3 * fly.value }],
  }));

  const label = saved ? m.learning.saved : busy ? m.learning.saving : m.learning.save;
  return (
    <View style={grow ? styles.grow : undefined}>
      <Pressable
        onPress={() => void press()}
        disabled={busy || (!demo && unavailable && !saved)}
        accessibilityRole="button"
        accessibilityLabel={saved ? m.learning.savedA11y(key) : m.learning.saveA11y(key)}
        aria-pressed={saved}
        aria-disabled={busy || (!demo && unavailable && !saved) || undefined}
        style={({ pressed }) => [
          styles.button,
          saved
            ? { backgroundColor: p.primarySoft, borderColor: p.primarySoft }
            : { backgroundColor: p.primary, borderColor: p.primaryEdge, borderBottomWidth: 4 },
          pressed && !saved && { transform: [{ translateY: 2 }], borderBottomWidth: 2 },
        ]}
      >
        <Animated.View style={iconStyle}>
          <BookmarkIcon color={saved ? p.primaryInk : p.onPrimary} filled={saved} size={20} />
        </Animated.View>
        <Text style={[styles.text, { color: saved ? p.primaryInk : p.onPrimary }]} maxFontSizeMultiplier={1.4}>
          {label}
        </Text>
        <Animated.View pointerEvents="none" style={[styles.fly, flyStyle]}>
          <BookmarkIcon color={p.primary} filled size={18} />
        </Animated.View>
      </Pressable>
      {(error || (!demo && unavailable && !saved)) && (
        <Text style={[styles.error, { color: p.text2 }]} accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.4}>
          {unavailable ? m.learning.saveNoStorage : m.learning.saveFailed}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Natural width first: when Save and its neighbour do not fit on one line, the neighbour wraps
  // below (the card's action row wraps) instead of the label breaking or shrinking.
  grow: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto' },
  button: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 18,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  text: { ...TYPE.button, fontSize: 16 },
  fly: { position: 'absolute', right: 14, top: 8 },
  error: { ...TYPE.caption, marginTop: 6, textAlign: 'center' },
});
