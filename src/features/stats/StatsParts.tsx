import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import type { DistributionRow, LengthStats, StatsFilter, WeekDay } from '@/game/statistics';
import { useT, type Messages } from '@/i18n';
import { RADIUS, SPACE, TYPE } from '@/theme/tokens';

import { barPercent } from './bars';
import type { Theme } from '@/theme/useTheme';

const FILTERS: readonly StatsFilter[] = ['overall', 'daily', 'practice'];

export function FilterTabs({ value, onChange, theme }: { value: StatsFilter; onChange(v: StatsFilter): void; theme: Theme }) {
  const p = theme.palette;
  const m = useT();
  return (
    <View style={[styles.tabs, { backgroundColor: p.surface2, borderColor: p.line }]} accessibilityRole="tablist" accessibilityLabel={m.stats.filterA11y}>
      {FILTERS.map((f) => {
        const on = f === value;
        return (
          <Pressable
            key={f}
            onPress={() => onChange(f)}
            accessibilityRole="tab"
            aria-selected={on}
            accessibilityState={{ selected: on }}
            style={[styles.tab, on && { backgroundColor: p.surface, borderColor: p.line, borderWidth: 1 }]}
          >
            <Text style={[styles.tabText, { color: on ? p.primaryInk : p.text2 }]} numberOfLines={1}>{m.stats.filters[f]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Section({ title, children, theme }: { title: string; children: React.ReactNode; theme: Theme }) {
  const p = theme.palette;
  return (
    <View style={[styles.section, { backgroundColor: p.surface, borderColor: p.line }]}>
      <Text style={[styles.sectionTitle, { color: p.text }]} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

export function StatTile({ value, label, theme }: { value: string; label: string; theme: Theme }) {
  const p = theme.palette;
  return (
    <View style={[styles.tile, { backgroundColor: p.surface2 }]} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.tileValue, { color: p.text }]} maxFontSizeMultiplier={1.4} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={[styles.tileLabel, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
        {label}
      </Text>
    </View>
  );
}

/** Same hue for every bar; the top row is solid, the others are a lighter tint of it (still clearly above the track). */
function Bar({ share, delay, color, faded, reduced }: { share: number; delay: number; color: string; faded: boolean; reduced: boolean }) {
  const progress = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    progress.value = reduced ? 1 : withDelay(delay, withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) }));
  }, [progress, delay, reduced, share]);
  const style = useAnimatedStyle(() => ({ width: `${Math.max(share * 100 * progress.value, 0)}%` }));
  return <Animated.View style={[styles.barFill, { backgroundColor: color, opacity: faded ? 0.42 : 1 }, style]} />;
}

/** Horizontal bars, wins only. One hue; the most frequent row is the strong one. */
export function Distribution({ rows, top, theme, reduced }: { rows: readonly DistributionRow[]; top: number | null; theme: Theme; reduced: boolean }) {
  const p = theme.palette;
  const m = useT();
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <View style={styles.dist}>
      {rows.map((r, i) => {
        const highlight = r.attempts === top;
        return (
          <View
            key={r.attempts}
            style={styles.distRow}
            accessible
            accessibilityLabel={m.stats.distributionRow(r.attempts, r.count, highlight)}
          >
            <Text style={[styles.distLabel, { color: p.text2 }]}>{r.attempts}</Text>
            <View style={[styles.barTrack, { backgroundColor: p.surface2 }]}>
              {r.count > 0 && (
                <Bar share={barPercent(r.count, max, 4) / 100} delay={i * 45} color={p.primary} faded={!highlight} reduced={reduced} />
              )}
            </View>
            <Text style={[styles.distCount, { color: highlight ? p.text : p.text2 }, highlight && styles.distCountStrong]}>{r.count}</Text>
          </View>
        );
      })}
    </View>
  );
}

const countLabel = (filter: StatsFilter, m: Messages) =>
  filter === 'overall' ? m.stats.scopeAll : filter === 'daily' ? m.stats.scopeDaily : m.stats.scopePractice;
const STATE_SYMBOL: Record<WeekDay['state'], string> = { won: '✓', lost: '✕', missed: '–', today: '•', upcoming: '' };

/** Monday–Sunday (UTC). Each state has its own symbol as well as its colour. */
export function WeekStrip({ week, theme, filter }: { week: readonly WeekDay[]; theme: Theme; filter: StatsFilter }) {
  const p = theme.palette;
  const m = useT();
  const look = (d: WeekDay) => {
    switch (d.state) {
      case 'won':
        return { bg: theme.tile.correct.fill, border: theme.tile.correct.fill, text: theme.tile.correct.text };
      case 'lost':
        return { bg: p.lineStrong, border: p.lineStrong, text: p.text };
      case 'today':
        return { bg: p.surface, border: p.primary, text: p.primary };
      case 'missed':
        return { bg: p.surface2, border: p.line, text: p.text2 };
      default:
        return { bg: 'transparent', border: p.line, text: p.text3 };
    }
  };
  return (
    <View>
      <View style={styles.week}>
        {week.map((d, i) => {
          const c = look(d);
          return (
            <View
              key={d.dateUtc}
              style={styles.weekDay}
              accessible
              accessibilityLabel={m.stats.weekDayA11y(m.dates.weekdays[i] ?? '', d.isToday, m.stats.weekState[d.state], d.games, countLabel(filter, m))}
            >
              <Text style={[styles.weekLetter, { color: d.isToday ? p.text : p.text2 }, d.isToday && styles.weekLetterToday]}>{m.dates.weekdayLetters[i]}</Text>
              <View
                style={[
                  styles.weekDot,
                  { backgroundColor: c.bg, borderColor: c.border, borderWidth: d.isToday ? 2 : 1, borderStyle: d.state === 'upcoming' ? 'dashed' : 'solid' },
                ]}
              >
                <Text style={[styles.weekSymbol, { color: c.text }]}>{STATE_SYMBOL[d.state]}</Text>
              </View>
              <Text style={[styles.weekGames, { color: p.text3 }]}>{d.games > 0 ? d.games : ' '}</Text>
            </View>
          );
        })}
      </View>
      <Text style={[styles.legend, { color: p.text2 }]} importantForAccessibility="no">
        {m.stats.weekLegend}{'\n'}{m.stats.weekNumbers(countLabel(filter, m))}
      </Text>
    </View>
  );
}

export function LengthTable({ rows, theme }: { rows: readonly LengthStats[]; theme: Theme }) {
  const p = theme.palette;
  const m = useT();
  const played = rows.filter((r) => r.played > 0);
  if (played.length === 0) {
    return <Text style={[styles.empty, { color: p.text2 }]}>{m.stats.filterEmpty}</Text>;
  }
  return (
    <View style={styles.lengths}>
      {rows.map((r) => (
        <View
          key={r.wordLength}
          style={styles.lengthRow}
          accessible
          accessibilityLabel={r.played === 0 ? m.stats.lengthA11yNone(r.wordLength) : m.stats.lengthA11y(r.wordLength, r.played, r.winRate)}
        >
          <Text style={[styles.lengthLabel, { color: p.text }]}>{m.common.letters(r.wordLength)}</Text>
          {r.played === 0 ? (
            <Text style={[styles.lengthMeta, styles.grow, { color: p.text3 }]}>{m.stats.notPlayed}</Text>
          ) : (
            <>
              <View style={[styles.lengthTrack, { backgroundColor: p.surface2 }]}>
                {r.winRate > 0 && (
                  <View style={[styles.lengthFill, { width: `${barPercent(r.winRate, 100)}%`, backgroundColor: theme.tile.correct.fill }]} />
                )}
              </View>
              <Text style={[styles.lengthMeta, { color: p.text2 }]}>
                {m.stats.lengthValue(r.played, r.winRate)}
              </Text>
            </>
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', borderRadius: RADIUS.sm, borderWidth: 1, padding: 3 },
  tab: { flex: 1, minHeight: 40, borderRadius: RADIUS.xs, alignItems: 'center', justifyContent: 'center' },
  tabText: { ...TYPE.label },
  section: { borderRadius: RADIUS.lg, borderWidth: 1, padding: SPACE[4], gap: SPACE[3] },
  sectionTitle: { ...TYPE.headline },
  tile: { flex: 1, borderRadius: RADIUS.md, paddingVertical: SPACE[3], paddingHorizontal: SPACE[2], alignItems: 'center', gap: 2 },
  tileValue: { ...TYPE.title2 },
  tileLabel: { ...TYPE.caption, textAlign: 'center' },
  dist: { gap: 6 },
  distRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE[2], minHeight: 24 },
  distLabel: { ...TYPE.label, width: 14, textAlign: 'center' },
  barTrack: { flex: 1, height: 22, borderRadius: 6, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 6 },
  distCount: { ...TYPE.label, minWidth: 24, textAlign: 'right', fontVariant: ['tabular-nums'] },
  distCountStrong: { fontFamily: TYPE.headline.fontFamily },
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  weekDay: { alignItems: 'center', gap: 4, flex: 1 },
  weekLetter: { ...TYPE.caption },
  weekLetterToday: { fontFamily: TYPE.label.fontFamily },
  weekDot: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  weekSymbol: { ...TYPE.label, fontSize: 15 },
  weekGames: { ...TYPE.caption, minHeight: 16 },
  legend: { ...TYPE.caption, marginTop: SPACE[2], textAlign: 'center' },
  lengths: { gap: SPACE[2] },
  lengthRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE[2], minHeight: 24 },
  lengthLabel: { ...TYPE.label, width: 72 },
  lengthTrack: { flex: 1, height: 10, borderRadius: 5, overflow: 'hidden' },
  lengthFill: { height: '100%', borderRadius: 5 },
  lengthMeta: { ...TYPE.caption, minWidth: 92, textAlign: 'right', fontVariant: ['tabular-nums'] },
  empty: { ...TYPE.callout },
  grow: { flex: 1 },
});
