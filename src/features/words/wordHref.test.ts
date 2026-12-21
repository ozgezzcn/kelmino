import { wordHref } from './wordHref';

describe('wordHref', () => {
  it('always carries the word language (a Turkish word is never opened as English)', () => {
    expect(wordHref('çay', 'tr')).toEqual({ pathname: '/word/[word]', params: { word: 'çay', language: 'tr' } });
    expect(wordHref('can', 'en').params.language).toBe('en');
    expect(wordHref('can', 'tr').params.language).toBe('tr');
  });
});
