import { evaluateGuess } from '@/game/evaluate';
import type { EvaluatedGuess, LetterFeedback } from '@/game/types';
import { en, type Messages } from '@/i18n/en';
import { tr } from '@/i18n/tr';

import { helperMessage, lockedPositions, type AssistInput, type HelperInput } from './messages';

const C = 'correct', P = 'present', A = 'absent';
const g = (...feedback: LetterFeedback[]): EvaluatedGuess => ({ word: 'ROBOT', feedback });
const base: HelperInput = { mode: 'practice', status: 'playing', guesses: [], maxAttempts: 6, wordLength: 5, error: undefined, missing: 0 };
const msg = (o: Partial<HelperInput>, d: 'regular' | 'compact' = 'regular') => helperMessage({ ...base, ...o }, d);

describe('helperMessage — states', () => {
  it.each([
    [{ mode: 'daily' as const }, "Let's find today's word!", 'idle'],
    [{ guesses: [g(A, A, A, A, A)] }, 'Good start!', 'happy'],
    [{ guesses: [g(C, A, C, A, A)] }, 'Two letters locked in!', 'happy'],
    [{ guesses: [g(A, A, A, A, A)], maxAttempts: 2 }, 'One last chance!', 'surprised'],
    [{ error: 'WORD_NOT_FOUND' as const }, 'Not in the word list.', 'thinking'],
    [{ error: 'STORAGE' as const }, 'Not saved. Try again.', 'thinking'],
    [{ error: 'INVALID_LENGTH' as const, missing: 2 }, 'Add two more letters.', 'curious'],
    [{ error: 'INVALID_LENGTH' as const, missing: 1 }, 'Add one more letter.', 'curious'],
    [{ status: 'won' as const }, 'You got it!', 'celebrating'],
    [{ status: 'lost' as const }, "Let's try another!", 'encouraging'],
  ])('%p (compact) → %s', (input, text, expression) => {
    expect(msg(input, 'compact')).toEqual({ text, expression });
  });

  it('counts a position confirmed by two guesses once', () => {
    const guesses = [g(C, A, A, A, A), g(C, C, A, A, A)];
    expect(lockedPositions(guesses)).toEqual(new Set([0, 1]));
    expect(msg({ guesses }).text).toBe('Two letters locked in!');
  });

  it('does not repeat "locked in" when a guess adds no new position', () => {
    const guesses = [g(C, A, A, A, A), g(C, A, P, A, A)];
    expect(msg({ guesses }).text).not.toMatch(/locked/);
    expect(msg({ guesses }).expression).toBe('curious');
  });

  it('never names colours (colour-blind mode changes them) or the target', () => {
    const inputs: Partial<HelperInput>[] = [
      {}, { mode: 'daily' }, { guesses: [g(A, A, A, A, A)] }, { guesses: [g(P, A, A, A, A), g(P, A, A, A, A)] },
      { guesses: [g(C, A, A, A, A), g(C, A, A, A, A)] }, { guesses: [g(A, A, A, A, A), g(A, A, A, A, A)] },
      { status: 'won' }, { status: 'lost' }, { error: 'WORD_NOT_FOUND' }, { error: 'INVALID_LENGTH', missing: 9 },
    ];
    for (const i of inputs) for (const d of ['regular', 'compact'] as const) {
      const { text } = msg(i, d);
      expect(text).not.toMatch(/green|yellow|orange|blue|grey|gray|ROBOT/i);
    }
  });

  it('compact wording fits one short line; regular fits two', () => {
    const inputs: Partial<HelperInput>[] = [
      {}, { mode: 'daily' }, { wordLength: 10 }, { status: 'won' }, { status: 'lost' }, { error: 'WORD_NOT_FOUND' }, { error: 'STORAGE' },
      { error: 'INVALID_LENGTH', missing: 7 }, { guesses: [g(A, A, A, A, A)], maxAttempts: 2 },
      { guesses: [g(C, C, C, A, A)] }, { guesses: [g(A, A, A, A, A)] },
      { guesses: [g(A, A, A, A, A), g(P, A, A, A, A)] }, { guesses: [g(C, A, A, A, A), g(C, A, A, A, A)] },
      { guesses: [g(A, A, A, A, A), g(A, A, A, A, A)] },
      { wordLength: 10, guesses: [{ word: 'ABCDEFGHIJ', feedback: [C, C, C, C, C, C, C, C, C, A] }] },
    ];
    for (const i of inputs) {
      expect(msg(i, 'compact').text.length).toBeLessThanOrEqual(24);
      expect(msg(i, 'regular').text.length).toBeLessThanOrEqual(48);
    }
  });
});

describe('helperMessage — practice with hints (assist)', () => {
  const ev = (target: string, word: string): EvaluatedGuess => ({ word, feedback: evaluateGuess(target, word) });
  const assist = (o: Partial<AssistInput> = {}): AssistInput => ({ firstLetter: null, known: 0, available: 2, justUsed: null, ...o });
  const at = (o: Partial<HelperInput>, a: Partial<AssistInput> = {}, d: 'regular' | 'compact' = 'regular', m: Messages = en) =>
    helperMessage({ ...base, ...o, assist: assist(a) }, d, m);

  it('start: names the given first letter, says to type the whole word', () => {
    expect(at({}, { firstLetter: 'C', known: 1 }).text).toBe('Starts with C. Type the full word.');
    expect(at({}, { firstLetter: 'İ', known: 1 }, 'regular', tr).text).toBe('İlk harf İ. Kelimenin tamamını yaz.');
    expect(at({}).text).toBe(helperMessage({ ...base }, 'regular').text); // no first letter: the classic start
  });
  it('after a help: says what it showed (already on screen)', () => {
    expect(at({}, { justUsed: { kind: 'reveal', position: 2, letter: 'A' } }).text).toBe("Letter 3 is A. It's shown faintly in your row.");
    expect(at({}, { justUsed: { kind: 'eliminate', letters: ['T', 'L', 'D'] } }).text).toBe("T, L, D aren't in the word. Their keys are off.");
    expect(at({}, { justUsed: { kind: 'eliminate', letters: ['Ş'] } }, 'compact', tr).text).toBe('Ş yok.');
  });
  it('one letter to go, two tries left (suggests a hint), last chance', () => {
    const t = 'CRANE';
    expect(at({ guesses: [ev(t, 'CRANK')] }, { known: 4 }).text).toMatch(/One letter to go/);
    const two = at({ guesses: [ev(t, 'MOUSE'), ev(t, 'PILOT'), ev(t, 'BUDGY'), ev(t, 'FIFTY')] });
    expect(two).toMatchObject({ suggest: true });
    expect(two.text).toMatch(/Two tries left/);
    expect(at({ guesses: [ev(t, 'MOUSE'), ev(t, 'PILOT'), ev(t, 'BUDGY'), ev(t, 'FIFTY')] }, { available: 0 }).suggest).toBeUndefined();
    expect(at({ guesses: [ev(t, 'MOUSE')], maxAttempts: 2 }).text).toMatch(/last chance/i);
  });
  it('reusing a letter shown not in the word, or a letter in a place it cannot be', () => {
    const t = 'CRANE';
    expect(at({ guesses: [ev(t, 'MOUSE'), ev(t, 'MAGIC')] }).text).toBe("M isn't in the word. Try other letters.");
    expect(at({ guesses: [ev(t, 'BARON'), ev(t, 'LATER')] }).text).toBe("A can't go in that spot. Move it.");
  });
  it('no match on the first guess, and two guesses without progress, suggest a hint only when one is usable', () => {
    const t = 'CRANE';
    expect(at({ guesses: [ev(t, 'PILOT')] })).toMatchObject({ suggest: true });
    expect(at({ guesses: [ev(t, 'PILOT')] }, { available: 0 }).text).toBe(helperMessage({ ...base, guesses: [ev(t, 'PILOT')] }, 'regular').text);
    expect(at({ guesses: [ev(t, 'BRAVE'), ev(t, 'TRADE'), ev(t, 'GRAPE')] })).toMatchObject({ suggest: true, text: 'No new clues for two tries. A hint could help.' });
  });
  it('wins and losses keep their lines; errors come first', () => {
    expect(at({ status: 'won' }).text).toBe(helperMessage({ ...base, status: 'won' }, 'regular').text);
    expect(at({ error: 'WORD_NOT_FOUND' }, { justUsed: { kind: 'reveal', position: 0, letter: 'C' } }).expression).toBe('thinking');
  });
  it('never gives away a hidden letter or the word, in either language, at any width', () => {
    const t = 'CRANE';
    const games = [[], [ev(t, 'MOUSE')], [ev(t, 'MOUSE'), ev(t, 'MAGIC')], [ev(t, 'BARON'), ev(t, 'LATER')], [ev(t, 'PILOT')], [ev(t, 'CRANK')]];
    for (const guesses of games) {
      const shown = new Set(guesses.flatMap((g) => [...g.word]));
      for (const m of [en, tr]) for (const d of ['regular', 'compact'] as const) {
        const { text } = at({ guesses }, { known: guesses.length === 5 ? 4 : 0 }, d, m);
        expect(text).not.toContain(t);
        // Any single capital letter named is one the player typed (no hidden letter is named).
        const named = text.replace(/\bA hint\b/g, '').split(/[^\p{L}]+/u).filter((w) => w.length === 1 && w === w.toLocaleUpperCase('tr'));
        for (const l of named) expect([l, shown.has(l)]).toEqual([l, true]);
        expect(text.length).toBeLessThanOrEqual(d === 'compact' ? 24 : 48);
      }
    }
  });
});

describe('helperMessage — daily hints and the meaning hint', () => {
  const assist: AssistInput = { firstLetter: null, known: 0, available: 3, justUsed: null };
  it('a daily with hints starts with its own line, in both languages; no letter is named', () => {
    expect(helperMessage({ ...base, mode: 'daily', assist }, 'regular', en).text).toBe(en.game.mino.startDailyHints[0]);
    expect(helperMessage({ ...base, mode: 'daily', assist }, 'compact', tr).text).toBe(tr.game.mino.startDailyHints[1]);
  });
  it('after a meaning hint Mino points at it without repeating it', () => {
    const msg = helperMessage({ ...base, assist: { ...assist, justUsed: { kind: 'meaning' } } }, 'regular', en);
    expect(msg.text).toBe(en.game.mino.usedMeaning[0]);
  });
  it('result summaries are kind and never judge', () => {
    for (const m of [en, tr]) {
      expect(m.result.hintSummary(true, 0)).toMatch(/!$/);
      expect(m.result.hintSummary(true, 1)).toMatch(/1/);
      expect(m.result.hintSummary(true, 2)).toMatch(/2/);
      expect(m.result.hintSummary(false, 2)).toMatch(/2/);
    }
    expect(en.result.hintSummary(true, 0)).toBe('Solved without hints!');
    expect(tr.result.hintSummary(true, 0)).toBe('Yardımsız çözdün!');
    expect(en.result.hintSummary(true, 1)).toBe('Solved with 1 hint.');
    expect(en.result.hintSummary(false, 1)).toBe('1 hint used.');
    expect(tr.result.hintSummary(true, 1)).toBe('1 ipucuyla çözdün.');
    expect(tr.result.hintSummary(false, 1)).toBe('1 ipucu kullandın.');
    expect(en.result.hintSummary(true, 2)).toBe('Solved with 2 hints.');
    expect(tr.result.hintSummary(true, 2)).toBe('2 ipucuyla çözdün.');
  });
});

describe('meaning hint: what it will show, before it is used', () => {
  it('names the kind and the language, never the content', () => {
    expect(en.game.hints.meaningInfoOf('translation', 'tr')).toBe('Shows its Turkish equivalent.');
    expect(en.game.hints.meaningInfoOf('definition', 'en')).toBe('Shows its definition in English.');
    expect(en.game.hints.meaningInfoOf('definition', 'tr')).toBe('Shows its definition in Turkish.');
    expect(tr.game.hints.meaningInfoOf('translation', 'en')).toBe('İngilizce karşılığını gösterir.');
    expect(tr.game.hints.meaningInfoOf('definition', 'tr')).toBe('Türkçe tanımını gösterir.');
    expect(tr.game.hints.meaningInfoOf('definition', 'en')).toBe('İngilizce tanımını gösterir.');
  });
});
