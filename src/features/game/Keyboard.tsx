import { memo, useMemo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FeedbackMark, RemovedMark } from '@/components/FeedbackMark';
import { BackspaceIcon, ReturnIcon } from '@/components/icons';
import { removedLetters } from '@/game/help';
import { deriveKeyboardState, getKeyState } from '@/game/keyboard';
import { languageProfile } from '@/game/language';
import type { KeyState } from '@/game/types';
import { useT } from '@/i18n';
import { useGameStore } from '@/store/gameStoreInstance';
import { DEPTH, FONT, RADIUS, type StateColors } from '@/theme/tokens';
import type { Theme } from '@/theme/useTheme';

import { deleteLetter, submitGuess, typeLetter } from './actions';
import { LAYOUT, type KeyboardLayout } from './layout';
import { shownGuessCount, useReveal } from './reveal';


interface KeyProps {
  label: string;
  accessibilityLabel: string;
  colors: StateColors;
  width: number;
  layout: KeyboardLayout;
  onPress: () => void;
  mark?: KeyState;
  disabled?: boolean;
  /** Removed by a hint: a corner cross beside the letter, so it never relies on colour alone. The key still types. */
  struck?: boolean;
  children?: ReactNode;
}

/**
 * One key. The Pressable is the visual key plus half a gap on every side, so neighbouring
 * touch areas meet exactly (the widest possible without overlap) and never overlap.
 * Pressing sinks the face onto its edge and dims it slightly, so the press reads clearly.
 * onPressIn fires on touch-down: fast typing and repeated letters never wait for a release.
 * Screen readers do not send touch-down, so the "activate" action (VoiceOver double tap)
 * runs the same handler.
 */
const ACTIVATE = [{ name: 'activate' as const }];
const Key = memo(function Key({ label, accessibilityLabel, colors, width, layout, onPress, mark, disabled, struck, children }: KeyProps) {
  return (
    <Pressable
      onPressIn={onPress}
      accessibilityActions={ACTIVATE}
      onAccessibilityAction={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      aria-disabled={disabled || undefined}
      style={{ width: width + layout.gap, height: layout.keyHeight + layout.rowGap, paddingHorizontal: layout.gap / 2, paddingVertical: layout.rowGap / 2 }}
    >
      {({ pressed }) => (
        <View style={styles.key}>
          <View style={[styles.edge, { backgroundColor: colors.edge }]} />
          <View style={[styles.face, { backgroundColor: colors.fill, top: pressed ? DEPTH.key : 0, bottom: pressed ? 0 : DEPTH.key }]}>
            {children ?? (
              <Text style={[styles.letter, { color: colors.text, fontSize: Math.min(20, Math.round(layout.keyWidth * 0.64)) }]} allowFontScaling={false}>
                {label}
              </Text>
            )}
            {struck && <RemovedMark size={Math.max(7, Math.round(layout.keyWidth * 0.26))} color={colors.text} inset={2} />}
            {mark && <FeedbackMark state={mark} size={Math.max(7, Math.round(layout.keyWidth * 0.26))} color={colors.text} inset={2} />}
            {pressed && <View style={[StyleSheet.absoluteFill, styles.pressed]} pointerEvents="none" />}
          </View>
        </View>
      )}
    </Pressable>
  );
});

// Stable handlers (one per letter, created once) so memoized keys do not re-render on every keystroke.
const letterHandlers = new Map<string, () => void>();
const handlerFor = (letter: string) => {
  let handler = letterHandlers.get(letter);
  if (!handler) {
    handler = () => typeLetter(letter);
    letterHandlers.set(letter, handler);
  }
  return handler;
};

export function Keyboard({ layout, theme, reduced }: { layout: KeyboardLayout; theme: Theme; reduced: boolean }) {
  const guesses = useGameStore((s) => s.game?.guesses);
  const session = useGameStore((s) => s.session);
  // The layout is the game's language (English QWERTY for an English game, even in a Turkish interface).
  const gameLanguage = useGameStore((s) => s.game?.language);
  const rows = languageProfile(gameLanguage).keyboardRows;
  // Turkish keys get spoken names where letters sound alike (I / İ).
  const turkish = gameLanguage === 'tr';
  const m = useT();
  const k = m.game.keyboard;
  const full = useGameStore((s) => (s.game ? s.game.currentInput.length === s.game.rules.wordLength : false));
  // Colours only reach the keyboard after the board has turned the row.
  const shown = useReveal((r) => shownGuessCount(r, session, guesses?.length ?? 0));
  const revealing = useReveal((r) => r.revealing && r.session === session);
  const keyStates = useMemo(() => deriveKeyboardState((guesses ?? []).slice(0, shown)), [guesses, shown]);
  const help = useGameStore((s) => s.game?.help);
  const removed = useMemo(() => new Set(removedLetters(help)), [help]);
  const enterColors = full && !revealing ? theme.key.actionReady : theme.key.action;
  const iconSize = Math.min(24, Math.round(layout.actionKeyWidth * 0.5));
  const onEnter = useMemo(() => () => void submitGuess(reduced), [reduced]);

  const letterKey = (l: string) => {
    const onPress = handlerFor(l);
    const state = getKeyState(keyStates, l);
    // A guess result wins over a hint: a removed letter typed in a guess shows that result.
    const gone = state === 'unused' && removed.has(l);
    const stateName = gone ? k.eliminated : state === 'unused' ? '' : k[state];
    return (
      <Key
        key={l}
        label={l}
        accessibilityLabel={`${turkish ? (k.letterNames[l] ?? l) : l}${stateName}`}
        colors={gone ? theme.key.eliminated : theme.key[state]}
        struck={gone}
        width={layout.keyWidth}
        layout={layout}
        onPress={onPress}
        mark={theme.accessible ? state : undefined}
      />
    );
  };

  return (
    <View style={{ paddingHorizontal: layout.sidePadding - layout.gap / 2, paddingTop: LAYOUT.keyboard.topPadding - layout.rowGap / 2, paddingBottom: layout.bottomPadding - layout.rowGap / 2 }}>
      {rows.slice(0, -1).map((row, i) => (
        <View key={i} style={styles.row}>
          {row.map(letterKey)}
        </View>
      ))}
      <View style={styles.row}>
        <Key
          label={k.enterA11y}
          accessibilityLabel={full ? k.enterReady : k.enterNotReady}
          colors={enterColors}
          width={layout.actionKeyWidth}
          layout={layout}
          onPress={onEnter}
        >
          {layout.enterLabel === 'text' ? (
            <Text style={[styles.action, { color: enterColors.text }]} allowFontScaling={false}>
              {k.enter}
            </Text>
          ) : (
            <ReturnIcon size={iconSize} color={enterColors.text} />
          )}
        </Key>
        {(rows[rows.length - 1] ?? []).map(letterKey)}
        <Key label={k.delete} accessibilityLabel={k.deleteA11y} colors={theme.key.action} width={layout.actionKeyWidth} layout={layout} onPress={deleteLetter}>
          <BackspaceIcon size={iconSize} color={theme.key.action.text} />
        </Key>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center' },
  key: { flex: 1 },
  edge: { position: 'absolute', left: 0, right: 0, bottom: 0, top: DEPTH.key, borderRadius: RADIUS.xs },
  face: { position: 'absolute', left: 0, right: 0, borderRadius: RADIUS.xs, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  letter: { fontFamily: FONT.displayBold, includeFontPadding: false },
  pressed: { backgroundColor: 'rgba(20, 10, 60, 0.12)' },
  action: { fontFamily: FONT.bodySemiBold, fontSize: 12, letterSpacing: 0.4 },
});
