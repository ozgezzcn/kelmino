import { getDailyPuzzle, getDailyScheduleRange, validateDailySchedule } from '@/game/daily';
import { SUPPORTED_WORD_LENGTHS } from '@/game/rules';

import { DEV_WORD_LIST_VERSION } from './devWordList';
import schedule from './generated/daily-schedule.json';
import manifest from './generated/manifest.json';
import wordlists from './generated/wordlists.json';
import { DAILY_SCHEDULE, WORD_DICTIONARY } from './wordData';

const split = (packed: string, n: number) => Array.from({ length: packed.length / n }, (_, i) => packed.slice(i * n, i * n + n));
const group = (map: Record<string, string>, n: number) => split(map[String(n)] ?? '', n);

describe('production word lists (generated)', () => {
  it.each(SUPPORTED_WORD_LENGTHS)('%i letters: A-Z only, sorted, unique, answers ⊂ accepted', (n) => {
    const accepted = group(wordlists.accepted, n);
    const answers = group(wordlists.answers, n);
    expect(answers.length).toBeGreaterThan(300);
    expect(accepted.length).toBeGreaterThan(answers.length);
    for (const list of [accepted, answers]) {
      expect(list.every((w) => /^[A-Z]+$/.test(w) && w.length === n)).toBe(true);
      expect([...list].sort()).toEqual(list);
      expect(new Set(list).size).toBe(list.length);
    }
    const acceptedSet = new Set(accepted);
    expect(answers.filter((w) => !acceptedSet.has(w))).toEqual([]);
  });

  it('has at least 1000 five-letter answers and matches the manifest counts', () => {
    expect(group(wordlists.answers, 5).length).toBeGreaterThanOrEqual(1000);
    for (const n of SUPPORTED_WORD_LENGTHS) {
      const counts = manifest.counts as { accepted: Record<string, number>; answers: Record<string, number> };
      expect(group(wordlists.accepted, n).length).toBe(counts.accepted[String(n)]);
      expect(group(wordlists.answers, n).length).toBe(counts.answers[String(n)]);
    }
  });

  it('keeps known offensive words out of both pools and sensitive words out of answers', () => {
    for (const w of ['FUCK', 'CUNT', 'NIGGER', 'WHORE', 'SLUT', 'FAGGOT']) expect(WORD_DICTIONARY.isAccepted(w)).toBe(false);
    for (const w of ['KILL', 'IDIOT', 'NAKED', 'DRUG', 'MURDER', 'SUICIDE', 'BUTT']) expect(WORD_DICTIONARY.isAnswer(w)).toBe(false);
    // ordinary words the offensive list would catch through an inflection stay playable
    for (const w of ['BUTTER', 'COCKPIT', 'SCATTER', 'ESCORT']) expect(WORD_DICTIONARY.isAccepted(w)).toBe(true);
  });

  it('accepts common words and rejects names, abbreviations and non-words', () => {
    for (const w of ['CRANE', 'APPLE', 'HELLO', 'RIVER', 'JAZZ', 'MUMMY', 'DICTIONARY']) expect(WORD_DICTIONARY.isAccepted(w)).toBe(true);
    for (const w of ['XQZTV', 'LONDON', 'NASA', 'AAAAA']) expect(WORD_DICTIONARY.isAccepted(w)).toBe(false);
  });

  it('is not the development fixture', () => {
    expect(WORD_DICTIONARY.version).toBe(manifest.wordlistVersion);
    expect(WORD_DICTIONARY.version).not.toBe(DEV_WORD_LIST_VERSION);
  });
});

describe('daily schedule (generated, append-only)', () => {
  it('is valid: 5 letters, answers, no duplicates', () => {
    expect(validateDailySchedule(DAILY_SCHEDULE, WORD_DICTIONARY)).toEqual([]);
    expect(schedule.words.length).toBeGreaterThanOrEqual(1000);
  });
  it('is not alphabetical', () => {
    const sorted = [...schedule.words].sort();
    expect(schedule.words).not.toEqual(sorted);
    const ascending = schedule.words.slice(1).filter((w, i) => w > schedule.words[i]!).length;
    expect(ascending / schedule.words.length).toBeLessThan(0.7);
  });
  it('pins the first days so a rebuild that reorders the schedule fails loudly', () => {
    expect(schedule.version).toBe('daily-1');
    expect(schedule.words.slice(0, 5)).toEqual(['BOAST', 'BUILD', 'BRASS', 'FLOOR', 'SPOON']);
  });
  it('gives the same puzzle in every time zone at one instant, and a new one after UTC midnight', () => {
    const a = getDailyPuzzle(new Date('2026-12-16T23:59:59.999Z'), DAILY_SCHEDULE)!;
    const b = getDailyPuzzle(new Date('2026-12-17T08:59:59.999+09:00'), DAILY_SCHEDULE)!;
    const c = getDailyPuzzle(new Date('2026-12-17T00:00:00.000Z'), DAILY_SCHEDULE)!;
    expect(b).toEqual(a);
    expect(c.number).toBe(a.number + 1);
    expect(c.word).not.toBe(a.word);
    expect(a.id).toBe('daily-1#350');
  });
  it('runs from 2026-01-01 to 2029-04-15 and has no daily afterwards (no wrap to the first word)', () => {
    expect(schedule.words).toHaveLength(1201);
    expect(getDailyScheduleRange(DAILY_SCHEDULE)).toEqual({ first: '2026-01-01', last: '2029-04-15' });
    expect(getDailyPuzzle(new Date('2029-04-15T23:59:59Z'), DAILY_SCHEDULE)?.number).toBe(1201);
    expect(getDailyPuzzle(new Date('2029-04-16T00:00:00Z'), DAILY_SCHEDULE)).toBeNull();
    expect(getDailyPuzzle(new Date('2025-12-31T23:59:59Z'), DAILY_SCHEDULE)).toBeNull();
  });
});
