import difficultyData from '@/data/generated/difficulty.json';
import { DAILY_SCHEDULE, difficultyTiers, wordDataFor } from '@/data/wordData';

import { DEFAULT_DIFFICULTY, helpAllowance, isDifficulty, isGameDifficulty, offersHelp, practicePool } from './difficulty';
import { attemptsForLength, SUPPORTED_WORD_LENGTHS } from './rules';

describe('difficulty rules', () => {
  it('Easy is the default; only the three levels are valid choices', () => {
    expect(DEFAULT_DIFFICULTY).toBe('easy');
    for (const v of ['easy', 'normal', 'hard']) expect(isDifficulty(v)).toBe(true);
    for (const v of ['classic', 'EASY', '', null, 1]) expect(isDifficulty(v)).toBe(false);
    expect(isGameDifficulty('classic')).toBe(true);
  });

  it.each(SUPPORTED_WORD_LENGTHS.map((n) => [n]))('%i letters: Easy, Normal and Hard helps', (n) => {
    const easy = helpAllowance('easy', n);
    expect(easy.firstLetter).toBe(n <= 7 ? 'auto' : 'optional');
    expect([easy.reveal, easy.eliminate]).toEqual(n <= 5 ? [2, 2] : [1, 1]);
    expect(easy.meaning).toBe(1);
    expect(helpAllowance('normal', n)).toEqual({ firstLetter: 'none', reveal: 1, eliminate: 1, meaning: 1 });
    expect(helpAllowance('hard', n)).toEqual({ firstLetter: 'none', reveal: 0, eliminate: 0, meaning: 0 });
    // Games started under help rules 1 finish with them: no meaning hint.
    expect(helpAllowance('easy', n, 'practice', 1).meaning).toBe(0);
    expect(helpAllowance('normal', n, 'practice', 1)).toEqual({ firstLetter: 'none', reveal: 1, eliminate: 1, meaning: 0 });
    expect(offersHelp(helpAllowance('hard', n))).toBe(false);
  });

  it('classic games never get helps; dailies only from help rules 2 (1 reveal, 1 removal, 1 meaning)', () => {
    for (const n of SUPPORTED_WORD_LENGTHS) {
      expect(offersHelp(helpAllowance('classic', n))).toBe(false);
      expect(offersHelp(helpAllowance('classic', n, 'daily', 0))).toBe(false);
      expect(offersHelp(helpAllowance('classic', n, 'daily', 1))).toBe(false);
      expect(helpAllowance('classic', n, 'daily', 2)).toEqual({ firstLetter: 'none', reveal: 1, eliminate: 1, meaning: 1 });
      // The daily cannot have a level: whatever is stored, it gets the daily's helps.
      expect(helpAllowance('easy', n, 'daily', 2)).toEqual(helpAllowance('classic', n, 'daily', 2));
    }
  });

  it('unknown or invalid help rules versions give no helps (never more than this app knows)', () => {
    for (const v of [-1, 0, 1.5, 3, 99, Number.NaN]) expect(offersHelp(helpAllowance('easy', 5, 'practice', v))).toBe(false);
  });

  it('tries do not depend on the level: 6 up to 6 letters, 7 for 7–8, 8 for 9–10', () => {
    expect(SUPPORTED_WORD_LENGTHS.map(attemptsForLength)).toEqual([6, 6, 6, 6, 7, 7, 8, 8]);
  });
});

describe('practicePool', () => {
  const answers = ['AAA', 'BBB', 'CCC', 'DDD'];
  const data = { wordlistVersion: 'v1', tiers: { '3': '1231' } };
  it('filters by tier: Easy ⊆ Normal ⊆ Hard, in list order', () => {
    expect(practicePool(answers, 'easy', 3, data, 'v1')).toEqual(['AAA', 'DDD']);
    expect(practicePool(answers, 'normal', 3, data, 'v1')).toEqual(['AAA', 'BBB', 'DDD']);
    expect(practicePool(answers, 'hard', 3, data, 'v1')).toBe(answers);
  });
  it('falls back to every answer on a version or length mismatch or an empty pool (never empty)', () => {
    expect(practicePool(answers, 'easy', 3, data, 'v2')).toBe(answers);
    expect(practicePool(answers, 'easy', 3, { wordlistVersion: 'v1', tiers: { '3': '12' } }, 'v1')).toBe(answers);
    expect(practicePool(answers, 'easy', 3, { wordlistVersion: 'v1', tiers: { '3': '3333' } }, 'v1')).toBe(answers);
    expect(practicePool(answers, 'easy', 3, null, 'v1')).toBe(answers);
  });
});

describe('production pools (generated difficulty data)', () => {
  // Reference counts of the difficulty analysis (Easy / Normal / Hard).
  const REFERENCE = { en: [2615, 8876, 10143], tr: [2674, 6089, 8200] } as const;

  it.each(['en', 'tr'] as const)('%s: matches its word list and the reference counts', (lang) => {
    const data = wordDataFor(lang);
    const tiers = difficultyTiers(lang);
    expect(tiers?.wordlistVersion).toBe(data.dictionary.version);
    const totals = [0, 0, 0];
    for (const n of SUPPORTED_WORD_LENGTHS) {
      const all = data.dictionary.answersOfLength(n);
      expect(tiers?.tiers[String(n)]).toHaveLength(all.length);
      const easy = data.practicePool('easy', n);
      const normal = data.practicePool('normal', n);
      const hard = data.practicePool('hard', n);
      expect(hard).toBe(all); // Hard: the whole answer list
      const normalSet = new Set(normal);
      expect(easy.every((w) => normalSet.has(w))).toBe(true);
      expect(normal.every((w) => data.dictionary.isAnswer(w))).toBe(true);
      expect(easy.length).toBeGreaterThan(0);
      totals[0]! += easy.length;
      totals[1]! += normal.length;
      totals[2]! += hard.length;
    }
    expect(totals).toEqual([...REFERENCE[lang]]);
  });

  it('reviewed words with a rare first meaning are not Easy, yet stay in Normal and Hard, and stay guessable', () => {
    for (const [language, words] of [['en', ['ACE', 'BREED', 'GALAXY', 'GENERIC', 'PLATE', 'SLANT', 'STILL']], ['tr', ['FAVORİ', 'HALİFE']]] as const) {
      const data = wordDataFor(language);
      for (const word of words) {
        const n = [...word].length;
        expect([word, data.practicePool('easy', n).includes(word)]).toEqual([word, false]);
        expect([word, data.practicePool('normal', n).includes(word)]).toEqual([word, true]);
        expect([word, data.practicePool('hard', n).includes(word)]).toEqual([word, true]);
        expect([word, data.dictionary.isAccepted(word)]).toEqual([word, true]);
      }
    }
  });

  it('pools are computed once per level and length', () => {
    const en = wordDataFor('en');
    expect(en.practicePool('easy', 5)).toBe(en.practicePool('easy', 5));
  });

  it('difficulty never limits accepted guesses or touches the daily schedules', () => {
    const en = wordDataFor('en');
    const hardOnly = en.dictionary.answersOfLength(5).find((w) => !en.practicePool('normal', 5).includes(w));
    expect(hardOnly).toBeDefined();
    expect(en.dictionary.isAccepted(hardOnly!)).toBe(true);
    // The schedule object is the generated one, untouched.
    expect(DAILY_SCHEDULE).toBe(en.schedule);
  });

  it('stays small: one digit per answer, no word stored twice', () => {
    const text = JSON.stringify(difficultyData);
    expect(text.length).toBeLessThan(25_000);
    expect(/[A-ZÇĞİÖŞÜ]{3,}/.test(JSON.stringify(difficultyData.languages))).toBe(false);
  });
});
