import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { useT } from '@/i18n';
import { FONT } from '@/theme/tokens';
import type { Theme } from '@/theme/useTheme';

/**
 * "Kelmin◯": the final O is the brand's letter tile (soft 3D edge, slight tilt, gold corner),
 * the same tile the domino intro ends on. The text never scales with Dynamic Type: it is a
 * logo with a fixed size, and the whole mark is read as one word ("Kelmino").
 */
export function Wordmark({ theme, height = 40 }: { theme: Theme; height?: number }) {
  const p = theme.palette;
  const name = useT().brand.name;
  const fontSize = Math.round(height * 0.84);
  const tile = Math.round(height * 0.74);
  const text = [styles.text, { color: p.text, fontSize, lineHeight: height }];
  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel={name}>
      <Text style={text} allowFontScaling={false} importantForAccessibility="no" aria-hidden>
        Kelmin
      </Text>
      <WordmarkTile theme={theme} size={tile} />
    </View>
  );
}

/** The O tile on its own (wordmark, intro animation, icon previews). */
export function WordmarkTile({ theme, size }: { theme: Theme; size: number }) {
  const p = theme.palette;
  return (
    <Svg width={size} height={size + 3} viewBox="-2 -2 35 38" style={styles.tile} aria-hidden>
      <Rect y={3} width={31} height={31} rx={10} fill={p.primaryEdge} transform="rotate(-6 15 15)" />
      <Rect width={31} height={31} rx={10} fill={p.primary} transform="rotate(-6 15 15)" />
      <Circle cx={15.5} cy={15.5} r={7.2} fill="none" stroke="#FFFFFF" strokeWidth={4.2} transform="rotate(-6 15 15)" />
      <Path d="M22 0 h4 a5 5 0 0 1 5 5 v4z" fill={p.accent} transform="rotate(-6 15 15)" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  text: { fontFamily: FONT.displayBold, letterSpacing: -1 },
  tile: { marginLeft: 2 },
});
