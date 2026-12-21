import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { wordHref } from '@/features/words/wordHref';
import { BookmarkIcon, ChevronRightIcon } from '@/components/icons';
import { Mino } from '@/components/Mino';
import { useLibrary } from '@/features/game/service';
import { resolver } from '@/features/learning/resolver';
import { spoilerSafeRecent, type ActiveTarget } from '@/features/words/collection';
import { buildReviewQueue } from '@/features/words/review';
import { useWords } from '@/features/words/service';
import { useLanguage, useT } from '@/i18n';
import { playableGameLanguage, useSettings } from '@/store/settingsStore';
import { FONT, RADIUS, SPACE, TYPE } from '@/theme/tokens';
import type { Theme } from '@/theme/useTheme';
import { pushOnce } from '@/utils/navigation';

/**
 * "Your words" on the Play tab: the three most recent saved words and a way into review.
 * It only shows words the player has already saved, and never the answer of a game that is
 * still being played (today's daily, an expired daily or a practice game), even if that word
 * was saved earlier: the word stays in My words, it is only left out of this preview.
 */
export function WordsCard({ theme }: { theme: Theme }) {
  const p = theme.palette;
  const m = useT();
  const language = useSettings((s) => playableGameLanguage(s.gameLanguage));
  const all = useWords((s) => s.words);
  // The chosen game language's collection only.
  const words = useMemo(() => all.filter((w) => w.language === language), [all, language]);
  const status = useWords((s) => s.status);
  const todayDaily = useLibrary((l) => l.todayDaily);
  const expiredDaily = useLibrary((l) => l.expiredDaily);
  const practice = useLibrary((l) => l.practice);
  const interfaceLanguage = useLanguage();
  const reviewable = useMemo(() => buildReviewQueue(words, (w) => resolver.hasContent(w, language, interfaceLanguage)).length, [words, language, interfaceLanguage]);
  const recent = useMemo(() => {
    const active: ActiveTarget[] = [todayDaily, expiredDaily, practice]
      .filter((g) => g !== null && g.status === 'playing')
      .map((g) => ({ target: g!.game.target, language: g!.game.language }));
    return spoilerSafeRecent(words, active, 3);
  }, [words, todayDaily, expiredDaily, practice]);
  if (status === 'loading') return null;

  if (words.length === 0) {
    return (
      <View style={[styles.card, styles.intro, { backgroundColor: p.surface, borderColor: p.line }]}>
        <View style={styles.mino} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden>
          <Mino expression="curious" size={56} scheme={theme.scheme} />
          <View style={[styles.minoBadge, { backgroundColor: p.primary }]}>
            <BookmarkIcon color={p.onPrimary} filled size={13} />
          </View>
        </View>
        <View style={styles.introText}>
          <Text style={[styles.title, { color: p.text }]} accessibilityRole="header" maxFontSizeMultiplier={1.4}>
            {m.home.words.title}
          </Text>
          <Text style={[styles.body, { color: p.text2 }]} maxFontSizeMultiplier={1.5}>
            {m.home.words.intro}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.card, { backgroundColor: p.surface, borderColor: p.line }]}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: p.text }]} accessibilityRole="header" maxFontSizeMultiplier={1.4}>
          {m.home.words.title}
        </Text>
        <Text style={[styles.count, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
          {m.home.words.saved(words.length)}
        </Text>
      </View>
      <View style={styles.chips}>
        {recent.map((w) => (
          <Pressable
            key={w.id}
            onPress={() => pushOnce(wordHref(w.word, w.language))}
            accessibilityRole="button"
            accessibilityLabel={m.home.words.chipA11y(w.word)}
            style={({ pressed }) => [styles.chip, { backgroundColor: p.primarySoft, opacity: pressed ? 0.75 : 1 }]}
          >
            <Text style={[styles.chipWord, { color: p.primaryInk }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
              {w.word}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.links}>
        {reviewable > 0 && (
          <Pressable onPress={() => pushOnce('/review')} accessibilityRole="button" accessibilityLabel={m.home.words.reviewA11y} style={styles.link} hitSlop={4}>
            <Text style={[styles.linkText, { color: p.primaryInk }]} maxFontSizeMultiplier={1.4}>
              {m.home.words.review}
            </Text>
            <ChevronRightIcon color={p.primaryInk} />
          </Pressable>
        )}
        <Pressable onPress={() => router.navigate('/words')} accessibilityRole="button" accessibilityLabel={m.home.words.seeAllA11y} style={styles.link} hitSlop={4}>
          <Text style={[styles.linkText, { color: p.primaryInk }]} maxFontSizeMultiplier={1.4}>
            {m.home.words.seeAll}
          </Text>
          <ChevronRightIcon color={p.primaryInk} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: RADIUS.lg, padding: SPACE[4], gap: SPACE[3] },
  intro: { flexDirection: 'row', alignItems: 'center' },
  mino: { width: 56, height: 60 },
  minoBadge: { position: 'absolute', right: -4, bottom: 0, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  introText: { flex: 1, gap: 2 },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  title: { ...TYPE.headline },
  count: { ...TYPE.caption },
  body: { ...TYPE.callout },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE[2] },
  chip: { borderRadius: RADIUS.pill, paddingHorizontal: 14, minHeight: 40, justifyContent: 'center', maxWidth: '100%' },
  chipWord: { fontFamily: FONT.word, fontSize: 18 },
  links: { flexDirection: 'row', justifyContent: 'flex-end', gap: SPACE[4] },
  link: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44 },
  linkText: { ...TYPE.label, fontSize: 15 },
});
