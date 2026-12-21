import type { SqlDriver } from '../driver';

export interface NodeDriver extends SqlDriver {
  /** The underlying node:sqlite DatabaseSync, for tests that tamper with rows directly. */
  readonly raw: { exec(sql: string): void; prepare(sql: string): { run(...params: unknown[]): unknown; all(...p: unknown[]): unknown[] } };
}

export interface NodeDriverHooks {
  /** Throw a simulated storage error for matching statements. */
  failWhen?: (sql: string) => boolean;
}

export function openNodeDriver(path?: string, hooks?: NodeDriverHooks): NodeDriver;

export function tempDbPath(): string;
export function removeDb(file: string): void;
