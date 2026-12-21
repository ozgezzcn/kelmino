import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChevronRightIcon } from '@/components/icons';
import { ScreenHeader } from '@/components/ScreenHeader';
import LICENSES from '@/data/generated/licenses.json';
import { WORD_LIST_CREDITS } from '@/data/wordData';
import { useLanguage, useT } from '@/i18n';
import { RADIUS, SPACE, TYPE } from '@/theme/tokens';
import { useTheme, type Theme } from '@/theme/useTheme';

type Section = 'credits' | 'words' | 'fonts' | 'software';
interface Notice {
  readonly id: string;
  readonly name: string;
  readonly by: string;
  readonly licence: string;
  readonly use: string;
  readonly text: string;
}

const GROUP: Record<Exclude<Section, 'credits'>, number> = { words: 0, fonts: 1, software: 2 };

/** Full licence texts, bundled with the app (scripts/licenses/build.js), readable offline. */
export default function LicencesScreen() {
  const theme = useTheme();
  const m = useT();
  const l = m.licences;
  const foreign = useLanguage() !== 'en';
  const title: Record<Section, string> = { credits: l.credits, words: l.wordSources, fonts: l.fonts, software: l.openSource };
  const p = theme.palette;
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ section?: string }>();
  const section: Section = (['credits', 'words', 'fonts', 'software'] as const).find((s) => s === params.section) ?? 'credits';

  return (
    <View style={[styles.root, { backgroundColor: p.bg, paddingTop: insets.top + SPACE[2] }]}>
      <View style={styles.header}>
        <ScreenHeader title={title[section]} theme={theme} />
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + SPACE[6] }]}>
        {section === 'credits' ? (
          <Credits theme={theme} />
        ) : (
          <>
            {/* Attributions and licence texts stay in their original (English) wording. */}
            {foreign && <Text style={[styles.meta, { color: p.text2 }]}>{l.originalNote}</Text>}
            {section === 'words' && (
              <Text style={[styles.body, { color: p.text2 }]}>
                {WORD_LIST_CREDITS} {LICENSES.modifications} {l.definitionsBody}
              </Text>
            )}
            {(LICENSES.groups[GROUP[section]]?.items ?? []).map((n) => (
              <NoticeRow key={n.id} notice={n} theme={theme} />
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Credits({ theme }: { theme: Theme }) {
  const p = theme.palette;
  const l = useT().licences;
  const blocks: [string, string][] = [
    [l.appTitle, l.appBody],
    [l.wordLists, `${WORD_LIST_CREDITS} ${LICENSES.modifications}`],
    [l.definitions, l.definitionsBody],
    [l.fontsTitle, l.fontsBody],
    [l.software, l.softwareBody],
  ];
  return (
    <View style={styles.list}>
      {blocks.map(([title, body]) => (
        <View key={title} style={[styles.card, { backgroundColor: p.surface, borderColor: p.line }]}>
          <Text style={[styles.name, { color: p.text }]} accessibilityRole="header">{title}</Text>
          <Text style={[styles.body, { color: p.text2 }]}>{body}</Text>
        </View>
      ))}
    </View>
  );
}

function NoticeRow({ notice, theme }: { notice: Notice; theme: Theme }) {
  const p = theme.palette;
  const m = useT();
  const [open, setOpen] = useState(false);
  const meta = [notice.licence, notice.by, notice.use].filter(Boolean).join(' · ');
  return (
    <View style={[styles.card, { backgroundColor: p.surface, borderColor: p.line }]}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        aria-expanded={open}
        accessibilityLabel={m.licences.toggleA11y(notice.name, meta, open)}
        style={styles.noticeHead}
      >
        <View style={styles.grow}>
          <Text style={[styles.name, { color: p.text }]}>{notice.name}</Text>
          <Text style={[styles.meta, { color: p.text2 }]}>{meta}</Text>
        </View>
        <View style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
          <ChevronRightIcon color={p.text3} />
        </View>
      </Pressable>
      {open && (
        <Text style={[styles.licence, { color: p.text, backgroundColor: p.surface2 }]} selectable>
          {notice.text}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: SPACE[4], maxWidth: 560, width: '100%', alignSelf: 'center' },
  content: { padding: SPACE[4], paddingTop: SPACE[3], gap: SPACE[3], maxWidth: 560, width: '100%', alignSelf: 'center' },
  list: { gap: SPACE[3] },
  card: { borderRadius: RADIUS.md, borderWidth: 1, padding: SPACE[4], gap: SPACE[2] },
  noticeHead: { flexDirection: 'row', alignItems: 'center', gap: SPACE[3], minHeight: 44 },
  grow: { flex: 1 },
  name: { ...TYPE.headline },
  meta: { ...TYPE.caption, fontSize: 13 },
  body: { ...TYPE.body },
  licence: {
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
    fontSize: 12,
    lineHeight: 17,
    padding: SPACE[3],
    borderRadius: RADIUS.xs,
  },
});
