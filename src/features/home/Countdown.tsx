import { memo, useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ClockIcon } from '@/components/icons';
import { gameService } from '@/features/game/service';
import { formatCountdown } from '@/game/dates';
import { FONT, TYPE } from '@/theme/tokens';
import { useAppActive } from '@/utils/useAppActive';

import { useUtcCountdown } from './useCountdown';

/**
 * HH:MM:SS to the next UTC midnight. The only part of the start screen that renders every
 * second; it stops while the screen is unfocused or the app is in the background, and the
 * day change refreshes the saved games.
 */
export const Countdown = memo(function Countdown({ label, color }: { label: string; color: string }) {
  const active = useAppActive();
  const onMidnight = useCallback(() => void gameService.refresh(), []);
  const value = formatCountdown(useUtcCountdown(onMidnight, active));
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label} ${value.replace(/:/g, ' ')}`}>
      <ClockIcon color={color} size={15} />
      <Text style={[styles.text, { color }]} maxFontSizeMultiplier={1.3} numberOfLines={1}>
        {label} <Text style={styles.value}>{value}</Text>
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 0 },
  text: { ...TYPE.label },
  value: { fontFamily: FONT.displayBold, fontVariant: ['tabular-nums'] },
});
