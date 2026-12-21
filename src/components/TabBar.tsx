import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useState, type ComponentType } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { useT, type Messages } from '@/i18n';
import { MOTION, RADIUS, TYPE } from '@/theme/tokens';
import { useReduceMotion } from '@/theme/useReduceMotion';
import { useTheme } from '@/theme/useTheme';
import { haptics } from '@/utils/haptics';

import { PlayTabIcon, SettingsTabIcon, StatsTabIcon, WordsTabIcon } from './icons';

type TabIcon = ComponentType<{ color: string; filled?: boolean; inner?: string; size?: number }>;

const TABS: Record<string, { label: (m: Messages) => string; Icon: TabIcon }> = {
  index: { label: (m) => m.tabs.play, Icon: PlayTabIcon },
  words: { label: (m) => m.tabs.words, Icon: WordsTabIcon },
  stats: { label: (m) => m.tabs.stats, Icon: StatsTabIcon },
  settings: { label: (m) => m.tabs.settings, Icon: SettingsTabIcon },
};

const BAR_HEIGHT = 62;
const PILL_INSET = 8;

/**
 * Kelmino's bottom navigation: a calm surface with one sliding pill marking the active
 * tab (filled icon + label in the brand ink), so the selection never relies on colour alone.
 */
export function TabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const theme = useTheme();
  const m = useT();
  const p = theme.palette;
  const reduced = useReduceMotion();
  const [width, setWidth] = useState(0);
  const count = state.routes.length;
  const itemWidth = width / Math.max(1, count);
  const x = useSharedValue(0);

  useEffect(() => {
    const to = state.index * itemWidth;
    x.value = reduced || itemWidth === 0 ? to : withSpring(to, MOTION.spring.press);
  }, [state.index, itemWidth, reduced, x]);

  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View
      style={[styles.bar, { backgroundColor: p.surface, borderTopColor: p.line, paddingBottom: Math.max(insets.bottom, 8) }]}
      accessibilityRole="tablist"
    >
      <View style={styles.row} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[styles.pill, { width: itemWidth - PILL_INSET * 2, left: PILL_INSET, backgroundColor: p.primarySoft }, pill]}
          />
        )}
        {state.routes.map((route, index) => {
          const tab = TABS[route.name];
          if (!tab) return null;
          const focused = index === state.index;
          const color = focused ? p.primaryInk : p.text2;
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) {
              haptics.key();
              navigateToTab(route.key);
            }
          };
          return (
            <TabButton
              key={route.key}
              position={m.tabs.position(tab.label(m), index + 1, count)}
              focused={focused}
              onPress={onPress}
              reduced={reduced}
            >
              <tab.Icon color={color} filled={focused} inner={p.primarySoft} size={24} />
              <Text style={[styles.label, { color }]} maxFontSizeMultiplier={1.3} numberOfLines={1}>
                {tab.label(m)}
              </Text>
            </TabButton>
          );
        })}
      </View>
    </View>
  );
}

function TabButton({
  position,
  focused,
  onPress,
  reduced,
  children,
}: {
  position: string;
  focused: boolean;
  onPress(): void;
  reduced: boolean;
  children: React.ReactNode;
}) {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const press = (to: number) => {
    if (!reduced) scale.set(withSpring(to, MOTION.spring.press));
  };
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => press(0.92)}
      onPressOut={() => press(1)}
      accessibilityRole="tab"
      accessibilityLabel={position}
      aria-selected={focused}
      style={styles.item}
    >
      <Animated.View style={[styles.itemInner, style]}>{children}</Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  row: { flexDirection: 'row', height: BAR_HEIGHT - 6 },
  pill: { position: 'absolute', top: 2, bottom: 2, borderRadius: RADIUS.md },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  itemInner: { alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { ...TYPE.label, fontSize: 12 },
});
