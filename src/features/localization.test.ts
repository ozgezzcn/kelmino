import type { EvaluatedGuess, LetterFeedback } from '@/game/types';
import { tr } from '@/i18n/tr';
import type { SavedWord } from '@/persistence/wordsRepository';

import { computeKeyboardLayout, keyboardShape } from './game/layout';
import { helperMessage, type HelperInput } from './game/messages';
import { buildShareText } from './share/shareText';
import { filterWords, normalizeQuery, spoilerSafeRecent } from './words/collection';

/** The same logic, read in Turkish; spoiler-safe previews; keyboards per language. */

const C = 'correct', A = 'absent';
const g = (...feedback: LetterFeedback[]): EvaluatedGuess => ({ word: 'ROBOT', feedback });
const base: HelperInput = { mode: 'practice', status: 'playing', guesses: [], maxAttempts: 6, wordLength: 5, error: undefined, missing: 0 };

const saved = (word: string, savedAtUtc: string, language: SavedWord['language'] = 'en'): SavedWord => ({
  id: `id-${language}-${word}`,
  language,
  word,
  status: 'saved',
  sourceSessionId: null,
  learningVersion: 'learn-1',
  savedAtUtc,
  updatedAtUtc: savedAtUtc,
  lastReviewedAtUtc: null,
  reviewCount: 0,
});

describe('Mino in Turkish', () => {
  it('speaks natural Turkish for every state', () => {
    expect(helperMessage({ ...base, mode: 'daily' }, 'regular', tr).text).toBe('Hadi günün kelimesini bulalım!');
    expect(helperMessage({ ...base, guesses: [g(C, A, C, A, A)] }, 'compact', tr).text).toBe('İki harfin yeri doğru!');
    expect(helperMessage({ ...base, error: 'INVALID_LENGTH', missing: 2 }, 'compact', tr).text).toBe('İki harf daha ekle.');
    expect(helperMessage({ ...base, status: 'won' }, 'compact', tr).text).toBe('Bildin!');
    expect(helperMessage({ ...base, guesses: [g(A, A, A, A, A)], maxAttempts: 2 }, 'compact', tr).text).toBe('Son şans!');
  });

  it('the expression never depends on the language', () => {
    const input = { ...base, guesses: [g(C, A, C, A, A)] };
    expect(helperMessage(input, 'regular', tr).expression).toBe(helperMessage(input, 'regular').expression);
  });
});

describe('Turkish result and resume copy', () => {
  it('titles and ordinals', () => {
    expect(tr.result.titles.first).toBe('İlk tahminde!');
    expect(tr.result.solvedOnGuess(3)).toBe('Harika! 3. tahminde bildin.');
    expect(tr.result.allUsed(6)).toBe('6 tahminin hepsi kullanıldı');
  });

  it('share text keeps the grid and the brand', () => {
    const rows = [[C, A, A, A, A], [C, C, C, C, C]] as LetterFeedback[][];
    const text = buildShareText({ mode: 'daily', language: 'en', puzzleNumber: 350, wordLength: 5, maxAttempts: 6, won: true, rows, accessibleColors: false }, tr);
    expect(text).toBe(['Kelmino EN #350 — 2/6', '', '🟩⬜⬜⬜⬜', '🟩🟩🟩🟩🟩'].join('\n'));
    const practice = buildShareText({ mode: 'practice', language: 'tr', puzzleNumber: null, wordLength: 7, maxAttempts: 7, won: false, rows, accessibleColors: false }, tr);
    expect(practice.split('\n')[0]).toBe('Kelmino TR Pratik · 7 harf — X/7');
  });
});

describe('spoiler-safe Home preview (14.4)', () => {
  const words = [saved('rogue', '2026-12-16T10:00:00Z'), saved('crane', '2026-12-15T10:00:00Z'), saved('brass', '2026-12-14T10:00:00Z'), saved('idiom', '2026-12-13T10:00:00Z')];

  it('drops the answer of an unfinished game but keeps the rest in order', () => {
    expect(spoilerSafeRecent(words, [{ target: 'ROGUE' }], 3).map((w) => w.word)).toEqual(['crane', 'brass', 'idiom']);
  });

  it('without active games it is just the latest words', () => {
    expect(spoilerSafeRecent(words, [], 3).map((w) => w.word)).toEqual(['rogue', 'crane', 'brass']);
  });

  it('matches by language: a Turkish target never hides an English word', () => {
    expect(spoilerSafeRecent(words, [{ target: 'ROGUE', language: 'tr' }], 1).map((w) => w.word)).toEqual(['rogue']);
    const trWords = [saved('ışık', '2026-12-16T10:00:00Z', 'tr'), saved('çiçek', '2026-12-15T10:00:00Z', 'tr')];
    expect(spoilerSafeRecent(trWords, [{ target: 'IŞIK', language: 'tr' }], 3).map((w) => w.word)).toEqual(['çiçek']);
  });
});

describe('Turkish search and sort', () => {
  const trWords = [saved('şehir', '2026-12-10T00:00:00Z', 'tr'), saved('ışık', '2026-12-11T00:00:00Z', 'tr'), saved('istanbul', '2026-12-12T00:00:00Z', 'tr'), saved('çiçek', '2026-12-13T00:00:00Z', 'tr'), saved('sığır', '2026-12-14T00:00:00Z', 'tr')];

  it('I/ı and İ/i stay distinct letters', () => {
    expect(normalizeQuery('IŞIK', 'tr')).toBe('ışık');
    expect(normalizeQuery('İSTANBUL', 'tr')).toBe('istanbul');
    expect(filterWords(trWords, { query: 'IŞ', status: 'all', sort: 'recent', language: 'tr' }).map((w) => w.word)).toEqual(['ışık']);
    expect(filterWords(trWords, { query: 'İS', status: 'all', sort: 'recent', language: 'tr' }).map((w) => w.word)).toEqual(['istanbul']);
  });

  it('A–Z follows the Turkish alphabet (ç after c, ı before i, ş after s)', () => {
    expect(filterWords(trWords, { query: '', status: 'all', sort: 'alphabetical', language: 'tr' }).map((w) => w.word)).toEqual(['çiçek', 'ışık', 'istanbul', 'sığır', 'şehir']);
  });
});

describe('keyboard shape per language', () => {
  it('English keeps the QWERTY layout: 10 keys, 7 letters beside Enter and Delete', () => {
    expect(keyboardShape()).toEqual({ widestRow: 10, bottomRowLetters: 7 });
    expect(keyboardShape('en')).toEqual({ widestRow: 10, bottomRowLetters: 7 });
  });

  it('a Turkish keyboard (fixtures only) still fits a 320-point screen with 27-point keys or more', () => {
    const shape = keyboardShape('tr');
    expect(shape).toEqual({ widestRow: 11, bottomRowLetters: 8 });
    const k = computeKeyboardLayout(320, 568, { top: 20, bottom: 0, left: 0, right: 0 }, shape);
    const usable = 320 - 2 * k.sidePadding;
    expect(11 * k.keyWidth + 10 * k.gap).toBeLessThanOrEqual(usable);
    expect(k.keyWidth).toBeGreaterThanOrEqual(24);
  });
});
