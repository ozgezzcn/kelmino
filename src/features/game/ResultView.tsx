import { useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { wordHref } from '@/features/words/wordHref';
import { BulbIcon, FlameIcon, ShareIcon } from '@/components/icons';
import { MinoAnimated } from '@/components/MinoAnimated';
import { TactileButton } from '@/components/TactileButton';
import { Countdown } from '@/features/home/Countdown';
import { learningKey, resolver } from '@/features/learning/resolver';
import { SaveWordButton } from '@/features/learning/SaveWordButton';
import { WordCard } from '@/features/learning/WordCard';
import { buildShareText } from '@/features/share/shareText';
import { shareText, type ShareOutcome } from '@/features/share/shareResult';
import { parseDailyPuzzleNumber } from '@/game/daily';
import { getGameStatus } from '@/game/engine';
import { offersHelp } from '@/game/difficulty';
import { allowanceOf, chosenHelps } from '@/game/help';
import { languageProfile } from '@/game/language';
import type { EvaluatedGuess, GameState } from '@/game/types';
import { useLanguage, useT } from '@/i18n';
import { en, type Messages } from '@/i18n/en';
import { useGameStore } from '@/store/gameStoreInstance';
import { useSettings } from '@/store/settingsStore';
import { FONT, RADIUS, SPACE, TYPE } from '@/theme/tokens';
import type { Theme } from '@/theme/useTheme';
import { goHome, pushOnce } from '@/utils/navigation';

import { openNextFromResult } from './resultNext';
import { gameService, useLibrary } from './service';

/** Headline by attempts used: earned praise, no points or rewards. */
function victoryTitle(used: number, max: number, m: Messages = en): string {
  const t = m.result.titles;
  if (used === 1) return t.first;
  if (used === max) return t.last;
  return t.won[Math.min(used - 2, t.won.length - 1)] ?? t.won[0] ?? '';
}

/** Played rows only, small, with letters: the player's own guesses, after the game. */
function GuessSummary({ guesses, theme, width, label }: { guesses: readonly EvaluatedGuess[]; theme: Theme; width: number; label: string }) {
  const length = [...(guesses[0]?.word ?? 'XXXXX')].length;
  const size = Math.max(18, Math.min(28, Math.floor((width - 8 * (length - 1)) / length / 1.4)));
  return (
    <View style={styles.summary} accessible accessibilityLabel={label}>
      {guesses.map((g, r) => (
        <View key={r} style={styles.summaryRow} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden>
          {[...g.word].map((letter, i) => {
            const c = theme.tile[g.feedback[i]!];
            return (
              <View key={i} style={[styles.summaryTile, { width: size, height: size, backgroundColor: c.fill, borderRadius: Math.round(size / 4.5) }]}>
                <Text style={[styles.summaryLetter, { color: c.text, fontSize: Math.round(size * 0.5) }]} maxFontSizeMultiplier={1}>
                  {letter}
                </Text>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const shareMessage = (outcome: ShareOutcome, m: Messages): string | null =>
  outcome === 'copied' ? m.result.copied : outcome === 'failed' ? m.result.shareUnavailable : null;

interface ResultViewProps {
  theme: Theme;
  reduced: boolean;
  bottomInset: number;
}

/**
 * The round's result after the reveal and the winning wave: a compact summary of the
 * guesses replaces the board, then the learning card arrives. Nothing here writes a game
 * record (the result was saved before the reveal), so reopening it repeats nothing.
 */
export function ResultView({ theme, reduced, bottomInset }: ResultViewProps) {
  const game = useGameStore((s) => s.game);
  const sessionId = useGameStore((s) => s.meta?.id ?? null);
  // The result belongs to the game's language, whatever language is chosen now.
  const hasPractice = useLibrary((l) => l.practice !== null, game?.language ?? 'en');
  const streak = useLibrary((l) => l.progress?.streak.current ?? null, game?.language ?? 'en');
  const accessibleColors = useSettings((s) => s.accessibleColors);
  const { width } = useWindowDimensions();
  const m = useT();
  const interfaceLanguage = useLanguage();
  const r = m.result;
  const [shareNote, setShareNote] = useState<ShareOutcome | null>(null);
  // A failed "next game", for this game only: another game never shows it.
  const [nextFailedFor, setNextFailedFor] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const failureKey = `${sessionId ?? ''}:${game?.target ?? ''}`;
  if (!game) return null;
  const status = getGameStatus(game);
  if (status === 'playing') return null;
  const won = status === 'won';
  const p = theme.palette;
  const used = game.guesses.length;
  const max = game.rules.maxAttempts;
  const daily = game.mode === 'daily';
  const expired = daily && gameService.isOpenDailyExpired();
  const contentWidth = Math.min(width, 600) - 32;
  const gameLanguage = game.language ?? 'en';
  const word = learningKey(game.target, gameLanguage) ?? languageProfile(gameLanguage).toLower(game.target);
  const entry = resolver.resolve(word, gameLanguage, interfaceLanguage);
  const puzzleNumber = daily && game.puzzleId ? parseDailyPuzzleNumber(game.puzzleId) : null;

  const title = won ? victoryTitle(used, max, m) : r.titles.lost;
  const hintsUsed = chosenHelps(game);
  const level = game.mode === 'practice' && game.help && game.help.difficulty !== 'classic' ? m.game.difficulty[game.help.difficulty] : null;
  const subtitle = [won ? r.solvedIn(used, max) : r.allUsed(max), level].filter(Boolean).join(' · ');
  // A small, kind line about hints: only for games that offered them, and never a judgement.
  const hintLine = offersHelp(allowanceOf(game)) && (won || hintsUsed > 0) ? r.hintSummary(won, hintsUsed) : null;
  const continuePractice = daily && hasPractice;
  const next = async () => {
    if (opening) return;
    setOpening(true);
    setNextFailedFor(null);
    const outcome = await openNextFromResult(
      { resumePractice: gameService.resumePracticeOnScreen, startPractice: gameService.startPracticeOnScreen },
      { continuePractice, wordLength: game.rules.wordLength },
    );
    setOpening(false);
    if (outcome === 'failed') setNextFailedFor(failureKey);
  };
  const nextFailed = nextFailedFor === failureKey;
  const nextLabel = daily ? (continuePractice ? r.continuePractice : m.common.practice) : won ? r.nextWord : r.tryAnother;

  const share = async () => {
    const text = buildShareText({ ...shareInput(game, puzzleNumber, accessibleColors), hints: hintsUsed }, m);
    setShareNote(await shareText(text));
  };

  const enter = (delay: number) => (reduced ? undefined : FadeInDown.duration(320).delay(delay));

  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={[styles.content, { paddingBottom: bottomInset + SPACE[6] }]}
      showsVerticalScrollIndicator={false}
    >
      <Animated.View entering={reduced ? undefined : FadeIn.duration(260)} style={styles.hero}>
        <MinoAnimated expression={won ? 'celebrating' : 'encouraging'} size={84} scheme={theme.scheme} reactKey={`result-${status}`} reduced={reduced} />
        <View style={styles.heroText} accessible accessibilityRole="header" accessibilityLabel={`${title} ${subtitle}${expired ? `. ${r.expired}` : ''}`}>
          <Text style={[styles.title, { color: p.text }]} maxFontSizeMultiplier={1.4}>
            {title}
          </Text>
          <Text style={[styles.subtitle, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
            {subtitle}
            {expired ? ` · ${r.expiredShort}` : ''}
          </Text>
        </View>
      </Animated.View>

      {hintLine && (
        <Animated.View entering={enter(60)} style={[styles.pill, styles.hintPill, { backgroundColor: p.surface2 }]} accessible accessibilityLabel={hintLine}>
          <BulbIcon color={p.primary} size={16} />
          <Text style={[styles.pillText, { color: p.text }]} maxFontSizeMultiplier={1.4}>
            {hintLine}
          </Text>
        </Animated.View>
      )}

      {daily && !expired && (
        <Animated.View entering={enter(80)} style={styles.dailyRow}>
          {streak !== null && (
            <View style={[styles.pill, { backgroundColor: streak > 0 ? p.streakSoft : p.surface2 }]} accessible accessibilityLabel={r.streakA11y(streak)}>
              <FlameIcon color={streak > 0 ? p.streakInk : p.text3} size={18} />
              <Text style={[styles.pillText, { color: p.text }]} maxFontSizeMultiplier={1.4}>
                {r.streak(streak)}
              </Text>
            </View>
          )}
          <View style={[styles.pill, { backgroundColor: p.surface2 }]}>
            <Countdown label={r.nextDaily} color={p.text} />
          </View>
        </Animated.View>
      )}

      <Animated.View entering={enter(140)}>
        <WordCard
          word={word}
          entry={entry}
          wordLanguage={gameLanguage}
          onDetails={() => pushOnce(wordHref(word, gameLanguage))}
          theme={theme}
          width={contentWidth}
          eyebrow={won ? (daily && !expired ? r.eyebrowToday : r.eyebrowFound) : r.eyebrowLost}
          actions={
            <>
              <SaveWordButton word={word} language={gameLanguage} sourceSessionId={sessionId} theme={theme} grow />
              {daily && !expired && (
                <TactileButton label={m.common.share} variant="secondary" theme={theme} icon={<ShareIcon color={p.text} />} onPress={() => void share()} style={styles.shareButton} />
              )}
            </>
          }
        />
        {shareNote && shareMessage(shareNote, m) && (
          <Text style={[styles.note, { color: p.text2 }]} accessibilityLiveRegion="polite">
            {shareMessage(shareNote, m)}
          </Text>
        )}
      </Animated.View>

      <Animated.View entering={enter(220)} style={[styles.guesses, { backgroundColor: p.surface2 }]}>
        <Text style={[styles.sectionLabel, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
          {r.guesses}
        </Text>
        <GuessSummary
          guesses={game.guesses}
          theme={theme}
          width={contentWidth - 32}
          label={r.guessesA11y(game.guesses.map((g) => languageProfile(game.language).toLower(g.word)).join(', '))}
        />
      </Animated.View>

      <Animated.View entering={enter(280)} style={styles.actions}>
        <TactileButton label={m.common.home} variant="secondary" theme={theme} onPress={goHome} style={styles.action} />
        <TactileButton
          label={nextFailed ? m.common.tryAgain : nextLabel}
          theme={theme}
          onPress={() => void next()}
          style={styles.action}
          accessibilityHint={
            continuePractice ? r.continueHint
            : daily ? r.startHint(game.rules.wordLength)
            : r.sameLengthHint
          }
        />
      </Animated.View>
      {nextFailed && (
        <Text style={[styles.note, styles.error, { color: p.text, backgroundColor: p.surface2 }]} accessibilityRole="alert" accessibilityLiveRegion="assertive" testID="result-next-failed">
          {r.nextFailed}
        </Text>
      )}
    </ScrollView>
  );
}

function shareInput(game: GameState, puzzleNumber: number | null, accessibleColors: boolean) {
  return {
    mode: game.mode,
    language: game.language ?? 'en',
    puzzleNumber,
    wordLength: game.rules.wordLength,
    maxAttempts: game.rules.maxAttempts,
    won: getGameStatus(game) === 'won',
    rows: game.guesses.map((g) => g.feedback),
    accessibleColors,
  } as const;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingHorizontal: SPACE[4], paddingTop: SPACE[2], gap: SPACE[4], width: '100%', maxWidth: 600, alignSelf: 'center' },
  hero: { flexDirection: 'row', alignItems: 'center', gap: SPACE[3] },
  heroText: { flex: 1 },
  title: { ...TYPE.title1 },
  subtitle: { ...TYPE.callout },
  dailyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE[2] },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADIUS.pill },
  pillText: { ...TYPE.label },
  hintPill: { alignSelf: 'flex-start', marginTop: -SPACE[2] },
  shareButton: { minWidth: 120, flexGrow: 1 },
  note: { ...TYPE.caption, textAlign: 'center', marginTop: SPACE[2] },
  error: { ...TYPE.callout, borderRadius: RADIUS.md, padding: SPACE[3], marginTop: 0 },
  guesses: { borderRadius: RADIUS.lg, padding: SPACE[4], gap: SPACE[2], alignItems: 'center' },
  sectionLabel: { ...TYPE.label, alignSelf: 'flex-start' },
  summary: { gap: 6, alignItems: 'center' },
  summaryRow: { flexDirection: 'row', gap: 6 },
  summaryTile: { alignItems: 'center', justifyContent: 'center' },
  summaryLetter: { fontFamily: FONT.displayBold },
  // Side by side when both labels fit; on narrow screens (320 pt) they stack at full width
  // instead of cutting a label ("Yeni kelime") — never by shrinking the text.
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE[3] },
  action: { flexGrow: 1, flexBasis: 150 },
});

/** Hints the player chose (the first letter an Easy game starts with does not count). */
