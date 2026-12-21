/**
 * The app's game-service wiring (one service per game language) on a real SQLite engine
 * (node:sqlite, not a device). Only the database opener is replaced.
 */
import { Database } from '@/persistence/database';
import { migrate } from '@/persistence/migrations';
import { loadSettingValues } from '@/persistence/settingsRepository';
import { openNodeDriver, type NodeDriverHooks } from '@/persistence/testing/nodeDriver';
import { useSettings } from '@/store/settingsStore';

import { gameService, gameServiceFor, settingsUnsavedNow, startGameService } from './service';

// Hoisted by Jest above the imports.
const mockStorage: { db?: Database; hooks: NodeDriverHooks } = { hooks: {} };
jest.mock('@/persistence/appDatabase', () => ({ openAppDatabase: async () => mockStorage.db }));
jest.mock('@/features/learning/speech', () => ({ stopSpeaking: jest.fn() }));
const hooks = mockStorage.hooks;
let db: Database;

const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise<void>((r) => setImmediate(() => r()));
};

beforeAll(async () => {
  db = new Database(openNodeDriver(':memory:', hooks));
  mockStorage.db = db;
  await migrate(db);
  await startGameService();
});

describe('global settings have one owner in every game language', () => {
  it('Turkish chosen, a settings write fails: the warning shows, and the retry stores the latest choice', async () => {
    useSettings.getState().setGameLanguage('tr');
    await settle();
    await gameServiceFor('tr').init();
    hooks.failWhen = (sql) => sql.includes('INTO settings');
    useSettings.getState().setHapticsEnabled(false);
    await settle();
    expect(settingsUnsavedNow()).toBe(true);
    useSettings.getState().setReduceMotion(true); // changed again while storage is failing

    hooks.failWhen = undefined;
    await gameService.flush(); // background / foreground retry
    expect(settingsUnsavedNow()).toBe(false);
    expect(await loadSettingValues(db)).toMatchObject({ haptics: '0', reduce_motion: '1', game_language: 'tr' });
  });

  it('only the owner writes settings: the Turkish service never does', async () => {
    const writes: string[] = [];
    hooks.failWhen = (sql) => (sql.includes('INTO settings') && writes.push(sql), false);
    await gameServiceFor('tr').flush();
    await gameServiceFor('tr').retryStorage();
    expect(writes).toHaveLength(0);
    useSettings.getState().setAccessibleColors(true);
    await settle();
    expect(writes.length).toBeGreaterThan(0);
    hooks.failWhen = undefined;
  });

  it('switching the game language leaves the interface language alone, and the reverse', async () => {
    useSettings.getState().setAppLanguage('en');
    useSettings.getState().setGameLanguage('en');
    await settle();
    expect(useSettings.getState().appLanguage).toBe('en');
    useSettings.getState().setAppLanguage('tr');
    await settle();
    expect(useSettings.getState().gameLanguage).toBe('en');
    expect(await loadSettingValues(db)).toMatchObject({ app_language: 'tr', game_language: 'en' });
  });
});
