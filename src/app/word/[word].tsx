import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TrashIcon } from '@/components/icons';
import { ScreenHeader } from '@/components/ScreenHeader';
import { learningKey } from '@/features/learning/resolver';
import { useLearningEntry } from '@/features/learning/useLearningEntry';
import { SaveWordButton } from '@/features/learning/SaveWordButton';
import { WordCard } from '@/features/learning/WordCard';
import { LEARNING_STATUSES } from '@/features/words/collection';
import { useWords, wordsService } from '@/features/words/service';
import { StatusMark, statusColors } from '@/features/words/StatusMark';
import { isGameLanguage, type GameLanguage } from '@/game/language';
import { formatUtcDate, useT } from '@/i18n';
import type { SavedWord } from '@/persistence/wordsRepository';
import { RADIUS, SPACE, TYPE } from '@/theme/tokens';
import { useReduceMotion } from '@/theme/useReduceMotion';
import { useTheme } from '@/theme/useTheme';

const UNDO_MS = 6000;

/** One saved word: meaning (with up to two more senses), status and Remove with Undo. */
export default function WordDetailScreen() {
  const theme = useTheme();
  const m = useT();
  const d = m.wordDetail;
  const p = theme.palette;
  const reduced = useReduceMotion();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ word: string; language?: string }>();
  const language: GameLanguage = isGameLanguage(params.language) ? params.language : 'en';
  const word = learningKey(String(params.word ?? ''), language);
  const learningEntry = useLearningEntry(word, language);
  const entry = useWords((s) => s.words.find((w) => w.word === word && w.language === language) ?? null);
  const [removed, setRemoved] = useState<SavedWord | null>(null);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  if (!word) {
    return (
      <View style={[styles.screen, { backgroundColor: p.bg, paddingTop: insets.top }]}>
        <View style={styles.pad}>
          <ScreenHeader title={d.title} theme={theme} />
          <Text style={[styles.body, { color: p.text2 }]}>{d.notFound}</Text>
        </View>
      </View>
    );
  }

  const remove = async () => {
    setFailed(false);
    const gone = await wordsService.remove(word, language);
    if (!gone) {
      setFailed(true);
      return;
    }
    setRemoved(gone);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setRemoved(null), UNDO_MS);
  };
  const undo = async () => {
    if (!removed) return;
    if (await wordsService.undoRemove(removed)) setRemoved(null);
    else setFailed(true);
  };

  return (
    <View style={[styles.screen, { backgroundColor: p.bg, paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={[styles.pad, { paddingBottom: insets.bottom + 96 }]}>
        <ScreenHeader title={d.title} theme={theme} />
        <WordCard word={word} entry={learningEntry} wordLanguage={language} theme={theme} extraSenses={2} maxEquivalents={4} actions={entry ? undefined : <SaveWordButton word={word} language={language} theme={theme} grow />} />
        {entry && (
          <View style={[styles.section, { backgroundColor: p.surface, borderColor: p.line }]}>
            <Text style={[styles.sectionTitle, { color: p.text }]} accessibilityRole="header" maxFontSizeMultiplier={1.4}>
              {d.statusTitle}
            </Text>
            <View style={styles.segment} accessibilityRole="radiogroup" accessibilityLabel={d.statusTitle}>
              {LEARNING_STATUSES.map((s) => {
                const on = entry.status === s;
                const c = statusColors(s, theme);
                return (
                  <Pressable
                    key={s}
                    onPress={() => void wordsService.setStatus(word, s, language)}
                    accessibilityRole="radio"
                    aria-checked={on}
                    accessibilityLabel={m.words.status[s]}
                    style={[styles.option, on ? { backgroundColor: c.bg, borderColor: c.fg } : { borderColor: p.lineStrong, backgroundColor: p.surface }]}
                  >
                    {on ? <StatusMark status={s} theme={theme} /> : <Text style={[styles.optionText, { color: p.text }]} maxFontSizeMultiplier={1.3} numberOfLines={1}>{m.words.status[s]}</Text>}
                  </Pressable>
                );
              })}
            </View>
            <Text style={[styles.meta, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
              {d.savedOn(formatUtcDate(m, entry.savedAtUtc))} · {d.reviewed(entry.reviewCount)}
            </Text>
            <Pressable
              onPress={() => void remove()}
              accessibilityRole="button"
              accessibilityLabel={d.removeA11y(word)}
              accessibilityHint={d.removeHint}
              style={({ pressed }) => [styles.remove, { borderColor: p.lineStrong, opacity: pressed ? 0.7 : 1 }]}
            >
              <TrashIcon color={p.danger} />
              <Text style={[styles.removeText, { color: p.danger }]} maxFontSizeMultiplier={1.4}>
                {d.remove}
              </Text>
            </Pressable>
          </View>
        )}
        {failed && (
          <Text style={[styles.body, { color: p.text2 }]} accessibilityLiveRegion="polite">
            {d.failed}
          </Text>
        )}
      </ScrollView>
      {removed && (
        <Animated.View
          entering={reduced ? undefined : FadeInDown.duration(200)}
          exiting={reduced ? undefined : FadeOutDown.duration(160)}
          style={[styles.toast, { backgroundColor: p.text, bottom: insets.bottom + SPACE[4] }]}
          accessibilityLiveRegion="polite"
        >
          <Text style={[styles.toastText, { color: p.bg }]} maxFontSizeMultiplier={1.4}>
            {d.removed}
          </Text>
          <Pressable onPress={() => void undo()} accessibilityRole="button" accessibilityLabel={d.undoA11y(word)} hitSlop={8} style={styles.undo}>
            <Text style={[styles.undoText, { color: theme.scheme === 'dark' ? p.primaryEdge : p.accent }]} maxFontSizeMultiplier={1.4}>
              {m.common.undo}
            </Text>
          </Pressable>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: SPACE[4], gap: SPACE[4], width: '100%', maxWidth: 600, alignSelf: 'center' },
  body: { ...TYPE.body },
  section: { borderWidth: 1, borderRadius: RADIUS.lg, padding: SPACE[4], gap: SPACE[3] },
  sectionTitle: { ...TYPE.headline },
  segment: { flexDirection: 'row', gap: SPACE[2], flexWrap: 'wrap' },
  option: { flexGrow: 1, minHeight: 44, borderWidth: 1.5, borderRadius: RADIUS.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  optionText: { ...TYPE.label },
  meta: { ...TYPE.caption },
  remove: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderWidth: 1, borderRadius: RADIUS.md },
  removeText: { ...TYPE.label, fontSize: 15 },
  toast: { position: 'absolute', left: SPACE[4], right: SPACE[4], flexDirection: 'row', alignItems: 'center', borderRadius: RADIUS.md, paddingLeft: SPACE[4], paddingRight: SPACE[2], minHeight: 52, maxWidth: 560, alignSelf: 'center' },
  toastText: { ...TYPE.callout, flex: 1 },
  undo: { minHeight: 44, paddingHorizontal: SPACE[3], justifyContent: 'center' },
  undoText: { ...TYPE.button, fontSize: 16 },
});
