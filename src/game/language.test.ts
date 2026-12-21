import { createDictionary } from './dictionary';
import { addLetter, createGame, submitGuess } from './engine';
import { ENGLISH, isGameLanguage, languageProfile, TURKISH } from './language';
import { normalizeLetter, normalizeWord } from './normalize';

/** Turkish fixtures only (no production Turkish word list exists in this phase). */
const TR_WORDS = ['ışık', 'çiçek', 'güneş', 'şehir', 'öğrenci', 'sığır', 'üzüm', 'şişe', 'kırmızı'];

describe('language profiles', () => {
  it('English has 26 letters A–Z; Turkish has the 29 letters of its alphabet, in order', () => {
    expect(ENGLISH.alphabet.join('')).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    expect(TURKISH.alphabet.join('')).toBe('ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ');
    expect(TURKISH.alphabet).toHaveLength(29);
    expect(new Set(TURKISH.alphabet).size).toBe(29);
  });

  it('every keyboard holds exactly the alphabet of its language', () => {
    for (const p of [ENGLISH, TURKISH]) expect(p.keyboardRows.flat().sort()).toEqual([...p.alphabet].sort());
  });

  it('English: i → I, Turkish letters and digits are refused (regression)', () => {
    expect(ENGLISH.normalizeLetter('i')).toBe('I');
    expect(ENGLISH.normalizeLetter('ı')).toBeNull();
    expect(ENGLISH.normalizeLetter('İ')).toBeNull();
    expect(ENGLISH.normalizeLetter('ş')).toBeNull();
    expect(ENGLISH.normalizeLetter('1')).toBeNull();
    expect(ENGLISH.normalizeWord(' Idiom ')).toEqual({ ok: true, value: 'IDIOM' });
    expect(ENGLISH.normalizeWord('çiçek')).toEqual({ ok: false, error: 'INVALID_CHARACTER' });
    // The legacy helpers are the English profile.
    expect(normalizeLetter('q')).toBe('Q');
    expect(normalizeWord('crane')).toEqual({ ok: true, value: 'CRANE' });
  });

  it('the English profile reads every character exactly like the original ASCII-only normalizer', () => {
    for (let code = 0; code < 0x2ff; code++) {
      const c = String.fromCharCode(code);
      expect(ENGLISH.normalizeLetter(c)).toBe(normalizeLetter(c));
    }
    for (const w of ['crane', ' Rogue ', 'İdiom', 'naïve', 'can’t', '']) expect(ENGLISH.normalizeWord(w)).toEqual(normalizeWord(w));
  });

  it('Turkish casing: i ↔ İ and ı ↔ I are different letters; ş ğ ö ü ç map to their capitals', () => {
    expect(TURKISH.normalizeLetter('i')).toBe('İ');
    expect(TURKISH.normalizeLetter('ı')).toBe('I');
    expect(TURKISH.normalizeLetter('I')).toBe('I');
    expect(TURKISH.normalizeLetter('İ')).toBe('İ');
    expect(['ş', 'ğ', 'ö', 'ü', 'ç'].map((c) => TURKISH.normalizeLetter(c))).toEqual(['Ş', 'Ğ', 'Ö', 'Ü', 'Ç']);
    expect(TURKISH.toLower('IŞIK')).toBe('ışık');
    expect(TURKISH.toLower('İSTANBUL')).toBe('istanbul');
  });

  it('Turkish refuses Q, W and X', () => {
    for (const c of ['q', 'Q', 'w', 'W', 'x', 'X']) expect(TURKISH.normalizeLetter(c)).toBeNull();
    expect(TURKISH.normalizeWord('wax')).toEqual({ ok: false, error: 'INVALID_CHARACTER' });
  });

  it('normalizes the fixture words, including decomposed (NFD) input', () => {
    expect(TR_WORDS.map((w) => (TURKISH.normalizeWord(w) as { value: string }).value)).toEqual([
      'IŞIK', 'ÇİÇEK', 'GÜNEŞ', 'ŞEHİR', 'ÖĞRENCİ', 'SIĞIR', 'ÜZÜM', 'ŞİŞE', 'KIRMIZI',
    ]);
    expect(TURKISH.normalizeWord('İstanbul')).toEqual({ ok: true, value: 'İSTANBUL' });
    expect(TURKISH.normalizeWord('güneş'.normalize('NFD'))).toEqual({ ok: true, value: 'GÜNEŞ' });
    expect(TURKISH.normalizeWord('İ'.normalize('NFD'))).toEqual({ ok: true, value: 'İ' });
    // What JavaScript's default toLowerCase makes of "İ" (i + combining dot) is still one "i".
    expect(TURKISH.normalizeWord('İSTANBUL'.toLowerCase())).toEqual({ ok: true, value: 'İSTANBUL' });
    expect(TURKISH.normalizeLetter('ü'.normalize('NFD'))).toBe('Ü');
    expect(TURKISH.normalizeLetter('ab')).toBeNull();
  });

  it('sorts in Turkish alphabetical order (C < Ç < D, I < İ, O < Ö, S < Ş, U < Ü) without changing English order', () => {
    const tr = ['şişe', 'sığır', 'çiçek', 'cam', 'ıslak', 'iğne', 'üzüm', 'uçak', 'öğrenci', 'okul', 'dere'];
    expect([...tr].sort(TURKISH.compare)).toEqual(['cam', 'çiçek', 'dere', 'ıslak', 'iğne', 'okul', 'öğrenci', 'sığır', 'şişe', 'uçak', 'üzüm']);
    const en = ['rogue', 'crane', 'apple', 'cran'];
    expect([...en].sort(ENGLISH.compare)).toEqual(['apple', 'cran', 'crane', 'rogue']);
  });

  it('resolves a profile; missing language is English', () => {
    expect(languageProfile(undefined)).toBe(ENGLISH);
    expect(languageProfile('tr')).toBe(TURKISH);
    expect(isGameLanguage('tr')).toBe(true);
    expect(isGameLanguage('de')).toBe(false);
    expect(TURKISH.locale).toBe('tr-TR');
    expect(ENGLISH.locale).toBe('en-US');
  });
});

describe('engine in Turkish (fixture dictionary)', () => {
  const dictionary = createDictionary({ version: 'tr-fixture', answers: ['şişe', 'güneş', 'ışık'], acceptedGuesses: ['şeker', 'işçi'] }, TURKISH);

  it('the game language, not the device, decides how a typed letter is read', () => {
    const g = createGame({ mode: 'practice', target: 'şişe', language: 'tr' });
    if (!g.ok) throw new Error();
    expect(g.value.target).toBe('ŞİŞE');
    expect(g.value.language).toBe('tr');
    let s = g.value;
    for (const c of ['ş', 'i', 'ş', 'e']) {
      const r = addLetter(s, c);
      if (!r.ok) throw new Error(c);
      s = r.value;
    }
    expect(s.currentInput).toBe('ŞİŞE');
    const done = submitGuess(s, dictionary);
    expect(done.ok && done.value.guesses[0]?.feedback).toEqual(['correct', 'correct', 'correct', 'correct']);
    expect(addLetter(g.value, 'w')).toEqual({ ok: false, error: 'INVALID_CHARACTER' });
  });

  it('dotless I and dotted İ score as different letters', () => {
    const g = createGame({ mode: 'practice', target: 'ışık', language: 'tr' });
    if (!g.ok) throw new Error();
    let s = g.value;
    for (const c of ['i', 'ş', 'ç', 'i']) s = (addLetter(s, c) as { value: typeof s }).value;
    const r = submitGuess(s, dictionary);
    expect(r.ok && r.value.guesses[0]?.feedback).toEqual(['absent', 'correct', 'absent', 'absent']);
  });

  it('an English dictionary can never score a Turkish game (and vice versa)', () => {
    const en = createDictionary({ version: 'en', answers: ['crane'], acceptedGuesses: [] });
    const g = createGame({ mode: 'practice', target: 'crane' });
    if (!g.ok) throw new Error();
    let s = g.value;
    for (const c of 'crane') s = (addLetter(s, c) as { value: typeof s }).value;
    expect(submitGuess(s, dictionary)).toEqual({ ok: false, error: 'WORD_NOT_FOUND' });
    expect(submitGuess(s, en).ok).toBe(true);
    expect(en.language).toBe('en');
    expect(dictionary.language).toBe('tr');
    expect(dictionary.answersOfLength(4)).toEqual(['IŞIK', 'ŞİŞE']);
  });
});
