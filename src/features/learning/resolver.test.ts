import { createLearningLookup, type RawLearningData } from './learningData';
import { createResolver, resolver, type RawBilingualEn, type RawBilingualTr } from './resolver';

// Small hand-made data in the shipped formats. Expected values are read off these fixtures.
const english: RawLearningData = {
  version: 't',
  source: 't',
  words: {
    can: [['n', 'airtight sealed metal container for food or drink', 'they bought a can of soup', '1-n']],
    son: [['n', 'a male human offspring', 0, '2-n']],
    light: [
      ['a', 'of comparatively little physical weight', 'a light load', '3-a'],
      ['n', 'electromagnetic radiation that can produce a visual sensation', 0, '4-n'],
    ],
    lonely: [['a', 'lacking companions', 0, '5-a']],
  },
};
const enData: RawBilingualEn = {
  version: 't',
  words: {
    can: { t: [['noun', 'kutu, teneke kutu', 0, 0, 'ew', 0]] },
    son: { t: [['noun', 'oğul', 'He is my son.', 'O benim oğlum.', 'tw', 1]] },
    light: {
      t: [
        ['adjective', 'hafif', 0, 0, 'ew', 1],
        ['noun', 'ışık', 0, 0, 'ew', 0],
      ],
    },
    // Translation only: no WordNet definition for this word.
    howdy: { t: [['interjection', 'merhaba', 0, 0, 'ew', 0]] },
  },
};
const trData: RawBilingualTr = {
  version: 't',
  words: {
    can: { d: [['noun', 'Canlılara yaşam veren güç, ruh', 'Can çıkmayınca huy çıkmaz.']], e: [['noun', 'soul', 0, 0, 'ew', 1]] },
    son: { d: [['adjective', 'En arkada bulunan', 0]], e: [['adjective', 'last, final', 'son durak', 'the last stop', 'ew', 1]] },
    gül: { d: [['noun', 'Gülgillerin örnek bitkisi', 0], ['noun', 'Bu bitkinin çiçeği', 0]], e: [['noun', 'rose', 'bir demet gül', 'a bundle of roses', 'ew', 1]] },
    kır: { d: [['noun', 'Beyazla siyah karışımı renk', 0]], e: [['noun', 'countryside', 0, 0, 'ew', 0], ['noun', 'wilderness', 0, 0, 'ew', 0]] },
    // Definition only.
    ılık: { d: [['adjective', 'Ne sıcak ne soğuk', 0]] },
    // Translation only.
    ışıl: { e: [['adjective', 'sparkling', 0, 0, 'ew', 0]] },
  } as RawBilingualTr['words'],
};

function make() {
  const loads = { tr: 0, en: 0 };
  const r = createResolver({
    tr: () => (loads.tr++, trData),
    en: () => (loads.en++, enData),
    english: createLearningLookup(() => english),
  });
  return { r, loads };
}

describe('resolver: the four combinations', () => {
  it('EN word, TR interface: Turkish equivalent first, English definition, verified example pair', () => {
    const e = make().r.resolve('SON', 'en', 'tr')!;
    expect(e.word).toBe('son');
    expect(e.primaryDefinition?.definition).toBe('a male human offspring');
    expect(e.translations).toEqual([{ partOfSpeech: 'noun', text: 'oğul', aligned: true, source: 'tw' }]);
    expect(e.examples).toEqual([{ text: 'He is my son.', language: 'en', translation: 'O benim oğlum.', source: 'tw' }]);
    expect(e.translatedExamples).toHaveLength(1);
    expect(e.availability).toBe('aligned');
  });

  it('TR word, EN interface: English equivalent first, Turkish definition, Turkish example with its English translation', () => {
    const e = make().r.resolve('GÜL', 'tr', 'en')!;
    expect(e.word).toBe('gül');
    expect(e.primaryDefinition?.definition).toBe('Gülgillerin örnek bitkisi');
    expect(e.translations[0]).toEqual({ partOfSpeech: 'noun', text: 'rose', aligned: true, source: 'ew' });
    expect(e.examples[0]).toEqual({ text: 'bir demet gül', language: 'tr', translation: 'a bundle of roses', source: 'ew' });
    expect(e.extraSenses.map((s) => s.definition)).toEqual(['Bu bitkinin çiçeği']);
  });

  it('EN word, EN interface: the current English card, no translation fields', () => {
    const e = make().r.resolve('light', 'en', 'en')!;
    expect(e.primaryDefinition?.definition).toBe('of comparatively little physical weight');
    expect(e.translations).toEqual([]);
    expect(e.examples).toEqual([{ text: 'a light load', language: 'en', translation: null, source: 'oewn' }]);
    expect(e.extraSenses).toHaveLength(1);
    expect(e.availability).toBe('definition');
  });

  it('TR word, TR interface: Turkish definition and example only', () => {
    const e = make().r.resolve('can', 'tr', 'tr')!;
    expect(e.primaryDefinition?.definition).toBe('Canlılara yaşam veren güç, ruh');
    expect(e.translations).toEqual([]);
    expect(e.examples).toEqual([{ text: 'Can çıkmayınca huy çıkmaz.', language: 'tr', translation: null, source: 'tw' }]);
    expect(e.availability).toBe('definition');
  });
});

describe('resolver: same spelling in both languages never mixes', () => {
  it.each([
    ['can', 'airtight sealed metal container for food or drink', 'Canlılara yaşam veren güç, ruh'],
    ['son', 'a male human offspring', 'En arkada bulunan'],
  ])('%s: each language keeps its own meaning, in either interface', (word, enDef, trDef) => {
    const { r } = make();
    for (const ui of ['en', 'tr'] as const) {
      expect(r.resolve(word, 'en', ui)?.primaryDefinition?.definition).toBe(enDef);
      expect(r.resolve(word, 'tr', ui)?.primaryDefinition?.definition).toBe(trDef);
    }
    expect(r.resolve(word, 'tr', 'en')?.translations.every((t) => t.source !== 'oewn')).toBe(true);
  });

  it('a Turkish word missing from the Turkish data never borrows the English entry (and vice versa)', () => {
    const { r } = make();
    expect(r.resolve('light', 'tr', 'en')?.availability).toBe('none'); // "light" is no Turkish word here
    expect(r.resolve('kır', 'en', 'tr')).toBeNull(); // not an English spelling at all
  });

  it('two-letter spellings shared by both languages (on, at, in, me) resolve per language too', () => {
    const { r } = make();
    for (const w of ['on', 'at', 'in', 'me']) {
      const a = r.resolve(w, 'en', 'tr');
      const b = r.resolve(w, 'tr', 'en');
      expect(a?.wordLanguage).toBe('en');
      expect(b?.wordLanguage).toBe('tr');
      expect(a?.availability).toBe('none');
      expect(b?.availability).toBe('none');
    }
  });
});

describe('resolver: fallbacks (never invented)', () => {
  it('definition + word-level equivalents when no equivalent belongs to the definition', () => {
    const e = make().r.resolve('kır', 'tr', 'en')!;
    expect(e.translations.map((t) => [t.text, t.aligned])).toEqual([
      ['countryside', false],
      ['wilderness', false],
    ]);
    expect(e.availability).toBe('definition+equivalents');
    expect(make().r.resolve('can', 'en', 'tr')?.availability).toBe('definition+equivalents');
  });

  it('translation only', () => {
    const e = make().r.resolve('ışıl', 'tr', 'en')!;
    expect(e.primaryDefinition).toBeNull();
    expect(e.translations[0]?.text).toBe('sparkling');
    expect(e.partOfSpeech).toBe('adjective');
    expect(e.availability).toBe('translation');
    expect(make().r.resolve('howdy', 'en', 'tr')?.availability).toBe('translation');
  });

  it('definition only: no equivalent in the other language', () => {
    expect(make().r.resolve('ılık', 'tr', 'en')?.availability).toBe('definition');
    expect(make().r.resolve('lonely', 'en', 'tr')?.availability).toBe('definition');
  });

  it('no data: an entry that says so, with nothing in it', () => {
    const e = make().r.resolve('zzz', 'en', 'tr')!;
    expect(e).toMatchObject({ word: 'zzz', primaryDefinition: null, translations: [], examples: [], extraSenses: [], availability: 'none', partOfSpeech: null });
    expect(make().r.hasContent('zzz', 'en', 'tr')).toBe(false);
  });

  it('not a word of the language at all: null', () => {
    const { r } = make();
    expect(r.resolve('Ş1', 'tr', 'en')).toBeNull();
    expect(r.resolve('çiçek', 'en', 'en')).toBeNull();
    expect(r.resolve('', 'tr', 'tr')).toBeNull();
  });

  it('hasContent: a definition or an equivalent (flashcards accept translation-only words)', () => {
    const { r } = make();
    expect(r.hasContent('ışıl', 'tr', 'en')).toBe(true);
    expect(r.hasContent('ılık', 'tr', 'en')).toBe(true);
    // Same-language interface: equivalents are not shown, so a translation-only word has nothing.
    expect(r.hasContent('ışıl', 'tr', 'tr')).toBe(false);
  });
});

describe('resolver: interface language switch, cache and lazy loading', () => {
  it('the same word gives a different card per interface language, and switching back restores it', () => {
    const { r } = make();
    expect(r.resolve('light', 'en', 'tr')?.translations[0]?.text).toBe('hafif');
    expect(r.resolve('light', 'en', 'en')?.translations).toEqual([]);
    expect(r.resolve('light', 'en', 'tr')?.translations[0]?.text).toBe('hafif');
  });

  it('loads each language file on first need only: EN+EN reads no bilingual data, TR+TR no English data', () => {
    const { r, loads } = make();
    r.resolve('light', 'en', 'en');
    expect(loads).toEqual({ tr: 0, en: 0 });
    r.resolve('can', 'tr', 'tr');
    expect(loads).toEqual({ tr: 1, en: 0 });
    r.resolve('can', 'en', 'tr');
    r.resolve('son', 'en', 'tr');
    r.resolve('gül', 'tr', 'en');
    expect(loads).toEqual({ tr: 1, en: 1 });
  });

  it('caches per word language, interface language and key (Turkish İ/ı casing respected)', () => {
    const { r } = make();
    const a = r.resolve('IŞIL', 'tr', 'en');
    expect(a?.word).toBe('ışıl');
    expect(r.resolve('ışıl', 'tr', 'en')).toBe(a); // same cached object
    expect(r.resolve('ışıl', 'tr', 'tr')).not.toBe(a);
    expect(r.resolve('can', 'en', 'tr')).not.toBe(r.resolve('can', 'tr', 'tr'));
  });

  it('translationText joins equivalents for search; empty in the same language', () => {
    const { r } = make();
    expect(r.translationText('kır', 'tr', 'en')).toBe('countryside, wilderness');
    expect(r.translationText('kır', 'tr', 'tr')).toBe('');
  });
});

describe('resolver: production data', () => {
  it('BANK in a Turkish interface: the river definition with "banka" only as a word-level equivalent', () => {
    const e = resolver.resolve('BANK', 'en', 'tr')!;
    expect(e.primaryDefinition?.definition).toMatch(/sloping land/);
    const banka = e.translations.find((t) => t.text.split(', ').includes('banka'));
    expect(banka?.aligned).toBe(false);
  });

  it('YÜZ in an English interface has both "hundred" and "face"; in Turkish, Turkish only', () => {
    const texts = resolver.resolve('YÜZ', 'tr', 'en')!.translations.map((t) => t.text);
    expect(texts).toEqual(expect.arrayContaining(['hundred', 'face']));
    expect(resolver.resolve('YÜZ', 'tr', 'tr')!.translations).toEqual([]);
  });

  it('the onboarding demo words have real entries in both interfaces', () => {
    expect(resolver.resolve('bright', 'en', 'tr')?.translations[0]?.text).toMatch(/parlak/);
    expect(resolver.resolve('kelime', 'tr', 'en')?.translations[0]?.text).toBe('word');
    expect(resolver.resolve('kelime', 'tr', 'tr')?.primaryDefinition?.definition).toMatch(/söz/);
  });
});
