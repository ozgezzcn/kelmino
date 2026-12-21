import {
  addUtcDays,
  formatCountdown,
  isUtcDateKey,
  msUntilNextUtcMidnight,
  utcDateKey,
  utcWeekStart,
} from './dates';

describe('UTC date keys', () => {
  it('uses the UTC day whatever the offset of the instant', () => {
    expect(utcDateKey(new Date('2026-12-16T23:59:59.999Z'))).toBe('2026-12-16');
    expect(utcDateKey(new Date('2026-12-17T08:30:00+09:00'))).toBe('2026-12-16');
    expect(utcDateKey(new Date('2026-12-16T20:00:00-05:00'))).toBe('2026-12-17');
  });
  it('validates keys, rejecting impossible dates', () => {
    expect(isUtcDateKey('2028-02-29')).toBe(true);
    expect(isUtcDateKey('2027-02-29')).toBe(false);
    expect(isUtcDateKey('2026-13-01')).toBe(false);
    expect(isUtcDateKey('2026-1-01')).toBe(false);
    expect(isUtcDateKey(20261216)).toBe(false);
  });
  it('adds days across month, year and leap-day boundaries', () => {
    expect(addUtcDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addUtcDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addUtcDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addUtcDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(() => addUtcDays('nope', 1)).toThrow(RangeError);
  });
  it('starts weeks on Monday', () => {
    expect(utcWeekStart('2026-12-16')).toBe('2026-12-14'); // Wednesday → Monday
    expect(utcWeekStart('2026-12-14')).toBe('2026-12-14');
    expect(utcWeekStart('2026-12-20')).toBe('2026-12-14'); // Sunday
    expect(utcWeekStart('2027-01-01')).toBe('2026-12-28');
    expect(() => utcWeekStart('bad')).toThrow(RangeError);
  });
});

describe('daily countdown', () => {
  it('counts to the next UTC midnight from the real instant (no accumulated drift)', () => {
    expect(msUntilNextUtcMidnight(new Date('2026-12-16T23:59:59.000Z'))).toBe(1000);
    expect(msUntilNextUtcMidnight(new Date('2026-12-16T00:00:00.000Z'))).toBe(86_400_000);
    expect(msUntilNextUtcMidnight(new Date('2026-12-16T21:00:00-05:00'))).toBe(22 * 3_600_000); // 02:00 UTC
  });
  it('formats HH:MM:SS, rounding up partial seconds and never going negative', () => {
    expect(formatCountdown(86_400_000)).toBe('24:00:00');
    expect(formatCountdown(3_723_400)).toBe('01:02:04');
    expect(formatCountdown(999)).toBe('00:00:01');
    expect(formatCountdown(0)).toBe('00:00:00');
    expect(formatCountdown(-5)).toBe('00:00:00');
  });
});
