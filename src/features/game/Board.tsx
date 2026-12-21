import { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

import { getGameStatus } from '@/game/engine';
import { ghostLetters } from '@/game/help';
import type { EvaluatedGuess } from '@/game/types';
import { useT, type Messages } from '@/i18n';
import { useGameStore } from '@/store/gameStoreInstance';
import { MOTION, revealTiming, waveTiming } from '@/theme/tokens';
import type { Theme } from '@/theme/useTheme';

import type { BoardLayout } from './layout';
import { shownGuessCount, useReveal } from './reveal';
import { Tile, type TileState } from './Tile';

interface Cell {
  readonly letter: string;
  readonly state: TileState;
  readonly ghost?: string | null;
}

interface RowProps {
  cells: readonly Cell[];
  layout: BoardLayout;
  theme: Theme;
  label: string;
  reduced: boolean;
  wave: boolean;
}

const Row = memo(function Row({ cells, layout, theme, label, reduced, wave }: RowProps) {
  const timing = revealTiming(cells.length);
  const waveStep = waveTiming(cells.length).step;
  return (
    <View style={[styles.row, { gap: layout.gap }]} accessible accessibilityLabel={label}>
      {cells.map((cell, i) => (
        <Tile
          key={i}
          letter={cell.letter}
          state={cell.state}
          size={layout.tileSize}
          fontSize={layout.fontSize}
          revealDelay={i * timing.stagger}
          flipDuration={timing.flip}
          waveDelay={wave ? i * waveStep : null}
          reduced={reduced}
          theme={theme}
          ghost={cell.ghost ?? null}
        />
      ))}
    </View>
  );
});

const SHAKE_ERRORS = new Set(['INVALID_LENGTH', 'WORD_NOT_FOUND']);

/** Shakes only the typing row when a submit is rejected (skipped under Reduce Motion). */
function useShake(reduced: boolean): ReturnType<typeof useAnimatedStyle> {
  const feedback = useGameStore((s) => s.feedback);
  const x = useSharedValue(0);
  useEffect(() => {
    if (!feedback || !SHAKE_ERRORS.has(feedback.error) || reduced) return;
    const step = MOTION.duration.shake / 6;
    x.value = withSequence(...[-8, 7, -5, 4, -2, 0].map((to) => withTiming(to, { duration: step })));
  }, [feedback, reduced, x]);
  return useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
}

const describe = (guess: EvaluatedGuess, m: Messages) => {
  const letters = [...guess.word];
  return guess.feedback.map((f, i) => `${letters[i] ?? ''} ${m.game.board[f]}`).join(', ');
};

export function Board({ layout, theme, reduced }: { layout: BoardLayout; theme: Theme; reduced: boolean }) {
  const guesses = useGameStore((s) => s.game?.guesses);
  const input = useGameStore((s) => s.game?.currentInput ?? '');
  const rules = useGameStore((s) => s.game?.rules);
  const won = useGameStore((s) => (s.game ? getGameStatus(s.game) === 'won' : false));
  const session = useGameStore((s) => s.session);
  const shown = useReveal((r) => shownGuessCount(r, session, guesses?.length ?? 0));
  const shake = useShake(reduced);
  const game = useGameStore((s) => s.game);
  const m = useT();
  if (!guesses || !rules) return null;

  const { wordLength, maxAttempts } = rules;
  // Known letters from what the player has seen (rows still turning are not counted yet).
  const ghosts = game?.help ? ghostLetters({ ...game, guesses: guesses.slice(0, shown) }) : [];
  const playing = !won && guesses.length < maxAttempts;
  // Every row keeps the same element structure for its whole life, so a typed row
  // turning into an evaluated row updates its tiles in place and they flip.
  const rows = Array.from({ length: maxAttempts }, (_, r) => {
    const guess = guesses[r];
    const isCurrent = playing && !guess && r === guesses.length;
    let cells: Cell[];
    let label: string;
    if (guess) {
      const letters = [...guess.word];
      cells = guess.feedback.map((state, i) => ({ letter: letters[i] ?? '', state }));
      // Screen readers get a row's result only once it has visibly turned.
      label = r < shown ? m.game.board.guess(r + 1, describe(guess, m), '') : m.game.board.revealing(r + 1, letters.join(' '));
    } else if (isCurrent) {
      cells = Array.from({ length: wordLength }, (_, i) => {
        const letter = [...input][i] ?? '';
        return { letter, state: letter ? 'filled' : i === input.length ? 'active' : 'empty', ghost: ghosts[i] ?? null };
      });
      const known = ghosts.flatMap((l, i) => (l && ![...input][i] ? [m.game.board.knownItem(i + 1, l)] : []));
      label = m.game.board.current([...input].length, wordLength, [...input].join(' '));
      if (known.length > 0) label += `, ${m.game.board.known(known.join(', '))}`;
    } else {
      cells = Array.from({ length: wordLength }, () => ({ letter: '', state: 'future' }));
      label = m.game.board.empty(r + 1);
    }
    const wave = won && r === guesses.length - 1 && shown >= guesses.length;
    return (
      <Animated.View key={r} style={isCurrent ? shake : undefined}>
        <Row cells={cells} layout={layout} theme={theme} label={label} reduced={reduced} wave={wave} />
      </Animated.View>
    );
  });

  return <View style={[styles.board, { gap: layout.gap, width: layout.width, height: layout.height }]}>{rows}</View>;
}

const styles = StyleSheet.create({
  board: { alignSelf: 'center' },
  row: { flexDirection: 'row' },
});
