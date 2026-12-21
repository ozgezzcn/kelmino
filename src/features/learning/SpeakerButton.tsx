import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { SpeakerIcon } from '@/components/icons';
import { languageProfile, type GameLanguage } from '@/game/language';
import { useT } from '@/i18n';
import { useReduceMotion } from '@/theme/useReduceMotion';
import type { Theme } from '@/theme/useTheme';
import { haptics } from '@/utils/haptics';

import { speakWord, speechSupport, stopSpeaking } from './speech';

interface SpeakerButtonProps {
  word: string;
  /** The word's game language: it picks the voice (en-US, tr-TR). */
  language?: GameLanguage;
  theme: Theme;
  size?: number;
  /** Light button for use on the violet card. */
  onColor?: boolean;
}

/**
 * Plays the word with the device's voice for its language. A second tap stops it. Speech stops when
 * the screen loses focus, the app goes to the background, or the button unmounts.
 */
export function SpeakerButton({ word, language = 'en', theme, size = 48, onColor }: SpeakerButtonProps) {
  const p = theme.palette;
  const m = useT();
  const reduced = useReduceMotion();
  const [speaking, setSpeaking] = useState(false);
  const [failed, setFailed] = useState(speechSupport(language) === 'unavailable');
  const ring = useSharedValue(0);

  const speakingRef = useRef(false);
  useEffect(() => {
    speakingRef.current = speaking;
  }, [speaking]);

  useEffect(() => {
    if (speaking && !reduced) ring.set(withRepeat(withTiming(1, { duration: 900 }), -1, false));
    else {
      cancelAnimation(ring);
      ring.set(0);
    }
  }, [speaking, reduced, ring]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') {
        stopSpeaking();
        setSpeaking(false);
      }
    });
    return () => {
      sub.remove();
      // Only speech this button started: a list row scrolling away must not silence another word.
      if (speakingRef.current) stopSpeaking();
    };
  }, []);

  useFocusEffect(
    useCallback(
      () => () => {
        stopSpeaking();
        setSpeaking(false);
      },
      [],
    ),
  );

  const press = () => {
    haptics.button();
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    void speakWord(
      word,
      {
        onDone: () => setSpeaking(false),
        onError: () => {
          setSpeaking(false);
          setFailed(speechSupport(language) === 'unavailable');
        },
      },
      language,
    );
  };

  const ringStyle = useAnimatedStyle(() => ({ opacity: 0.5 * (1 - ring.value), transform: [{ scale: 1 + ring.value * 0.45 }] }));
  const bg = onColor ? 'rgba(255,255,255,0.18)' : p.primarySoft;
  const fg = onColor ? '#FFFFFF' : p.primaryInk;
  const shown = languageProfile(language).toLower(word);
  const label = failed ? m.learning.listenNoVoice(shown) : speaking ? m.learning.stop : m.learning.listen(shown);

  return (
    <Pressable
      onPress={press}
      disabled={failed}
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={failed || undefined}
      aria-pressed={speaking}
      accessibilityHint={failed ? undefined : m.learning.listenHint}
      hitSlop={6}
      style={({ pressed }) => [styles.button, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg, opacity: failed ? 0.45 : pressed ? 0.8 : 1 }]}
    >
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: size / 2, borderWidth: 2, borderColor: fg }, ringStyle]} />
      <SpeakerIcon color={fg} size={Math.round(size * 0.48)} active={speaking} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { alignItems: 'center', justifyContent: 'center' },
});
