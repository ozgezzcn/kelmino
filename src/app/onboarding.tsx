import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, SlideInRight, SlideInLeft, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { WordsTabIcon } from '@/components/icons';
import { MinoAnimated } from '@/components/MinoAnimated';
import { TactileButton } from '@/components/TactileButton';
import { Tile, type TileState } from '@/features/game/Tile';
import { useLearningEntry } from '@/features/learning/useLearningEntry';
import { SaveWordButton } from '@/features/learning/SaveWordButton';
import { WordCard } from '@/features/learning/WordCard';
import { DEMO, demoRows, ONBOARDING_FLOW, ONBOARDING_STEPS } from '@/features/onboarding/demo';
import { DominoIntro } from '@/features/onboarding/DominoIntro';
import { GAME_LANGUAGES, type GameLanguage } from '@/game/language';
import { NATIVE_LANGUAGE_NAME, useT } from '@/i18n';
import { playableGameLanguage, useSettings } from '@/store/settingsStore';
import { MOTION, RADIUS, revealTiming, SPACE, TYPE } from '@/theme/tokens';
import { useReduceMotion } from '@/theme/useReduceMotion';
import { useTheme, type Theme } from '@/theme/useTheme';
import { HOME_HREF } from '@/utils/navigation';

const TILE = 56;

function Dots({ step, theme }: { step: number; theme: Theme }) {
  const p = theme.palette;
  const m = useT();
  return (
    <View style={styles.dots} accessible accessibilityLabel={m.onboarding.step(step + 1, ONBOARDING_STEPS)}>
      {Array.from({ length: ONBOARDING_STEPS }, (_, i) => (
        <View key={i} style={[styles.dot, i === step ? { width: 22, backgroundColor: p.primary } : { backgroundColor: p.lineStrong }]} />
      ))}
    </View>
  );
}

/** Screen 1: the domino intro ending on the wordmark, Mino saying hello, the slogan and the promise. */
function Welcome({ theme, reduced }: { theme: Theme; reduced: boolean }) {
  const p = theme.palette;
  const m = useT();
  const o = m.onboarding;
  return (
    <View style={[styles.page, styles.welcome]}>
      <DominoIntro theme={theme} reduced={reduced} height={44} />
      <View style={styles.mino}>
        <Animated.View
          entering={reduced ? undefined : FadeInDown.delay(1100).duration(320)}
          style={[styles.bubble, { backgroundColor: p.surface, borderColor: p.line }]}
        >
          <Text style={[styles.bubbleText, { color: p.text }]} maxFontSizeMultiplier={1.5}>
            {o.meetMino}
          </Text>
          <View style={[styles.bubbleTail, { backgroundColor: p.surface, borderColor: p.line }]} />
        </Animated.View>
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden>
          <MinoAnimated expression="happy" size={150} scheme={theme.scheme} reactKey="intro-1" reduced={reduced} />
        </View>
        <View style={styles.tilesRow} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden>
          {(['correct', 'present', 'absent', 'correct'] as TileState[]).map((state, i) => (
            <Animated.View key={i} entering={reduced ? undefined : FadeInDown.delay(1250 + i * 70).springify()}>
              <Tile letter="" state={state} size={22} fontSize={12} revealDelay={0} flipDuration={0} waveDelay={null} reduced theme={theme} />
            </Animated.View>
          ))}
        </View>
      </View>
      <Text style={[styles.title, { color: p.text }]} accessibilityRole="header" maxFontSizeMultiplier={1.4}>
        {o.welcomeTitle1}
        {'\n'}
        {o.welcomeTitle2}
      </Text>
      <Text style={[styles.body, { color: p.text2 }]} maxFontSizeMultiplier={1.6}>
        {o.welcomeBody}
      </Text>
    </View>
  );
}

/**
 * Screen 2: the game language. English is chosen until the player picks otherwise; the
 * choice is only a setting (words, keyboard and daily follow it) and can change any time.
 */
function ChooseLanguage({ theme, reduced }: { theme: Theme; reduced: boolean }) {
  const p = theme.palette;
  const m = useT();
  const o = m.onboarding;
  const chosen = useSettings((s) => playableGameLanguage(s.gameLanguage));
  const setGameLanguage = useSettings((s) => s.setGameLanguage);
  const [picked, setPicked] = useState(false);
  return (
    <View style={styles.page}>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden>
        <MinoAnimated expression={picked ? 'happy' : 'curious'} size={112} scheme={theme.scheme} reactKey={`lang-${chosen}-${picked}`} reduced={reduced} />
      </View>
      <Text style={[styles.title, { color: p.text }]} accessibilityRole="header" maxFontSizeMultiplier={1.4}>
        {o.languageTitle}
      </Text>
      <Text style={[styles.body, { color: p.text2 }]} maxFontSizeMultiplier={1.6}>
        {o.languageBody}
      </Text>
      <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel={o.languageTitle}>
        {(['tr', 'en'] as const satisfies readonly GameLanguage[]).filter((l) => GAME_LANGUAGES.includes(l)).map((l) => {
          const on = l === chosen;
          return (
            <Pressable
              key={l}
              onPress={() => {
                setGameLanguage(l);
                setPicked(true);
              }}
              accessibilityRole="radio"
              aria-checked={on}
              accessibilityState={{ checked: on }}
              accessibilityLabel={o.languageA11y(NATIVE_LANGUAGE_NAME[l], o.languageDetail[l])}
              testID={`onboarding-language-${l}`}
              style={({ pressed }) => [
                styles.choice,
                { backgroundColor: on ? p.primarySoft : p.surface, borderColor: on ? p.primary : p.line },
                pressed && { transform: [{ translateY: 1 }] },
              ]}
            >
              <View style={styles.choiceTiles} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden>
                {(l === 'tr' ? ['Ş', 'İ', 'Ğ'] : ['W', 'O', 'R']).map((letter, i) => (
                  <Tile key={i} letter={letter} state={on ? (i === 1 ? 'present' : 'correct') : 'filled'} size={30} fontSize={16} revealDelay={0} flipDuration={0} waveDelay={null} reduced theme={theme} />
                ))}
              </View>
              <View style={styles.grow}>
                <Text style={[styles.choiceName, { color: p.text }]} maxFontSizeMultiplier={1.4}>
                  {NATIVE_LANGUAGE_NAME[l]}
                </Text>
                <Text style={[styles.choiceDetail, { color: p.text2 }]} maxFontSizeMultiplier={1.5}>
                  {o.languageDetail[l]}
                </Text>
              </View>
              <View style={[styles.radio, { borderColor: on ? p.primary : p.lineStrong }]}>{on && <View style={[styles.radioDot, { backgroundColor: p.primary }]} />}</View>
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.caption, { color: p.text2 }]} maxFontSizeMultiplier={1.5}>
        {o.languageNote}
      </Text>
    </View>
  );
}

/** Screen 3: a tiny round in the chosen game language, scored by the real engine; tap a tile to learn its colour. */
function LearnTheClues({ theme, reduced, language }: { theme: Theme; reduced: boolean; language: GameLanguage }) {
  const p = theme.palette;
  const m = useT();
  const o = m.onboarding;
  const DEMO_ROWS = demoRows(language);
  const [revealed, setRevealed] = useState(1);
  const [flipped, setFlipped] = useState(false);
  const [picked, setPicked] = useState<{ row: number; col: number } | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setFlipped(true), reduced ? 0 : 350);
    return () => clearTimeout(t);
  }, [reduced]);
  const timing = revealTiming(4);
  const explanation = picked
    ? o.explain[DEMO_ROWS[picked.row]!.feedback[picked.col]!](DEMO_ROWS[picked.row]!.word[picked.col]!)
    : o.tapHint;
  return (
    <View style={styles.page}>
      <Text style={[styles.title, { color: p.text }]} accessibilityRole="header" maxFontSizeMultiplier={1.4}>
        {o.cluesTitle}
      </Text>
      <Text style={[styles.body, { color: p.text2 }]} maxFontSizeMultiplier={1.6}>
        {o.cluesBody}
      </Text>
      <View style={styles.demoBoard}>
        {DEMO_ROWS.slice(0, revealed).map((row, r) => (
          <View key={row.word} style={styles.tilesRow}>
            {[...row.word].map((letter, c) => {
              const state: TileState = r === 0 && !flipped ? 'filled' : row.feedback[c]!;
              const on = picked?.row === r && picked.col === c;
              return (
                <Pressable
                  key={c}
                  onPress={() => setPicked({ row: r, col: c })}
                  accessibilityRole="button"
                  accessibilityLabel={o.tileA11y(letter, m.game.board[row.feedback[c]!])}
                  style={[styles.demoTile, on && { borderColor: p.focus }]}
                >
                  <Tile
                    letter={letter}
                    state={state}
                    size={TILE}
                    fontSize={28}
                    revealDelay={c * timing.stagger}
                    flipDuration={timing.flip}
                    waveDelay={r === 1 ? c * 90 : null}
                    reduced={reduced}
                    theme={theme}
                  />
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      <View style={[styles.explain, { backgroundColor: p.surface2 }]} accessibilityLiveRegion="polite">
        <Text style={[styles.explainText, { color: p.text }]} maxFontSizeMultiplier={1.6}>
          {explanation}
        </Text>
      </View>
      {revealed === 1 ? (
        <TactileButton label={o.tryNext} variant="secondary" theme={theme} onPress={() => setRevealed(2)} style={styles.wide} />
      ) : (
        <Animated.Text entering={reduced ? undefined : FadeIn.delay(600)} style={[styles.body, { color: p.text }]} maxFontSizeMultiplier={1.6}>
          {o.solved}
        </Animated.Text>
      )}
    </View>
  );
}

/** Screen 4: the learning card, with a save that only animates (nothing is stored). */
function KeepYourWords({ theme, reduced, language }: { theme: Theme; reduced: boolean; language: GameLanguage }) {
  const p = theme.palette;
  const o = useT().onboarding;
  const [saved, setSaved] = useState(false);
  const DEMO_WORD = DEMO[language].word;
  // The real learning entry of the demo word, in the interface language (nothing staged).
  const entry = useLearningEntry(DEMO_WORD, language);
  const badge = useSharedValue(1);
  useEffect(() => {
    if (saved && !reduced) {
      badge.set(1.35);
      badge.set(withSpring(1, MOTION.spring.bouncy));
    }
  }, [saved, reduced, badge]);
  const badgeStyle = useAnimatedStyle(() => ({ transform: [{ scale: badge.value }] }));
  return (
    <View style={styles.page}>
      <Text style={[styles.title, { color: p.text }]} accessibilityRole="header" maxFontSizeMultiplier={1.4}>
        {o.keepTitle}
      </Text>
      <Text style={[styles.body, { color: p.text2 }]} maxFontSizeMultiplier={1.6}>
        {o.keepBody}
      </Text>
      <WordCard word={DEMO_WORD} entry={entry} wordLanguage={language} theme={theme} actions={<SaveWordButton word={DEMO_WORD} language={language} theme={theme} demo={{ saved, onSave: () => setSaved(true) }} grow />} />
      <View style={styles.toWords} accessibilityLiveRegion="polite">
        <Animated.View style={[styles.wordsBadge, { backgroundColor: saved ? p.primarySoft : p.surface2 }, badgeStyle]}>
          <WordsTabIcon color={saved ? p.primaryInk : p.text2} filled={saved} inner={p.primarySoft} size={22} />
          <Text style={[styles.wordsText, { color: saved ? p.primaryInk : p.text2 }]} maxFontSizeMultiplier={1.4}>
            {o.wordsTab} {saved ? o.oneSaved : ''}
          </Text>
        </Animated.View>
        <Text style={[styles.caption, { color: p.text2 }]} maxFontSizeMultiplier={1.5}>
          {saved ? o.exampleNote : o.tryIt}
        </Text>
      </View>
    </View>
  );
}

/**
 * Four-step introduction on first launch. Nothing in it is saved except "done" and the chosen
 * game language (a setting): no game, no statistics, no daily, no streak, no collection entry.
 * Replay from Settings returns to Settings.
 */
export default function OnboardingScreen() {
  const theme = useTheme();
  const m = useT();
  const o = m.onboarding;
  const p = theme.palette;
  const reduced = useReduceMotion();
  const insets = useSafeAreaInsets();
  const { replay } = useLocalSearchParams<{ replay?: string }>();
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  // The first screen appears in place, so the domino intro is seen from its first frame;
  // only moving between steps slides.
  const [moved, setMoved] = useState(false);
  const setDone = useSettings((s) => s.setOnboardingDone);
  const language = useSettings((s) => playableGameLanguage(s.gameLanguage));

  const finish = () => {
    setDone(true);
    if (router.canGoBack()) router.back();
    else router.replace(HOME_HREF);
  };
  const go = (to: number) => {
    setDirection(to > step ? 1 : -1);
    setMoved(true);
    setStep(to);
  };

  useEffect(() => {
    // Android back: previous step first.
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step > 0) {
        go(step - 1);
        return true;
      }
      // First launch: Back never leaves the introduction half-way into an empty stack.
      return !replay;
    });
    return () => sub.remove();
  });

  const entering = reduced || !moved ? undefined : direction === 1 ? SlideInRight.duration(260) : SlideInLeft.duration(260);
  const last = step === ONBOARDING_STEPS - 1;

  return (
    <View style={[styles.screen, { backgroundColor: p.bg, paddingTop: insets.top, paddingBottom: insets.bottom + SPACE[3] }]}>
      <View style={styles.top}>
        {step > 0 ? (
          <Pressable onPress={() => go(step - 1)} accessibilityRole="button" accessibilityLabel={o.back} hitSlop={8} style={styles.topButton}>
            <Text style={[styles.topText, { color: p.text }]}>{o.back}</Text>
          </Pressable>
        ) : (
          <View style={styles.topButton} />
        )}
        <Dots step={step} theme={theme} />
        {last ? (
          <View style={styles.topButton} />
        ) : (
          <Pressable onPress={finish} accessibilityRole="button" accessibilityLabel={o.skipA11y} hitSlop={8} style={[styles.topButton, styles.right]}>
            <Text style={[styles.topText, { color: p.primaryInk }]}>{o.skip}</Text>
          </Pressable>
        )}
      </View>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Animated.View key={step} entering={entering}>
          {ONBOARDING_FLOW[step] === 'welcome' && <Welcome theme={theme} reduced={reduced} />}
          {ONBOARDING_FLOW[step] === 'language' && <ChooseLanguage theme={theme} reduced={reduced} />}
          {ONBOARDING_FLOW[step] === 'clues' && <LearnTheClues key={language} theme={theme} reduced={reduced} language={language} />}
          {ONBOARDING_FLOW[step] === 'keep' && <KeepYourWords key={language} theme={theme} reduced={reduced} language={language} />}
        </Animated.View>
      </ScrollView>
      <View style={styles.bottom}>
        <TactileButton label={last ? o.start : o.next} variant={last ? 'accent' : 'primary'} size="large" theme={theme} onPress={() => (last ? finish() : go(step + 1))} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: SPACE[4], minHeight: 52, width: '100%', maxWidth: 600, alignSelf: 'center' },
  topButton: { minWidth: 64, minHeight: 44, justifyContent: 'center' },
  right: { alignItems: 'flex-end' },
  topText: { ...TYPE.label, fontSize: 15 },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: SPACE[5], paddingVertical: SPACE[3], width: '100%', maxWidth: 560, alignSelf: 'center' },
  page: { alignItems: 'center', gap: SPACE[4] },
  welcome: { gap: SPACE[5] },
  mino: { alignItems: 'center', gap: SPACE[2] },
  bubble: { borderWidth: 1, borderRadius: RADIUS.lg, paddingHorizontal: SPACE[4], paddingVertical: SPACE[2], maxWidth: 300 },
  bubbleText: { ...TYPE.callout, textAlign: 'center' },
  bubbleTail: { position: 'absolute', bottom: -7, alignSelf: 'center', width: 12, height: 12, borderRightWidth: 1, borderBottomWidth: 1, transform: [{ rotate: '45deg' }] },
  title: { ...TYPE.title1, textAlign: 'center' },
  body: { ...TYPE.body, textAlign: 'center' },
  caption: { ...TYPE.callout, textAlign: 'center' },
  tilesRow: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  demoBoard: { gap: 8 },
  demoTile: { borderWidth: 2, borderColor: 'transparent', borderRadius: 18, padding: 2 },
  explain: { borderRadius: RADIUS.md, paddingHorizontal: SPACE[4], paddingVertical: SPACE[3], alignSelf: 'stretch', minHeight: 52, justifyContent: 'center' },
  explainText: { ...TYPE.callout, textAlign: 'center' },
  wide: { alignSelf: 'stretch' },
  choices: { alignSelf: 'stretch', gap: SPACE[3] },
  choice: { flexDirection: 'row', alignItems: 'center', gap: SPACE[3], borderWidth: 2, borderRadius: RADIUS.lg, padding: SPACE[3], minHeight: 72 },
  choiceTiles: { flexDirection: 'row', gap: 4 },
  grow: { flex: 1, gap: 2 },
  choiceName: { ...TYPE.headline, fontSize: 18 },
  choiceDetail: { ...TYPE.caption, fontSize: 13 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 12, height: 12, borderRadius: 6 },
  toWords: { alignItems: 'center', gap: SPACE[2] },
  wordsBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: RADIUS.pill },
  wordsText: { ...TYPE.label },
  bottom: { paddingHorizontal: SPACE[5], paddingTop: SPACE[2], width: '100%', maxWidth: 560, alignSelf: 'center' },
});
