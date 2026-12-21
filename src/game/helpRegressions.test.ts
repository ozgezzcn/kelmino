/**
 * Regression tests for two help problems found in review:
 *
 *  P1  helpStatus().available counted hints that could not be used (a reveal can never show the
 *      last unknown letter; a removal cannot remove letters that are not there; the free first
 *      letter and a reveal share the same unknown positions). One use could drop the count by two.
 *  P2  validHelpPrefix() accepted saved events that broke the rules (the last unknown letter
 *      revealed, a letter already tried removed, …): restore must judge every event against the
 *      game as it was when the event was used, with the same rules the game itself uses.
 */
import { HELP_RULES_VERSION, type GameDifficulty } from './difficulty';
import { createGame } from './engine';
import { evaluateGuess } from './evaluate';
import { helpEventAllowed, helpStatus, initialHelpEvents, planEliminate, planFirstLetter, planReveal, validHelpPrefix, withHelp, type HelpEvent } from './help';
import type { GameState } from './types';

function game(target: string, difficulty: GameDifficulty = 'easy', guesses: string[] = [], rulesVersion = HELP_RULES_VERSION): GameState {
  const created = createGame({
    mode: 'practice',
    target,
    help: { difficulty, rulesVersion, events: initialHelpEvents(difficulty, target.length) },
  });
  if (!created.ok) throw new Error(created.error);
  return { ...created.value, guesses: guesses.map((word) => ({ word, feedback: evaluateGuess(target, word) })) };
}

const v1 = (target: string, difficulty: GameDifficulty = 'easy', guesses: string[] = []) => game(target, difficulty, guesses, 1);

describe('P1 — the Hints count is what can really be used', () => {
  it.each(['CAT', 'CAR', 'CAN'])('Easy %s (first letter given, 2 unknown): one reveal is usable, not two', (word) => {
    const g = v1(word);
    const s = helpStatus(g);
    expect(s.reveal.left).toBe(2); // allowance still says two…
    expect(s.reveal.uses).toBe(1); // …but only one can be used: the last letter stays hidden
    expect(s.reveal.limit).toBe('last-letter');
    expect(s.eliminate.uses).toBe(2);
    expect(s.available).toBe(3);
    const after = withHelp(g, planReveal(g)!);
    expect(helpStatus(after).available).toBe(2); // one use, one fewer
    expect(helpStatus(after).reveal.block).toBe('last-letter');
  });

  it('removal: one usable use when at most three letters are left to remove', () => {
    const g = { ...v1('CAT'), rules: { wordLength: 3, maxAttempts: 9 } };
    const guesses = ['FEH', 'IJK', 'LMN', 'OPQ', 'RSU', 'BDG', 'VWX'].map((word) => ({ word, feedback: evaluateGuess('CAT', word) }));
    const s = helpStatus({ ...g, guesses });
    expect(s.eliminate.left).toBe(2);
    expect(s.eliminate.uses).toBe(1); // only Y and Z remain: one use removes both
    expect(s.eliminate.count).toBe(2);
    expect(s.eliminate.limit).toBe('few-letters');
  });

  it('free first letter and reveal share the unknown positions: never counted twice', () => {
    // ABSOLUTE, Easy 8 letters: the first letter is optional, one reveal. A guess confirms six
    // letters; positions 0 and 1 remain. Only one more letter can ever be shown.
    const g = v1('ABSOLUTE', 'easy', ['XXSOLUTE'.replace(/X/g, 'Q')]);
    const s = helpStatus(g);
    expect(s.firstLetter.usable).toBe(true);
    expect(s.reveal.left).toBe(1);
    expect(s.available).toBe(1 + s.eliminate.uses); // not 2 + …
  });

  it('a reveal never uses up the free first letter: it picks another position while that is offered', () => {
    for (const target of ['ABSOLUTE', 'BACKYARD', 'CALENDAR', 'DOCUMENTS']) {
      const g = v1(target);
      const before = helpStatus(g);
      const e = planReveal(g)!;
      expect(e.kind === 'reveal' && e.position).not.toBe(0);
      expect(helpStatus(withHelp(g, e)).available).toBe(before.available - 1);
      expect(helpStatus(withHelp(g, e)).firstLetter.usable).toBe(true);
    }
  });

  it.each([3, 4, 5, 6, 7, 8, 9, 10])('every use lowers the count by exactly one, until none is left (%i letters)', (n) => {
    const words: Record<number, string[]> = {
      3: ['CAT', 'SKY', 'ZIP'],
      4: ['TREE', 'JAZZ', 'MOON'],
      5: ['CRANE', 'FUZZY', 'MAMMA'],
      6: ['PLANET', 'BUBBLE', 'ZIGZAG'],
      7: ['PLANETS', 'BALLOON', 'JUKEBOX'],
      8: ['ABSOLUTE', 'BACKYARD', 'ASSESSES'],
      9: ['DOCUMENTS', 'BALLERINA', 'CROSSWORD'],
      10: ['BASKETBALL', 'WATERFALLS', 'COMPLEXITY'],
    };
    for (const target of words[n]!) {
      for (const difficulty of ['easy', 'normal'] as const) {
        for (const order of [['reveal', 'eliminate', 'first'], ['first', 'eliminate', 'reveal'], ['eliminate', 'reveal', 'first']] as const) {
          let g = v1(target, difficulty);
          let uses = 0;
          const start = helpStatus(g).available;
          for (let step = 0; step < 12; step++) {
            const before = helpStatus(g).available;
            const e = order.map((k) => (k === 'reveal' ? planReveal(g) : k === 'eliminate' ? planEliminate(g, [target]) : planFirstLetter(g))).find(Boolean);
            if (!e) break;
            g = withHelp(g, e);
            uses++;
            expect(helpStatus(g).available).toBe(before - 1);
          }
          expect(helpStatus(g).available).toBe(0);
          expect(uses).toBe(start);
        }
      }
    }
  });

  it('known letters from earlier guesses lower what a reveal can do (and say why)', () => {
    const g = v1('CRANE', 'normal', ['CRATE']); // C R A _ E known: one unknown
    const s = helpStatus(g);
    expect(s.reveal.left).toBe(1);
    expect(s.reveal.uses).toBe(0);
    expect(s.reveal.block).toBe('last-letter');
  });
});

describe('P2 — saved help events are judged against the game as it was', () => {
  it('CAT: first 0, reveal 1, reveal 2 → the last unknown letter is refused', () => {
    const g = v1('CAT');
    const events: HelpEvent[] = [
      { kind: 'first', position: 0, attempt: 0 },
      { kind: 'reveal', position: 1, attempt: 0 },
      { kind: 'reveal', position: 2, attempt: 0 },
    ];
    expect(validHelpPrefix(g, events)).toEqual({ events: events.slice(0, 2), dropped: 1 });
  });

  it('refuses a reveal of a position a guess had already shown right', () => {
    const g = v1('CRANE', 'easy', ['CRISP']); // C R right after guess 1
    expect(validHelpPrefix(g, [{ kind: 'first', position: 0, attempt: 0 }, { kind: 'reveal', position: 1, attempt: 1 }]).dropped).toBe(1);
    // Before that guess, position 1 was still unknown: the same reveal at try 0 is fine.
    expect(validHelpPrefix(g, [{ kind: 'first', position: 0, attempt: 0 }, { kind: 'reveal', position: 1, attempt: 0 }]).dropped).toBe(0);
  });

  it('refuses the same position twice', () => {
    const g = v1('CRANE');
    const e: HelpEvent = { kind: 'reveal', position: 3, attempt: 0 };
    expect(validHelpPrefix(g, [{ kind: 'first', position: 0, attempt: 0 }, e, e]).dropped).toBe(1);
  });

  it('refuses removing a letter that was already tried before the removal', () => {
    const g = v1('CRANE', 'easy', ['SOUTH']);
    expect(validHelpPrefix(g, [{ kind: 'first', position: 0, attempt: 0 }, { kind: 'eliminate', letters: ['S', 'B'], attempt: 1 }]).dropped).toBe(1);
    // Removed before SOUTH was played: legal then.
    expect(validHelpPrefix(g, [{ kind: 'first', position: 0, attempt: 0 }, { kind: 'eliminate', letters: ['S', 'B'], attempt: 0 }]).dropped).toBe(0);
  });

  it('refuses removing a letter of the word', () => {
    expect(validHelpPrefix(v1('CRANE'), [{ kind: 'first', position: 0, attempt: 0 }, { kind: 'eliminate', letters: ['N'], attempt: 0 }]).dropped).toBe(1);
  });

  it('refuses invalid attempt indexes and events going back in time', () => {
    const g = v1('CRANE', 'easy', ['SOUTH', 'BLIMP']);
    const first: HelpEvent = { kind: 'first', position: 0, attempt: 0 };
    expect(validHelpPrefix(g, [first, { kind: 'reveal', position: 2, attempt: 3 }]).dropped).toBe(1);
    expect(validHelpPrefix(g, [first, { kind: 'reveal', position: 2, attempt: -1 }]).dropped).toBe(1);
    expect(validHelpPrefix(g, [first, { kind: 'reveal', position: 2, attempt: 1.5 }]).dropped).toBe(1);
    expect(validHelpPrefix(g, [first, { kind: 'reveal', position: 2, attempt: 2 }, { kind: 'eliminate', letters: ['Q'], attempt: 1 }]).dropped).toBe(1);
  });

  it('refuses an event made after the game had ended', () => {
    const g = v1('CRANE', 'easy', ['SOUTH', 'CRANE']); // won on try 2
    expect(validHelpPrefix(g, [{ kind: 'first', position: 0, attempt: 0 }, { kind: 'eliminate', letters: ['Q'], attempt: 2 }]).dropped).toBe(1);
  });

  it('refuses events the level does not allow, and uses beyond the allowance', () => {
    expect(validHelpPrefix(v1('CRANE', 'hard'), [{ kind: 'eliminate', letters: ['Q'], attempt: 0 }]).dropped).toBe(1);
    expect(validHelpPrefix(v1('CRANE', 'normal'), [{ kind: 'first', position: 0, attempt: 0 }]).dropped).toBe(1);
    const n = v1('CRANE', 'normal');
    expect(validHelpPrefix(n, [{ kind: 'reveal', position: 1, attempt: 0 }, { kind: 'reveal', position: 2, attempt: 0 }]).dropped).toBe(1);
    expect(validHelpPrefix(n, [{ kind: 'eliminate', letters: ['Q'], attempt: 0 }, { kind: 'eliminate', letters: ['Z'], attempt: 0 }]).dropped).toBe(1);
  });

  it('restore and play share one rule: every planned event is allowed, every refused one is not', () => {
    const g = v1('CAT');
    const reveal = planReveal(g)!;
    expect(helpEventAllowed(g, reveal)).toBe(true);
    const after = withHelp(g, reveal);
    const last = [0, 1, 2].find((p) => !(p === 0 || (reveal.kind === 'reveal' && reveal.position === p)))!;
    expect(helpEventAllowed(after, { kind: 'reveal', position: last, attempt: 0 })).toBe(false);
  });
});
