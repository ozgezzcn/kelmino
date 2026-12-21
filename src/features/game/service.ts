import { useStore } from 'zustand';

import { wordDataFor } from '@/data/wordData';
import { stopSpeaking } from '@/features/learning/speech';
import { isDifficulty, type Difficulty } from '@/game/difficulty';
import type { GameLanguage } from '@/game/language';
import { openAppDatabase } from '@/persistence/appDatabase';
import { gameStore } from '@/store/gameStoreInstance';
import { difficultyFor, parseSettings, pickSettingsValues, playableGameLanguage, serializeSettings, useSettings } from '@/store/settingsStore';
import { haptics } from '@/utils/haptics';

import { createGameService, type GameService, type HelpOutcome, type HelpRequest, type LibraryState, type MeaningRequest, type OpenResult } from './gameService';
import { reveal } from './reveal';

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** The game language the player chose (one whose word data ships with the app). */
const activeGameLanguage = (): GameLanguage => playableGameLanguage(useSettings.getState().gameLanguage);

/** The language of the game on screen (an open game never changes language). */
const openGameLanguage = (): GameLanguage => gameStore.getState().game?.language ?? 'en';

const services = new Map<GameLanguage, GameService>();

/**
 * One service per game language, all on lexora.db and the one game store: games, dailies,
 * streaks, statistics and history of a language are read and written by its own service only.
 * English owns the global settings (it starts first and restores them); other languages have no
 * settings bridge, so they never read, apply or save them.
 */
export function gameServiceFor(language: GameLanguage): GameService {
  let service = services.get(language);
  if (!service) {
    const data = wordDataFor(language);
    service = createGameService({
      store: gameStore,
      reveal,
      dictionary: data.dictionary,
      schedule: data.schedule,
      datasetVersion: data.datasetVersion,
      practicePool: data.practicePool,
      openDatabase: openAppDatabase,
      now: () => new Date(),
      random: Math.random,
      newId,
      haptics,
      settings:
        language === 'en'
          ? {
              apply: (stored) => useSettings.setState(parseSettings(stored).values),
              snapshot: () => serializeSettings(pickSettingsValues(useSettings.getState())),
            }
          : undefined,
      isActive: () => activeGameLanguage() === language,
    });
    services.set(language, service);
    if (language !== 'en') void service.init();
  }
  return service;
}

const active = () => gameServiceFor(activeGameLanguage());
const onScreen = () => gameServiceFor(openGameLanguage());
const started = () => [...services.values()];

/** The difficulty a new practice game of `language` starts at: the player's choice for it. */
const chosenDifficulty = (language: GameLanguage): Difficulty => difficultyFor(useSettings.getState(), language);

/** "Next word" keeps the difficulty of the game just played (classic games: the current choice). */
const onScreenDifficulty = (): Difficulty => {
  const level = gameStore.getState().game?.help?.difficulty;
  return isDifficulty(level) ? level : chosenDifficulty(openGameLanguage());
};

/**
 * The app's game service. Home, statistics and history act on the chosen game language;
 * typing, submitting and leaving act on the game on screen, whatever language is chosen now.
 */
export const gameService = {
  openDaily: (): Promise<OpenResult> => active().openDaily(),
  openExpiredDaily: (): Promise<OpenResult> => active().openExpiredDaily(),
  resumePractice: (): Promise<OpenResult> => active().resumePractice(),
  startPractice: (wordLength: number, options?: { replace?: boolean }): Promise<OpenResult> =>
    active().startPractice(wordLength, { ...options, difficulty: chosenDifficulty(activeGameLanguage()) }),
  retryStorage: async (): Promise<boolean> => {
    const results = await Promise.all(started().map((s) => s.retryStorage()));
    return results.every(Boolean);
  },
  refresh: async (): Promise<void> => {
    await Promise.all(started().map((s) => s.refresh()));
  },
  flush: async (): Promise<void> => {
    await Promise.all(started().map((s) => s.flush()));
  },
  loadStatistics: (...args: Parameters<GameService['loadStatistics']>) => active().loadStatistics(...args),
  /** History of the given game language (the screen ties each page to the language it asked for). */
  loadHistory: (language: GameLanguage, ...args: Parameters<GameService['loadHistory']>) => gameServiceFor(language).loadHistory(...args),
  typeLetter: (letter: string): void => onScreen().typeLetter(letter),
  deleteLetter: (): void => onScreen().deleteLetter(),
  submitGuess: (reducedMotion: boolean) => onScreen().submitGuess(reducedMotion),
  suspend: (): Promise<void> => onScreen().suspend(),
  isOpenDailyExpired: (): boolean => onScreen().isOpenDailyExpired(),
  /** Today's daily in the language of the game on screen (the "play today's" button of an expired daily). */
  openDailyOnScreen: (): Promise<OpenResult> => onScreen().openDaily(),
  /** Practice in the language of the game on screen (result screen buttons). */
  resumePracticeOnScreen: (): Promise<OpenResult> => onScreen().resumePractice(),
  startPracticeOnScreen: (wordLength: number): Promise<OpenResult> => onScreen().startPractice(wordLength, { difficulty: onScreenDifficulty() }),
  /** A free help on the game on screen (saved first, then shown). */
  useHelp: (kind: HelpRequest, meaning?: MeaningRequest): Promise<HelpOutcome> => onScreen().useHelp(kind, meaning),
};

let startup: Promise<void> | null = null;

/** Starts storage once (English first: it restores the settings), then saves every settings change. */
export function startGameService(): Promise<void> {
  startup ??= gameServiceFor('en')
    .init()
    .then(async () => {
      // The chosen language is known only once settings are restored.
      if (activeGameLanguage() !== 'en') await gameServiceFor(activeGameLanguage()).init();
      useSettings.subscribe((state, previous) => {
        const a = serializeSettings(pickSettingsValues(state));
        const b = serializeSettings(pickSettingsValues(previous));
        if (Object.keys(a).some((k) => a[k] !== b[k])) void settingsOwner().saveSettings();
        if (state.gameLanguage !== previous.gameLanguage) void switchGameLanguage(playableGameLanguage(previous.gameLanguage));
      });
    });
  return startup;
}

/**
 * After a game-language change: speech stops; the game being typed in the old language is saved (its
 * draft flushed) and stays where it is; the new language's library is loaded. Nothing of
 * either language is closed, replaced or reset.
 */
async function switchGameLanguage(previous: GameLanguage): Promise<void> {
  // A word of the old language is never read on in the new one.
  stopSpeaking();
  await gameServiceFor(previous).flush();
  await gameServiceFor(activeGameLanguage()).init();
}

/** Library of the chosen game language (or of `language`), re-rendering when the choice changes. */
export function useLibrary<T>(selector: (state: LibraryState) => T, language?: GameLanguage): T {
  const chosen = useSettings((s) => playableGameLanguage(s.gameLanguage));
  return useStore(gameServiceFor(language ?? chosen).library, selector);
}

/** Global settings have one owner, the English service, whatever the game language. */
const settingsOwner = () => gameServiceFor('en');
const isSettingsUnsaved = (l: LibraryState) => l.settingsUnsaved || l.storage === 'unavailable';

/** Settings are not stored right now (a failed write or no storage); they stay applied and are retried. */
export const settingsUnsavedNow = (): boolean => isSettingsUnsaved(settingsOwner().library.getState());

/** The same, re-rendering when it changes (the Settings screen warning). */
export function useSettingsUnsaved(): boolean {
  return useStore(settingsOwner().library, isSettingsUnsaved);
}
