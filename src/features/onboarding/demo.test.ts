import { DAILY_SCHEDULE, wordDataFor } from '@/data/wordData';
import { DAILY_WORD_LENGTH } from '@/game/rules';
import { en } from '@/i18n/en';

import { learning } from '../learning/learningData';

import { DEMO, demoRows, ONBOARDING_FLOW } from './demo';

const DEMO_ROWS = demoRows('en');
const DEMO_WORD = DEMO.en.word;

describe('introduction demo', () => {
  it('uses the real engine: first row shows all three clue types, last row solves it', () => {
    expect(DEMO_ROWS[0]).toEqual({ word: 'MINT', feedback: ['correct', 'absent', 'present', 'absent'] });
    expect(DEMO_ROWS.at(-1)!.feedback.every((f) => f === 'correct')).toBe(true);
    expect(DEMO_ROWS.at(-1)!.word).toBe(DEMO.en.target);
  });

  it('can never be a daily answer (the daily is always five letters) and is not in the schedule', () => {
    expect(DEMO.en.target.length).not.toBe(DAILY_WORD_LENGTH);
    expect(DEMO_WORD.length).not.toBe(DAILY_WORD_LENGTH);
    const schedule = new Set(DAILY_SCHEDULE.words.map((w) => w.toLowerCase()));
    expect(schedule.has(DEMO.en.target.toLowerCase())).toBe(false);
    expect(schedule.has(DEMO_WORD)).toBe(false);
  });

  it('the sample word card has a real definition and example from the bundled data', () => {
    const info = learning.lookup(DEMO_WORD)!;
    expect(info.senses[0]?.definition).toBeTruthy();
    expect(info.senses[0]?.example).toBeTruthy();
  });

  it('explanations name the letter', () => {
    expect(en.onboarding.explain.present('N')).toBe('N is in the word, but in another spot.');
  });
});

describe('introduction in Turkish', () => {
  const tr = wordDataFor('tr');

  it('four screens: welcome, game language, clues, keeping words', () => {
    expect(ONBOARDING_FLOW).toEqual(['welcome', 'language', 'clues', 'keep']);
  });

  it('the Turkish round uses Turkish letters and the real engine: İŞTE shows all three colours, then ŞİŞE solves it', () => {
    // Hand-checked: E is in place; İ and Ş are in ŞİŞE elsewhere; T is not in it.
    expect(demoRows('tr')).toEqual([
      { word: 'İŞTE', feedback: ['present', 'present', 'absent', 'correct'] },
      { word: 'ŞİŞE', feedback: ['correct', 'correct', 'correct', 'correct'] },
    ]);
  });

  it('Turkish demo words are real Turkish words, never a daily answer, and get no English meaning', () => {
    expect(tr.dictionary.isAccepted(DEMO.tr.target)).toBe(true);
    for (const w of DEMO.tr.guesses) expect(tr.dictionary.isAccepted(w)).toBe(true);
    expect(DEMO.tr.target).toHaveLength(4);
    expect(DEMO.tr.word).toHaveLength(6);
    expect(tr.schedule.words).not.toContain(DEMO.tr.target);
    expect(learning.lookup(DEMO.tr.word, 'tr')).toEqual({ word: 'kelime', senses: [] });
  });
});
