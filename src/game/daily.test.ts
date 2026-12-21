import {
  DAILY_EPOCH_UTC_MS,
  dailyPuzzleId,
  dailyDateForNumber,
  getDailyPuzzle,
  getDailyScheduleRange,
  parseDailyPuzzleNumber,
  getDailyPuzzleNumber,
  validateDailySchedule,
  type DailySchedule,
} from './daily';
import { createDictionary } from './dictionary';

const schedule: DailySchedule = { version: 'v1', words: ['BLOOM', 'SPARK', 'OCEAN'] };
const at = (iso: string) => new Date(iso);

describe('getDailyPuzzleNumber', () => {
  it('puzzle #1 starts at the epoch (2026-01-01 00:00 UTC)', () => {
    expect(new Date(DAILY_EPOCH_UTC_MS).toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(getDailyPuzzleNumber(at('2026-01-01T00:00:00Z'))).toBe(1);
    expect(getDailyPuzzleNumber(at('2026-01-01T23:59:59.999Z'))).toBe(1);
  });
  it('changes exactly at UTC midnight', () => {
    expect(getDailyPuzzleNumber(at('2026-12-16T23:59:59.999Z'))).toBe(350);
    expect(getDailyPuzzleNumber(at('2026-12-17T00:00:00.000Z'))).toBe(351);
  });
  it('handles month and year changes', () => {
    expect(getDailyPuzzleNumber(at('2026-01-31T12:00:00Z'))).toBe(31);
    expect(getDailyPuzzleNumber(at('2026-02-01T12:00:00Z'))).toBe(32);
    expect(getDailyPuzzleNumber(at('2026-12-31T12:00:00Z'))).toBe(365);
    expect(getDailyPuzzleNumber(at('2027-01-01T00:00:00Z'))).toBe(366);
  });
  it('counts the leap day of 2028', () => {
    // 2026: 365 days, 2027: 365 days → 2028-01-01 is #731
    expect(getDailyPuzzleNumber(at('2028-01-01T00:00:00Z'))).toBe(731);
    expect(getDailyPuzzleNumber(at('2028-02-28T00:00:00Z'))).toBe(789);
    expect(getDailyPuzzleNumber(at('2028-02-29T00:00:00Z'))).toBe(790);
    expect(getDailyPuzzleNumber(at('2028-03-01T00:00:00Z'))).toBe(791);
    expect(getDailyPuzzleNumber(at('2029-01-01T00:00:00Z'))).toBe(731 + 366);
  });
  it('gives the same number for the same instant written in different time zones', () => {
    const instants = ['2026-12-17T04:30:00Z', '2026-12-16T23:30:00-05:00', '2026-12-17T07:30:00+03:00', '2026-12-17T17:30:00+13:00'];
    expect(new Set(instants.map((i) => getDailyPuzzleNumber(at(i))))).toEqual(new Set([351]));
  });
  it('is independent of the process time zone setting', () => {
    const tz = process.env.TZ;
    const instant = at('2026-12-16T22:00:00Z');
    const results = ['UTC', 'Europe/Istanbul', 'America/Los_Angeles', 'Pacific/Kiritimati'].map((zone) => {
      process.env.TZ = zone;
      return getDailyPuzzleNumber(instant);
    });
    process.env.TZ = tz;
    expect(results).toEqual([350, 350, 350, 350]);
  });
  it('yields numbers ≤ 0 before the epoch', () => {
    expect(getDailyPuzzleNumber(at('2025-12-31T23:59:59Z'))).toBe(0);
  });
});

describe('getDailyPuzzle', () => {
  it('is deterministic for the same date and version', () => {
    const a = getDailyPuzzle(at('2026-03-10T08:00:00Z'), schedule);
    const b = getDailyPuzzle(at('2026-03-10T21:00:00Z'), schedule);
    expect(a).toEqual(b);
  });
  it('walks the schedule in order and never wraps around to the first word', () => {
    const words = [1, 2, 3].map((d) => getDailyPuzzle(at(`2026-01-0${d}T12:00:00Z`), schedule)?.word);
    expect(words).toEqual(['BLOOM', 'SPARK', 'OCEAN']);
    expect(getDailyPuzzle(at('2026-01-04T12:00:00Z'), schedule)).toBeNull();
    expect(getDailyPuzzle(at('2030-06-01T12:00:00Z'), schedule)).toBeNull();
  });
  it('has no puzzle before the epoch', () => {
    expect(getDailyPuzzle(at('2025-12-31T12:00:00Z'), schedule)).toBeNull();
  });
  it('carries the UTC day of the puzzle', () => {
    expect(getDailyPuzzle(at('2026-01-02T23:59:59Z'), schedule)).toEqual({ id: 'v1#2', number: 2, word: 'SPARK', dateUtc: '2026-01-02' });
    expect(dailyDateForNumber(350)).toBe('2026-12-16');
    expect(getDailyScheduleRange(schedule)).toEqual({ first: '2026-01-01', last: '2026-01-03' });
    expect(getDailyScheduleRange({ version: 'x', words: [] })).toBeNull();
  });
  it('parses the puzzle number from an id', () => {
    expect(parseDailyPuzzleNumber('daily-1#350')).toBe(350);
    expect(parseDailyPuzzleNumber('daily-1')).toBeNull();
  });
  it('puts the dataset version in the id, so a new schedule never matches an old game', () => {
    const now = at('2026-05-05T12:00:00Z');
    const v2: DailySchedule = { version: 'v2', words: ['SPARK', 'BLOOM', 'OCEAN'] };
    const p1 = getDailyPuzzle(now, { ...schedule, words: Array(200).fill('BLOOM') })!;
    const p2 = getDailyPuzzle(now, { ...v2, words: Array(200).fill('SPARK') })!;
    expect(p1.number).toBe(p2.number);
    expect(p1.id).not.toBe(p2.id);
  });
  it('an empty schedule has no puzzle instead of crashing', () => {
    expect(getDailyPuzzle(at('2026-01-01T00:00:00Z'), { version: 'x', words: [] })).toBeNull();
  });
});

describe('puzzle ids', () => {
  it('a puzzle keeps its id across the day and the next day has another', () => {
    const long = { version: 'v1', words: Array(400).fill('BLOOM') };
    const started = getDailyPuzzle(at('2026-12-16T23:59:00Z'), long)!;
    expect(getDailyPuzzle(at('2026-12-16T23:59:59Z'), long)!.id).toBe(started.id);
    expect(getDailyPuzzle(at('2026-12-17T00:00:01Z'), long)!.id).not.toBe(started.id);
    expect(started.id).toBe(dailyPuzzleId('v1', 350));
  });
});

describe('validateDailySchedule', () => {
  const dictionary = createDictionary({ version: 't', answers: ['BLOOM', 'SPARK', 'OCEAN', 'OWL'], acceptedGuesses: ['ROBOT'] });
  it('accepts a valid schedule', () => {
    expect(validateDailySchedule(schedule, dictionary)).toEqual([]);
  });
  it('reports every problem', () => {
    const bad: DailySchedule = { version: ' ', words: ['BLOOM', 'BLOOM', 'OWL', 'ROBOT'] };
    expect(validateDailySchedule(bad, dictionary)).toEqual([
      'version is empty',
      'BLOOM: duplicate',
      'OWL: length 3',
      'ROBOT: not an answer word',
    ]);
    expect(validateDailySchedule({ version: 'v', words: [] }, dictionary)).toEqual(['schedule is empty']);
  });
});
