/**
 * Help invariants over every real answer of both languages (all 3–10 letter answers, which is
 * also the Hard pool and contains the Easy and Normal pools). Each answer is played as an Easy
 * and as a Normal game: every reveal and every elimination the game allows is used, and each
 * one is checked against the rules. A sample also gets a first guess before the helps.
 * Every 5-letter answer is also played as a daily (help rules 2); the Hints count must
 * equal the uses really made, and every single use must lower it by exactly one.
 */
import { wordDataFor } from '@/data/wordData';

import { ELIMINATE_PER_USE, HELP_RULES_VERSION, helpAllowance, type Difficulty } from './difficulty';
import { createGame } from './engine';
import { evaluateGuess } from './evaluate';
import { eliminatedLetters, helpStatus, initialHelpEvents, knownPositions, planEliminate, planFirstLetter, planMeaning, planReveal, triedLetters, validHelpPrefix, withHelp, type HelpEvent } from './help';
import type { GameLanguage } from './language';
import { SUPPORTED_WORD_LENGTHS } from './rules';
import type { GameState } from './types';

interface Tally {
  games: number;
  reveals: number;
  eliminations: number;
  lettersRemoved: number;
  firstFree: number;
  violations: string[];
}

const CONTEXT = { meaningAvailable: true };

function check(lang: GameLanguage, difficulty: Difficulty | 'daily', target: string, answers: readonly string[], guess: string | null, t: Tally): void {
  const fail = (why: string) => t.violations.length < 20 && t.violations.push(`${lang} ${difficulty} ${target}: ${why}`);
  const daily = difficulty === 'daily';
  const created = daily
    ? createGame({ mode: 'daily', target, language: lang, puzzleId: 'test#1', help: { difficulty: 'classic', rulesVersion: HELP_RULES_VERSION, events: [] } })
    : createGame({ mode: 'practice', target, language: lang, help: { difficulty, rulesVersion: HELP_RULES_VERSION, events: initialHelpEvents(difficulty, target.length) } });
  if (!created.ok) return void fail('cannot create');
  let g: GameState = created.value;
  if (guess) g = { ...g, guesses: [{ word: guess, feedback: evaluateGuess(target, guess) }] };
  if (g.guesses[0]?.feedback.every((f) => f === 'correct')) return; // already solved: nothing to help with
  const n = target.length;
  const allowance = daily ? helpAllowance('classic', n, 'daily') : helpAllowance(difficulty, n);
  const tries = g.rules.maxAttempts;
  t.games++;
  const startCount = helpStatus(g, CONTEXT).available;
  let uses = 0;
  /** Every use lowers the Hints count by exactly one. */
  const apply = (e: HelpEvent) => {
    const before = helpStatus(g, CONTEXT).available;
    g = withHelp(g, e);
    uses++;
    const after = helpStatus(g, CONTEXT).available;
    if (after !== before - 1) fail(`${e.kind}: count went from ${before} to ${after}`);
  };

  const first = planFirstLetter(g);
  if (first) {
    if (allowance.firstLetter !== 'optional' || knownPositions(g).has(0)) fail('first letter offered when it should not be');
    apply(first);
    t.firstFree++;
  }
  let reveals = 0;
  for (let e = planReveal(g); e; e = planReveal(g)) {
    if (e.kind !== 'reveal') return void fail('wrong kind');
    const known = knownPositions(g);
    if (known.has(e.position)) fail(`revealed a known position ${e.position}`);
    if (known.size + 1 >= n) fail('revealed the last unknown letter');
    if (daily && g.guesses.length === 0 && e.position !== 0) fail('daily reveal before the first guess is not the first letter');
    apply(e);
    reveals++;
    if (reveals > allowance.reveal) return void fail('too many reveals');
  }
  if (knownPositions(g).size >= n) fail('the whole word is known from helps');
  let elims = 0;
  for (let e = planEliminate(g, answers); e; e = planEliminate(g, answers)) {
    if (e.kind !== 'eliminate') return void fail('wrong kind');
    const before = new Set(eliminatedLetters(g));
    const tried = triedLetters(g);
    if (e.letters.length < 1 || e.letters.length > ELIMINATE_PER_USE) fail(`removed ${e.letters.length} letters`);
    if (e.letters.length !== Math.min(ELIMINATE_PER_USE, helpStatus(g).eliminate.count)) fail('count shown differs from letters removed');
    for (const l of e.letters) {
      if (target.includes(l)) fail(`removed ${l}, a letter of the word`);
      if (before.has(l)) fail(`removed ${l} twice`);
      if (tried.has(l)) fail(`removed ${l}, already tried`);
    }
    apply(e);
    elims++;
    t.lettersRemoved += e.letters.length;
    if (elims > allowance.eliminate) return void fail('too many eliminations');
  }
  const meaning = planMeaning(g, { language: lang, version: 'test-1' }, CONTEXT);
  if (meaning) apply(meaning);
  if (!!meaning !== allowance.meaning > 0) fail('meaning hint offered against the allowance');
  t.reveals += reveals;
  t.eliminations += elims;
  const status = helpStatus(g, CONTEXT);
  if (status.available !== 0) fail(`${status.available} still available after using everything`);
  if (uses !== startCount) fail(`the count promised ${startCount} hints, ${uses} could be used`);
  if (g.guesses.length !== (guess ? 1 : 0) || g.rules.maxAttempts !== tries) fail('a help used a try');
  // What was used is exactly what a restore keeps.
  if (validHelpPrefix(g, g.help?.events ?? []).dropped !== 0) fail('a saved history would not restore');
}

describe.each(['en', 'tr'] as const)('help invariants over every %s answer', (lang) => {
  const data = wordDataFor(lang);
  it.each(['easy', 'normal'] as const)('%s', (difficulty) => {
    const t: Tally = { games: 0, reveals: 0, eliminations: 0, lettersRemoved: 0, firstFree: 0, violations: [] };
    let total = 0;
    for (const n of SUPPORTED_WORD_LENGTHS) {
      const answers = data.dictionary.answersOfLength(n);
      answers.forEach((target, i) => {
        total++;
        check(lang, difficulty, target, answers, null, t);
        // Every 20th answer is also played after a first guess (another answer of that length).
        if (i % 20 === 0 && answers.length > 1) check(lang, difficulty, target, answers, answers[(i + 7) % answers.length]!, t);
      });
    }
    expect(t.violations).toEqual([]);
    expect(total).toBe(lang === 'en' ? 10143 : 8200);
    expect(t.reveals).toBeGreaterThan(0);
    expect(t.eliminations).toBeGreaterThan(0);
    if (difficulty === 'easy') expect(t.firstFree).toBeGreaterThan(0);
  });

  it('daily (every 5-letter answer)', () => {
    const t: Tally = { games: 0, reveals: 0, eliminations: 0, lettersRemoved: 0, firstFree: 0, violations: [] };
    const answers = data.dictionary.answersOfLength(5);
    answers.forEach((target, i) => {
      check(lang, 'daily', target, answers, null, t);
      if (i % 20 === 0 && answers.length > 1) check(lang, 'daily', target, answers, answers[(i + 7) % answers.length]!, t);
    });
    expect(t.violations).toEqual([]);
    expect(t.firstFree).toBe(0);
    expect(t.reveals).toBeGreaterThan(0);
  });
});
