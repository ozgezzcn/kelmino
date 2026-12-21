import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { wordHref } from '@/features/words/wordHref';
import { ScreenHeader } from '@/components/ScreenHeader';
import { gameService, useLibrary } from '@/features/game/service';
import { createHistoryPager, type HistoryView } from '@/features/history/historyPager';
import { languageProfile, type GameLanguage } from '@/game/language';
import { formatUtcDate, useT, type Messages } from '@/i18n';
import type { HistoryEntry } from '@/persistence/gameRepository';
import { FONT, RADIUS, SPACE, TYPE } from '@/theme/tokens';
import { playableGameLanguage, useSettings } from '@/store/settingsStore';
import { useTheme, type Theme } from '@/theme/useTheme';
import { pushOnce } from '@/utils/navigation';

const PAGE = 30;
/** "16 Dec 2026" / "16 Ara 2026" from the UTC day (dailies use their puzzle day). */
function formatDay(entry: HistoryEntry, m: Messages): string {
  return formatUtcDate(m, entry.dailyDateUtc ?? entry.completedAtUtc.slice(0, 10));
}

function Row({ entry, theme, language }: { entry: HistoryEntry; theme: Theme; language: GameLanguage }) {
  const p = theme.palette;
  const m = useT();
  const h = m.history;
  const result = entry.expired ? h.expired : entry.won ? h.won : h.lost;
  // History lists the chosen game language's games: its own casing rules (IŞIK → ışık).
  const word = languageProfile(language).toLower(entry.word);
  const day = formatDay(entry, m);
  const badge = entry.expired
    ? { bg: p.surface2, text: p.text2, border: p.lineStrong }
    : entry.won
      ? { bg: theme.tile.correct.fill, text: theme.tile.correct.text, border: theme.tile.correct.fill }
      : { bg: p.lineStrong, text: p.text, border: p.lineStrong };
  const mode = entry.mode === 'daily' && entry.puzzleNumber ? m.common.dailyNumber(entry.puzzleNumber) : m.common.practice;
  const attempts = entry.won ? `${entry.attempts}/${entry.maxAttempts}` : `X/${entry.maxAttempts}`;
  return (
    <Pressable
      onPress={() => pushOnce(wordHref(word, language))}
      style={({ pressed }) => [styles.row, { backgroundColor: p.surface, borderColor: p.line }, pressed && { opacity: 0.7 }]}
      accessibilityRole="button"
      accessibilityHint={m.words.rowHint}
      accessibilityLabel={h.label(
        day,
        mode,
        entry.wordLength,
        `${result}${entry.expired ? `, ${entry.won ? h.solved : h.notSolved}` : ''}`,
        entry.won ? m.common.triesOf(entry.attempts, entry.maxAttempts) : h.allUsed,
        word,
      )}
    >
      <View style={styles.rowMain}>
        <Text style={[styles.word, { color: p.text }]} numberOfLines={1} adjustsFontSizeToFit>
          {word}
        </Text>
        <Text style={[styles.meta, { color: p.text2 }]} numberOfLines={2}>
          {day} · {mode} · {h.meta(entry.wordLength)}
        </Text>
      </View>
      <View style={styles.rowSide}>
        <View style={[styles.badge, { backgroundColor: badge.bg, borderColor: badge.border }]}>
          <Text style={[styles.badgeText, { color: badge.text }]}>{result}</Text>
        </View>
        <Text style={[styles.attempts, { color: p.text2 }]}>{attempts}</Text>
      </View>
    </Pressable>
  );
}

export default function HistoryScreen() {
  const theme = useTheme();
  const language = useSettings((s) => playableGameLanguage(s.gameLanguage));
  const m = useT();
  const insets = useSafeAreaInsets();
  const p = theme.palette;
  const resultsVersion = useLibrary((l) => l.resultsVersion);
  const [view, setView] = useState<HistoryView>({ language, entries: [], state: 'loading' });
  const pager = useRef<ReturnType<typeof createHistoryPager> | null>(null);

  useEffect(() => {
    const created = createHistoryPager((lang, after) => gameService.loadHistory(lang, after, PAGE), setView);
    pager.current = created;
    return () => {
      created.dispose();
      pager.current = null;
    };
  }, []);

  // First page, and again when the game language changes or a game finishes.
  useEffect(() => {
    pager.current?.reset(language);
  }, [language, resultsVersion]);

  // Rows are only ever shown under the language they were loaded for.
  const entries = view.language === language ? view.entries : [];
  const state = view.language === language ? view.state : 'loading';

  return (
    <View style={[styles.screen, { backgroundColor: p.bg, paddingTop: insets.top + SPACE[2], paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={styles.pad}>
        <ScreenHeader title={m.history.title} theme={theme} />
      </View>
      <FlatList
        data={entries}
        keyExtractor={(e) => e.id}
        renderItem={({ item }) => <Row entry={item} theme={theme} language={view.language} />}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + SPACE[6] }]}
        onEndReached={() => state === 'idle' && pager.current?.more()}
        onEndReachedThreshold={0.5}
        initialNumToRender={12}
        windowSize={7}
        ListEmptyComponent={
          state === 'loading' ? undefined : (
            <Text style={[styles.empty, { color: p.text2 }]}>
              {state === 'error' ? m.history.unavailable : m.history.empty}
            </Text>
          )
        }
        ListFooterComponent={
          entries.length === 0 ? undefined : state === 'idle' ? (
            <ActivityIndicator color={p.primary} style={styles.spinner} />
          ) : state === 'error' ? (
            // A later page failed: the rows already shown stay; say so and offer to continue.
            <View style={styles.pageError} accessibilityLiveRegion="polite">
              <Text style={[styles.empty, styles.pageErrorText, { color: p.text2 }]}>{m.history.unavailable}</Text>
              <Pressable
                onPress={() => pager.current?.more()}
                accessibilityRole="button"
                hitSlop={8}
                style={({ pressed }) => [styles.retry, { borderColor: p.lineStrong }, pressed && { opacity: 0.7 }]}
              >
                <Text style={[styles.retryText, { color: p.text }]}>{m.common.tryAgain}</Text>
              </Pressable>
            </View>
          ) : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: SPACE[4] },
  list: { paddingHorizontal: SPACE[4], paddingTop: SPACE[3], gap: SPACE[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE[3], borderRadius: RADIUS.md, borderWidth: 1, paddingVertical: SPACE[3], paddingHorizontal: SPACE[4] },
  rowMain: { flex: 1, gap: 2 },
  word: { fontFamily: FONT.word, fontSize: 22, lineHeight: 28 },
  meta: { ...TYPE.caption },
  rowSide: { alignItems: 'flex-end', gap: 4 },
  badge: { borderRadius: RADIUS.pill, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 2 },
  badgeText: { ...TYPE.label },
  attempts: { ...TYPE.caption, fontVariant: ['tabular-nums'] },
  empty: { ...TYPE.callout, textAlign: 'center', marginTop: SPACE[7] },
  spinner: { marginVertical: SPACE[4] },
  pageError: { alignItems: 'center', gap: SPACE[3], marginVertical: SPACE[4] },
  pageErrorText: { marginTop: 0 },
  retry: { minHeight: 44, justifyContent: 'center', borderRadius: RADIUS.pill, borderWidth: 1, paddingHorizontal: SPACE[5] },
  retryText: { ...TYPE.label },
});
