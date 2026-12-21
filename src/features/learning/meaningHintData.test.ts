/** The meaning hint as the game reads it: from the app's own data, cached, with its data edition. */
import { createMeaningHints, meaningHintFor } from './meaningHintData';
import { resolver } from './resolver';

describe('meaningHintFor', () => {
  it('a reliable Turkish equivalent of an English word, with the data edition it comes from', () => {
    const r = meaningHintFor('BAKE', 'en', 'tr');
    expect(r?.hint).toMatchObject({ kind: 'translation', language: 'tr' });
    expect(r?.version).toBe(resolver.dataVersion('en', 'translation'));
    expect(r?.hint.text.toUpperCase()).not.toContain('BAKE');
  });

  it('the same language gives a definition', () => {
    expect(meaningHintFor('BAKE', 'en', 'en')?.hint).toMatchObject({ kind: 'definition', language: 'en' });
  });

  it('no entry: no hint; each word, word language and interface language is resolved once', () => {
    const resolve = jest.fn(() => null);
    const hints = createMeaningHints({ resolve, dataVersion: () => 'v' });
    expect(hints('ZZZZZ', 'en', 'tr')).toBeNull();
    expect(hints('ZZZZZ', 'en', 'tr')).toBeNull();
    expect(resolve).toHaveBeenCalledTimes(1);
    hints('ZZZZZ', 'en', 'en');
    expect(resolve).toHaveBeenCalledTimes(2);
  });
});
