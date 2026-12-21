import { DEV_ANSWERS_BY_LENGTH, DEV_DAILY_SCHEDULE, DEV_DICTIONARY_SOURCE } from '@/data/devWordList';

import { validateDailySchedule } from './daily';
import { createDictionary, DictionaryError } from './dictionary';
import { pickPracticeTarget } from './practice';
import { SUPPORTED_WORD_LENGTHS } from './rules';

describe('createDictionary', () => {
  const d = createDictionary({ version: 'v', answers: ['bloom', 'OWL', 'STAR'], acceptedGuesses: ['robot', 'ROBOT'] });

  it('normalizes, groups and sorts answers by length', () => {
    expect(d.version).toBe('v');
    expect(d.answersOfLength(5)).toEqual(['BLOOM']);
    expect(d.answersOfLength(4)).toEqual(['STAR']);
    expect(d.answersOfLength(9)).toEqual([]);
  });
  it('treats every answer as an accepted guess', () => {
    expect(d.isAccepted('BLOOM')).toBe(true);
    expect(d.isAccepted('ROBOT')).toBe(true);
    expect(d.isAnswer('ROBOT')).toBe(false);
    expect(d.isAccepted('ZZZZZ')).toBe(false);
  });
  it('throws on malformed source words', () => {
    expect(() => createDictionary({ version: 'v', answers: ['AB'], acceptedGuesses: [] })).toThrow(DictionaryError);
    expect(() => createDictionary({ version: 'v', answers: [], acceptedGuesses: ['caf é'] })).toThrow(DictionaryError);
  });
  it('answer selection does not depend on source order', () => {
    const a = createDictionary({ version: 'v', answers: ['SPARK', 'BLOOM', 'OCEAN'], acceptedGuesses: [] });
    const b = createDictionary({ version: 'v', answers: ['OCEAN', 'SPARK', 'BLOOM'], acceptedGuesses: [] });
    expect(a.answersOfLength(5)).toEqual(b.answersOfLength(5));
  });
});

describe('development fixture', () => {
  const dev = createDictionary(DEV_DICTIONARY_SOURCE);

  it('is clearly labelled as a development list', () => {
    expect(DEV_DICTIONARY_SOURCE.version).toMatch(/^dev-/);
  });
  it.each(SUPPORTED_WORD_LENGTHS)('has answers of length %i, each of that length', (len) => {
    const group = DEV_ANSWERS_BY_LENGTH[len] ?? [];
    expect(group.length).toBeGreaterThanOrEqual(5);
    group.forEach((w) => expect(w).toHaveLength(len));
    expect(new Set(group).size).toBe(group.length);
    expect(dev.answersOfLength(len)).toHaveLength(group.length);
  });
  it('has a valid daily schedule', () => {
    expect(validateDailySchedule(DEV_DAILY_SCHEDULE, dev)).toEqual([]);
  });
});

describe('pickPracticeTarget', () => {
  const d = createDictionary({ version: 'v', answers: ['BLOOM', 'OCEAN', 'SPARK', 'OWL'], acceptedGuesses: [] });

  it('uses the injected random source', () => {
    expect(pickPracticeTarget(d, 5, () => 0)).toBe('BLOOM');
    expect(pickPracticeTarget(d, 5, () => 0.99)).toBe('SPARK');
    expect(pickPracticeTarget(d, 5, () => 1)).toBe('SPARK'); // clamps an out-of-range source
  });
  it('avoids repeating the previous word when possible', () => {
    expect(pickPracticeTarget(d, 5, () => 0, 'BLOOM')).toBe('OCEAN');
    expect(pickPracticeTarget(d, 3, () => 0, 'OWL')).toBe('OWL'); // only one word of length 3
  });
  it('returns null when no word of the length exists', () => {
    expect(pickPracticeTarget(d, 8, () => 0)).toBeNull();
  });
});
