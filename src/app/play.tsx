import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, PixelRatio, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CloseIcon, OptionsIcon } from '@/components/icons';
import { Board } from '@/features/game/Board';
import { Confetti } from '@/features/game/Confetti';
import { GameHelper } from '@/features/game/GameHelper';
import { Keyboard } from '@/features/game/Keyboard';
import { computeGameLayout, keyboardShape, LAYOUT } from '@/features/game/layout';
import { OptionsSheet } from '@/features/game/OptionsSheet';
import { ResultView } from '@/features/game/ResultView';
import { isResultReady, shownGuessCount, useReveal } from '@/features/game/reveal';
import { gameService } from '@/features/game/service';
import { useHardwareKeyboard } from '@/features/game/useHardwareKeyboard';
import { getGameStatus } from '@/game/engine';
import { useT } from '@/i18n';
import { useGameStore } from '@/store/gameStoreInstance';
import { FONT, TYPE } from '@/theme/tokens';
import { useReduceMotion } from '@/theme/useReduceMotion';
import { useTheme, type Theme } from '@/theme/useTheme';
import { goBack, HOME_HREF } from '@/utils/navigation';

const EXPIRY_CHECK_MS = 30_000;
/** On the web, wide windows (desktop, tablet) play in a centred phone-width column, like the other screens. */
const WEB_COLUMN_MAX = 560;

/** The keyboard follows the game's language (never the interface language). */
function AttemptDots({ used, max, playing, theme }: { used: number; max: number; playing: boolean; theme: Theme }) {
  const p = theme.palette;
  return (
    <View style={styles.dots} accessible={false} importantForAccessibility="no-hide-descendants">
      {Array.from({ length: max }, (_, i) => (
        <View
          key={i}
          style={[
            styles.dot,
            i < used
              ? { backgroundColor: p.primary }
              : i === used && playing
                ? { borderWidth: 1.5, borderColor: p.primary }
                : { backgroundColor: p.lineStrong },
          ]}
        />
      ))}
    </View>
  );
}

function Header({ height, theme, onOptions }: { height: number; theme: Theme; onOptions: () => void }) {
  const mode = useGameStore((s) => s.game?.mode);
  const puzzleId = useGameStore((s) => s.game?.puzzleId);
  const rules = useGameStore((s) => s.game?.rules);
  const session = useGameStore((s) => s.session);
  const total = useGameStore((s) => s.game?.guesses.length ?? 0);
  const realStatus = useGameStore((s) => (s.game ? getGameStatus(s.game) : 'playing'));
  const difficulty = useGameStore((s) => (s.game?.mode === 'practice' ? s.game.help?.difficulty : undefined));
  const used = useReveal((r) => shownGuessCount(r, session, total));
  const m = useT();
  const p = theme.palette;
  if (!rules) return null;
  const status = used < total ? 'playing' : realStatus;
  const num = Number(puzzleId?.split('#')[1]);
  const title = m.game.title(mode ?? 'practice', Number.isInteger(num) && num > 0 ? num : null);
  const current = Math.min(used + 1, rules.maxAttempts);
  const progress =
    status === 'won' ? m.game.statusWon(used, rules.maxAttempts)
    : status === 'lost' ? m.game.statusLost
    : m.game.statusTry(current, rules.maxAttempts);
  const progressA11y = status === 'playing' ? m.game.statusTryA11y(current, rules.maxAttempts) : progress;
  // The level of a practice game is fixed when it starts; classic games (dailies, older games) show none.
  const level = difficulty && difficulty !== 'classic' ? m.game.difficulty[difficulty] : null;
  const button = [styles.iconButton, { backgroundColor: p.surface, boxShadow: `0px 1px 0px ${p.lineStrong}` }];
  return (
    <View style={[styles.header, { height }]}>
      <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel={m.game.leave} hitSlop={4} style={button}>
        <CloseIcon color={p.text} />
      </Pressable>
      <View style={styles.headerText} accessible accessibilityRole="header" accessibilityLabel={m.game.headerA11y(level ? `${title}, ${level}` : title, rules.wordLength, progressA11y)}>
        <View style={styles.titleLine}>
          <Text style={[styles.title, { color: p.text }]} numberOfLines={1} maxFontSizeMultiplier={LAYOUT.maxChromeFontScale}>
            {title}
          </Text>
          <AttemptDots used={used} max={rules.maxAttempts} playing={status === 'playing'} theme={theme} />
        </View>
        <Text style={[styles.attempt, { color: p.text2 }]} numberOfLines={1} maxFontSizeMultiplier={LAYOUT.maxChromeFontScale}>
          {m.game.subtitleLetters(rules.wordLength)}{level ? ` · ${level}` : ''} · {progress}
        </Text>
      </View>
      <Pressable onPress={onOptions} accessibilityRole="button" accessibilityLabel={m.game.options} hitSlop={4} style={button}>
        <OptionsIcon color={p.text} />
      </Pressable>
    </View>
  );
}

/** Shown instead of Mino's bubble when the UTC day of this daily game has ended. */
function ExpiredNotice({ height, theme }: { height: number; theme: Theme }) {
  const p = theme.palette;
  const m = useT();
  return (
    <View style={[styles.expired, { height, backgroundColor: p.surface2 }]} accessibilityLiveRegion="polite">
      <Text style={[styles.expiredText, { color: p.text }]} maxFontSizeMultiplier={LAYOUT.maxHelperFontScale}>
        {m.game.expiredNote}
      </Text>
      <Pressable
        onPress={() => void gameService.openDailyOnScreen()}
        accessibilityRole="button"
        accessibilityLabel={m.game.playToday}
        hitSlop={8}
        style={[styles.expiredButton, { backgroundColor: p.accent }]}
      >
        <Text style={[styles.expiredButtonText, { color: p.onAccent }]} maxFontSizeMultiplier={LAYOUT.maxChromeFontScale}>
          {m.game.todays}
        </Text>
      </Pressable>
    </View>
  );
}

/** Re-checks the UTC day while a daily game is open and when the app returns to the foreground. */
function useDailyExpired(): boolean {
  const session = useGameStore((s) => s.session);
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const check = () => setExpired(gameService.isOpenDailyExpired());
    check();
    const timer = setInterval(check, EXPIRY_CHECK_MS);
    const sub = AppState.addEventListener('change', (state) => state === 'active' && check());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [session]);
  return expired;
}

export default function PlayScreen() {
  const theme = useTheme();
  const reduced = useReduceMotion();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const rules = useGameStore((s) => s.game?.rules);
  const language = useGameStore((s) => s.game?.language);
  const session = useGameStore((s) => s.session);
  const status = useGameStore((s) => (s.game ? getGameStatus(s.game) : 'playing'));
  const resultReady = useReveal((r) => isResultReady(r, session));
  const total = useGameStore((s) => s.game?.guesses.length ?? 0);
  const revealedAll = useReveal((r) => shownGuessCount(r, session, total) >= total);
  const expired = useDailyExpired();
  const [options, setOptions] = useState(false);
  // Celebrate only a round that ends on this screen: reopening a finished game (View result,
  // History) shows the result without confetti.
  const [playedHere, setPlayedHere] = useState({ session, playing: status === 'playing' });
  if (playedHere.session !== session) setPlayedHere({ session, playing: status === 'playing' });
  useHardwareKeyboard(reduced);

  // Leaving the screen or backgrounding mid-reveal: finish the presentation (input is never
  // left waiting) and save the row being typed. Guesses and results are already saved.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') void gameService.suspend();
    });
    return () => {
      sub.remove();
      void gameService.suspend();
    };
  }, []);

  if (!rules) return <Redirect href={HOME_HREF} />;

  const column = Platform.OS === 'web' ? Math.min(width, WEB_COLUMN_MAX) : width;
  const layout = computeGameLayout({
    width: column,
    height,
    insets,
    wordLength: rules.wordLength,
    attempts: rules.maxAttempts,
    fontScale: PixelRatio.getFontScale(),
    keyboardShape: keyboardShape(language),
  });
  const finished = status !== 'playing' && resultReady;
  const celebrate = status === 'won' && revealedAll && !reduced && playedHere.session === session && playedHere.playing;

  return (
    <View style={[styles.screen, { backgroundColor: theme.palette.bg, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={[styles.column, Platform.OS === 'web' && { width: column, alignSelf: 'center' }]}>
      <View style={{ paddingHorizontal: layout.sidePadding }}>
        <Header height={layout.headerHeight} theme={theme} onOptions={() => setOptions(true)} />
      </View>
      {finished ? (
        // After the reveal and the winning wave the board steps aside: the guesses move into a
        // compact summary inside the result, so unused rows never fill the screen.
        <ResultView theme={theme} reduced={reduced} bottomInset={insets.bottom} />
      ) : (
        <>
          <Animated.View
            exiting={reduced ? undefined : FadeOut.duration(180)}
            style={{ height: 2 * layout.sectionGap + layout.board.offsetTop + layout.board.height, paddingTop: layout.sectionGap + layout.board.offsetTop }}
          >
            <Board layout={layout.board} theme={theme} reduced={reduced} />
          </Animated.View>
          <View style={{ paddingHorizontal: layout.sidePadding }}>
            {expired ? (
              <ExpiredNotice height={layout.helperHeight} theme={theme} />
            ) : (
              <GameHelper height={layout.helperHeight} lines={layout.helperLines} density={layout.density} theme={theme} reduced={reduced} />
            )}
          </View>
          <View style={styles.fill} />
          <View style={{ height: layout.keyboard.height, marginTop: layout.sectionGap }}>
            <Keyboard layout={layout.keyboard} theme={theme} reduced={reduced} />
          </View>
        </>
      )}
      </View>
      {celebrate && (
        <Confetti
          key={session}
          width={width}
          height={height}
          colors={[theme.palette.primary, theme.tile.present.fill, theme.tile.correct.fill, theme.palette.danger]}
        />
      )}
      <OptionsSheet visible={options} onClose={() => setOptions(false)} theme={theme} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  column: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconButton: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  headerText: { flex: 1, alignItems: 'center' },
  title: { ...TYPE.headline, flexShrink: 1 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%' },
  attempt: { ...TYPE.caption },
  dots: { flexDirection: 'row', gap: 3 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  fill: { flex: 1 },
  expired: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, paddingHorizontal: 12 },
  expiredText: { flex: 1, fontFamily: FONT.bodySemiBold, fontSize: 13, lineHeight: 16 },
  expiredButton: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 4, minHeight: 26, justifyContent: 'center' },
  expiredButtonText: { fontFamily: FONT.displayBold, fontSize: 13 },
});
