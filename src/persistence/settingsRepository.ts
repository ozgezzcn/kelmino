import type { Database } from './database';

export type StoredSettings = Readonly<Record<string, string>>;

export async function loadSettingValues(db: Database): Promise<StoredSettings> {
  const rows = await db.read((sql) => sql.all<{ key: unknown; value: unknown }>('SELECT key, value FROM settings'));
  const values: Record<string, string> = {};
  for (const row of rows) if (typeof row.key === 'string' && typeof row.value === 'string') values[row.key] = row.value;
  return values;
}

/** Saves all given keys together, or none of them. */
export async function saveSettingValues(db: Database, values: StoredSettings): Promise<void> {
  await db.transaction(async (sql) => {
    for (const [key, value] of Object.entries(values)) {
      await sql.run(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
        [key, value],
      );
    }
  });
}
