import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { ExpandableText } from '@/components/ExpandableText';
import type { GameLanguage } from '@/game/language';
import { upperCase, useLanguage, useT } from '@/i18n';
import { FONT, RADIUS, SPACE, TYPE } from '@/theme/tokens';
import type { Theme } from '@/theme/useTheme';

import { displayDefinition } from './learningData';
import type { Equivalent, LearningEntry, Meaning } from './resolver';
import { SpeakerButton } from './SpeakerButton';

/** Lines a definition shows before "Read more" (only when it really is longer). */
export const DEFINITION_LINES = { main: 4, extra: 3 } as const;

/** Fraunces italic is about 0.56 em per lower-case letter: ten letters must fit on one line. */
export function wordFontSize(length: number, available: number, max = 46): number {
  return Math.max(24, Math.min(max, Math.floor(available / (Math.max(3, length) * 0.6))));
}

function ExtraSense({ sense, theme }: { sense: Meaning; theme: Theme }) {
  const p = theme.palette;
  const m = useT();
  return (
    <View style={styles.extraSense}>
      <Text style={[styles.extraPos, { color: p.text2 }]} maxFontSizeMultiplier={1.5}>
        {m.words.pos[sense.partOfSpeech] ?? sense.partOfSpeech}
      </Text>
      <ExpandableText text={displayDefinition(sense.definition)} lines={DEFINITION_LINES.extra} style={[styles.extraDefinition, { color: p.text }]} linkColor={p.primaryInk} maxFontSizeMultiplier={1.6} />
    </View>
  );
}

function EquivalentRow({ item, theme }: { item: Equivalent; theme: Theme }) {
  const p = theme.palette;
  const m = useT();
  return (
    <Text style={[styles.equivalentRow, { color: p.text }]} maxFontSizeMultiplier={1.6}>
      <Text style={[styles.equivalentPos, { color: p.text2 }]}>{m.words.pos[item.partOfSpeech] ?? item.partOfSpeech} · </Text>
      {item.text}
    </Text>
  );
}

interface WordCardProps {
  /** The word as shown (lower case in its own language). */
  word: string;
  /** What the resolver found; null shows the per-word "no definition" fallback. */
  entry: LearningEntry | null;
  /** The word's game language (voice, spelling, definition language). */
  wordLanguage?: GameLanguage;
  theme: Theme;
  /** Extra senses to show under the main one (0–2). */
  extraSenses?: number;
  /** How many word-level equivalents to list (details page shows more). */
  maxEquivalents?: number;
  /** Buttons under the meaning (Save, Share…). */
  actions?: ReactNode;
  /** Small caption above the word ("The word was"). */
  eyebrow?: string;
  /** Width the card is laid out in; defaults to the window. */
  width?: number;
  /** Shows a "Learn more" link (to the word's details). */
  onDetails?: () => void;
}

/**
 * The learning card. The word is the hero (Fraunces italic) with its own-language voice.
 * When the interface language differs from the word's, the equivalent in the interface
 * language comes first, then the short definition in the word's language, an example and the
 * example's translation (only a source-given pair). Word-level equivalents, which may belong to
 * other senses, are listed apart. Same-language cards show no translation fields at all.
 * Nothing is invented: what is missing is said plainly, per word.
 */
export function WordCard({ word, entry, wordLanguage = 'en', theme, extraSenses = 0, maxEquivalents = 2, actions, eyebrow, width, onDetails }: WordCardProps) {
  const p = theme.palette;
  const m = useT();
  const l = m.learning;
  const language = useLanguage();
  const window = useWindowDimensions();
  const cardWidth = Math.min(width ?? window.width - 32, 560);
  const fontSize = wordFontSize(word.length, cardWidth - 40 - 56);
  const sameLanguage = wordLanguage === language;
  const main = entry?.primaryDefinition ?? null;
  const translations = sameLanguage ? [] : (entry?.translations ?? []);
  const aligned = translations[0]?.aligned ? translations[0] : null;
  // Equivalents only (no definition): the first one is the card's meaning.
  const lead = aligned ?? (!main ? (translations[0] ?? null) : null);
  const others = translations.filter((t) => t !== lead).slice(0, maxEquivalents);
  const example = entry?.examples[0] ?? null;
  const pos = entry?.partOfSpeech ?? null;
  const sources = [...new Set((entry?.sourceReferences ?? []).map((r) => l.sourceNames[r.id] ?? r.id))];
  const nothing = !main && !lead;

  return (
    <View style={[styles.card, { backgroundColor: p.surface, borderColor: p.line }]}>
      {eyebrow && (
        <Text style={[styles.eyebrow, { color: p.text2 }]} maxFontSizeMultiplier={1.4} accessibilityLabel={eyebrow}>
          {/* Upper case by the interface language's rules (KELİME, not KELIME): never textTransform. */}
          {upperCase(language, eyebrow)}
        </Text>
      )}
      <View style={styles.wordRow}>
        <Text
          style={[styles.word, { color: p.text, fontSize, lineHeight: Math.round(fontSize * 1.25) }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1}
          accessibilityRole="header"
          accessibilityLabel={l.spelled(word, [...upperCase(wordLanguage, word)].join(' '))}
        >
          {word}
        </Text>
        <SpeakerButton word={word} language={wordLanguage} theme={theme} />
      </View>

      {!nothing && (
        <View style={styles.chips}>
          {pos && (
            <View style={[styles.posChip, { backgroundColor: p.primarySoft }]}>
              <Text style={[styles.posText, { color: p.primaryInk }]} maxFontSizeMultiplier={1.4}>
                {m.words.pos[pos] ?? pos}
              </Text>
            </View>
          )}
          {main && !sameLanguage && (
            <View style={[styles.posChip, styles.langChip, { borderColor: p.lineStrong }]}>
              <Text style={[styles.langText, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
                {l.definitionIn[wordLanguage]}
              </Text>
            </View>
          )}
        </View>
      )}

      {lead && (
        <View style={styles.translationBlock} testID="word-card-translation">
          <Text style={[styles.blockLabel, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
            {l.inInterface}
          </Text>
          <Text style={[styles.translation, { color: p.text }]} maxFontSizeMultiplier={1.5}>
            {lead.text}
          </Text>
        </View>
      )}

      {main && (
        <ExpandableText
          text={displayDefinition(main.definition)}
          lines={DEFINITION_LINES.main}
          style={[lead ? styles.definitionSecondary : styles.definition, { color: p.text }]}
          linkColor={p.primaryInk}
          maxFontSizeMultiplier={1.6}
          testID="word-card-definition"
        />
      )}

      {example && (
        <View style={[styles.example, { borderLeftColor: p.primary }]}>
          <Text style={[styles.exampleText, { color: p.text2 }]} maxFontSizeMultiplier={1.6} accessibilityLabel={l.example(example.text)}>
            “{example.text}”
          </Text>
          {example.translation && !sameLanguage && (
            <Text style={[styles.exampleTranslation, { color: p.text2 }]} maxFontSizeMultiplier={1.6} accessibilityLabel={l.exampleTranslation(example.translation)} testID="word-card-example-translation">
              {example.translation}
            </Text>
          )}
        </View>
      )}

      {entry?.extraSenses.slice(0, extraSenses).map((s, i) => <ExtraSense key={`${s.definition}-${i}`} sense={s} theme={theme} />)}

      {others.length > 0 && (
        <View style={[styles.equivalents, { borderTopColor: p.line }]} testID="word-card-equivalents">
          <Text style={[styles.blockLabel, { color: p.text2 }]} maxFontSizeMultiplier={1.4} accessibilityRole="header">
            {l.otherEquivalents}
          </Text>
          {others.map((t, i) => (
            <EquivalentRow key={`${t.text}-${i}`} item={t} theme={theme} />
          ))}
          <Text style={[styles.note, { color: p.text2 }]} maxFontSizeMultiplier={1.4}>
            {l.otherEquivalentsNote}
          </Text>
        </View>
      )}

      {!sameLanguage && main && translations.length === 0 && (
        <Text style={[styles.note, { color: p.text2 }]} maxFontSizeMultiplier={1.5}>
          {l.noTranslation}
        </Text>
      )}
      {!main && lead && (
        <Text style={[styles.note, { color: p.text2 }]} maxFontSizeMultiplier={1.5}>
          {l.translationOnly}
        </Text>
      )}

      {nothing && (
        <View style={[styles.missing, { backgroundColor: p.surface2 }]}>
          <Text style={[styles.missingTitle, { color: p.text }]} maxFontSizeMultiplier={1.5}>
            {l.noDefinitionTitle}
          </Text>
          <Text style={[styles.missingText, { color: p.text2 }]} maxFontSizeMultiplier={1.5}>
            {l.noDefinitionBody}
          </Text>
        </View>
      )}

      {sources.length > 0 && (
        <Text style={[styles.source, { color: p.text3 }]} maxFontSizeMultiplier={1.4}>
          {l.sources(sources.join(' · '))}
        </Text>
      )}
      {onDetails && !nothing && (
        <Pressable onPress={onDetails} accessibilityRole="link" accessibilityLabel={l.detailsA11y(word)} hitSlop={6} style={styles.details} testID="word-card-details">
          <Text style={[styles.detailsText, { color: p.primaryInk }]} maxFontSizeMultiplier={1.4}>
            {l.details} ›
          </Text>
        </Pressable>
      )}
      {actions && <View style={styles.actions}>{actions}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: RADIUS.lg, borderWidth: 1, padding: SPACE[5], gap: SPACE[2] },
  eyebrow: { ...TYPE.label, letterSpacing: 0.8 },
  wordRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE[3] },
  word: { flex: 1, fontFamily: FONT.word },
  posChip: { alignSelf: 'flex-start', borderRadius: RADIUS.pill, paddingHorizontal: 10, paddingVertical: 3 },
  posText: { ...TYPE.label, fontStyle: 'italic' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  langChip: { borderWidth: 1 },
  langText: { ...TYPE.label },
  translationBlock: { gap: 2 },
  blockLabel: { ...TYPE.label },
  translation: { fontFamily: FONT.bodyMedium, fontSize: 21, lineHeight: 28 },
  definition: { fontFamily: FONT.bodyMedium, fontSize: 17, lineHeight: 25 },
  definitionSecondary: { ...TYPE.body },
  extraSense: { gap: 4, marginTop: SPACE[2] },
  extraPos: { ...TYPE.label, fontStyle: 'italic' },
  extraDefinition: { ...TYPE.body },
  example: { borderLeftWidth: 3, paddingLeft: SPACE[3], paddingVertical: 2, gap: 2 },
  exampleText: { ...TYPE.body, fontStyle: 'italic' },
  exampleTranslation: { ...TYPE.callout },
  equivalents: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: SPACE[2], marginTop: SPACE[1], gap: 4 },
  equivalentRow: { ...TYPE.body },
  equivalentPos: { ...TYPE.label, fontStyle: 'italic' },
  note: { ...TYPE.caption },
  source: { ...TYPE.caption, marginTop: 2 },
  details: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  detailsText: { ...TYPE.label, fontSize: 15 },
  missing: { borderRadius: RADIUS.md, padding: SPACE[3], gap: 4 },
  missingTitle: { ...TYPE.headline },
  missingText: { ...TYPE.callout },
  actions: { flexDirection: 'row', gap: SPACE[3], marginTop: SPACE[2], flexWrap: 'wrap' },
});
