import { dailyDateForNumber, getDailyPuzzle, getDailyPuzzleNumber, getDailyScheduleRange, validateDailySchedule } from '@/game/daily';
import { TURKISH } from '@/game/language';
import { createDailyGame } from '@/game/newGame';
import { SUPPORTED_WORD_LENGTHS } from '@/game/rules';

import enSchedule from './generated/daily-schedule.json';
import schedule from './generated/daily-schedule-tr.json';
import manifest from './generated/manifest-tr.json';
import wordlists from './generated/wordlists-tr.json';
import { DAILY_SCHEDULE, wordDataFor } from './wordData';

const split = (packed: string, n: number) => Array.from({ length: packed.length / n }, (_, i) => packed.slice(i * n, i * n + n));
const group = (map: Record<string, string>, n: number) => split(map[String(n)] ?? '', n);
const tr = wordDataFor('tr');
const word = (lower: string) => {
  const r = TURKISH.normalizeWord(lower);
  if (!r.ok) throw new Error(lower);
  return r.value;
};

describe('Turkish word lists (generated)', () => {
  it.each(SUPPORTED_WORD_LENGTHS)('%i letters: 29-letter alphabet only, sorted, unique, answers ⊂ accepted', (n) => {
    const letters = new Set(TURKISH.alphabet);
    const accepted = group(wordlists.accepted, n);
    const answers = group(wordlists.answers, n);
    expect(answers.length).toBeGreaterThan(300);
    expect(accepted.length).toBeGreaterThan(answers.length);
    for (const list of [accepted, answers]) {
      expect(list.every((w) => [...w].length === n && [...w].every((c) => letters.has(c)))).toBe(true);
      expect([...list].sort()).toEqual(list);
      expect(new Set(list).size).toBe(list.length);
    }
    const acceptedSet = new Set(accepted);
    expect(answers.filter((w) => !acceptedSet.has(w))).toEqual([]);
  });

  it('has at least 1000 five-letter answers and matches the manifest counts', () => {
    expect(group(wordlists.answers, 5).length).toBeGreaterThanOrEqual(1000);
    for (const n of SUPPORTED_WORD_LENGTHS) {
      expect(group(wordlists.accepted, n).length).toBe(manifest.counts.accepted[String(n) as keyof typeof manifest.counts.accepted]);
      expect(group(wordlists.answers, n).length).toBe(manifest.counts.answers[String(n) as keyof typeof manifest.counts.answers]);
    }
  });

  it('accepts the §7 words and source-attested inflections; ı/i and dotted/dotless never merge', () => {
    for (const w of ['ışık', 'çiçek', 'öğrenci', 'iğne', 'sığınak', 'şehir', 'üzüm', 'şiir', 'kırmızı', 'kitaplar', 'evimiz', 'kalemim', 'güzellik', 'yolculuk'])
      expect(tr.dictionary.isAccepted(word(w))).toBe(true);
    for (const w of ['ışık', 'çiçek', 'öğrenci', 'şehir', 'üzüm', 'güzellik', 'yolculuk', 'deniz', 'yağmur', 'güneş', 'umut', 'kilit', 'küçük'])
      expect(tr.dictionary.isAnswer(word(w))).toBe(true);
    expect(tr.dictionary.isAccepted('İŞİK')).toBe(false); // ışık spelled with dotted İ
    expect(tr.dictionary.isAccepted('ISIK')).toBe(false); // flattened ş
  });

  it('keeps names, abbreviations, circumflex spellings and offensive words out', () => {
    for (const w of ['ANKARA', 'İZMİR', 'AHMET', 'TBMM', 'KÂR', 'HÂLÂ']) expect(tr.dictionary.isAccepted(w)).toBe(false);
    for (const w of ['orospu', 'yarak', 'amcık', 'siktir', 'ibne', 'pezevenk']) expect(tr.dictionary.isAccepted(word(w))).toBe(false);
    for (const w of ['salak', 'aptal', 'porno', 'penis', 'eroin', 'intihar', 'cinsellik']) expect(tr.dictionary.isAnswer(word(w))).toBe(false);
    // ordinary words the offensive filter must not catch
    for (const w of ['sikke', 'götürmek', 'taşıt', 'amca', 'sıkı', 'otuz']) expect(tr.dictionary.isAccepted(word(w))).toBe(true);
  });

  it('is its own dictionary: English words are not Turkish guesses and the reverse', () => {
    expect(tr.dictionary.language).toBe('tr');
    expect(tr.dictionary.isAccepted('CRANE')).toBe(false);
    expect(wordDataFor('en').dictionary.isAccepted('ÇİÇEK')).toBe(false);
  });
});

describe('Turkish daily schedule (generated, append-only)', () => {
  it('is valid: five letters, answers, no repeats at all, starts at puzzle #350', () => {
    expect(validateDailySchedule(tr.schedule, tr.dictionary)).toEqual([]);
    expect(schedule.version).toBe('tr-daily-1');
    expect(schedule.start).toBe(350);
    expect(new Set(schedule.words).size).toBe(schedule.words.length);
  });

  it('uses its own version in puzzle ids; the English schedule and ids are unchanged', () => {
    const day = new Date('2026-12-16T12:00:00Z');
    const trPuzzle = getDailyPuzzle(day, tr.schedule)!;
    const enPuzzle = getDailyPuzzle(day, DAILY_SCHEDULE)!;
    expect(trPuzzle.id).toBe('tr-daily-1#350');
    expect(enPuzzle.id).toBe('daily-1#350');
    expect(trPuzzle.number).toBe(enPuzzle.number);
    expect(trPuzzle.dateUtc).toBe('2026-12-16');
    expect(enSchedule.version).toBe('daily-1');
    expect(enPuzzle.word).toBe('ROGUE');
    expect(createDailyGame(trPuzzle, 'tr')?.language).toBe('tr');
  });

  it('has no Turkish puzzle before its start and covers more than a year from today', () => {
    expect(getDailyPuzzle(new Date('2026-12-15T12:00:00Z'), tr.schedule)).toBeNull();
    const range = getDailyScheduleRange(tr.schedule)!;
    expect(range.first).toBe('2026-12-16');
    const today = getDailyPuzzleNumber(new Date('2026-12-16T00:00:00Z'));
    const remaining = 350 + schedule.words.length - today;
    expect(remaining).toBeGreaterThanOrEqual(365);
    expect(range.last).toBe(dailyDateForNumber(350 + schedule.words.length - 1));
  });

  it('is not alphabetical, and no word comes back within the whole schedule', () => {
    expect([...schedule.words].sort()).not.toEqual(schedule.words);
    const seen = new Map<string, number>();
    schedule.words.forEach((w, i) => {
      expect(seen.has(w)).toBe(false);
      seen.set(w, i);
    });
  });
});

describe('Turkish answer quality', () => {
  // Proper-noun homograph, foreign or rare, inflected, participle, aorist, variant spelling,
  // dialectal, unpleasant or pejorative: not targets. All are still accepted as guesses.
  const reviewed = ['arjantin', 'jersey', 'örümcekler', 'sinirlenen', 'değişmeyen', 'erir', 'bazan', 'edi', 'tal', 'sümük', 'yobaz', 'sapkınlık'];
  it.each(reviewed)('%s is not an answer but remains a valid guess', (w) => {
    const upper = word(w);
    expect(tr.dictionary.isAnswer(upper)).toBe(false);
    expect(tr.dictionary.isAccepted(upper)).toBe(true);
  });

  it('common words stay answers (kitap, güneş, deniz, yolculuk, kırmızı, başarı)', () => {
    for (const w of ['kitap', 'güneş', 'deniz', 'yolculuk', 'kırmızı', 'başarı']) expect(tr.dictionary.isAnswer(word(w))).toBe(true);
  });

  it('the published schedule is unchanged and still all answers', () => {
    expect(schedule.words).toHaveLength(1522);
    expect(schedule.words.filter((w) => !tr.dictionary.isAnswer(w))).toEqual([]);
  });
});
