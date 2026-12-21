import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BackIcon } from '@/components/icons';
import { useT } from '@/i18n';
import { RADIUS, TYPE } from '@/theme/tokens';
import type { Theme } from '@/theme/useTheme';
import { goBack } from '@/utils/navigation';

/**
 * Title bar. Pushed screens get a back button (native back: previous screen, or the Play
 * tab when opened directly); tab screens pass `back={false}`. `right` holds one action.
 */
export function ScreenHeader({ title, theme, back = true, right }: { title: string; theme: Theme; back?: boolean; right?: ReactNode }) {
  const p = theme.palette;
  const m = useT();
  return (
    <View style={styles.header}>
      {back ? (
        <Pressable
          onPress={goBack}
          accessibilityRole="button"
          accessibilityLabel={m.common.back}
          hitSlop={4}
          style={({ pressed }) => [styles.button, { backgroundColor: pressed ? p.surface2 : p.surface, borderColor: p.line }]}
        >
          <BackIcon color={p.text} />
        </Pressable>
      ) : (
        <View style={styles.side} />
      )}
      <Text style={[styles.title, { color: p.text }]} accessibilityRole="header" maxFontSizeMultiplier={1.35} numberOfLines={2}>
        {title}
      </Text>
      <View style={styles.side}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52 },
  button: { width: 44, height: 44, borderRadius: RADIUS.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  side: { minWidth: 44, alignItems: 'flex-end' },
  title: { ...TYPE.title2, flex: 1, textAlign: 'center' },
});
