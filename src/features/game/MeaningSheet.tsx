import type { RefObject } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { BottomSheet, type HostView } from '@/components/BottomSheet';
import { TactileButton } from '@/components/TactileButton';
import type { MeaningHint } from '@/features/learning/meaningHint';
import { useT } from '@/i18n';
import { RADIUS, SPACE, TYPE } from '@/theme/tokens';
import type { Theme } from '@/theme/useTheme';

interface MeaningSheetProps {
  visible: boolean;
  theme: Theme;
  /** Null: the hint was opened, but this version's data no longer has it (nothing more is spent). */
  hint: MeaningHint | null;
  returnFocusRef?: RefObject<HostView | null>;
  onClose(): void;
}

/**
 * The meaning hint, opened or shown again. A low sheet with a faint backdrop, so the board stays in
 * view above it; long text scrolls instead of being cut. It never shows the answer, plays it, links
 * to its word page or gives an example sentence. Closing it and opening it again spends nothing.
 */
export function MeaningSheet({ visible, theme, hint, returnFocusRef, onClose }: MeaningSheetProps) {
  const m = useT();
  const s = m.game.meaningSheet;
  const p = theme.palette;
  const { height } = useWindowDimensions();
  const label = hint ? (hint.kind === 'translation' ? s.equivalentIn[hint.language] : s.definitionIn[hint.language]) ?? '' : '';
  const pos = hint?.partOfSpeech ? (m.words.pos[hint.partOfSpeech] ?? null) : null;
  return (
    <BottomSheet visible={visible} title={s.title} theme={theme} onClose={onClose} returnFocusRef={returnFocusRef} backdrop="light">
      <ScrollView style={{ maxHeight: Math.max(140, height * 0.3) }} contentContainerStyle={styles.body}>
        {hint ? (
          <View accessible accessibilityLabel={s.a11y(label, pos, hint.text)} style={[styles.card, { backgroundColor: p.surface2 }]}>
            <Text style={[styles.label, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
              {pos ? `${label} · ${pos}` : label}
            </Text>
            <Text style={[styles.text, { color: p.text }]} maxFontSizeMultiplier={1.6}>
              {hint.text}
            </Text>
            {hint.masked > 0 && (
              <Text style={[styles.note, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
                {s.masked}
              </Text>
            )}
            <Text style={[styles.note, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
              {s.source(m.learning.sourceNames[hint.source] ?? hint.source)}
            </Text>
          </View>
        ) : (
          <Text style={[styles.text, { color: p.text }]} maxFontSizeMultiplier={1.6}>
            {s.gone}
          </Text>
        )}
      </ScrollView>
      <TactileButton label={s.close} theme={theme} onPress={onClose} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: SPACE[2] },
  card: { borderRadius: RADIUS.md, padding: SPACE[4], gap: SPACE[2] },
  label: { ...TYPE.label },
  text: { ...TYPE.body, fontSize: 18, lineHeight: 25 },
  note: { ...TYPE.caption },
});
