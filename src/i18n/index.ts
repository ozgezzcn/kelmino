import { getLocales } from 'expo-localization';
import { create } from 'zustand';

import { useSettings } from '@/store/settingsStore';

import { en, type Messages } from './en';
import { resolveAppLanguage, resolveSystemLanguage, type AppLanguage, type SupportedLanguage } from './format';
import { tr } from './tr';

export type { Messages } from './en';
export * from './format';

const CATALOG: Readonly<Record<SupportedLanguage, Messages>> = { en, tr };

export function messagesFor(language: SupportedLanguage): Messages {
  return CATALOG[language];
}

function readSystemLanguage(): SupportedLanguage {
  try {
    return resolveSystemLanguage(getLocales().map((l) => l.languageTag));
  } catch {
    return 'en';
  }
}

interface I18nState {
  /** The device language when the app started (or last became active). */
  readonly system: SupportedLanguage;
  /** The language the interface is shown in. */
  readonly language: SupportedLanguage;
  readonly messages: Messages;
  /** Re-resolves from the stored preference ('system', 'en' or 'tr'). */
  apply(preference: AppLanguage): void;
  /** Re-reads the device language (e.g. when the app returns to the foreground). */
  refreshSystem(preference: AppLanguage): void;
}

const initialSystem = readSystemLanguage();

/**
 * Interface language only. It never touches the game language, the open game, the
 * keyboard, statistics or saved words: switching it re-renders text, nothing else.
 */
export const useI18n = create<I18nState>()((set) => ({
  system: initialSystem,
  language: initialSystem,
  messages: messagesFor(initialSystem),
  apply: (preference) =>
    set((s) => {
      const language = resolveAppLanguage(preference, s.system);
      return language === s.language ? s : { language, messages: messagesFor(language) };
    }),
  refreshSystem: (preference) => {
    const system = readSystemLanguage();
    const language = resolveAppLanguage(preference, system);
    set({ system, language, messages: messagesFor(language) });
  },
}));

/** Current interface text for React components. */
export const useT = (): Messages => useI18n((s) => s.messages);
export const useLanguage = (): SupportedLanguage => useI18n((s) => s.language);

/** Current interface text outside React (services, share text, announcements). */
export const t = (): Messages => useI18n.getState().messages;


/** "2026-12-16…" (UTC) → "16 Dec 2026" / "16 Ara 2026". An unreadable value is shown as is. */
export function formatUtcDate(m: Messages, iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  const month = match ? m.dates.months[Number(match[2]) - 1] : undefined;
  return match && month ? m.dates.day(Number(match[3]), month, Number(match[1])) : iso;
}

// The interface follows the stored preference synchronously: settings are loaded before the
// splash screen hides, so the first frame is already in the right language (no flash).
useI18n.getState().apply(useSettings.getState().appLanguage);
useSettings.subscribe((s, prev) => {
  if (s.appLanguage !== prev.appLanguage) useI18n.getState().apply(s.appLanguage);
});
