import Constants from 'expo-constants';
import type { ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  BookIcon,
  ChevronRightIcon,
  EyeIcon,
  GlobeIcon,
  HeartIcon,
  HelpIcon,
  InfoIcon,
  MotionIcon,
  SunMoonIcon,
  TilesIcon,
  VibrateIcon,
  WordsTabIcon,
} from '@/components/icons';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useSettingsUnsaved } from '@/features/game/service';
import { GAME_LANGUAGES } from '@/game/language';
import { NATIVE_LANGUAGE_NAME, upperCase, useI18n, useLanguage, useT, type AppLanguage } from '@/i18n';
import { playableGameLanguage, useSettings } from '@/store/settingsStore';
import { FONT, RADIUS, SHADOW, SPACE, TYPE, type ThemePreference } from '@/theme/tokens';
import { useTheme, type Theme } from '@/theme/useTheme';
import { pushOnce } from '@/utils/navigation';

const THEMES: readonly ThemePreference[] = ['system', 'light', 'dark'];

const VERSION = Constants.expoConfig?.version ?? '1.0.0';

export default function SettingsScreen() {
  const theme = useTheme();
  const m = useT();
  const t = m.settings;
  const systemLanguage = useI18n((i) => i.system);
  const p = theme.palette;
  const insets = useSafeAreaInsets();
  const s = useSettings();
  // "System" in the interface language; Türkçe and English always in their own language.
  const languageOptions: readonly { value: AppLanguage; label: string }[] = [
    { value: 'system', label: t.languageSystem },
    { value: 'tr', label: NATIVE_LANGUAGE_NAME.tr },
    { value: 'en', label: NATIVE_LANGUAGE_NAME.en },
  ];
  const systemReduced = useReducedMotion();
  const unsaved = useSettingsUnsaved();
  const hapticsAvailable = Platform.OS !== 'web';

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + SPACE[2] }]}
      showsVerticalScrollIndicator={false}
    >
      <ScreenHeader title={t.title} theme={theme} back={false} />
      {unsaved && (
        <View style={[styles.notice, { backgroundColor: p.streakSoft }]} accessibilityLiveRegion="polite">
          <Text style={[styles.noticeText, { color: p.text }]}>{t.saveFailed}</Text>
        </View>
      )}

      <Section title={t.language} theme={theme}>
        <View style={styles.appearance}>
          <RowIcon theme={theme}>
            <GlobeIcon color={p.primaryInk} />
          </RowIcon>
          <View style={styles.grow}>
            <Text style={[styles.label, { color: p.text }]}>{t.languageA11y}</Text>
            <Text style={[styles.detail, { color: p.text2 }]}>{t.languageSystemDetail(NATIVE_LANGUAGE_NAME[systemLanguage])}</Text>
          </View>
        </View>
        <Segmented theme={theme} label={t.languageA11y} options={languageOptions} value={s.appLanguage} onChange={s.setAppLanguage} />
        <Text style={[styles.detail, styles.note, { color: p.text2 }]}>{t.languageHint}</Text>
        <Divider theme={theme} />
        {/* Game language: independent of the interface language (a Turkish interface can play English). */}
        <View style={styles.appearance}>
          <RowIcon theme={theme}>
            <BookIcon color={p.primaryInk} />
          </RowIcon>
          <View style={styles.grow}>
            <Text style={[styles.label, { color: p.text }]}>{t.gameLanguage}</Text>
            <Text style={[styles.detail, { color: p.text2 }]}>{t.gameLanguageNote}</Text>
          </View>
        </View>
        <Segmented
          theme={theme}
          label={t.gameLanguageA11y}
          options={GAME_LANGUAGES.map((value) => ({ value, label: m.gameLanguages[value] }))}
          value={playableGameLanguage(s.gameLanguage)}
          onChange={s.setGameLanguage}
        />
        <Text style={[styles.detail, styles.note, { color: p.text2 }]}>{t.gameLanguageMeanings}</Text>
      </Section>

      <Section title={t.appearance} theme={theme}>
        <View style={styles.appearance}>
          <RowIcon theme={theme}>
            <SunMoonIcon color={p.primaryInk} />
          </RowIcon>
          <View style={styles.grow}>
            <Text style={[styles.label, { color: p.text }]}>{t.theme}</Text>
            <Text style={[styles.detail, { color: p.text2 }]}>{t.themeHint}</Text>
          </View>
        </View>
        <Segmented
          theme={theme}
          label={t.theme}
          options={THEMES.map((v) => ({ value: v, label: t.themes[v] }))}
          value={s.themePreference}
          onChange={s.setThemePreference}
        />
      </Section>

      <Section title={t.gameplay} theme={theme}>
        <SwitchRow
          theme={theme}
          icon={<VibrateIcon color={p.primaryInk} />}
          label={t.haptics}
          detail={hapticsAvailable ? t.hapticsHint : t.hapticsWeb}
          value={hapticsAvailable && s.hapticsEnabled}
          disabled={!hapticsAvailable}
          onChange={s.setHapticsEnabled}
        />
        <Divider theme={theme} />
        <SwitchRow
          theme={theme}
          icon={<EyeIcon color={p.primaryInk} />}
          label={t.colourBlind}
          detail={t.colourBlindHint}
          value={s.accessibleColors}
          onChange={s.setAccessibleColors}
        />
        <Divider theme={theme} />
        <SwitchRow
          theme={theme}
          icon={<MotionIcon color={p.primaryInk} />}
          label={t.reduceMotion}
          detail={systemReduced ? t.reduceMotionSystem : t.reduceMotionHint}
          value={systemReduced || s.reduceMotion}
          disabled={systemReduced}
          onChange={s.setReduceMotion}
        />
      </Section>

      <Section title={t.help} theme={theme}>
        <LinkRow theme={theme} icon={<HelpIcon color={p.primaryInk} />} label={t.howToPlay} onPress={() => pushOnce('/help')} />
        <Divider theme={theme} />
        <LinkRow
          theme={theme}
          icon={<TilesIcon color={p.primaryInk} />}
          label={t.tileColours}
          detail={t.tileColoursHint}
          onPress={() => pushOnce({ pathname: '/help', params: { topic: 'tiles' } })}
        />
        <Divider theme={theme} />
        <LinkRow
          theme={theme}
          icon={<WordsTabIcon color={p.primaryInk} size={22} />}
          label={t.replayIntro}
          detail={t.replayIntroHint}
          onPress={() => pushOnce({ pathname: '/onboarding', params: { replay: '1' } })}
        />
      </Section>

      <Section title={t.about} theme={theme}>
        <View style={styles.row} accessible accessibilityLabel={t.versionA11y(VERSION)}>
          <RowIcon theme={theme}>
            <InfoIcon color={p.primaryInk} />
          </RowIcon>
          <Text style={[styles.label, styles.grow, { color: p.text }]}>{m.brand.name}</Text>
          <Text style={[styles.value, { color: p.text2 }]}>{t.version} {VERSION}</Text>
        </View>
        <Divider theme={theme} />
        <LinkRow
          theme={theme}
          icon={<BookIcon color={p.primaryInk} />}
          label={t.wordSources}
          detail={t.wordSourcesHint}
          onPress={() => pushOnce({ pathname: '/licences', params: { section: 'words' } })}
        />
        <Divider theme={theme} />
        <LinkRow
          theme={theme}
          icon={<BookIcon color={p.primaryInk} />}
          label={t.fonts}
          detail={t.fontsHint}
          onPress={() => pushOnce({ pathname: '/licences', params: { section: 'fonts' } })}
        />
        <Divider theme={theme} />
        <LinkRow
          theme={theme}
          icon={<BookIcon color={p.primaryInk} />}
          label={t.openSource}
          onPress={() => pushOnce({ pathname: '/licences', params: { section: 'software' } })}
        />
        <Divider theme={theme} />
        <LinkRow
          theme={theme}
          icon={<HeartIcon color={p.primaryInk} />}
          label={t.credits}
          onPress={() => pushOnce({ pathname: '/licences', params: { section: 'credits' } })}
        />
      </Section>
    </ScrollView>
  );
}

function Section({ title, theme, children }: { title: string; theme: Theme; children: ReactNode }) {
  const p = theme.palette;
  const language = useLanguage();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: p.text2 }]} accessibilityRole="header" accessibilityLabel={title}>
        {upperCase(language, title)}
      </Text>
      <View style={[styles.group, { backgroundColor: p.surface, borderColor: p.line }]}>{children}</View>
    </View>
  );
}

function RowIcon({ theme, children }: { theme: Theme; children: ReactNode }) {
  return <View style={[styles.icon, { backgroundColor: theme.palette.primarySoft }]}>{children}</View>;
}

function Divider({ theme }: { theme: Theme }) {
  return <View style={[styles.divider, { backgroundColor: theme.palette.line }]} />;
}

function SwitchRow({
  theme,
  icon,
  label,
  detail,
  value,
  disabled,
  onChange,
}: {
  theme: Theme;
  icon: ReactNode;
  label: string;
  detail: string;
  value: boolean;
  disabled?: boolean;
  onChange(v: boolean): void;
}) {
  const p = theme.palette;
  return (
    <View style={styles.row}>
      <RowIcon theme={theme}>{icon}</RowIcon>
      <View style={styles.grow}>
        <Text style={[styles.label, { color: p.text }]}>{label}</Text>
        <Text style={[styles.detail, { color: p.text2 }]}>{detail}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: p.primary, false: p.lineStrong }}
        thumbColor="#FFFFFF"
        ios_backgroundColor={p.lineStrong}
        accessibilityLabel={label}
        accessibilityHint={detail}
      />
    </View>
  );
}

function LinkRow({ theme, icon, label, detail, onPress }: { theme: Theme; icon: ReactNode; label: string; detail?: string; onPress(): void }) {
  const p = theme.palette;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: p.surface2 }]}
    >
      <RowIcon theme={theme}>{icon}</RowIcon>
      <View style={styles.grow}>
        <Text style={[styles.label, { color: p.text }]}>{label}</Text>
        {detail && <Text style={[styles.detail, { color: p.text2 }]}>{detail}</Text>}
      </View>
      <ChevronRightIcon color={p.text3} />
    </Pressable>
  );
}

function Segmented<T extends string>({
  theme,
  label,
  options,
  value,
  onChange,
}: {
  theme: Theme;
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange(v: T): void;
}) {
  const p = theme.palette;
  return (
    <View style={[styles.segment, { backgroundColor: p.surface2, borderColor: p.line }]} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            aria-checked={on}
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.label}
            style={[styles.segmentItem, on && { backgroundColor: p.surface, boxShadow: SHADOW[theme.scheme].card }]}
          >
            <Text style={[styles.segmentText, { color: on ? p.primaryInk : p.text2 }]} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: SPACE[4], paddingBottom: SPACE[7], gap: SPACE[5], maxWidth: 560, width: '100%', alignSelf: 'center' },
  notice: { borderRadius: RADIUS.md, padding: SPACE[3] },
  noticeText: { ...TYPE.callout },
  section: { gap: SPACE[2] },
  sectionTitle: { ...TYPE.label, fontSize: 12, letterSpacing: 0.8, marginLeft: SPACE[2] },
  group: { borderRadius: RADIUS.lg, borderWidth: 1, overflow: 'hidden' },
  appearance: { flexDirection: 'row', alignItems: 'center', gap: SPACE[3], paddingHorizontal: SPACE[4], paddingTop: SPACE[3] },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE[3], paddingHorizontal: SPACE[4], paddingVertical: SPACE[3], minHeight: 60 },
  icon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1 },
  label: { ...TYPE.callout, fontFamily: FONT.bodySemiBold, fontSize: 15 },
  detail: { ...TYPE.caption, fontSize: 13 },
  value: { ...TYPE.callout },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: SPACE[4] + 34 + SPACE[3] },
  segment: { flexDirection: 'row', borderRadius: RADIUS.sm, borderWidth: 1, padding: 3, margin: SPACE[4], marginTop: SPACE[3] },
  segmentItem: { flex: 1, minHeight: 44, borderRadius: RADIUS.xs, alignItems: 'center', justifyContent: 'center' },
  segmentText: { ...TYPE.label, fontSize: 14, paddingHorizontal: 4 },
  note: { paddingHorizontal: SPACE[4], marginTop: -SPACE[1], paddingBottom: SPACE[3] },
});
