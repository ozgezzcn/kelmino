import { useEffect } from 'react';
import { Platform } from 'react-native';

import { deleteLetter, submitGuess, typeLetter } from './actions';

/**
 * The letter a key event types, or null. Some input methods send a letter decomposed
 * (S + combining cedilla) in one event: it is composed first (NFC), so it is one letter.
 */
export function letterFromKey(key: string): string | null {
  const k = key.normalize('NFC');
  return [...k].length === 1 && k !== ' ' ? k : null;
}

/** Physical keyboard support for the web build (desktop browsers and automated smoke tests). */
export function useHardwareKeyboard(reduced: boolean): void {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Enter') void submitGuess(reduced);
      else if (e.key === 'Backspace') deleteLetter();
      else {
        const letter = letterFromKey(e.key);
        if (letter) typeLetter(letter);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reduced]);
}
