/**
 * Test-only SqlDriver on Node's built-in SQLite (a real SQLite engine, not a mock).
 * Loaded through process.getBuiltinModule so Jest's module registry is bypassed.
 * Never imported by app code (enforced by ESLint); not part of any bundle.
 */
function loadSqlite() {
  const mod = process.getBuiltinModule && process.getBuiltinModule('node:sqlite');
  if (!mod) throw new Error('node:sqlite is not available in this Node version');
  return mod;
}

function openNodeDriver(path = ':memory:', hooks = {}) {
  const { DatabaseSync } = loadSqlite();
  const db = new DatabaseSync(path);
  const fail = (sql) => {
    if (hooks.failWhen && hooks.failWhen(sql)) throw new Error('simulated storage failure');
  };
  const prepare = (sql) => db.prepare(sql);
  return {
    raw: db,
    exec: async (sql) => {
      fail(sql);
      db.exec(sql);
    },
    run: async (sql, params = []) => {
      fail(sql);
      const r = prepare(sql).run(...params);
      return { changes: Number(r.changes) };
    },
    get: async (sql, params = []) => {
      fail(sql);
      return prepare(sql).get(...params) ?? null;
    },
    all: async (sql, params = []) => {
      fail(sql);
      return prepare(sql).all(...params);
    },
    close: async () => db.close(),
  };
}

/** A fresh file path in the OS temp folder, for reopen tests. */
function tempDbPath() {
  const os = process.getBuiltinModule('node:os');
  const path = process.getBuiltinModule('node:path');
  return path.join(os.tmpdir(), `kelmino-test-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);
}

function removeDb(file) {
  const fs = process.getBuiltinModule('node:fs');
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.rmSync(file + suffix, { force: true });
    } catch {
      // best effort: a file still locked by Windows stays in the temp folder
    }
  }
}

module.exports = { openNodeDriver, tempDbPath, removeDb };
