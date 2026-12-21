import { StyleSheet, Text, View } from 'react-native';

import { FeedbackMark } from '@/components/FeedbackMark';
import { attemptsForLength, DAILY_WORD_LENGTH } from '@/game/rules';
import type { LetterFeedback } from '@/game/types';
import { useT } from '@/i18n';
import { FONT, RADIUS, SPACE, TYPE } from '@/theme/tokens';
import type { Theme } from '@/theme/useTheme';

function ExampleTile({ letter, state, theme, size = 34 }: { letter: string; state: LetterFeedback; theme: Theme; size?: number }) {
  const c = theme.tile[state];
  return (
    <View style={[styles.example, { width: size, height: size, backgroundColor: c.fill, borderBottomColor: c.edge }]}>
      <Text style={[styles.exampleLetter, { color: c.text }]} allowFontScaling={false}>
        {letter}
      </Text>
      {theme.accessible && <FeedbackMark state={state} size={9} color={c.text} inset={2} />}
    </View>
  );
}

const FEEDBACK: readonly { state: LetterFeedback; letter: string }[] = [
  { state: 'correct', letter: 'L' },
  { state: 'present', letter: 'E' },
  { state: 'absent', letter: 'X' },
];

/** Tile colours explained; follows colour-blind mode (orange/blue plus shape marks). */
export function TileFeedback({ theme }: { theme: Theme }) {
  const p = theme.palette;
  const m = useT();
  return (
    <View style={styles.list}>
      {FEEDBACK.map((f) => {
        const [title, detail] = m.help.colours[f.state];
        return (
          <View key={f.state} style={styles.legend} accessible accessibilityLabel={`${title}. ${detail}`}>
            <ExampleTile letter={f.letter} state={f.state} theme={theme} />
            <View style={styles.grow}>
              <Text style={[styles.strong, { color: p.text }]}>{title}</Text>
              <Text style={[styles.body, { color: p.text2 }]}>{detail}</Text>
            </View>
          </View>
        );
      })}
      <Text style={[styles.body, { color: p.text2 }]}>
        {m.help.repeated}
        {theme.accessible ? ` ${m.help.colourBlindNote}` : ''}
      </Text>
    </View>
  );
}

/** The rules in a few short sections. */
export function HowToPlay({ theme, compact = false }: { theme: Theme; compact?: boolean }) {
  const p = theme.palette;
  const m = useT();
  const h = m.help;
  const groups = [
    [3, 6],
    [7, 8],
    [9, 10],
  ].map(([a, b]) => ({ range: h.range(a as number, b as number), tries: attemptsForLength(a as number) }));
  return (
    <View style={styles.list}>
      <Text style={[styles.body, { color: p.text2 }]}>
        {h.intro}
      </Text>
      <TileFeedback theme={theme} />
      {!compact && (
        <>
          <Text style={[styles.heading, { color: p.text }]} accessibilityRole="header">{h.triesTitle}</Text>
          <View style={[styles.table, { borderColor: p.line }]}>
            {groups.map((g) => (
              <View key={g.range} style={[styles.tableRow, { borderColor: p.line }]}>
                <Text style={[styles.body, { color: p.text }]}>{g.range}</Text>
                <Text style={[styles.strong, { color: p.text }]}>{m.common.tries(g.tries)}</Text>
              </View>
            ))}
          </View>
          <Text style={[styles.heading, { color: p.text }]} accessibilityRole="header">{h.dailyTitle}</Text>
          <Text style={[styles.body, { color: p.text2 }]}>
            {h.dailyBody(DAILY_WORD_LENGTH)}
          </Text>
          <Text style={[styles.heading, { color: p.text }]} accessibilityRole="header">{h.practiceTitle}</Text>
          <Text style={[styles.body, { color: p.text2 }]}>
            {h.practiceBody}
          </Text>
          <Text style={[styles.heading, { color: p.text }]} accessibilityRole="header">{h.levelsTitle}</Text>
          <Text style={[styles.body, { color: p.text2 }]}>
            {h.levelsBody}
          </Text>
          <Text style={[styles.body, { color: p.text2 }]}>
            {h.hintsBody}
          </Text>
        </>
      )}
      {compact && (
        <Text style={[styles.body, { color: p.text2 }]}>{h.dailyNote}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: SPACE[3] },
  legend: { flexDirection: 'row', alignItems: 'center', gap: SPACE[3] },
  grow: { flex: 1 },
  example: { borderRadius: 9, borderBottomWidth: 3, alignItems: 'center', justifyContent: 'center' },
  exampleLetter: { fontFamily: FONT.displayBold, fontSize: 16 },
  heading: { ...TYPE.headline, marginTop: SPACE[2] },
  body: { ...TYPE.body },
  strong: { ...TYPE.callout, fontFamily: FONT.bodySemiBold },
  table: { borderWidth: 1, borderRadius: RADIUS.sm, overflow: 'hidden' },
  tableRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: SPACE[4], paddingVertical: SPACE[3], borderTopWidth: StyleSheet.hairlineWidth },
});
