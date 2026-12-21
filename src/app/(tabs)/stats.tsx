import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FlameIcon, FlameOutlineIcon, HistoryIcon, TrophyIcon } from '@/components/icons';
import { Mino } from '@/components/Mino';
import { ScreenHeader } from '@/components/ScreenHeader';
import { TactileButton } from '@/components/TactileButton';
import { gameService, useLibrary } from '@/features/game/service';
import { Distribution, FilterTabs, LengthTable, Section, StatTile, WeekStrip } from '@/features/stats/StatsParts';
import type { GameLanguage } from '@/game/language';
import type { Statistics, StatsFilter } from '@/game/statistics';
import { useT } from '@/i18n';
import { playableGameLanguage, useSettings } from '@/store/settingsStore';
import { RADIUS, SPACE, TYPE } from '@/theme/tokens';
import { useReduceMotion } from '@/theme/useReduceMotion';
import { useTheme, type Theme } from '@/theme/useTheme';
import { pushOnce } from '@/utils/navigation';

function StreakCard({ label, value, kind, theme }: { label: string; value: number; kind: 'current' | 'best'; theme: Theme }) {
  const p = theme.palette;
  const m = useT();
  const strong = kind === 'current' && value > 0;
  return (
    <View
      style={[styles.streak, { backgroundColor: strong ? p.streakSoft : p.surface, borderColor: strong ? p.streakSoft : p.line }]}
      accessible
      accessibilityLabel={m.stats.streakA11y(label, value)}
    >
      <View style={[styles.streakIcon, { backgroundColor: strong ? p.surface : kind === 'best' ? p.primarySoft : p.surface2 }]}>
        {kind === 'current' ? (
          value > 0 ? <FlameIcon color={p.streakInk} inner={p.accent} size={26} /> : <FlameOutlineIcon color={p.text3} size={26} />
        ) : (
          <TrophyIcon color={p.primary} inner={p.accent} size={26} />
        )}
      </View>
      <Text style={[styles.streakValue, { color: strong ? p.streakInk : p.text }]} maxFontSizeMultiplier={1.3}>
        {m.common.number(value)}
      </Text>
      <Text style={[styles.streakLabel, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
        {label}
      </Text>
    </View>
  );
}

function EmptyState({ theme }: { theme: Theme }) {
  const p = theme.palette;
  const m = useT();
  const play = async () => {
    const result = await gameService.openDaily();
    if (result !== 'opened' && (await gameService.startPractice(5)) !== 'opened') return;
    pushOnce('/play');
  };
  return (
    <View style={[styles.empty, { backgroundColor: p.surface, borderColor: p.line }]}>
      <Mino expression="encouraging" size={136} scheme={theme.scheme} />
      <Text style={[styles.emptyTitle, { color: p.text }]}>{m.stats.emptyTitle}</Text>
      <Text style={[styles.emptyText, { color: p.text2 }]}>
        {m.stats.emptyBody}
      </Text>
      <TactileButton label={m.stats.emptyCta} theme={theme} onPress={() => void play()} style={styles.emptyButton} />
    </View>
  );
}

export default function StatsScreen() {
  const theme = useTheme();
  const m = useT();
  const s = m.stats;
  const reduced = useReduceMotion();
  const insets = useSafeAreaInsets();
  const p = theme.palette;
  const [filter, setFilter] = useState<StatsFilter>('overall');
  const resultsVersion = useLibrary((l) => l.resultsVersion);
  // The tabs stay mounted: a game-language change must reload this language's statistics.
  const gameLanguage = useSettings((st) => playableGameLanguage(st.gameLanguage));
  const [loaded, setLoaded] = useState<{ language: GameLanguage; stats: Statistics | null; hasAny: boolean } | null>(null);
  // Numbers of the previous game language are never shown under the new one.
  const stats = loaded && loaded.language === gameLanguage ? loaded.stats : 'loading';
  const hasAny = loaded?.hasAny ?? true;

  useEffect(() => {
    let live = true;
    void (async () => {
      const [current, overall] = await Promise.all([gameService.loadStatistics(filter), gameService.loadStatistics('overall')]);
      if (live) setLoaded({ language: gameLanguage, stats: current, hasAny: (overall?.played ?? 0) > 0 });
    })().catch(() => live && setLoaded({ language: gameLanguage, stats: null, hasAny: true }));
    return () => {
      live = false;
    };
  }, [filter, resultsVersion, gameLanguage]);

  let body: React.ReactNode = null;
  if (stats === null) {
    body = <Text style={[styles.note, { color: p.text2 }]}>{s.unavailable}</Text>;
  } else if (stats !== 'loading' && !hasAny) {
    body = <EmptyState theme={theme} />;
  } else if (stats !== 'loading') {
    const avg = stats.averageGuesses;
    const average = avg === null ? '–' : Number.isInteger(avg) ? m.common.number(avg) : m.common.decimal(avg);
    body = (
      <>
        <View style={styles.row}>
          <StreakCard label={s.current} value={stats.streak.current} kind="current" theme={theme} />
          <StreakCard label={s.best} value={stats.streak.best} kind="best" theme={theme} />
        </View>
        <Text style={[styles.caption, { color: p.text3 }]}>{s.streakNote}</Text>
        <FilterTabs value={filter} onChange={setFilter} theme={theme} />
        <Animated.View key={filter} entering={reduced ? undefined : FadeIn.duration(220)} style={styles.filtered}>
        <View style={styles.row}>
          <StatTile value={m.common.number(stats.played)} label={s.played} theme={theme} />
          <StatTile value={m.common.percent(stats.winRate)} label={s.winRate} theme={theme} />
          <StatTile value={m.common.number(stats.won)} label={s.wins} theme={theme} />
          <StatTile value={average} label={s.avg} theme={theme} />
        </View>
        <Section title={s.distribution} theme={theme}>
          {stats.won === 0 ? (
            <Text style={[styles.note, { color: p.text2 }]}>{s.distributionEmpty}</Text>
          ) : (
            <Distribution rows={stats.distribution} top={stats.topAttempts} theme={theme} reduced={reduced} />
          )}
        </Section>
        <Section title={s.week} theme={theme}>
          <WeekStrip week={stats.week} theme={theme} filter={filter} />
        </Section>
        <Section title={s.byLength} theme={theme}>
          <LengthTable rows={stats.byLength} theme={theme} />
        </Section>
        {(stats.hints.offered > 0 || stats.hints.dailyWinsAssisted + stats.hints.dailyWinsUnassisted > 0) && (
          <Section title={s.hintsTitle} theme={theme}>
            <View
              style={styles.row}
              accessible
              accessibilityLabel={s.hintsA11y(stats.hints.dailyWinsUnassisted, stats.hints.dailyWinsAssisted, stats.hints.rate === null ? '–' : s.hintRateValue(stats.hints.rate))}
            >
              <StatTile value={m.common.number(stats.hints.dailyWinsUnassisted)} label={s.dailyUnassisted} theme={theme} />
              <StatTile value={m.common.number(stats.hints.dailyWinsAssisted)} label={s.dailyAssisted} theme={theme} />
              <StatTile value={stats.hints.rate === null ? '–' : s.hintRateValue(stats.hints.rate)} label={s.hintRate} theme={theme} />
            </View>
            <Text style={[styles.caption, { color: p.text3 }]}>{s.hintsNote}</Text>
          </Section>
        )}
        <Text style={[styles.caption, { color: p.text3 }]}>
          {s.footnote(stats.dailyCompleted, stats.practiceCompleted)}
        </Text>
        </Animated.View>
      </>
    );
  }

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + SPACE[2], paddingBottom: SPACE[6], paddingLeft: insets.left + SPACE[4], paddingRight: insets.right + SPACE[4] },
      ]}
    >
      <ScreenHeader
        title={s.title}
        theme={theme}
        back={false}
        right={
          <Pressable
            onPress={() => pushOnce('/history')}
            accessibilityRole="button"
            accessibilityLabel={s.history}
            hitSlop={4}
            style={({ pressed }) => [styles.historyButton, { backgroundColor: pressed ? p.surface2 : p.surface, borderColor: p.line }]}
          >
            <HistoryIcon color={p.text} size={22} />
          </Pressable>
        }
      />
      {body}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: SPACE[3], maxWidth: 560, width: '100%', alignSelf: 'center' },
  filtered: { gap: SPACE[3] },
  historyButton: { width: 44, height: 44, borderRadius: RADIUS.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  streakIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginBottom: SPACE[1] },
  row: { flexDirection: 'row', gap: SPACE[2] },
  streak: { flex: 1, borderRadius: RADIUS.lg, borderWidth: 1, paddingVertical: SPACE[4], alignItems: 'center' },
  streakValue: { ...TYPE.display, fontVariant: ['tabular-nums'] },
  streakLabel: { ...TYPE.label },
  caption: { ...TYPE.caption, textAlign: 'center' },
  note: { ...TYPE.callout },
  empty: { borderRadius: RADIUS.xl, borderWidth: 1, padding: SPACE[6], paddingTop: SPACE[7], alignItems: 'center', gap: SPACE[3], marginTop: SPACE[4] },
  emptyTitle: { ...TYPE.title2 },
  emptyText: { ...TYPE.body, textAlign: 'center' },
  emptyButton: { alignSelf: 'stretch', marginTop: SPACE[2] },
});
