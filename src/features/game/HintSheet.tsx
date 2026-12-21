import { useRef, type ReactNode, type RefObject } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BottomSheet, type HostView } from '@/components/BottomSheet';
import { BookIcon, EyeIcon, FirstLetterIcon, KeyOffIcon } from '@/components/icons';
import type { HelpOption, HelpStatus } from '@/game/help';
import { useT } from '@/i18n';
import { FONT, RADIUS, SPACE, TYPE } from '@/theme/tokens';
import type { Theme } from '@/theme/useTheme';

import type { HelpRequest } from './gameService';

interface HintSheetProps {
  visible: boolean;
  theme: Theme;
  status: HelpStatus;
  /** The daily: its reveal shows the first letter before the first guess. */
  daily: boolean;
  /** The hint Mino suggests right now, highlighted (never used for the player). */
  suggested: HelpRequest | null;
  returnFocusRef?: RefObject<HostView | null>;
  onUse(kind: HelpRequest): void;
  /** What the meaning hint would show (kind and language only, never its text); null: unknown or none. */
  meaningPreview?: { kind: 'translation' | 'definition'; language: string } | null;
  /** Shows the meaning hint already opened again (free). */
  onShowMeaning(): void;
  onClose(): void;
}

interface Row {
  key: string;
  kind: HelpRequest;
  icon: ReactNode;
  name: string;
  info: string;
  /** Why it cannot be used, or why fewer uses than are left can be made. */
  note: string | null;
  state: string;
  usable: boolean;
  action: string;
  onPress(): void;
}

/**
 * The hints of the game on screen, in a fixed order: meaning hint, (free first letter on long Easy
 * words), reveal a letter, remove letters. Each shows what it does, the uses that can really be
 * made now, and why when it cannot be used (pressing it then does nothing and spends nothing). An
 * opened meaning hint can be shown again for free. What a hint gives is decided only when used.
 */
export function HintSheet({ visible, theme, status, daily, suggested, meaningPreview, returnFocusRef, onUse, onShowMeaning, onClose }: HintSheetProps) {
  const m = useT();
  const h = m.game.hints;
  const p = theme.palette;
  const iconColor = p.primary;
  const stateOf = (o: HelpOption) => (o.block ? (h.blocked[o.block] ?? '') : h.left(o.uses));
  const noteOf = (o: HelpOption) => (o.block ? null : o.limit ? (h.limit[o.limit] ?? null) : null);
  const rows: Row[] = [];
  if (status.allowance.meaning > 0) {
    const o = status.meaning;
    if (o.opened) {
      rows.push({
        key: 'meaning',
        kind: 'meaning',
        icon: <BookIcon color={iconColor} />,
        name: h.meaning,
        info: h.meaningAgainInfo,
        note: null,
        state: '',
        usable: true,
        action: h.meaningAgain,
        onPress: onShowMeaning,
      });
    } else {
      rows.push({
        key: 'meaning',
        kind: 'meaning',
        icon: <BookIcon color={iconColor} />,
        name: h.meaning,
        info: meaningPreview ? h.meaningInfoOf(meaningPreview.kind, meaningPreview.language) : h.meaningInfo,
        note: o.block === 'no-meaning' ? h.noMeaningTry : null,
        state: stateOf(o),
        usable: o.usable,
        action: h.use,
        onPress: () => onUse('meaning'),
      });
    }
  }
  if (status.firstLetter.offered) {
    rows.push({
      key: 'first',
      kind: 'first_free',
      icon: <FirstLetterIcon color={iconColor} />,
      name: h.first,
      info: h.firstInfo,
      note: null,
      state: status.firstLetter.usable ? h.free : (h.blocked['last-letter'] ?? ''),
      usable: status.firstLetter.usable,
      action: h.use,
      onPress: () => onUse('first_free'),
    });
  }
  if (status.allowance.reveal > 0) {
    const o = status.reveal;
    rows.push({
      key: 'reveal',
      kind: 'reveal',
      icon: <EyeIcon color={iconColor} />,
      name: h.reveal,
      info: daily ? h.dailyRevealInfo : h.revealInfo,
      note: noteOf(o),
      state: stateOf(o),
      usable: o.usable,
      action: h.use,
      onPress: () => onUse('reveal'),
    });
  }
  if (status.allowance.eliminate > 0) {
    const o = status.eliminate;
    rows.push({
      key: 'eliminate',
      kind: 'eliminate',
      icon: <KeyOffIcon color={iconColor} />,
      name: h.eliminate,
      info: h.eliminateInfo(Math.max(1, o.count)),
      note: noteOf(o),
      state: stateOf(o),
      usable: o.usable,
      action: h.use,
      onPress: () => onUse('eliminate'),
    });
  }
  const allUsed = status.available === 0 && status.used > 0 && status.reveal.block !== 'finished';
  return (
    <BottomSheet visible={visible} title={h.title} theme={theme} onClose={onClose} returnFocusRef={returnFocusRef}>
      <Text style={[styles.sub, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
        {allUsed ? h.allUsed : h.sub}
      </Text>
      <View style={styles.list}>
        {rows.map((r) => (
          <HintRow key={r.key} row={r} theme={theme} suggested={suggested === r.kind && r.usable} />
        ))}
      </View>
    </BottomSheet>
  );
}

function HintRow({ row, suggested, theme }: { row: Row; suggested: boolean; theme: Theme }) {
  const p = theme.palette;
  const m = useT();
  const h = m.game.hints;
  // One press at a time: a second tap while the first is being saved is ignored here as well
  // as in the service.
  const pressed = useRef(false);
  const label = h.useA11y(row.name, [row.info, row.state, row.note, suggested ? h.suggested : null].filter(Boolean).join(', '));
  return (
    <Pressable
      onPress={() => {
        if (pressed.current || !row.usable) return;
        pressed.current = true;
        setTimeout(() => (pressed.current = false), 400);
        row.onPress();
      }}
      disabled={!row.usable}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={row.usable ? row.action : undefined}
      accessibilityState={{ disabled: !row.usable }}
      style={({ pressed: down }) => [
        styles.row,
        {
          backgroundColor: down && row.usable ? p.line : p.surface2,
          borderColor: suggested ? p.primary : 'transparent',
          opacity: row.usable ? 1 : 0.66,
        },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: p.surface }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {row.icon}
      </View>
      <View style={styles.rowText}>
        <View style={styles.nameLine}>
          <Text style={[styles.name, { color: p.text }]} maxFontSizeMultiplier={1.4}>
            {row.name}
          </Text>
          {suggested && (
            <View style={[styles.badge, { backgroundColor: p.primary }]}>
              <Text style={[styles.badgeText, { color: p.onPrimary }]} maxFontSizeMultiplier={1.2}>
                {h.suggested}
              </Text>
            </View>
          )}
        </View>
        <Text style={[styles.info, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
          {row.info}
        </Text>
        {/* Why a hint can't be used reads under its description, so the name never gets squeezed. */}
        {!row.usable && row.state !== '' && (
          <Text style={[styles.info, styles.note, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
            {row.state}
          </Text>
        )}
        {row.note && (
          <Text style={[styles.info, styles.note, { color: p.text }]} maxFontSizeMultiplier={1.4}>
            {row.note}
          </Text>
        )}
      </View>
      {row.usable && (
        <View style={styles.side}>
          {row.state !== '' && (
            <Text style={[styles.state, { color: p.text }]} maxFontSizeMultiplier={1.3}>
              {row.state}
            </Text>
          )}
          <View style={[styles.use, { backgroundColor: p.primary }]}>
            <Text style={[styles.useText, { color: p.onPrimary }]} maxFontSizeMultiplier={1.2}>
              {row.action}
            </Text>
          </View>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sub: { ...TYPE.callout, marginTop: -SPACE[2] },
  list: { gap: SPACE[2] },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE[3],
    borderRadius: RADIUS.md,
    borderWidth: 2,
    padding: SPACE[3],
    minHeight: 64,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, gap: 2 },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE[2],
    flexWrap: 'wrap',
  },
  name: { ...TYPE.headline },
  info: { ...TYPE.caption },
  note: { fontFamily: FONT.bodySemiBold },
  badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 1 },
  badgeText: { fontFamily: FONT.bodySemiBold, fontSize: 11, lineHeight: 15 },
  side: { alignItems: 'flex-end', gap: 4, maxWidth: '38%' },
  state: {
    fontFamily: FONT.bodySemiBold,
    fontSize: 13,
    lineHeight: 17,
    textAlign: 'right',
  },
  use: {
    borderRadius: 999,
    paddingHorizontal: 12,
    minHeight: 28,
    justifyContent: 'center',
  },
  useText: { fontFamily: FONT.displayBold, fontSize: 13 },
});
