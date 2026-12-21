/**
 * An opened meaning hint shown again after the interface language changed: the hint first opened
 * (same language, same text) comes back, whatever the interface language is now. Uses the app's
 * real offline data (CALM: a Turkish equivalent, no safe English definition; AGA: an English
 * equivalent, no safe Turkish definition).
 */
import { answerTag } from '@/game/help';

import { createMeaningHints, meaningHintFor, openedMeaningHint, type MeaningLookup } from './meaningHintData';

const opened = (word: string, gameLanguage: 'en' | 'tr', interfaceLanguage: 'en' | 'tr') => {
  const r = meaningHintFor(word, gameLanguage, interfaceLanguage)!;
  return { language: r.hint.language, version: r.version, answer: answerTag(word) };
};

describe('the data behind the review finding', () => {
  it('CALM has a Turkish equivalent but no safe English definition; AGA the other way round', () => {
    expect(meaningHintFor('CALM', 'en', 'tr')?.hint.kind).toBe('translation');
    expect(meaningHintFor('CALM', 'en', 'en')).toBeNull();
    expect(meaningHintFor('AGA', 'tr', 'en')?.hint.kind).toBe('translation');
    expect(meaningHintFor('AGA', 'tr', 'tr')).toBeNull();
  });
});

describe('openedMeaningHint', () => {
  it.each([
    ['CALM', 'en', 'tr', 'en'],
    ['CALM', 'en', 'tr', 'tr'],
    ['AGA', 'tr', 'en', 'tr'],
    ['AGA', 'tr', 'en', 'en'],
  ] as const)('%s (%s game) opened in %s, shown again in %s: the same hint', (word, game, openedIn, nowIn) => {
    const first = meaningHintFor(word, game, openedIn)!.hint;
    const again = openedMeaningHint(meaningHintFor, word, game, opened(word, game, openedIn), nowIn);
    expect(again).toEqual({ hint: first, exact: true });
  });

  it('every combination: the hint opened comes back unchanged', () => {
    // Words with both an equivalent and a definition: the two differ by interface language.
    expect([meaningHintFor('TABLE', 'en', 'tr')?.hint.kind, meaningHintFor('TABLE', 'en', 'en')?.hint.kind]).toEqual(['translation', 'definition']);
    expect([meaningHintFor('KALEM', 'tr', 'en')?.hint.kind, meaningHintFor('KALEM', 'tr', 'tr')?.hint.kind]).toEqual(['translation', 'definition']);
    for (const [word, game] of [['TABLE', 'en'], ['KALEM', 'tr']] as const) {
      for (const ui of ['en', 'tr'] as const) {
        const first = meaningHintFor(word, game, ui)!;
        for (const now of ['en', 'tr'] as const) {
          const again = openedMeaningHint(meaningHintFor, word, game, opened(word, game, ui), now);
          expect(again?.hint).toEqual(first.hint);
          expect(again?.exact).toBe(true);
        }
      }
    }
  });

  it('a newer data edition: the same kind and language from the new edition, marked not exact', () => {
    const source = { ...opened('CALM', 'en', 'tr'), version: 'bi-0' };
    const again = openedMeaningHint(meaningHintFor, 'CALM', 'en', source, 'en');
    expect(again?.exact).toBe(false);
    expect(again?.hint).toEqual(meaningHintFor('CALM', 'en', 'tr')!.hint);
  });

  it('the opened language has nothing any more: the hint of the interface language now, or nothing', () => {
    const only = (word: string, game: string, ui: string): MeaningLookup =>
      (w, g, u) => (w === word && g === game && u === ui ? meaningHintFor(w, g, u) : null);
    const source = opened('TABLE', 'en', 'tr');
    // The Turkish equivalent is gone in this edition, the English definition is there.
    const fallback = openedMeaningHint(only('TABLE', 'en', 'en'), 'TABLE', 'en', source, 'en');
    expect(fallback).toEqual({ hint: meaningHintFor('TABLE', 'en', 'en')!.hint, exact: false });
    expect(openedMeaningHint(only('NONE', 'en', 'en'), 'TABLE', 'en', source, 'tr')).toBeNull();
  });

  it('an event of another answer shows nothing (never another word’s meaning)', () => {
    const source = opened('CALM', 'en', 'tr');
    expect(openedMeaningHint(meaningHintFor, 'TABLE', 'en', source, 'tr')).toBeNull();
    expect(openedMeaningHint(meaningHintFor, 'TABLE', 'en', { ...source, answer: 'zzzzzzzz' }, 'tr')).toBeNull();
  });

  it('no lookup result is cached under another interface language by mistake', () => {
    const calls: string[] = [];
    const lookup = createMeaningHints({
      resolve: () => null,
      dataVersion: () => 'x-1',
    });
    const spy: MeaningLookup = (w, g, u) => {
      calls.push(`${g}:${u}:${w}`);
      return lookup(w, g, u);
    };
    openedMeaningHint(spy, 'CALM', 'en', { language: 'tr', version: 'x-1', answer: answerTag('CALM') }, 'en');
    expect(calls[0]).toBe('en:tr:CALM');
  });
});
