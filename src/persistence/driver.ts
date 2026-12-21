export type SqlValue = string | number | null;

/**
 * The few SQLite calls the app needs. Implemented by expo-sqlite in the app and by
 * Node's built-in SQLite in tests, so repository code runs on a real engine in both.
 * Always use `?` parameters for values; never build SQL from user data.
 */
export interface SqlDriver {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: readonly SqlValue[]): Promise<{ changes: number }>;
  get<T>(sql: string, params?: readonly SqlValue[]): Promise<T | null>;
  all<T>(sql: string, params?: readonly SqlValue[]): Promise<T[]>;
  close(): Promise<void>;
}
