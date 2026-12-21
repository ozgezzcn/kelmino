import { tr } from '@/i18n/tr';
import type { StoredGame } from '@/persistence/records';
import { evaluateGuess } from '@/game/evaluate';

import { dailyHero, dailyNumber, resumeCard } from './homeState';

function stored(over: { status?: StoredGame['status']; guesses?: string[]; mode?: 'daily' | 'practice'; target?: string; puzzleId?: string; max?: number }): StoredGame {
  const target = over.target ?? 'ROGUE';
  const guesses = (over.guesses ?? []).map((w) => ({ word: w, feedback: evaluateGuess(target, w) }));
  return {
    id: 'g1',
    game: {
      mode: over.mode ?? 'daily',
      rules: { wordLength: target.length, maxAttempts: over.max ?? 6 },
      target,
      guesses,
      currentInput: '',
      ...(over.puzzleId ? { puzzleId: over.puzzleId } : {}),
    },
    status: over.status ?? 'playing',
    dailyDateUtc: over.mode === 'practice' ? null : '2026-12-16',
    datasetVersion: 'en-1+daily-1',
    revision: 1,
    official: null,
    startedAtUtc: '2026-12-16T10:00:00.000Z',
    updatedAtUtc: '2026-12-16T10:00:00.000Z',
    completedAtUtc: null,
  } as StoredGame;
}

describe('home: daily hero state', () => {
  it('new: no daily saved for today', () => {
    expect(dailyHero({ todayDaily: null, dailyBlocked: null })).toEqual({ kind: 'new' });
  });
  it('in progress: real tries used', () => {
    expect(dailyHero({ todayDaily: stored({ guesses: ['CRANE', 'PLANT'] }), dailyBlocked: null })).toEqual({ kind: 'playing', used: 2, maxAttempts: 6 });
  });
  it('won: real number of attempts', () => {
    expect(dailyHero({ todayDaily: stored({ status: 'won', guesses: ['CRANE', 'ROGUE'] }), dailyBlocked: null })).toEqual({ kind: 'won', attempts: 2, maxAttempts: 6 });
  });
  it('lost', () => {
    expect(dailyHero({ todayDaily: stored({ status: 'lost' }), dailyBlocked: null })).toEqual({ kind: 'lost', maxAttempts: 6 });
  });
  it('unavailable: only a storage failure offers Try again', () => {
    expect(dailyHero({ todayDaily: null, dailyBlocked: 'storage' })).toEqual({ kind: 'unavailable', reason: 'storage', canRetry: true });
    expect(dailyHero({ todayDaily: null, dailyBlocked: 'schedule' })).toMatchObject({ reason: 'schedule', canRetry: false });
    expect(dailyHero({ todayDaily: stored({}), dailyBlocked: 'record' })).toMatchObject({ kind: 'unavailable', canRetry: false });
  });
});

describe('home: resume card', () => {
  it('shows real progress and only colours, never letters or the answer', () => {
    const card = resumeCard(stored({ mode: 'practice', target: 'PLANETS', max: 7, guesses: ['BUILDER', 'PLASTER', 'PLANNER'] }));
    expect(card).toMatchObject({ wordLength: 7, used: 3, maxAttempts: 7, summary: '7 letters · 3 of 7 tries' });
    expect(card?.rows).toHaveLength(3);
    expect(JSON.stringify(card)).not.toMatch(/PLANETS|BUILDER|PLASTER|PLANNER/);
  });
  it('reads naturally in Turkish: no plural after a number, never the answer', () => {
    const card = resumeCard(stored({ mode: 'practice', target: 'PLANETS', max: 7, guesses: ['BUILDER', 'PLASTER', 'PLANNER'] }), tr);
    expect(card?.summary).toBe('7 harf · 3/7 tahmin');
    expect(JSON.stringify(card)).not.toMatch(/PLANETS|BUILDER|PLASTER|PLANNER/);
  });
  it('no card without a game in progress', () => {
    expect(resumeCard(null)).toBeNull();
    expect(resumeCard(stored({ status: 'won', guesses: ['ROGUE'] }))).toBeNull();
  });
  it('reads the puzzle number of a stored daily', () => {
    expect(dailyNumber(stored({ puzzleId: 'en-1+daily-1#351' }))).toBe(351);
    expect(dailyNumber(stored({}))).toBeNull();
    expect(dailyNumber(null)).toBeNull();
  });
});
