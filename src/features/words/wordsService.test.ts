/** Words service on a real SQLite engine (node:sqlite), not expo-sqlite on a device. */
import { Database } from '@/persistence/database';
import { migrate } from '@/persistence/migrations';
import { openNodeDriver, type NodeDriverHooks } from '@/persistence/testing/nodeDriver';

import { createWordsService } from './wordsService';

async function setup(hooks: NodeDriverHooks = {}, failOpen = false) {
  const db = new Database(openNodeDriver(':memory:', hooks));
  await migrate(db);
  let n = 0;
  const saved = jest.fn();
  const service = createWordsService({
    openDatabase: () => (failOpen ? Promise.reject(new Error('no storage')) : Promise.resolve(db)),
    now: () => new Date('2026-12-16T10:00:00Z'),
    newId: () => `w${++n}`,
    learningVersion: () => 'learn-1',
    haptics: { saved },
  });
  await service.load();
  return { db, service, saved };
}

describe('words service', () => {
  it('empty collection on a fresh database', async () => {
    const { service } = await setup();
    expect(service.store.getState()).toEqual({ status: 'ready', words: [] });
  });

  it('save shows the word only after the write; a second save is "already-saved"', async () => {
    const { service, saved } = await setup();
    expect(await service.save('CRANE')).toBe('saved');
    expect(service.store.getState().words.map((w) => w.word)).toEqual(['crane']);
    expect(service.isSaved('Crane')).toBe(true);
    expect(saved).toHaveBeenCalledTimes(1);
    expect(await service.save('crane')).toBe('already-saved');
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('rapid double tap: both calls share one write', async () => {
    const { service, db } = await setup();
    const [a, b] = await Promise.all([service.save('crane'), service.save('CRANE')]);
    expect([a, b]).toEqual(['saved', 'saved']);
    expect(await db.read((sql) => sql.all('SELECT id FROM saved_words'))).toHaveLength(1);
  });

  it('a failed transaction never shows the word as saved', async () => {
    const { service, saved } = await setup({ failWhen: (sql) => sql.startsWith('INSERT INTO saved_words (') });
    expect(await service.save('crane')).toBe('failed');
    expect(service.isSaved('crane')).toBe(false);
    expect(service.store.getState().words).toEqual([]);
    expect(saved).not.toHaveBeenCalled();
  });

  it('storage unavailable: status says so and nothing is saved', async () => {
    const { service } = await setup({}, true);
    expect(service.store.getState().status).toBe('unavailable');
    expect(await service.save('crane')).toBe('failed');
    expect(service.isSaved('crane')).toBe(false);
  });

  it('remove + undo restores the same entry; status and review updates persist', async () => {
    const { service } = await setup();
    await service.save('crane');
    expect(await service.setStatus('crane', 'learning')).toBe(true);
    expect(await service.recordReview('crane', 'mastered')).toBe(true);
    const entry = service.store.getState().words[0]!;
    expect(entry).toMatchObject({ status: 'mastered', reviewCount: 1 });
    const removed = await service.remove('crane');
    expect(removed).toEqual(entry);
    expect(service.store.getState().words).toEqual([]);
    expect(await service.undoRemove(removed!)).toBe(true);
    expect(service.store.getState().words).toEqual([entry]);
  });

  it('persistence: a new service instance reads the same collection', async () => {
    const { service, db } = await setup();
    await service.save('crane');
    const again = createWordsService({
      openDatabase: () => Promise.resolve(db),
      now: () => new Date(),
      newId: () => 'x',
      learningVersion: () => null,
      haptics: { saved: () => undefined },
    });
    await again.load();
    expect(again.store.getState().words.map((w) => w.word)).toEqual(['crane']);
  });

  it('invalid words are refused', async () => {
    const { service } = await setup();
    expect(await service.save('can’t')).toBe('failed');
  });
});

describe('words service: one collection per game language', () => {
  it('the same spelling saved in English and Turkish is two words; removing one keeps the other', async () => {
    const { service, db } = await setup();
    expect(await service.save('CAN', null, 'en')).toBe('saved');
    expect(await service.save('CAN', null, 'tr')).toBe('saved');
    expect(service.store.getState().words.map((w) => [w.word, w.language]).sort()).toEqual([
      ['can', 'en'],
      ['can', 'tr'],
    ]);
    await service.remove('can', 'en');
    expect(service.isSaved('can', 'en')).toBe(false);
    expect(service.isSaved('can', 'tr')).toBe(true);
    expect(await db.read((sql) => sql.all('SELECT normalized_word AS word, language FROM saved_words'))).toEqual([{ word: 'can', language: 'tr' }]);
  });

  it('Turkish words are stored in Turkish lower case (IŞIK → ışık, İĞNE → iğne) without an English learning version', async () => {
    const { service, db } = await setup();
    await service.save('IŞIK', null, 'tr');
    await service.save('İĞNE', null, 'tr');
    const rows = await db.read((sql) => sql.all('SELECT normalized_word AS word, learning_version AS v FROM saved_words ORDER BY normalized_word'));
    expect(rows).toEqual([
      { word: 'iğne', v: null },
      { word: 'ışık', v: null },
    ]);
    expect(service.isSaved('ışık', 'tr')).toBe(true);
    expect(service.isSaved('işik', 'tr')).toBe(false);
  });

  it('double tap on Save for the same word in two languages never merges the writes', async () => {
    const { service, db } = await setup();
    await Promise.all([service.save('kalem', null, 'tr'), service.save('kalem', null, 'tr'), service.save('KALEM', null, 'en')]);
    expect(await db.read((sql) => sql.all('SELECT language FROM saved_words ORDER BY language'))).toEqual([{ language: 'en' }, { language: 'tr' }]);
  });
});

describe('words service: bilingual learning', () => {
  it('reviewing a Turkish word updates only that word; the English word of the same spelling is untouched', async () => {
    const { service } = await setup();
    await service.save('SON', null, 'en');
    await service.save('SON', null, 'tr');
    expect(await service.recordReview('son', 'mastered', 'tr')).toBe(true);
    const by = (l: string) => service.store.getState().words.find((w) => w.language === l)!;
    expect([by('tr').status, by('tr').reviewCount]).toEqual(['mastered', 1]);
    expect([by('en').status, by('en').reviewCount]).toEqual(['saved', 0]);
  });

  it('remove + undo of a Turkish word keeps its identity, status and review count', async () => {
    const { service } = await setup();
    await service.save('IŞIK', null, 'tr');
    await service.recordReview('ışık', 'learning', 'tr');
    const before = service.store.getState().words[0]!;
    const gone = await service.remove('ışık', 'tr');
    expect(service.isSaved('ışık', 'tr')).toBe(false);
    expect(await service.undoRemove(gone!)).toBe(true);
    expect(service.store.getState().words[0]).toEqual(before);
  });

  it('no dictionary content is copied into the saved-word rows (meanings come from the offline data)', async () => {
    const { db } = await setup();
    const columns = (await db.read((sql) => sql.all('PRAGMA table_info(saved_words)'))) as { name: string }[];
    expect(columns.map((c) => c.name).filter((n) => /definition|translation|meaning|example|gloss/i.test(n))).toEqual([]);
  });
});
