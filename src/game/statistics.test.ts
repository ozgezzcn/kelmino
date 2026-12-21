import { computeStatistics, type CompletedGame } from './statistics';

const TODAY = '2026-12-16'; // a Wednesday
let n = 0;
function game(over: Partial<CompletedGame>): CompletedGame {
  n++;
  const mode = over.mode ?? 'practice';
  return {
    id: `g${n}`,
    mode,
    wordLength: 5,
    maxAttempts: 6,
    won: true,
    attempts: 3,
    completedAtUtc: `${over.dailyDateUtc ?? TODAY}T10:00:00.000Z`,
    dailyDateUtc: null,
    official: mode === 'daily',
    ...over,
  };
}
const daily = (dailyDateUtc: string, won: boolean, attempts = 4, official = true) =>
  game({ mode: 'daily', dailyDateUtc, won, attempts: won ? attempts : 6, official });

describe('computeStatistics', () => {
  it('empty history: zeros, no NaN or Infinity, no fake data', () => {
    const s = computeStatistics([], 'overall', TODAY);
    expect(s).toMatchObject({ played: 0, won: 0, lost: 0, winRate: 0, averageGuesses: null, topAttempts: null });
    expect(s.distribution).toHaveLength(6);
    expect(s.distribution.every((r) => r.count === 0)).toBe(true);
    expect(s.byLength.every((l) => l.played === 0 && l.winRate === 0)).toBe(true);
    expect(s.streak).toEqual({ current: 0, best: 0 });
    expect(JSON.stringify(s)).not.toMatch(/NaN|Infinity/);
  });

  it('mixed wins and losses: rate rounded to a whole percent, averages over wins only', () => {
    const games = [game({ attempts: 2 }), game({ attempts: 3 }), game({ won: false, attempts: 6 })];
    const s = computeStatistics(games, 'overall', TODAY);
    expect(s).toMatchObject({ played: 3, won: 2, lost: 1, winRate: 67, averageGuesses: 2.5 });
  });

  it('100% and 0% win rates', () => {
    expect(computeStatistics([game({}), game({})], 'overall', TODAY).winRate).toBe(100);
    expect(computeStatistics([game({ won: false }), game({ won: false })], 'overall', TODAY)).toMatchObject({ winRate: 0, averageGuesses: null });
  });

  it('guess distribution counts wins only and marks the most frequent row', () => {
    const games = [game({ attempts: 4 }), game({ attempts: 4 }), game({ attempts: 2 }), game({ won: false, attempts: 6 })];
    const s = computeStatistics(games, 'overall', TODAY);
    expect(s.distribution.map((r) => r.count)).toEqual([0, 1, 0, 2, 0, 0]);
    expect(s.topAttempts).toBe(4);
  });

  it('ties for the top row go to fewer guesses', () => {
    const s = computeStatistics([game({ attempts: 5 }), game({ attempts: 3 })], 'overall', TODAY);
    expect(s.topAttempts).toBe(3);
  });

  it('supports 7- and 8-try games (rows grow to 8, never beyond)', () => {
    const games = [game({ wordLength: 8, maxAttempts: 7, attempts: 7 }), game({ wordLength: 10, maxAttempts: 8, attempts: 8 })];
    const s = computeStatistics(games, 'overall', TODAY);
    expect(s.distribution.map((r) => r.attempts)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(s.distribution[6]?.count).toBe(1);
    expect(s.distribution[7]?.count).toBe(1);
    expect(computeStatistics(games, 'daily', TODAY).distribution).toHaveLength(6);
  });

  it('filters: daily and practice separate; overall combines', () => {
    const games = [daily('2026-12-15', true, 3), daily(TODAY, false), game({ mode: 'practice', attempts: 5 })];
    expect(computeStatistics(games, 'daily', TODAY)).toMatchObject({ played: 2, won: 1, dailyCompleted: 2, practiceCompleted: 0 });
    expect(computeStatistics(games, 'practice', TODAY)).toMatchObject({ played: 1, won: 1, dailyCompleted: 0, practiceCompleted: 1 });
    expect(computeStatistics(games, 'overall', TODAY)).toMatchObject({ played: 3, won: 2, dailyCompleted: 2, practiceCompleted: 1 });
  });

  it('expired dailies count nowhere: not played, not in streak', () => {
    const games = [daily('2026-12-15', true), daily(TODAY, true, 2, false)];
    const s = computeStatistics(games, 'overall', TODAY);
    expect(s.played).toBe(1);
    expect(s.streak).toEqual({ current: 1, best: 1 });
    expect(s.week.find((d) => d.dateUtc === TODAY)?.state).toBe('today');
  });

  it('the same completed game is counted once', () => {
    const g = game({});
    expect(computeStatistics([g, g, { ...g }], 'overall', TODAY).played).toBe(1);
  });

  it('streak is always daily-based, even on the practice filter', () => {
    const games = [daily('2026-12-14', true), daily('2026-12-15', true), game({}), game({})];
    expect(computeStatistics(games, 'practice', TODAY).streak).toEqual({ current: 2, best: 2 });
  });

  it('performance by word length covers 3–10 with real counts', () => {
    const games = [game({ wordLength: 3 }), game({ wordLength: 3, won: false }), game({ wordLength: 10, maxAttempts: 8 })];
    const s = computeStatistics(games, 'overall', TODAY);
    expect(s.byLength.map((l) => l.wordLength)).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
    expect(s.byLength[0]).toEqual({ wordLength: 3, played: 2, won: 1, winRate: 50 });
    expect(s.byLength[7]).toEqual({ wordLength: 10, played: 1, won: 1, winRate: 100 });
  });

  it('weekly activity: Monday–Sunday UTC week with won / lost / missed / today / upcoming', () => {
    const games = [daily('2026-12-14', true), daily('2026-12-15', false), daily('2026-12-08', true), game({})];
    const s = computeStatistics(games, 'overall', TODAY);
    expect(s.week.map((d) => d.dateUtc)).toEqual([
      '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20',
    ]);
    expect(s.week.map((d) => d.state)).toEqual(['won', 'lost', 'today', 'upcoming', 'upcoming', 'upcoming', 'upcoming']);
    expect(s.week.map((d) => d.isToday)).toEqual([false, false, true, false, false, false, false]);
    expect(s.week[2]?.games).toBe(1);

    const later = computeStatistics([daily('2026-12-14', true)], 'overall', '2026-12-17');
    expect(later.week.map((d) => d.state).slice(0, 4)).toEqual(['won', 'missed', 'missed', 'today']);
    const wonToday = computeStatistics([daily(TODAY, true)], 'overall', TODAY);
    expect(wonToday.week[2]).toMatchObject({ state: 'won', isToday: true });
  });

  it('weekly counts follow the filter; daily marks stay official dailies on every filter', () => {
    const games = [
      daily(TODAY, true),
      game({ completedAtUtc: `${TODAY}T11:00:00.000Z` }),
      game({ completedAtUtc: `${TODAY}T12:00:00.000Z`, won: false, attempts: 6 }),
      daily('2026-12-15', true, 3, false), // expired: counted nowhere
    ];
    const count = (f: 'overall' | 'daily' | 'practice') => computeStatistics(games, f, TODAY).week[2];
    expect(count('overall')).toMatchObject({ state: 'won', games: 3 });
    expect(count('daily')).toMatchObject({ state: 'won', games: 1 });
    expect(count('practice')).toMatchObject({ state: 'won', games: 2 });
    expect(computeStatistics(games, 'overall', TODAY).week[1]).toMatchObject({ state: 'missed', games: 0 });
  });
});

describe('hint statistics', () => {
  it('daily wins with and without hints are official dailies; the rate is over games that offered hints, per filter', () => {
    const games: CompletedGame[] = [
      game({ id: 'd1', mode: 'daily', dailyDateUtc: '2026-12-14', official: true, won: true, helps: 0, helpsOffered: true }),
      game({ id: 'd2', mode: 'daily', dailyDateUtc: '2026-12-15', official: true, won: true, helps: 2, helpsOffered: true }),
      game({ id: 'd3', mode: 'daily', dailyDateUtc: '2026-12-13', official: true, won: true }), // before hints existed
      game({ id: 'd4', mode: 'daily', dailyDateUtc: '2026-12-12', official: false, won: true, helps: 1, helpsOffered: true }), // expired
      game({ id: 'p1', mode: 'practice', won: false, helps: 1, helpsOffered: true }),
      game({ id: 'p2', mode: 'practice', won: true, helps: 0, helpsOffered: false }), // Hard
    ];
    const all = computeStatistics(games, 'overall', TODAY).hints;
    expect(all).toEqual({ dailyWinsUnassisted: 2, dailyWinsAssisted: 1, offered: 3, assisted: 2, rate: 67 });
    expect(computeStatistics(games, 'practice', TODAY).hints).toMatchObject({ offered: 1, assisted: 1, rate: 100, dailyWinsAssisted: 1 });
    expect(computeStatistics([], 'overall', TODAY).hints.rate).toBeNull();
  });
});
