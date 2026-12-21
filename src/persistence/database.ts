import type { SqlDriver } from './driver';

/**
 * One connection, one queue. Every read, write and transaction runs strictly in the
 * order it was requested, so a late write can never overtake a newer one and no
 * statement can slip into another caller's transaction. (expo-sqlite's exclusive
 * transactions are not available on web, so the app serializes itself.)
 */
export class Database {
  private tail: Promise<unknown> = Promise.resolve();

  constructor(readonly driver: SqlDriver) {}

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task, task);
    this.tail = result.catch(() => undefined);
    return result;
  }

  read<T>(task: (sql: SqlDriver) => Promise<T>): Promise<T> {
    return this.enqueue(() => task(this.driver));
  }

  /** Commits when `task` resolves; rolls back everything when it throws. */
  transaction<T>(task: (sql: SqlDriver) => Promise<T>): Promise<T> {
    return this.enqueue(async () => {
      await this.driver.exec('BEGIN IMMEDIATE');
      try {
        const value = await task(this.driver);
        await this.driver.exec('COMMIT');
        return value;
      } catch (error) {
        await this.driver.exec('ROLLBACK').catch(() => undefined);
        throw error;
      }
    });
  }

  /** Waits for everything queued so far (used before the app is backgrounded). */
  idle(): Promise<void> {
    return this.enqueue(async () => undefined);
  }

  close(): Promise<void> {
    return this.enqueue(() => this.driver.close());
  }
}
