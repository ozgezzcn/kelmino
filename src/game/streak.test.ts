import { computeStreak, type DailyResult } from './streak';

const W = (dateUtc: string): DailyResult => ({ dateUtc, won: true });
const L = (dateUtc: string): DailyResult => ({ dateUtc, won: false });

describe('computeStreak (UTC days, official dailies only)', () => {
  it('no games → 0 / 0', () => {
    expect(computeStreak([], '2026-12-16')).toEqual({ current: 0, best: 0 });
  });
  it('first win → 1', () => {
    expect(computeStreak([W('2026-12-16')], '2026-12-16')).toEqual({ current: 1, best: 1 });
  });
  it('spec example: 16–18 won, 19 not played yet keeps 3; a loss on 19 → 0; a win on 20 → 1', () => {
    const base = [W('2026-12-16'), W('2026-12-17'), W('2026-12-18')];
    expect(computeStreak(base, '2026-12-18')).toEqual({ current: 3, best: 3 });
    expect(computeStreak(base, '2026-12-19')).toEqual({ current: 3, best: 3 });
    expect(computeStreak([...base, L('2026-12-19')], '2026-12-19')).toEqual({ current: 0, best: 3 });
    expect(computeStreak([...base, L('2026-12-19'), W('2026-12-20')], '2026-12-20')).toEqual({ current: 1, best: 3 });
  });
  it('spec example: a missed day resets the streak on the next opening', () => {
    expect(computeStreak([W('2026-12-16'), W('2026-12-17')], '2026-12-19')).toEqual({ current: 0, best: 2 });
  });
  it('a gap inside history splits runs; best keeps the longest', () => {
    const r = [W('2026-12-01'), W('2026-12-02'), W('2026-12-03'), W('2026-12-04'), W('2026-12-06'), W('2026-12-07')];
    expect(computeStreak(r, '2026-12-07')).toEqual({ current: 2, best: 4 });
  });
  it('the same day counted once (duplicate result ignored), in any input order', () => {
    const r = [W('2026-12-17'), W('2026-12-16'), W('2026-12-17'), L('2026-12-17')];
    expect(computeStreak(r, '2026-12-17')).toEqual({ current: 2, best: 2 });
  });
  it('crosses month, year and leap-day boundaries', () => {
    expect(computeStreak([W('2026-11-30'), W('2026-12-01')], '2026-12-01').current).toBe(2);
    expect(computeStreak([W('2026-12-31'), W('2027-01-01'), W('2027-01-02')], '2027-01-02').current).toBe(3);
    expect(computeStreak([W('2028-02-28'), W('2028-02-29'), W('2028-03-01')], '2028-03-01').current).toBe(3);
    expect(computeStreak([W('2027-02-28'), W('2027-03-01')], '2027-03-01').current).toBe(2); // no Feb 29 in 2027
  });
  it('results dated after today (clock moved back) count for neither current nor best', () => {
    expect(computeStreak([W('2026-12-20'), W('2026-12-21')], '2026-12-16')).toEqual({ current: 0, best: 0 });
    // A real 2-day run before today plus a 4-day run "in the future": only the real one counts.
    const r = [W('2026-12-14'), W('2026-12-15'), W('2026-12-17'), W('2026-12-18'), W('2026-12-19'), W('2026-12-20')];
    expect(computeStreak(r, '2026-12-16')).toEqual({ current: 2, best: 2 });
    // A future loss does not break today's streak either.
    expect(computeStreak([W('2026-12-15'), W('2026-12-16'), L('2026-12-17')], '2026-12-16')).toEqual({ current: 2, best: 2 });
  });
  it('future results are kept, not deleted: they count once the clock reaches them', () => {
    const r = [W('2026-12-15'), W('2026-12-16'), W('2026-12-17')];
    expect(computeStreak(r, '2026-12-15')).toEqual({ current: 1, best: 1 });
    expect(computeStreak(r, '2026-12-17')).toEqual({ current: 3, best: 3 });
  });
  it('ignores malformed dates and a malformed today', () => {
    expect(computeStreak([W('2026-02-30'), W('2026-12-16')], '2026-12-16')).toEqual({ current: 1, best: 1 });
    expect(computeStreak([W('2026-12-16')], 'nope')).toEqual({ current: 0, best: 1 });
  });
});
