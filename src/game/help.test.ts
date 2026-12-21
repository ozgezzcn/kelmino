import { HELP_RULES_VERSION, type GameDifficulty } from './difficulty';
import { addLetter, createGame, submitGuess } from './engine';
import { evaluateGuess } from './evaluate';
import {
  eliminableLetters,
  eliminatedLetters,
  ghostLetters,
  helpEventFrom,
  helpPayload,
  helpStatus,
  initialHelpEvents,
  knownPositions,
  planEliminate,
  planFirstLetter,
  planReveal,
  remainingCandidates,
  validHelpPrefix,
  withHelp,
  type HelpEvent,
} from './help';
import type { GameLanguage } from './language';
import type { GameState } from './types';

function game(target: string, difficulty: GameDifficulty = 'easy', language: GameLanguage = 'en', guesses: string[] = []): GameState {
  const created = createGame({
    mode: 'practice',
    target,
    language,
    help: { difficulty, rulesVersion: HELP_RULES_VERSION, events: initialHelpEvents(difficulty, target.length) },
  });
  if (!created.ok) throw new Error(created.error);
  const g = created.value;
  return { ...g, guesses: guesses.map((word) => ({ word, feedback: evaluateGuess(g.target, word) })) };
}

/** Applies every help of `kind` the game allows; returns the events in order. */
function useAll(start: GameState, kind: 'reveal' | 'eliminate', answers: readonly string[] = []): { game: GameState; events: HelpEvent[] } {
  let g = start;
  const events: HelpEvent[] = [];
  for (let i = 0; i < 10; i++) {
    const e = kind === 'reveal' ? planReveal(g) : planEliminate(g, answers);
    if (!e) break;
    events.push(e);
    g = withHelp(g, e);
  }
  return { game: g, events };
}

describe('initial letter', () => {
  it('Easy up to seven letters starts with the first letter given (not typed)', () => {
    const g = game('CRANE');
    expect(g.help?.events).toEqual([{ kind: 'first', position: 0, attempt: 0 }]);
    expect(g.currentInput).toBe('');
    expect(ghostLetters(g)).toEqual(['C', null, null, null, null]);
    expect(game('PLANETS').help?.events).toHaveLength(1);
  });
  it('Easy 8–10 letters: no automatic letter, but one free optional first letter', () => {
    const g = game('ABSOLUTE');
    expect(g.help?.events).toEqual([]);
    const s = helpStatus(g);
    expect(s.firstLetter).toEqual({ offered: true, usable: true });
    const e = planFirstLetter(g);
    expect(e).toEqual({ kind: 'first_free', position: 0, attempt: 0 });
    const after = withHelp(g, e!);
    expect(helpStatus(after).firstLetter.offered).toBe(false);
    expect(helpStatus(after).reveal.left).toBe(1); // separate from the reveal allowance
    expect(planFirstLetter(after)).toBeNull();
  });
  it('the optional letter is hidden once the first letter is known from a guess', () => {
    const g = game('ABSOLUTE', 'easy', 'en', ['ABSTRACT']);
    expect(helpStatus(g).firstLetter.offered).toBe(false);
    expect(planFirstLetter(g)).toBeNull();
  });
  it('Normal and Hard never give or offer the first letter', () => {
    for (const d of ['normal', 'hard'] as const) {
      expect(game('CRANE', d).help?.events).toEqual([]);
      expect(helpStatus(game('ABSOLUTE', d)).firstLetter.offered).toBe(false);
    }
  });
  it('ghost letters are never part of the input: the player types the whole word', () => {
    let g = game('CRANE');
    for (const l of 'CRANE') {
      const r = addLetter(g, l);
      if (r.ok) g = r.value;
    }
    expect(g.currentInput).toBe('CRANE');
    // Any other word is allowed too: the given letter is a reminder, not a lock.
    let h = game('CRANE');
    for (const l of 'BRAVE') {
      const r = addLetter(h, l);
      if (r.ok) h = r.value;
    }
    expect(h.currentInput).toBe('BRAVE');
    const dict = { version: 't', language: 'en' as const, answersOfLength: () => [], isAccepted: () => true, isAnswer: () => true };
    const sub = submitGuess(h, dict);
    expect(sub.ok && sub.value.guesses[0]?.word).toBe('BRAVE');
  });
});

describe('reveal', () => {
  it('only unknown positions; never the first letter, known or revealed ones; never the last unknown', () => {
    const g = game('CRANE', 'easy', 'en', ['CRISP']); // C, R known
    const { game: after, events } = useAll(g, 'reveal');
    expect(events).toHaveLength(2);
    const positions = events.map((e) => (e.kind === 'reveal' ? e.position : -1));
    for (const p of positions) expect([2, 3, 4]).toContain(p);
    expect(new Set(positions).size).toBe(2);
    expect(knownPositions(after).size).toBe(4);
    expect(helpStatus(after).reveal).toMatchObject({ usable: false, block: 'none-left' });
  });
  it('is disabled when one unknown position is left (the word is never handed over)', () => {
    const g = game('CRANE', 'easy', 'en', ['CRANK']); // 4 known
    expect(helpStatus(g).reveal).toMatchObject({ usable: false, block: 'last-letter' });
    expect(planReveal(g)).toBeNull();
    expect(helpStatus(g).available).toBe(helpStatus(g).eliminate.usable ? helpStatus(g).eliminate.left : 0);
  });
  it('3-letter Easy: after the given first letter only one more letter can be shown', () => {
    const { events, game: after } = useAll(game('OWL'), 'reveal');
    expect(events).toHaveLength(1);
    expect(knownPositions(after).size).toBe(2);
    expect(helpStatus(after).reveal.left).toBe(1); // one is left on paper, but it cannot be used
    expect(helpStatus(after).reveal.usable).toBe(false);
  });
  it('a repeated letter reveals one position only', () => {
    const { events } = useAll(game('LLAMA', 'normal'), 'reveal');
    expect(events).toHaveLength(1);
  });
  it('is deterministic for the same state', () => {
    expect(planReveal(game('PLANET', 'normal'))).toEqual(planReveal(game('PLANET', 'normal')));
  });
  it('Hard has none; a finished game has none', () => {
    expect(planReveal(game('CRANE', 'hard'))).toBeNull();
    expect(helpStatus(game('CRANE', 'easy', 'en', ['CRANE'])).reveal.block).toBe('finished');
  });
});

describe('eliminate', () => {
  const answers = ['CRANE', 'BRAVE', 'GRAPE', 'PLANT', 'MOUSE', 'QUIZY', 'FJORD', 'SHINY'];
  it('at most three letters, never in the word, never tried, removed or known', () => {
    const g = game('CRANE', 'easy', 'en', ['MOUSE']);
    const { game: after, events } = useAll(g, 'eliminate', answers);
    expect(events).toHaveLength(2);
    const removed = eliminatedLetters(after);
    expect(removed.length).toBeLessThanOrEqual(6);
    for (const l of removed) {
      expect('CRANE').not.toContain(l);
      expect('MOUSE').not.toContain(l);
    }
    expect(new Set(removed).size).toBe(removed.length);
    for (const e of events) expect(e.kind === 'eliminate' && e.letters.length).toBeLessThanOrEqual(3);
  });
  it('prefers informative common letters over Q, X, Z', () => {
    const e = planEliminate(game('CRANE', 'normal'), answers);
    expect(e?.kind === 'eliminate' && e.letters).not.toEqual(expect.arrayContaining(['Q']));
    expect(e?.kind === 'eliminate' && e.letters.every((l) => !['Q', 'X', 'Z'].includes(l))).toBe(true);
  });
  it('shows the true count near the end and spends nothing when no letter is left', () => {
    let g = game('CRANE', 'normal');
    const all = eliminableLetters(g);
    // Leave exactly two letters to remove.
    g = { ...g, guesses: [] , help: { ...g.help!, events: [] } };
    const tried = all.slice(0, all.length - 2);
    const fake: GameState = { ...g, guesses: chunk(tried, 5).map((w) => ({ word: w, feedback: evaluateGuess('CRANE', w) })) };
    const shortGame: GameState = { ...fake, rules: { ...fake.rules, maxAttempts: 10 } };
    expect(helpStatus(shortGame).eliminate.count).toBe(2);
    const e = planEliminate(shortGame, answers);
    expect(e?.kind === 'eliminate' && e.letters).toHaveLength(2);
    const none: GameState = withHelp(shortGame, e!);
    expect(helpStatus(none).eliminate.usable).toBe(false);
  });
  it('Turkish: dotted and dotless I are different letters', () => {
    const g = game('KIŞLA', 'normal', 'tr');
    const letters = eliminableLetters(g);
    expect(letters).toContain('İ');
    expect(letters).not.toContain('I');
    const h = game('KİLİM', 'normal', 'tr');
    expect(eliminableLetters(h)).toContain('I');
    expect(eliminableLetters(h)).not.toContain('İ');
  });
  it('candidates use only what is shown', () => {
    const g = game('CRANE', 'normal', 'en', ['BRAVE']);
    expect(remainingCandidates(g, answers)).toEqual(['CRANE', 'GRAPE'].filter((w) => evaluateGuess(w, 'BRAVE').join() === evaluateGuess('CRANE', 'BRAVE').join()));
  });
});

/** Pads letters into 5-letter pseudo words (the engine does not need real words here). */
function chunk(letters: string[], n: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < letters.length; i += n) out.push(letters.slice(i, i + n).join('').padEnd(n, letters[0]));
  return out;
}

describe('stored events', () => {
  it('payload round-trips', () => {
    const events: HelpEvent[] = [
      { kind: 'first', position: 0, attempt: 0 },
      { kind: 'reveal', position: 9, attempt: 3 },
      { kind: 'eliminate', letters: ['Ş', 'Ğ', 'I'], attempt: 2 },
    ];
    for (const e of events) expect(helpEventFrom(e.kind, e.attempt, helpPayload(e))).toEqual(e);
    expect(helpEventFrom('meaning', 0, 'x')).toBeNull();
    expect(helpEventFrom('reveal', 0, '-1')).toBeNull();
    expect(helpEventFrom('reveal', 1.5, '1')).toBeNull();
    expect(helpEventFrom('eliminate', 0, '')).toBeNull();
  });
  it('a valid history is kept whole; a damaged tail is dropped, never the game', () => {
    const g = game('CRANE', 'easy', 'en', ['MOUSE']);
    const ok: HelpEvent[] = [
      { kind: 'first', position: 0, attempt: 0 },
      { kind: 'reveal', position: 3, attempt: 1 },
      { kind: 'eliminate', letters: ['T', 'L'], attempt: 1 },
    ];
    expect(validHelpPrefix(g, ok)).toEqual({ events: ok, dropped: 0 });
    const bad: HelpEvent[] = [...ok, { kind: 'eliminate', letters: ['C'], attempt: 1 }, { kind: 'reveal', position: 1, attempt: 1 }];
    expect(validHelpPrefix(g, bad)).toEqual({ events: ok, dropped: 2 });
    // More than allowed, or from a future guess, is dropped.
    expect(validHelpPrefix(g, [...ok, { kind: 'reveal', position: 1, attempt: 1 }, { kind: 'reveal', position: 2, attempt: 1 }]).dropped).toBe(1);
    expect(validHelpPrefix(g, [{ kind: 'first', position: 0, attempt: 0 }, { kind: 'reveal', position: 2, attempt: 4 }]).dropped).toBe(1);
    expect(validHelpPrefix(game('CRANE', 'hard'), [{ kind: 'reveal', position: 2, attempt: 0 }]).dropped).toBe(1);
  });
});

describe('ghost letters and known positions', () => {
  it('combine given letters and right guesses; repeated letters keep their place', () => {
    const g = game('LLAMA', 'easy', 'en', ['LOYAL']);
    expect(ghostLetters(g)).toEqual(['L', null, null, null, null]); // the A of LOYAL is in the word, not in that place
    const r = withHelp(g, { kind: 'reveal', position: 4, attempt: 1 });
    expect(ghostLetters(r)).toEqual(['L', null, null, null, 'A']);
  });
  it('helps never use a try', () => {
    const { game: after } = useAll(game('CRANE'), 'reveal');
    expect(after.guesses).toHaveLength(0);
    expect(after.rules.maxAttempts).toBe(6);
  });
});
