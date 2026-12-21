import type { RefObject } from 'react';
import { StyleSheet, Text } from 'react-native';

import { BottomSheet, type HostView } from '@/components/BottomSheet';
import { TactileButton } from '@/components/TactileButton';
import { useT } from '@/i18n';
import { SPACE, TYPE } from '@/theme/tokens';
import type { Theme } from '@/theme/useTheme';

interface PracticeChoiceSheetProps {
  visible: boolean;
  /** The game in progress: length and tries used. */
  game: { readonly wordLength: number; readonly used: number; readonly maxAttempts: number } | null;
  theme: Theme;
  returnFocusRef?: RefObject<HostView | null>;
  onContinue(): void;
  onStartNew(): void;
  onClose(): void;
}

/** Asked before a practice game in progress would be replaced: nothing is lost silently. */
export function PracticeChoiceSheet({ visible, game, theme, returnFocusRef, onContinue, onStartNew, onClose }: PracticeChoiceSheetProps) {
  const p = theme.palette;
  const m = useT();
  const s = m.practiceSheet;
  return (
    <BottomSheet visible={visible} title={s.resumeTitle} theme={theme} onClose={onClose} returnFocusRef={returnFocusRef}>
      {game && (
        <Text style={[styles.body, { color: p.text2 }]}>{s.resumeBody(game.wordLength, game.used, game.maxAttempts)}</Text>
      )}
      <TactileButton label={s.resumeContinue} theme={theme} onPress={onContinue} />
      <TactileButton label={s.resumeNew} variant="secondary" theme={theme} onPress={onStartNew} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { ...TYPE.body, marginTop: -SPACE[2] },
});
