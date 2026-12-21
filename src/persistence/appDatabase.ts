import { Platform } from 'react-native';

import { Database } from './database';
import { openExpoDriver } from './expoDriver';
import { migrate } from './migrations';

let opening: Promise<Database> | null = null;

const RETRY_DELAYS_MS = [150, 300, 600, 1000, 1500];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Web only: the database file is held by a worker. After a reload the previous page's
 * worker can still hold it for a moment, so a lock error is retried briefly. A second
 * open tab keeps failing and that tab runs unsaved (and says so).
 */
const isTransientLock = (error: unknown) =>
  Platform.OS === 'web' && error instanceof Error && /Access Handle|locked|busy/i.test(error.message);

async function openOnce(): Promise<Database> {
  const db = new Database(await openExpoDriver());
  await migrate(db);
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    // Release the file promptly so a reload can open it.
    window.addEventListener('pagehide', () => void db.close().catch(() => undefined), { once: true });
  }
  return db;
}

/**
 * The app's single connection to lexora.db, opened and migrated once. Concurrent and
 * repeated callers (React Strict Mode runs effects twice) share the same promise.
 * A failure is not cached, so a later call can retry.
 */
export function openAppDatabase(): Promise<Database> {
  opening ??= (async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await openOnce();
      } catch (error) {
        const delay = RETRY_DELAYS_MS[attempt];
        if (delay === undefined || !isTransientLock(error)) throw error;
        await sleep(delay);
      }
    }
  })().catch((error: unknown) => {
    opening = null;
    throw error;
  });
  return opening;
}
