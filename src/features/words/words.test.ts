import type { SavedWord } from '@/persistence/wordsRepository';

import { countByStatus, filterWords, normalizeQuery, normalizeText } from './collection';
import { answerCard, buildReviewQueue, currentCard, isReviewDone, revealCard, skipCard, startReview, statusAfter } from './review';

const word = (w: string, status: SavedWord['status'], savedAtUtc: string, lastReviewedAtUtc: string | null = null): SavedWord => ({
  id: `id-${w}`,
  language: 'en',
  word: w,
  status,
  sourceSessionId: null,
  learningVersion: 'learn-1',
  savedAtUtc,
  updatedAtUtc: savedAtUtc,
  lastReviewedAtUtc,
  reviewCount: lastReviewedAtUtc ? 1 : 0,
});

const WORDS = [
  word('crane', 'saved', '2026-12-10T00:00:00Z'),
  word('idiom', 'learning', '2026-12-12T00:00:00Z', '2026-12-14T00:00:00Z'),
  word('brass', 'mastered', '2026-12-11T00:00:00Z', '2026-12-13T00:00:00Z'),
  word('nodef', 'saved', '2026-12-15T00:00:00Z'),
];

describe('collection search, filter and sort', () => {
  it('search is case-insensitive and locale-free; Turkish İ/ı read as i, other letters never match', () => {
    expect(normalizeQuery(' IdİOM ')).toBe('idiom');
    expect(normalizeQuery('ıdıom')).toBe('idiom');
    expect(filterWords(WORDS, { query: 'İDİ', status: 'all', sort: 'recent' }).map((w) => w.word)).toEqual(['idiom']);
    expect(filterWords(WORDS, { query: 'cráne', status: 'all', sort: 'recent' })).toEqual([]);
    expect(filterWords(WORDS, { query: 'çr', status: 'all', sort: 'recent' })).toEqual([]);
    expect(filterWords(WORDS, { query: 'RAN', status: 'all', sort: 'recent' }).map((w) => w.word)).toEqual(['crane']);
    expect(filterWords(WORDS, { query: 'IDI', status: 'all', sort: 'recent' }).map((w) => w.word)).toEqual(['idiom']);
    expect(filterWords(WORDS, { query: 'zzz', status: 'all', sort: 'recent' })).toEqual([]);
  });

  it('status filter and both sort orders', () => {
    expect(filterWords(WORDS, { query: '', status: 'all', sort: 'recent' }).map((w) => w.word)).toEqual(['nodef', 'idiom', 'brass', 'crane']);
    expect(filterWords(WORDS, { query: '', status: 'all', sort: 'alphabetical' }).map((w) => w.word)).toEqual(['brass', 'crane', 'idiom', 'nodef']);
    expect(filterWords(WORDS, { query: '', status: 'saved', sort: 'recent' }).map((w) => w.word)).toEqual(['nodef', 'crane']);
    expect(countByStatus(WORDS)).toEqual({ all: 4, saved: 2, learning: 1, mastered: 1 });
    expect(countByStatus([])).toEqual({ all: 0, saved: 0, learning: 0, mastered: 0 });
  });
});

describe('flashcard review', () => {
  const hasDef = (w: string) => w !== 'nodef';

  it('no eligible words: words without a definition are never reviewed', () => {
    expect(buildReviewQueue([WORDS[3]!], hasDef)).toEqual([]);
    expect(isReviewDone(startReview([]))).toBe(true);
  });

  it('one eligible word', () => {
    expect(buildReviewQueue([WORDS[0]!, WORDS[3]!], hasDef)).toEqual(['crane']);
  });

  it('multiple: learning first, then saved, mastered last; no duplicates; at most the session size', () => {
    expect(buildReviewQueue([...WORDS, WORDS[0]!], hasDef)).toEqual(['idiom', 'crane', 'brass']);
    expect(buildReviewQueue(WORDS, hasDef, 2)).toEqual(['idiom', 'crane']);
  });

  it('progress: reveal, answer, skip, finish; each card answered once', () => {
    let s = startReview(['idiom', 'crane', 'brass']);
    expect(currentCard(s)).toBe('idiom');
    s = revealCard(s);
    expect(s.revealed).toBe(true);
    s = answerCard(s, 'got-it');
    expect([s.index, s.revealed, currentCard(s)]).toEqual([1, false, 'crane']);
    s = skipCard(s);
    expect(currentCard(s)).toBe('brass');
    s = answerCard(s, 'still-learning');
    expect(isReviewDone(s)).toBe(true);
    expect(s.answers).toEqual({ idiom: 'got-it', brass: 'still-learning' });
    expect(answerCard(s, 'got-it')).toBe(s);
    expect(skipCard(s)).toBe(s);
    expect(revealCard(s)).toBe(s);
  });

  it('exit and restart: a new session starts from the first card again', () => {
    const queue = buildReviewQueue(WORDS, hasDef);
    const restarted = startReview(queue);
    expect([restarted.index, restarted.answers]).toEqual([0, {}]);
  });

  it('answers map to learning statuses only', () => {
    expect(statusAfter('got-it')).toBe('mastered');
    expect(statusAfter('still-learning')).toBe('learning');
  });
});

// ---------------------------------------------------------------- bilingual collection

const trWord = (w: string, status: SavedWord['status'], savedAtUtc: string): SavedWord => ({ ...word(w, status, savedAtUtc), id: `tr-${w}`, language: 'tr', learningVersion: null });

describe('collection: search by translation (interface language)', () => {
  // Equivalents as the resolver would give them; never stored with the word.
  const enToTr: Record<string, string> = { can: 'kutu, teneke kutu', light: 'hafif', crane: 'turna, vinç' };
  const trToEn: Record<string, string> = { gül: 'rose', ışık: 'light', kır: 'countryside, wilderness' };
  const EN = [word('can', 'saved', '2026-12-10T00:00:00Z'), word('light', 'learning', '2026-12-11T00:00:00Z'), word('crane', 'mastered', '2026-12-12T00:00:00Z')];
  const TR = [trWord('gül', 'saved', '2026-12-10T00:00:00Z'), trWord('ışık', 'learning', '2026-12-11T00:00:00Z'), trWord('kır', 'saved', '2026-12-12T00:00:00Z')];

  it('English words in a Turkish interface: found by the saved word and by the Turkish equivalent', () => {
    const opts = { status: 'all' as const, sort: 'recent' as const, language: 'en' as const, interfaceLanguage: 'tr' as const, translationOf: (w: string) => enToTr[w] ?? '' };
    expect(filterWords(EN, { ...opts, query: 'teneke' }).map((w) => w.word)).toEqual(['can']);
    expect(filterWords(EN, { ...opts, query: 'VİNÇ' }).map((w) => w.word)).toEqual(['crane']); // Turkish casing: İ → i
    expect(filterWords(EN, { ...opts, query: 'lig' }).map((w) => w.word)).toEqual(['light']); // the word itself still matches
    expect(filterWords(EN, { ...opts, query: 'masa' })).toEqual([]);
  });

  it('Turkish words in an English interface: found by the English equivalent; Turkish I/ı/İ/i stay distinct for the word', () => {
    const opts = { status: 'all' as const, sort: 'recent' as const, language: 'tr' as const, interfaceLanguage: 'en' as const, translationOf: (w: string) => trToEn[w] ?? '' };
    expect(filterWords(TR, { ...opts, query: 'ROSE' }).map((w) => w.word)).toEqual(['gül']);
    expect(filterWords(TR, { ...opts, query: 'wild' }).map((w) => w.word)).toEqual(['kır']);
    expect(filterWords(TR, { ...opts, query: 'IŞIK' }).map((w) => w.word)).toEqual(['ışık']); // I → ı (Turkish)
    expect(filterWords(TR, { ...opts, query: 'işik' }).map((w) => w.word)).toEqual([]); // i is not ı
    // "light" is the English equivalent of ışık: found through the translation, not the spelling.
    expect(filterWords(TR, { ...opts, query: 'light' }).map((w) => w.word)).toEqual(['ışık']);
  });

  it('same-language interface: no equivalents, only the word is searched (status filter and sort unchanged)', () => {
    const opts = { status: 'all' as const, sort: 'alphabetical' as const, language: 'tr' as const, interfaceLanguage: 'tr' as const, translationOf: () => '' };
    expect(filterWords(TR, { ...opts, query: 'rose' })).toEqual([]);
    expect(filterWords(TR, { ...opts, query: '' }).map((w) => w.word)).toEqual(['gül', 'ışık', 'kır']);
    expect(filterWords(TR, { ...opts, query: '', status: 'saved' }).map((w) => w.word)).toEqual(['gül', 'kır']);
  });

  it('normalizeText: letters only, by the language\'s own casing', () => {
    expect(normalizeText('Teneke Kutu, İKİ', 'tr')).toBe('tenekekutuiki');
    expect(normalizeText('IŞIK', 'tr')).toBe('ışık');
    expect(normalizeText('Light-house!', 'en')).toBe('lighthouse');
  });

  it('a change of interface language changes nothing in the saved entries (identity, status, review count)', () => {
    const before = TR.map((w) => ({ ...w }));
    for (const ui of ['en', 'tr', 'en'] as const)
      filterWords(TR, { query: 'x', status: 'all', sort: 'recent', language: 'tr', interfaceLanguage: ui, translationOf: (w) => (ui === 'en' ? (trToEn[w] ?? '') : '') });
    expect(TR).toEqual(before);
  });
});

describe('flashcards: bilingual eligibility', () => {
  // translation only, definition only, both, nothing — by interface language.
  const content: Record<string, { def: boolean; tr: boolean }> = {
    ışıl: { def: false, tr: true },
    ılık: { def: true, tr: false },
    gül: { def: true, tr: true },
    xyz: { def: false, tr: false },
  };
  const hasContent = (ui: 'en' | 'tr') => (w: string) => !!content[w] && (content[w]!.def || (ui === 'en' && content[w]!.tr));
  const words = ['ışıl', 'ılık', 'gül', 'xyz'].map((w, i) => trWord(w, 'saved', `2026-12-1${i}T00:00:00Z`));

  it('translation-only words are reviewable when the equivalent is shown; words with nothing never are', () => {
    expect(buildReviewQueue(words, hasContent('en')).sort()).toEqual(['gül', 'ılık', 'ışıl'].sort());
    expect(buildReviewQueue(words, hasContent('tr')).sort()).toEqual(['gül', 'ılık'].sort());
  });

  it('mixed availability keeps the usual order (learning first) and completes after every card', () => {
    const mixed = [{ ...words[0]!, status: 'learning' as const }, words[1]!, words[2]!, words[3]!];
    const queue = buildReviewQueue(mixed, hasContent('en'));
    expect(queue[0]).toBe('ışıl');
    let s = startReview(queue);
    // The front shows only the word: nothing is revealed until "Show meaning".
    expect(s.revealed).toBe(false);
    queue.forEach(() => (s = answerCard(revealCard(s), 'got-it')));
    expect(isReviewDone(s)).toBe(true);
    expect(Object.keys(s.answers).sort()).toEqual([...queue].sort());
  });

  it('exit mid-session and come back: a fresh session over the same queue, nothing answered twice', () => {
    const queue = buildReviewQueue(words, hasContent('en'));
    let s = answerCard(revealCard(startReview(queue)), 'still-learning');
    expect(s.index).toBe(1);
    s = startReview(queue); // the screen was left and opened again
    expect([s.index, s.revealed, s.answers]).toEqual([0, false, {}]);
  });
});
