import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { useT } from '@/i18n';
import type { LearningStatus } from '@/persistence/wordsRepository';
import { RADIUS, TYPE } from '@/theme/tokens';
import type { Theme } from '@/theme/useTheme';

/** Status = shape + label (never colour alone): bookmark, half circle, check. */
function Glyph({ status, color }: { status: LearningStatus; color: string }) {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24">
      {status === 'saved' && <Path d="M7 3.5 H17 V20.5 L12 16.3 L7 20.5 Z" fill={color} />}
      {status === 'learning' && (
        <>
          <Circle cx={12} cy={12} r={8.5} stroke={color} strokeWidth={2.6} fill="none" />
          <Path d="M12 3.5 A8.5 8.5 0 0 1 12 20.5 Z" fill={color} />
        </>
      )}
      {status === 'mastered' && <Path d="M4.5 12.5 L10 18 L19.5 6.5" stroke={color} strokeWidth={3.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />}
    </Svg>
  );
}

export function statusColors(status: LearningStatus, theme: Theme): { bg: string; fg: string } {
  const p = theme.palette;
  if (status === 'mastered') return { bg: theme.scheme === 'dark' ? '#123A33' : '#DDF7EC', fg: theme.scheme === 'dark' ? '#7CF0C6' : '#0B6B4C' };
  if (status === 'learning') return { bg: theme.scheme === 'dark' ? '#3A3112' : '#FFF1C7', fg: theme.scheme === 'dark' ? '#FFD25E' : '#6B4A00' };
  return { bg: p.primarySoft, fg: p.primaryInk };
}

export function StatusMark({ status, theme }: { status: LearningStatus; theme: Theme }) {
  const c = statusColors(status, theme);
  const m = useT();
  return (
    <View style={[styles.mark, { backgroundColor: c.bg }]}>
      <Glyph status={status} color={c.fg} />
      <Text style={[styles.text, { color: c.fg }]} maxFontSizeMultiplier={1.3}>
        {m.words.status[status]}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: RADIUS.pill, paddingHorizontal: 9, paddingVertical: 3 },
  text: { ...TYPE.caption, fontWeight: '600' },
});
