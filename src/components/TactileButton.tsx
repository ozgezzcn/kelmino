import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { DEPTH, MOTION, RADIUS, TYPE } from '@/theme/tokens';
import { useReduceMotion } from '@/theme/useReduceMotion';
import type { Theme } from '@/theme/useTheme';
import { haptics } from '@/utils/haptics';

export type ButtonVariant = 'primary' | 'accent' | 'secondary';

interface TactileButtonProps {
  label: string;
  onPress: () => void;
  theme: Theme;
  variant?: ButtonVariant;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
  disabled?: boolean;
  /** `large`: the hero call to action (taller face, deeper edge). */
  size?: 'regular' | 'large';
}

const HEIGHT = 54;
const LARGE_HEIGHT = 60;

/**
 * E's physical button: on press the face sinks onto its darker edge (the visible depth
 * shrinks), scales down slightly, and springs back on release.
 */
export function TactileButton({ label, onPress, theme, variant = 'primary', icon, style, accessibilityHint, disabled, size = 'regular' }: TactileButtonProps) {
  const p = theme.palette;
  const colors = {
    primary: { face: p.primary, edge: p.primaryEdge, text: p.onPrimary },
    accent: { face: p.accent, edge: p.accentEdge, text: p.onAccent },
    secondary: { face: p.surface, edge: p.lineStrong, text: p.text },
  }[variant];
  const reduced = useReduceMotion();
  const pressed = useSharedValue(0);
  const depth = size === 'large' ? DEPTH.button + 1 : DEPTH.button;
  const height = size === 'large' ? LARGE_HEIGHT : HEIGHT;
  const faceStyle = useAnimatedStyle(() => ({ transform: [{ translateY: pressed.value * depth }] }));
  const rootStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 - pressed.value * 0.015 }] }));
  const press = (to: number) => {
    pressed.value = reduced ? to : withSpring(to, MOTION.spring.press);
  };

  return (
    <Pressable
      onPress={() => {
        haptics.button();
        onPress();
      }}
      onPressIn={() => press(1)}
      onPressOut={() => press(0)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      aria-disabled={!!disabled}
      style={[{ minHeight: height + depth }, disabled && styles.disabled, style]}
    >
      <Animated.View style={[styles.fill, { minHeight: height + depth }, rootStyle]}>
      <View style={[styles.edge, { top: depth, backgroundColor: colors.edge }]} />
      <Animated.View style={[styles.face, { minHeight: height, backgroundColor: colors.face }, faceStyle]}>
        {icon}
        {/* Two lines on narrow screens (320 pt: "Günün kelimesini oyna") instead of cutting the label; the face grows. */}
        <Text style={[styles.label, { color: colors.text }]} numberOfLines={2} maxFontSizeMultiplier={1.4}>
          {label}
        </Text>
      </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flexGrow: 1 },
  disabled: { opacity: 0.5 },
  edge: { position: 'absolute', left: 0, right: 0, bottom: 0, borderRadius: RADIUS.md },
  face: {
    borderRadius: RADIUS.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 6,
  },
  label: { ...TYPE.button, flexShrink: 1, textAlign: 'center' },
});
