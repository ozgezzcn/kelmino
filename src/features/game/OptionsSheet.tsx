import { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';

import { CloseIcon } from '@/components/icons';
import { HowToPlay } from '@/features/help/HowToPlay';
import { useT } from '@/i18n';
import { useSettings } from '@/store/settingsStore';
import { FONT, RADIUS, SHADOW, SPACE, TYPE } from '@/theme/tokens';
import type { Theme } from '@/theme/useTheme';

interface OptionsSheetProps {
  visible: boolean;
  onClose: () => void;
  theme: Theme;
}

function Row({ label, detail, value, onChange, disabled, theme }: { label: string; detail: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean; theme: Theme }) {
  const p = theme.palette;
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, { color: p.text }]}>{label}</Text>
        <Text style={[styles.rowDetail, { color: p.text2 }]}>{detail}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: p.primary, false: p.lineStrong }}
        thumbColor="#FFFFFF"
        accessibilityLabel={label}
        accessibilityHint={detail}
      />
    </View>
  );
}

/**
 * Game options. Only features that exist are listed: there is no sound yet, so there is
 * no sound switch, and the haptics switch is hidden where haptics cannot work (web).
 */
export function OptionsSheet({ visible, onClose, theme }: OptionsSheetProps) {
  const insets = useSafeAreaInsets();
  const p = theme.palette;
  const s = useSettings();
  const m = useT();
  const o = m.settings;
  const systemReduced = useReducedMotion();
  const [howTo, setHowTo] = useState(false);

  return (
    <Modal visible={visible} transparent animationType={Platform.OS === 'web' ? 'none' : 'slide'} onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel={m.game.optionsSheet.close} />
        <View style={[styles.sheet, { backgroundColor: p.surface, paddingBottom: Math.max(insets.bottom, SPACE[4]), boxShadow: SHADOW[theme.scheme].raised }]} accessibilityViewIsModal>
          <View style={styles.header}>
            <Text style={[styles.title, { color: p.text }]} accessibilityRole="header">{m.game.optionsSheet.title}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={m.game.optionsSheet.close} style={[styles.close, { backgroundColor: p.surface2 }]}>
              <CloseIcon color={p.text} size={20} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.content} bounces={false}>
            <Pressable
              onPress={() => setHowTo((v) => !v)}
              accessibilityRole="button"
              aria-expanded={howTo}
              style={[styles.howTo, { backgroundColor: p.surface2 }]}
            >
              <Text style={[styles.rowLabel, { color: p.text }]}>{o.howToPlay}</Text>
              <Text style={[styles.chevron, { color: p.text2 }]}>{howTo ? '–' : '+'}</Text>
            </Pressable>
            {howTo && (
              <View style={styles.howToBody}>
                <HowToPlay theme={theme} compact />
              </View>
            )}
            {Platform.OS !== 'web' && (
              <Row label={o.haptics} detail={o.hapticsHint} value={s.hapticsEnabled} onChange={s.setHapticsEnabled} theme={theme} />
            )}
            <Row label={o.colourBlind} detail={o.colourBlindHint} value={s.accessibleColors} onChange={s.setAccessibleColors} theme={theme} />
            <Row
              label={o.reduceMotion}
              detail={systemReduced ? o.reduceMotionSystem : o.reduceMotionHint}
              value={systemReduced || s.reduceMotion}
              onChange={s.setReduceMotion}
              disabled={systemReduced}
              theme={theme}
            />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(8, 6, 30, 0.45)' },
  sheet: { borderTopLeftRadius: RADIUS.xl, borderTopRightRadius: RADIUS.xl, paddingTop: SPACE[4], maxHeight: '85%' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACE[5], marginBottom: SPACE[2] },
  title: { ...TYPE.title2, flex: 1 },
  close: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: SPACE[5], gap: SPACE[2], paddingBottom: SPACE[2] },
  howTo: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderRadius: RADIUS.sm, paddingHorizontal: SPACE[4] },
  chevron: { fontFamily: FONT.displayBold, fontSize: 20, marginLeft: 'auto' },
  howToBody: { gap: SPACE[2], paddingHorizontal: SPACE[1], paddingBottom: SPACE[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE[3], minHeight: 56 },
  rowText: { flex: 1 },
  rowLabel: { ...TYPE.callout, fontFamily: FONT.bodySemiBold },
  rowDetail: { ...TYPE.caption },
});
