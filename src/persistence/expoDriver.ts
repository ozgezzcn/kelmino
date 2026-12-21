import { openDatabaseAsync, type SQLiteBindValue } from 'expo-sqlite';

import type { SqlDriver, SqlValue } from './driver';

const DATABASE_NAME = 'lexora.db';

const bind = (params: readonly SqlValue[] = []) => params as SQLiteBindValue[];

/** expo-sqlite's async API behind the app's SqlDriver interface. */
export async function openExpoDriver(name: string = DATABASE_NAME): Promise<SqlDriver> {
  const db = await openDatabaseAsync(name);
  return {
    exec: (sql) => db.execAsync(sql),
    run: async (sql, params) => {
      const result = await db.runAsync(sql, bind(params));
      return { changes: result.changes };
    },
    get: <T,>(sql: string, params?: readonly SqlValue[]) => db.getFirstAsync<T>(sql, bind(params)),
    all: <T,>(sql: string, params?: readonly SqlValue[]) => db.getAllAsync<T>(sql, bind(params)),
    close: () => db.closeAsync(),
  };
}
