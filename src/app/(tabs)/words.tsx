import { router } from 'expo-router';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { wordHref } from '@/features/words/wordHref';
import { CardsIcon, ChevronRightIcon, CloseIcon, SearchIcon, SortIcon } from '@/components/icons';
import { MinoAnimated } from '@/components/MinoAnimated';
import { TactileButton } from '@/components/TactileButton';
import { displayDefinition } from '@/features/learning/learningData';
import { resolver } from '@/features/learning/resolver';
import { SpeakerButton } from '@/features/learning/SpeakerButton';
import { countByStatus, filterWords, type SortOrder, type StatusFilter } from '@/features/words/collection';
import { buildReviewQueue } from '@/features/words/review';
import { useWords } from '@/features/words/service';
import { StatusMark } from '@/features/words/StatusMark';
import { useLanguage, useT, type Messages } from '@/i18n';
import type { SavedWord } from '@/persistence/wordsRepository';
import { playableGameLanguage, useSettings } from '@/store/settingsStore';
import { FONT, RADIUS, SPACE, TYPE } from '@/theme/tokens';
import { useReduceMotion } from '@/theme/useReduceMotion';
import { useTheme, type Theme } from '@/theme/useTheme';
import { HOME_HREF, pushOnce } from '@/utils/navigation';

const FILTERS: readonly StatusFilter[] = ['all', 'saved', 'learning', 'mastered'];
const filterLabel = (f: StatusFilter, m: Messages) => (f === 'all' ? m.words.all : m.words.status[f]);

function WordRow({ item, theme }: { item: SavedWord; theme: Theme }) {
  const p = theme.palette;
  const m = useT();
  const interfaceLanguage = useLanguage();
  const entry = resolver.resolve(item.word, item.language, interfaceLanguage);
  const sense = entry?.primaryDefinition ?? null;
  const translation = entry?.translations[0]?.text ?? null;
  const pos = entry?.partOfSpeech ? (m.words.pos[entry.partOfSpeech] ?? entry.partOfSpeech) : null;
  return (
    <View style={[styles.row, { backgroundColor: p.surface, borderColor: p.line }]}>
      <Pressable
        onPress={() => pushOnce(wordHref(item.word, item.language))}
        accessibilityRole="button"
        accessibilityLabel={m.words.rowA11y(item.word, pos, m.words.status[item.status])}
        accessibilityHint={m.words.rowHint}
        style={({ pressed }) => [styles.rowMain, pressed && { opacity: 0.7 }]}
      >
        <View style={styles.rowTop}>
          <Text style={[styles.rowWord, { color: p.text }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
            {item.word}
          </Text>
          {pos && (
            <Text style={[styles.rowPos, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
              {pos}
            </Text>
          )}
        </View>
        {translation && (
          <Text style={[styles.rowTranslation, { color: p.text }]} numberOfLines={1} maxFontSizeMultiplier={1.5}>
            {translation}
          </Text>
        )}
        {(sense || !translation) && (
          <Text style={[styles.rowDef, { color: p.text2 }]} numberOfLines={translation ? 1 : 2} maxFontSizeMultiplier={1.5}>
            {sense ? displayDefinition(sense.definition) : m.words.noDefinition}
          </Text>
        )}
        <View style={styles.rowBottom}>
          <StatusMark status={item.status} theme={theme} />
          <ChevronRightIcon color={p.text3} />
        </View>
      </Pressable>
      <SpeakerButton word={item.word} language={item.language} theme={theme} size={44} />
    </View>
  );
}

function EmptyCollection({ theme, reduced }: { theme: Theme; reduced: boolean }) {
  const p = theme.palette;
  const m = useT();
  return (
    <View style={[styles.empty, { backgroundColor: p.surface, borderColor: p.line }]}>
      <MinoAnimated expression="curious" size={124} scheme={theme.scheme} reactKey="words-empty" reduced={reduced} />
      <Text style={[styles.emptyTitle, { color: p.text }]} accessibilityRole="header" maxFontSizeMultiplier={1.4}>
        {m.words.emptyTitle}
      </Text>
      <Text style={[styles.emptyText, { color: p.text2 }]} maxFontSizeMultiplier={1.5}>
        {m.words.emptyBody}
      </Text>
      <TactileButton label={m.words.emptyCta} theme={theme} onPress={() => router.navigate(HOME_HREF)} style={styles.emptyButton} />
    </View>
  );
}

export default function WordsScreen() {
  const theme = useTheme();
  const m = useT();
  const p = theme.palette;
  const reduced = useReduceMotion();
  const insets = useSafeAreaInsets();
  const language = useSettings((s) => playableGameLanguage(s.gameLanguage));
  const all = useWords((s) => s.words);
  // My words shows the chosen game language's collection; the other one is kept untouched.
  const words = useMemo(() => all.filter((w) => w.language === language), [all, language]);
  const status = useWords((s) => s.status);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  // Chip positions in the sideways filter row: a chosen chip is scrolled fully into view.
  const filterScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const chipFrames = useRef(new Map<StatusFilter, { x: number; width: number }>());
  const filterWidth = useRef(0);
  const filterOffset = useRef(0);
  const chooseFilter = (f: StatusFilter) => {
    setFilter(f);
    const frame = chipFrames.current.get(f);
    if (!frame) return;
    // Smallest move that shows the whole chip: never scroll a chip that is already in view.
    const min = frame.x + frame.width - filterWidth.current + SPACE[2];
    const max = frame.x - SPACE[2];
    const x = Math.max(0, Math.min(max, Math.max(min, filterOffset.current)));
    if (x !== filterOffset.current) filterScroll.current?.scrollTo({ x, animated: !reduced });
  };
  const [sort, setSort] = useState<SortOrder>('recent');
  const interfaceLanguage = useLanguage();
  const visible = useMemo(
    () => filterWords(words, { query, status: filter, sort, language, interfaceLanguage, translationOf: (w) => resolver.translationText(w, language, interfaceLanguage) }),
    [words, query, filter, sort, language, interfaceLanguage],
  );
  const counts = useMemo(() => countByStatus(words), [words]);
  const reviewable = useMemo(() => buildReviewQueue(words, (w) => resolver.hasContent(w, language, interfaceLanguage)).length, [words, language, interfaceLanguage]);

  const header = (
    <View style={styles.headerBlock}>
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: p.text }]} accessibilityRole="header" maxFontSizeMultiplier={1.35}>
          {m.words.title}
        </Text>
        <Text style={[styles.count, { color: p.text2 }]} maxFontSizeMultiplier={1.35} accessibilityLabel={m.words.countA11y(words.length)}>
          {m.words.count(words.length)}
        </Text>
      </View>
      {status === 'unavailable' && (
        <Text style={[styles.notice, { backgroundColor: p.surface2, color: p.text }]} accessibilityLiveRegion="polite">
          {m.words.unavailable}
        </Text>
      )}
      {words.length > 0 && (
        <>
          {reviewable > 0 && (
            <TactileButton
              label={m.words.review}
              theme={theme}
              variant="accent"
              icon={<CardsIcon color={p.onAccent} />}
              onPress={() => pushOnce('/review')}
              accessibilityHint={m.words.reviewHint(Math.min(10, reviewable))}
            />
          )}
          <View style={[styles.search, { backgroundColor: p.surface, borderColor: p.lineStrong }]}>
            <SearchIcon color={p.text2} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={m.words.search}
              placeholderTextColor={p.text3}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              returnKeyType="search"
              accessibilityLabel={m.words.search}
              style={[styles.searchInput, { color: p.text }]}
              maxFontSizeMultiplier={1.4}
            />
            {query !== '' && (
              <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel={m.words.clearSearch} hitSlop={8}>
                <CloseIcon color={p.text2} size={18} />
              </Pressable>
            )}
          </View>
          <View style={styles.filterRow}>
            {/* One line that scrolls sideways: long labels ("Öğreniyorum") never wrap or get cut. */}
            <ScrollView
              ref={filterScroll}
              horizontal
              showsHorizontalScrollIndicator={false}
              onLayout={(e) => (filterWidth.current = e.nativeEvent.layout.width)}
              onScroll={(e) => (filterOffset.current = e.nativeEvent.contentOffset.x)}
              scrollEventThrottle={32}
              style={styles.filterScroll}
              contentContainerStyle={styles.filters}
              accessibilityRole="tablist"
              accessibilityLabel={m.words.filters}
            >
              {FILTERS.map((f) => {
                const on = f === filter;
                return (
                  <Pressable
                    key={f}
                    onPress={() => chooseFilter(f)}
                    onLayout={(e) => chipFrames.current.set(f, { x: e.nativeEvent.layout.x, width: e.nativeEvent.layout.width })}
                    accessibilityRole="tab"
                    aria-selected={on}
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={m.words.filterA11y(filterLabel(f, m), counts[f])}
                    style={[styles.chip, on ? { backgroundColor: p.primary, borderColor: p.primary } : { backgroundColor: p.surface, borderColor: p.lineStrong }]}
                  >
                    <Text style={[styles.chipText, { color: on ? p.onPrimary : p.text }]} maxFontSizeMultiplier={1.3} numberOfLines={1}>
                      {filterLabel(f, m)} {m.common.number(counts[f])}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Pressable
              onPress={() => setSort((s) => (s === 'recent' ? 'alphabetical' : 'recent'))}
              accessibilityRole="button"
              accessibilityLabel={m.words.sortA11y(sort === 'recent' ? m.words.sortRecentLong : m.words.sortAzLong)}
              style={[styles.sort, { borderColor: p.lineStrong, backgroundColor: p.surface }]}
            >
              <SortIcon color={p.text} />
              <Text style={[styles.sortText, { color: p.text }]} maxFontSizeMultiplier={1.3}>
                {sort === 'recent' ? m.words.sortRecent : m.words.sortAz}
              </Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );

  return (
    <View style={[styles.screen, { backgroundColor: p.bg, paddingTop: insets.top }]}>
      <FlatList
        data={visible}
        keyExtractor={(w) => w.id}
        renderItem={({ item }) => (
          <Animated.View entering={reduced ? undefined : FadeIn.duration(180)} layout={reduced ? undefined : LinearTransition.duration(200)}>
            <WordRow item={item} theme={theme} />
          </Animated.View>
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          words.length === 0 ? (
            status !== 'ready' ? undefined : <EmptyCollection theme={theme} reduced={reduced} />
          ) : (
            <Text style={[styles.noMatch, { color: p.text2 }]} accessibilityLiveRegion="polite">
              {query ? m.words.noMatch(query.trim()) : m.words.noneInFilter(filterLabel(filter, m))}
            </Text>
          )
        }
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { paddingHorizontal: SPACE[4], paddingBottom: SPACE[6], gap: SPACE[3], width: '100%', maxWidth: 600, alignSelf: 'center' },
  headerBlock: { gap: SPACE[3], paddingTop: SPACE[2], paddingBottom: SPACE[1] },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', minHeight: 52, paddingTop: 8 },
  title: { ...TYPE.title1 },
  count: { ...TYPE.callout },
  notice: { ...TYPE.callout, borderRadius: RADIUS.md, padding: SPACE[3] },
  search: { flexDirection: 'row', alignItems: 'center', gap: SPACE[2], borderWidth: 1, borderRadius: RADIUS.md, paddingHorizontal: SPACE[3], minHeight: 48 },
  searchInput: { flex: 1, ...TYPE.body, paddingVertical: 10 },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE[2] },
  filterScroll: { flex: 1, flexGrow: 1 },
  filters: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: SPACE[1] },
  chip: { borderWidth: 1, borderRadius: RADIUS.pill, paddingHorizontal: 12, minHeight: 36, justifyContent: 'center' },
  chipText: { ...TYPE.label },
  sort: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: RADIUS.pill, paddingHorizontal: 10, minHeight: 36 },
  sortText: { ...TYPE.label },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE[3], borderWidth: 1, borderRadius: RADIUS.lg, paddingLeft: SPACE[4], paddingRight: SPACE[3], paddingVertical: SPACE[3] },
  rowMain: { flex: 1, gap: 4 },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', gap: SPACE[2] },
  rowWord: { fontFamily: FONT.word, fontSize: 24, lineHeight: 30, flexShrink: 1 },
  rowPos: { ...TYPE.caption, fontStyle: 'italic' },
  rowDef: { ...TYPE.callout },
  rowTranslation: { ...TYPE.callout, fontFamily: FONT.bodySemiBold },
  rowBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  empty: { alignItems: 'center', gap: SPACE[3], borderWidth: 1, borderRadius: RADIUS.xl, padding: SPACE[6], marginTop: SPACE[2] },
  emptyTitle: { ...TYPE.title2, textAlign: 'center' },
  emptyText: { ...TYPE.body, textAlign: 'center' },
  emptyButton: { alignSelf: 'stretch', marginTop: SPACE[2] },
  noMatch: { ...TYPE.body, textAlign: 'center', paddingVertical: SPACE[6] },
});
