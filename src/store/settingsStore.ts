import { create } from 'zustand';

import { DEFAULT_DIFFICULTY, isDifficulty, type Difficulty } from '@/game/difficulty';
import { isGameLanguage, type GameLanguage } from '@/game/language';
import { DAILY_WORD_LENGTH, SUPPORTED_WORD_LENGTHS } from '@/game/rules';
import { isAppLanguage, type AppLanguage } from '@/i18n/format';
import type { ThemePreference } from '@/theme/tokens';

export interface SettingsValues {
  readonly themePreference: ThemePreference;
  readonly accessibleColors: boolean;
  readonly hapticsEnabled: boolean;
  /** App-level Reduce Motion. The system setting always applies as well; this can only add to it. */
  readonly reduceMotion: boolean;
  /** Last word length chosen for practice (3–10). */
  readonly practiceLength: number;
  /** The introduction was finished or skipped (or the player is from before it existed). */
  readonly onboardingDone: boolean;
  /** Mino has explained faint letters once. */
  readonly ghostTipSeen: boolean;
  /** Interface language: 'system' follows the device (Turkish → Turkish, anything else → English). */
  readonly appLanguage: AppLanguage;
  /**
   * Chosen game language (English by default), independent of the interface language. Games
   * only start in a language whose word data ships with the app (see `playableGameLanguage`).
   */
  readonly gameLanguage: GameLanguage;
  /** Practice difficulty last chosen for English games (Easy by default). */
  readonly difficultyEn: Difficulty;
  /** Practice difficulty last chosen for Turkish games, kept apart from English. */
  readonly difficultyTr: Difficulty;
}

export interface SettingsState extends SettingsValues {
  setThemePreference(preference: ThemePreference): void;
  setAccessibleColors(enabled: boolean): void;
  setHapticsEnabled(enabled: boolean): void;
  setReduceMotion(enabled: boolean): void;
  setPracticeLength(length: number): void;
  setOnboardingDone(done: boolean): void;
  setGhostTipSeen(seen: boolean): void;
  setAppLanguage(language: AppLanguage): void;
  setGameLanguage(language: GameLanguage): void;
  setDifficulty(language: GameLanguage, difficulty: Difficulty): void;
}

export const DEFAULT_SETTINGS: SettingsValues = {
  themePreference: 'system',
  accessibleColors: false,
  hapticsEnabled: true,
  reduceMotion: false,
  practiceLength: DAILY_WORD_LENGTH,
  onboardingDone: false,
  ghostTipSeen: false,
  appLanguage: 'system',
  gameLanguage: 'en',
  difficultyEn: DEFAULT_DIFFICULTY,
  difficultyTr: DEFAULT_DIFFICULTY,
};

/** Storage key of the introduction flag (exported for the existing-player check). */
export const ONBOARDING_KEY = 'onboarding';

/** Storage keys. Values are plain strings so a bad value can be ignored key by key. */
const KEYS = {
  themePreference: 'theme',
  accessibleColors: 'colour_blind',
  hapticsEnabled: 'haptics',
  reduceMotion: 'reduce_motion',
  practiceLength: 'practice_length',
  onboardingDone: 'onboarding',
  ghostTipSeen: 'ghost_tip',
  appLanguage: 'app_language',
  gameLanguage: 'game_language',
  difficultyEn: 'difficulty_en',
  difficultyTr: 'difficulty_tr',
} as const satisfies Record<keyof SettingsValues, string>;

const THEMES: readonly ThemePreference[] = ['system', 'light', 'dark'];
const bool = (v: string | undefined) => (v === '1' ? true : v === '0' ? false : undefined);
const length = (v: string | undefined) => SUPPORTED_WORD_LENGTHS.find((n) => String(n) === v);

/** Stored strings → settings. Unknown or invalid values fall back to the default for that key only. */
export function parseSettings(stored: Readonly<Record<string, string>>): { values: SettingsValues; invalid: string[] } {
  const invalid: string[] = [];
  const pick = <T,>(key: string, parsed: T | undefined, fallback: T): T => {
    if (stored[key] !== undefined && parsed === undefined) invalid.push(key);
    return parsed ?? fallback;
  };
  const theme = stored[KEYS.themePreference];
  return {
    values: {
      themePreference: pick(KEYS.themePreference, THEMES.find((t) => t === theme), DEFAULT_SETTINGS.themePreference),
      accessibleColors: pick(KEYS.accessibleColors, bool(stored[KEYS.accessibleColors]), DEFAULT_SETTINGS.accessibleColors),
      hapticsEnabled: pick(KEYS.hapticsEnabled, bool(stored[KEYS.hapticsEnabled]), DEFAULT_SETTINGS.hapticsEnabled),
      reduceMotion: pick(KEYS.reduceMotion, bool(stored[KEYS.reduceMotion]), DEFAULT_SETTINGS.reduceMotion),
      practiceLength: pick(KEYS.practiceLength, length(stored[KEYS.practiceLength]), DEFAULT_SETTINGS.practiceLength),
      onboardingDone: pick(KEYS.onboardingDone, bool(stored[KEYS.onboardingDone]), DEFAULT_SETTINGS.onboardingDone),
      ghostTipSeen: pick(KEYS.ghostTipSeen, bool(stored[KEYS.ghostTipSeen]), DEFAULT_SETTINGS.ghostTipSeen),
      appLanguage: pick(KEYS.appLanguage, isAppLanguage(stored[KEYS.appLanguage]) ? (stored[KEYS.appLanguage] as AppLanguage) : undefined, DEFAULT_SETTINGS.appLanguage),
      gameLanguage: pick(KEYS.gameLanguage, isGameLanguage(stored[KEYS.gameLanguage]) ? (stored[KEYS.gameLanguage] as GameLanguage) : undefined, DEFAULT_SETTINGS.gameLanguage),
      difficultyEn: pick(KEYS.difficultyEn, isDifficulty(stored[KEYS.difficultyEn]) ? (stored[KEYS.difficultyEn] as Difficulty) : undefined, DEFAULT_SETTINGS.difficultyEn),
      difficultyTr: pick(KEYS.difficultyTr, isDifficulty(stored[KEYS.difficultyTr]) ? (stored[KEYS.difficultyTr] as Difficulty) : undefined, DEFAULT_SETTINGS.difficultyTr),
    },
    invalid,
  };
}

export function serializeSettings(values: SettingsValues): Record<string, string> {
  return {
    [KEYS.themePreference]: values.themePreference,
    [KEYS.accessibleColors]: values.accessibleColors ? '1' : '0',
    [KEYS.hapticsEnabled]: values.hapticsEnabled ? '1' : '0',
    [KEYS.reduceMotion]: values.reduceMotion ? '1' : '0',
    [KEYS.practiceLength]: String(values.practiceLength),
    [KEYS.onboardingDone]: values.onboardingDone ? '1' : '0',
    [KEYS.ghostTipSeen]: values.ghostTipSeen ? '1' : '0',
    [KEYS.appLanguage]: values.appLanguage,
    [KEYS.gameLanguage]: values.gameLanguage,
    [KEYS.difficultyEn]: values.difficultyEn,
    [KEYS.difficultyTr]: values.difficultyTr,
  };
}

export function pickSettingsValues(state: SettingsValues): SettingsValues {
  return {
    themePreference: state.themePreference,
    accessibleColors: state.accessibleColors,
    hapticsEnabled: state.hapticsEnabled,
    reduceMotion: state.reduceMotion,
    practiceLength: state.practiceLength,
    onboardingDone: state.onboardingDone,
    ghostTipSeen: state.ghostTipSeen,
    appLanguage: state.appLanguage,
    gameLanguage: state.gameLanguage,
    difficultyEn: state.difficultyEn,
    difficultyTr: state.difficultyTr,
  };
}

/** In-memory source for the UI; saved to SQLite by the game service on every change. */
export const useSettings = create<SettingsState>()((set) => ({
  ...DEFAULT_SETTINGS,
  setThemePreference: (themePreference) => set({ themePreference }),
  setAccessibleColors: (accessibleColors) => set({ accessibleColors }),
  setHapticsEnabled: (hapticsEnabled) => set({ hapticsEnabled }),
  setReduceMotion: (reduceMotion) => set({ reduceMotion }),
  setOnboardingDone: (onboardingDone) => set({ onboardingDone }),
  setGhostTipSeen: (ghostTipSeen) => set({ ghostTipSeen }),
  setAppLanguage: (appLanguage) => {
    if (isAppLanguage(appLanguage)) set({ appLanguage });
  },
  setGameLanguage: (gameLanguage) => {
    if (isGameLanguage(gameLanguage)) set({ gameLanguage });
  },
  setDifficulty: (language, difficulty) => {
    if (!isDifficulty(difficulty)) return;
    if (language === 'tr') set({ difficultyTr: difficulty });
    else set({ difficultyEn: difficulty });
  },
  setPracticeLength: (practiceLength) => {
    if (SUPPORTED_WORD_LENGTHS.includes(practiceLength)) set({ practiceLength });
  },
}));

/** Game languages whose word list, schedule and definitions ship with this build. */
const PLAYABLE_GAME_LANGUAGES: readonly GameLanguage[] = ['en', 'tr'];

/** The language new games start in: the chosen one when its data ships, otherwise English. */
export function playableGameLanguage(chosen: GameLanguage): GameLanguage {
  return PLAYABLE_GAME_LANGUAGES.includes(chosen) ? chosen : 'en';
}

/** The practice difficulty chosen for a game language. */
export const difficultyFor = (state: SettingsValues, language: GameLanguage): Difficulty => (language === 'tr' ? state.difficultyTr : state.difficultyEn);
