import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FlipInYLeft, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CloseIcon } from '@/components/icons';
import { MinoAnimated } from '@/components/MinoAnimated';
import { TactileButton } from '@/components/TactileButton';
import { displayDefinition } from '@/features/learning/learningData';
import { resolver } from '@/features/learning/resolver';
import { SpeakerButton } from '@/features/learning/SpeakerButton';
import { DEFINITION_LINES, wordFontSize } from '@/features/learning/WordCard';
import { ExpandableText } from '@/components/ExpandableText';
import { buildReviewQueue, answerCard, currentCard, isReviewDone, revealCard, skipCard, startReview, statusAfter, type ReviewAnswer } from '@/features/words/review';
import { useWords, wordsService } from '@/features/words/service';
import { StatusMark } from '@/features/words/StatusMark';
import { useLanguage, useT } from '@/i18n';
import { playableGameLanguage, useSettings } from '@/store/settingsStore';
import { FONT, RADIUS, SHADOW, SPACE, TYPE } from '@/theme/tokens';
import { useReduceMotion } from '@/theme/useReduceMotion';
import { useTheme, type Theme } from '@/theme/useTheme';
import { goBack } from '@/utils/navigation';

/** "Card 2 of 5" plus one segment per card: done, current and still to come are all visible. */
function Progress({ index, total, theme }: { index: number; total: number; theme: Theme }) {
  const p = theme.palette;
  const m = useT();
  const current = Math.min(index + 1, total);
  return (
    <View style={styles.progress} accessible accessibilityLabel={m.review.progress(current, total)}>
      <Text style={[styles.progressText, { color: p.text }]} maxFontSizeMultiplier={1.4}>
        {m.review.progress(current, total)}
      </Text>
      <View style={styles.segments}>
        {Array.from({ length: total }, (_, i) => (
          <Animated.View
            key={i}
            layout={LinearTransition.duration(220)}
            style={[styles.segment, { backgroundColor: i < index ? p.primaryInk : i === index ? p.primary : p.lineStrong, flexGrow: i === index ? 2 : 1 }]}
          />
        ))}
      </View>
    </View>
  );
}

/**
 * Simple flashcards for saved words that have a meaning. Each card is answered at most
 * once per session; answers change only the word's learning fields (never games,
 * statistics or the daily streak).
 */
export default function ReviewScreen() {
  const theme = useTheme();
  const m = useT();
  const v = m.review;
  const p = theme.palette;
  const reduced = useReduceMotion();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // Mino reacts once to the previous answer, on the next card (never on the result).
  const [lastAnswer, setLastAnswer] = useState<{ answer: ReviewAnswer; n: number } | null>(null);
  const words = useWords((s) => s.words);
  const loaded = useWords((s) => s.status !== 'loading');
  const [run, setRun] = useState(0);
  // The chosen game language's words, with something to learn in the current interface
  // language (a definition or an equivalent: translation-only words count too).
  const language = useSettings((s) => playableGameLanguage(s.gameLanguage));
  const interfaceLanguage = useLanguage();
  // The queue is fixed when a session starts (and once the collection has loaded, for a
  // review opened right at launch), so status changes during it never reorder it.
  const queue = useMemo(
    () => buildReviewQueue(wordsService.store.getState().words.filter((w) => w.language === language), (w) => resolver.hasContent(w, language, interfaceLanguage)),
    [run, loaded, language], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [session, setSession] = useState(() => startReview(queue));
  const [busy, setBusy] = useState(false);
  // A ref, not only state: two taps in the same frame must not record the answer twice.
  const busyRef = useRef(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const active = session.queue === queue ? session : startReview(queue);
  const word = currentCard(active);
  // Resolved in the current interface language: the back side follows a language change.
  const info = word ? resolver.resolve(word, language, interfaceLanguage) : null;
  const sense = info?.primaryDefinition ?? null;
  const sameLanguage = language === interfaceLanguage;
  const translation = sameLanguage ? null : (info?.translations[0] ?? null);
  const example = info?.examples[0] ?? null;
  const entry = words.find((w) => w.word === word && w.language === language);

  const answer = async (a: ReviewAnswer) => {
    if (!word || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    const saved = await wordsService.recordReview(word, statusAfter(a), language);
    busyRef.current = false;
    setBusy(false);
    // Not saved: the card stays, with a message, so the answer can be given again.
    setSaveFailed(!saved);
    if (!saved) return;
    setLastAnswer((prev) => ({ answer: a, n: (prev?.n ?? 0) + 1 }));
    setSession((s) => answerCard(s.queue === queue ? s : active, a));
  };

  const restart = () => {
    setRun((r) => r + 1);
    setLastAnswer(null);
    setSession(startReview([]));
  };

  const close = (
    <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel={v.exit} hitSlop={4} style={[styles.close, { backgroundColor: p.surface, borderColor: p.line }]}>
      <CloseIcon color={p.text} />
    </Pressable>
  );

  if (!loaded) return <View style={[styles.screen, { backgroundColor: p.bg }]} />;

  if (queue.length === 0) {
    return (
      <View style={[styles.screen, { backgroundColor: p.bg, paddingTop: insets.top + SPACE[2] }]}>
        <View style={styles.topBar}>{close}</View>
        <View style={styles.center}>
          <MinoAnimated expression="thinking" size={128} scheme={theme.scheme} reactKey="review-empty" reduced={reduced} />
          <Text style={[styles.doneTitle, { color: p.text }]} accessibilityRole="header">
            {v.emptyTitle}
          </Text>
          <Text style={[styles.doneText, { color: p.text2 }]}>{v.emptyBody}</Text>
          <TactileButton label={v.backToWords} theme={theme} onPress={goBack} style={styles.wide} />
        </View>
      </View>
    );
  }

  if (isReviewDone(active)) {
    const got = Object.values(active.answers).filter((a) => a === 'got-it').length;
    const still = Object.values(active.answers).filter((a) => a === 'still-learning').length;
    return (
      <View style={[styles.screen, { backgroundColor: p.bg, paddingTop: insets.top + SPACE[2] }]}>
        <View style={styles.topBar}>{close}</View>
        <Animated.View entering={reduced ? undefined : FadeIn.duration(260)} style={styles.center}>
          <MinoAnimated expression="celebrating" size={128} scheme={theme.scheme} reactKey="review-done" reduced={reduced} />
          <Text style={[styles.doneTitle, { color: p.text }]} accessibilityRole="header">
            {v.doneTitle}
          </Text>
          <Text style={[styles.doneText, { color: p.text2 }]}>
            {v.doneGotIt(got)} · {v.doneStill(still)}
            {active.queue.length - got - still > 0 ? ` · ${v.doneSkipped(active.queue.length - got - still)}` : ''}
          </Text>
          <TactileButton label={v.again} theme={theme} onPress={restart} style={styles.wide} />
          <TactileButton label={v.backToWords} variant="secondary" theme={theme} onPress={() => (router.canGoBack() ? router.back() : router.replace('/words'))} style={styles.wide} />
        </Animated.View>
      </View>
    );
  }

  const fontSize = wordFontSize(word!.length, Math.min(width, 560) - 96, 52);
  return (
    <View style={[styles.screen, { backgroundColor: p.bg, paddingTop: insets.top + SPACE[2] }]}>
      <View style={styles.topBar}>
        {close}
        <Progress index={active.index} total={active.queue.length} theme={theme} />
      </View>
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + SPACE[5] }]}>
        <Animated.View
          key={`${word}-${active.revealed ? 'back' : 'front'}`}
          entering={reduced ? undefined : active.revealed ? FlipInYLeft.duration(320) : FadeIn.duration(200)}
          style={[styles.card, { backgroundColor: p.surface, borderColor: p.line, borderBottomColor: p.lineStrong, boxShadow: SHADOW[theme.scheme].raised }]}
        >
          <View style={styles.wordRow}>
            <Text style={[styles.word, { color: p.text, fontSize, lineHeight: Math.round(fontSize * 1.25) }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1} accessibilityRole="header">
              {word}
            </Text>
            <SpeakerButton word={word!} language={language} theme={theme} />
          </View>
          {active.revealed && info && (sense || translation) ? (
            <View style={styles.back} accessibilityLiveRegion="polite" testID="review-back">
              {info.partOfSpeech && <Text style={[styles.pos, { color: p.primaryInk }]}>{m.words.pos[info.partOfSpeech] ?? info.partOfSpeech}</Text>}
              {translation && (
                <View style={styles.translationBlock}>
                  <Text style={[styles.blockLabel, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
                    {translation.aligned || !sense ? m.learning.inInterface : m.learning.otherEquivalents}
                  </Text>
                  <Text style={[styles.translation, { color: p.text }]} maxFontSizeMultiplier={1.5}>
                    {translation.text}
                  </Text>
                </View>
              )}
              {sense && (
                <ExpandableText
                  text={displayDefinition(sense.definition)}
                  lines={DEFINITION_LINES.main}
                  style={[translation ? styles.definitionSecondary : styles.definition, { color: p.text }]}
                  linkColor={p.primaryInk}
                  maxFontSizeMultiplier={1.6}
                  testID="review-definition"
                />
              )}
              {example && (
                <View style={[styles.exampleBlock, { borderLeftColor: p.primary }]}>
                  <Text style={[styles.example, { color: p.text2 }]} maxFontSizeMultiplier={1.6}>
                    “{example.text}”
                  </Text>
                  {example.translation && !sameLanguage && (
                    <Text style={[styles.exampleTranslation, { color: p.text2 }]} maxFontSizeMultiplier={1.6}>
                      {example.translation}
                    </Text>
                  )}
                </View>
              )}
              {entry && <StatusMark status={entry.status} theme={theme} />}
            </View>
          ) : (
            <View style={styles.front}>
              <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden>
                <MinoAnimated
                  expression={lastAnswer ? (lastAnswer.answer === 'got-it' ? 'happy' : 'encouraging') : 'curious'}
                  size={52}
                  scheme={theme.scheme}
                  reactKey={`card-${lastAnswer?.n ?? 0}`}
                  reduced={reduced}
                />
              </View>
              <View style={styles.frontText}>
                {lastAnswer && (
                  <Text style={[styles.reaction, { color: p.primaryInk }]} maxFontSizeMultiplier={1.4}>
                    {lastAnswer.answer === 'got-it' ? v.minoGood : v.minoKeep}
                  </Text>
                )}
                <Text style={[styles.hint, { color: p.text2 }]} maxFontSizeMultiplier={1.5}>
                  {v.question}
                </Text>
              </View>
            </View>
          )}
        </Animated.View>

        {active.revealed ? (
          <View style={styles.answers}>
            <TactileButton label={v.still} variant="secondary" theme={theme} onPress={() => void answer('still-learning')} disabled={busy} style={styles.flex} />
            <TactileButton label={v.gotIt} theme={theme} onPress={() => void answer('got-it')} disabled={busy} style={styles.flex} />
          </View>
        ) : (
          <TactileButton label={v.show} variant="accent" theme={theme} onPress={() => setSession(revealCard(active))} />
        )}
        {saveFailed && (
          <Text style={[styles.hint, { color: p.text2 }]} accessibilityRole="alert" accessibilityLiveRegion="polite">
            {v.saveFailed}
          </Text>
        )}
        <Pressable
          onPress={() => {
            setSaveFailed(false);
            setSession(skipCard(active));
          }}
          disabled={busy}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          aria-disabled={busy}
          accessibilityLabel={v.nextA11y}
          style={[styles.skip, busy && { opacity: 0.5 }]}
          hitSlop={6}
        >
          <Text style={[styles.skipText, { color: p.primaryInk }]} maxFontSizeMultiplier={1.4}>
            {v.next}
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: SPACE[3], paddingHorizontal: SPACE[4], minHeight: 52, width: '100%', maxWidth: 600, alignSelf: 'center' },
  close: { width: 44, height: 44, borderRadius: RADIUS.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  progress: { flex: 1, gap: 6 },
  progressText: { ...TYPE.label },
  segments: { flexDirection: 'row', gap: 4, height: 10 },
  segment: { flexBasis: 0, height: 10, borderRadius: 5 },
  body: { paddingHorizontal: SPACE[4], paddingTop: SPACE[5], gap: SPACE[5], width: '100%', maxWidth: 600, alignSelf: 'center' },
  card: { borderWidth: 1, borderBottomWidth: 5, borderRadius: RADIUS.xl, paddingHorizontal: SPACE[5], paddingVertical: SPACE[6], gap: SPACE[4], minHeight: 280, justifyContent: 'center' },
  front: { flexDirection: 'row', alignItems: 'center', gap: SPACE[3] },
  frontText: { flex: 1, gap: 2 },
  reaction: { ...TYPE.label, fontSize: 15 },
  wordRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE[3] },
  word: { flex: 1, fontFamily: FONT.word },
  hint: { ...TYPE.body },
  back: { gap: SPACE[2] },
  pos: { ...TYPE.label, fontStyle: 'italic' },
  definition: { fontFamily: FONT.bodyMedium, fontSize: 18, lineHeight: 26 },
  definitionSecondary: { ...TYPE.body },
  translationBlock: { gap: 2 },
  blockLabel: { ...TYPE.label },
  translation: { fontFamily: FONT.bodyMedium, fontSize: 22, lineHeight: 29 },
  exampleBlock: { borderLeftWidth: 3, paddingLeft: SPACE[3], gap: 2 },
  example: { ...TYPE.body, fontStyle: 'italic' },
  exampleTranslation: { ...TYPE.callout },
  answers: { flexDirection: 'row', gap: SPACE[3] },
  flex: { flex: 1 },
  skip: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: SPACE[4] },
  skipText: { ...TYPE.label, fontSize: 15 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: SPACE[3], paddingHorizontal: SPACE[6], width: '100%', maxWidth: 520, alignSelf: 'center' },
  doneTitle: { ...TYPE.title1, textAlign: 'center' },
  doneText: { ...TYPE.body, textAlign: 'center' },
  wide: { alignSelf: 'stretch' },
});
