import { DAILY_SCHEDULE } from '@/data/wordData';
import { evaluateGuess } from '@/game/evaluate';

import { buildShareText, type ShareInput } from './shareText';

const TARGET = 'ROGUE';
const GUESSES = ['CRANE', 'SLOTH', 'ROGUE'];
const base: ShareInput = {
  mode: 'daily',
  language: 'en',
  puzzleNumber: 350,
  wordLength: 5,
  maxAttempts: 6,
  won: true,
  rows: GUESSES.map((g) => evaluateGuess(TARGET, g)),
  accessibleColors: false,
};

describe('spoiler-free share text', () => {
  it('won daily: number, real attempt count and one row per guess', () => {
    expect(buildShareText(base)).toBe(['Kelmino EN #350 — 3/6', '', '⬜🟨⬜⬜🟩', '⬜⬜🟨⬜⬜', '🟩🟩🟩🟩🟩'].join('\n'));
  });

  it('lost: X over the real maximum', () => {
    const rows = ['CRANE', 'SLOTH', 'PIVOT', 'BLIMP', 'FUZZY', 'DWELT'].map((g) => evaluateGuess(TARGET, g));
    expect(buildShareText({ ...base, won: false, rows }).split('\n')[0]).toBe('Kelmino EN #350 — X/6');
  });

  it('never contains the answer, a guessed word, letters, links or ids', () => {
    const text = buildShareText(base);
    for (const word of [TARGET, ...GUESSES]) expect(text.toUpperCase()).not.toContain(word);
    expect(text).not.toMatch(/https?:|www\.|[a-z]{2,}-\d|@/i);
    expect(text.replace('Kelmino EN', '')).not.toMatch(/[A-Za-z]{2,}/);
  });

  it('colour-blind mode uses orange/blue squares', () => {
    const text = buildShareText({ ...base, accessibleColors: true });
    expect(text).toContain('🟧🟧🟧🟧🟧');
    expect(text).not.toContain('🟩');
  });

  it('practice: length and tries, no daily number', () => {
    expect(buildShareText({ ...base, mode: 'practice', puzzleNumber: null, wordLength: 7, maxAttempts: 7 }).split('\n')[0]).toBe('Kelmino EN Practice · 7 letters — 3/7');
  });

  it('works for a real scheduled daily without leaking it', () => {
    const target = DAILY_SCHEDULE.words[0]!;
    const text = buildShareText({ ...base, rows: [evaluateGuess(target, target)], puzzleNumber: 1 });
    expect(text).toBe('Kelmino EN #1 — 1/6\n\n🟩🟩🟩🟩🟩');
    expect(text).not.toContain(target);
  });
});

describe('share text and languages', () => {
  const { tr } = jest.requireActual<typeof import('@/i18n/tr')>('@/i18n/tr');
  const rows = [['absent', 'present', 'absent', 'absent', 'correct'], ['correct', 'correct', 'correct', 'correct', 'correct']] as const;
  const daily = (language: 'en' | 'tr') => ({ ...base, language, rows });

  it('the daily title names the game language, whatever the interface language (all four combinations)', () => {
    expect(buildShareText(daily('tr'), tr).split('\n')[0]).toBe('Kelmino TR #350 — 2/6'); // TR UI + TR game
    expect(buildShareText(daily('tr')).split('\n')[0]).toBe('Kelmino TR #350 — 2/6'); // EN UI + TR game
    expect(buildShareText(daily('en'), tr).split('\n')[0]).toBe('Kelmino EN #350 — 2/6'); // TR UI + EN game
    expect(buildShareText(daily('en')).split('\n')[0]).toBe('Kelmino EN #350 — 2/6'); // EN UI + EN game
    expect(buildShareText(daily('tr'), tr)).toBe(buildShareText(daily('tr')));
  });

  it('a Turkish result has the same grid and nothing else: no answer, guesses or letters', () => {
    const text = buildShareText(daily('tr'), tr);
    expect(text).toBe('Kelmino TR #350 — 2/6\n\n⬜🟨⬜⬜🟩\n🟩🟩🟩🟩🟩');
    expect(text.replace('Kelmino TR', '')).not.toMatch(/\p{L}{2,}/u);
  });

  it('practice keeps the interface wording, with the game language code', () => {
    const practice = buildShareText({ ...base, mode: 'practice', language: 'tr', puzzleNumber: null, wordLength: 7, maxAttempts: 7, won: false, rows, accessibleColors: true }, tr);
    expect(practice.split('\n')[0]).toBe('Kelmino TR Pratik · 7 harf — X/7');
    expect(practice).toContain('🟧🟧🟧🟧🟧');
  });

  it('hints used: one line with the count only (EN and TR), never letters, meaning or translation', () => {
    expect(buildShareText({ ...daily('en'), hints: 1 })).toBe('Kelmino EN #350 — 2/6\n💡 1 hint\n\n⬜🟨⬜⬜🟩\n🟩🟩🟩🟩🟩');
    expect(buildShareText({ ...daily('en'), hints: 2 }).split('\n')[1]).toBe('💡 2 hints');
    const t = buildShareText({ ...daily('tr'), hints: 3 }, tr);
    expect(t.split('\n')[1]).toBe('💡 3 ipucu');
    expect(t.replace('Kelmino TR', '').replace('ipucu', '')).not.toMatch(/\p{L}{2,}/u);
    expect(buildShareText({ ...daily('en'), hints: 0 })).toBe(buildShareText(daily('en')));
  });
});
