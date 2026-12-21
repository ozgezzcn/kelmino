import { letterFromKey } from './useHardwareKeyboard';

// Hoisted by Jest above the import: the hook's actions would open SQLite.
jest.mock('./actions', () => ({ typeLetter: jest.fn(), deleteLetter: jest.fn(), submitGuess: jest.fn() }));

describe('hardware keyboard (web)', () => {
  it('types a plain letter as it is', () => {
    expect(letterFromKey('a')).toBe('a');
    expect(letterFromKey('ş')).toBe('ş');
  });

  it('a decomposed letter in one key event (S + combining cedilla) is one composed letter', () => {
    expect(letterFromKey('s\u0327')).toBe('ş');
  });

  it('named keys and multi-letter values type nothing', () => {
    expect(letterFromKey('Shift')).toBeNull();
    expect(letterFromKey('ArrowLeft')).toBeNull();
    expect(letterFromKey('ab')).toBeNull();
  });
});
