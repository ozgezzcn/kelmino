/**
 * Bilingual build, pure functions. Every expectation below is written from the input text by
 * hand (what a reader sees in it), not by running the function.
 */
const core = require('./core');

const lexicon = new Set(['bitki', 'çiçek', 'güzel', 'kokulu', 'bir', 'gül', 'renk', 'kır', 'beyaz', 'siyah', 'banka', 'teneke', 'kutu', 'su', 'kova', 'ilkbahar', 'bahar', 'iki', 'kez', 'kitap', 'okur', 'musun', 'boş', 'zamanlarında']);

describe('bilingual: text hygiene', () => {
  it('keeps clean text (NFC, single spaces) and drops markup, templates, links and broken Unicode', () => {
    expect(core.cleanText('  Gülgillerin   örnek bitkisi  ')).toBe('Gülgillerin örnek bitkisi');
    expect(core.cleanText('Gül')).toBe('Gül'); // decomposed ü → NFC
    expect(core.cleanText('see [[rose]]')).toBeNull();
    expect(core.cleanText('{{tr-noun}} çiçek')).toBeNull();
    expect(core.cleanText('<b>gül</b>')).toBeNull();
    expect(core.cleanText("''italic''")).toBeNull();
    expect(core.cleanText('https://example.org')).toBeNull();
    expect(core.cleanText('a|b')).toBeNull();
    expect(core.cleanText('bozuk � metin')).toBeNull();
    expect(core.cleanText('lone \uD800 surrogate')).toBeNull();
    expect(core.cleanText('ctrl\u0007char')).toBeNull();
  });

  it('drops empty, letterless and over-long text', () => {
    expect(core.cleanText('')).toBeNull();
    expect(core.cleanText('   ')).toBeNull();
    expect(core.cleanText('—')).toBeNull();
    expect(core.cleanText('12 34')).toBeNull();
    expect(core.cleanText(undefined)).toBeNull();
    expect(core.cleanText('a'.repeat(261))).toBeNull();
    expect(core.cleanText('a'.repeat(30), { max: 20 })).toBeNull();
  });
});

describe('bilingual: language checks', () => {
  it('a Turkish definition must be Turkish: "flower" in the field of çiçek fails', () => {
    expect(core.isTurkishText('flower', lexicon)).toBe(false);
    expect(core.isTurkishText('the flower of a plant', lexicon)).toBe(false);
    expect(core.isTurkishText('Güzel kokulu bir çiçek', lexicon)).toBe(true);
    // A Latin name in parentheses is not counted against it.
    expect(core.isTurkishText('Bir bitki (Rosa canina)', lexicon)).toBe(true);
  });

  it('an English field must not carry Turkish-only letters outside quotes or parentheses', () => {
    expect(core.isEnglishText('sun (light and warmth received from the sun)')).toBe(true);
    expect(core.isEnglishText('synonym of bozkır (“steppe”)')).toBe(false);
    expect(core.isEnglishText('to say “güle güle”')).toBe(true);
    expect(core.isEnglishText('ışık')).toBe(false);
  });
});

describe('bilingual: sense filters', () => {
  it('drops pejorative, archaic, dialectal, form-of and pointer senses; insults; Turkish register qualifiers', () => {
    expect(core.senseQualities('bigot', ['pejorative'], false)).toEqual({ ok: false, reason: 'tag-pejorative' });
    expect(core.senseQualities('language', ['archaic'], false).ok).toBe(false);
    expect(core.senseQualities('iş yapma', ['dialectal'], true).ok).toBe(false);
    expect(core.senseQualities('nominative plural of örümcek', [], false)).toEqual({ ok: false, reason: 'pointer-gloss' });
    expect(core.senseQualities('gülmek sözcüğünün dilek-emir kipi basit ikinci tekil şahıs olumlu çekimi', [], true).reason).toBe('pointer-gloss');
    expect(core.senseQualities('(argo) para', [], true)).toEqual({ ok: false, reason: 'qualifier' });
    expect(core.senseQualities('(eskimiş) dil', [], true).ok).toBe(false);
    expect(core.senseQualities('a prostitute', [], false)).toEqual({ ok: false, reason: 'sensitive' });
    // Turkish letters at a word's edge (ç, ş): still a whole word, and only a whole word.
    expect(core.senseQualities('piç kurusu', [], true)).toEqual({ ok: false, reason: 'sensitive' });
    expect(core.senseQualities('piçlik yapmak', [], true).ok).toBe(true);
    expect(core.senseQualities('(halk ağzı) çok', [], true).ok).toBe(false);
    expect(core.senseQualities('(eskiden kalma) bir alet', [], true).ok).toBe(true); // "eski" inside a longer word is not the label
    expect(core.senseQualities('second-person singular imperative of yüzmek', [], false).reason).toBe('pointer-gloss');
  });

  it('keeps a technical or figurative sense but marks it, so it never leads', () => {
    expect(core.senseQualities('(denizcilik) gemide koğuş', [], true)).toEqual({ ok: true, topical: true, figurative: false });
    expect(core.senseQualities('(mecaz) bilgi kaynağı olan kişi', [], true)).toEqual({ ok: true, topical: false, figurative: true });
    const ordered = core.orderSenses([
      { text: 'teknik', topical: true, figurative: false },
      { text: 'mecaz', topical: false, figurative: true },
      { text: 'düz 1', topical: false, figurative: false },
      { text: 'düz 2', topical: false, figurative: false },
    ]);
    expect(ordered.map((s) => s.text)).toEqual(['düz 1', 'düz 2', 'mecaz', 'teknik']);
  });

  it('a gloss that only repeats the headword explains nothing', () => {
    expect(core.selfReferencing('Bazen.', 'bazen', true)).toBe(true);
    expect(core.selfReferencing('İLKBAHAR', 'ilkbahar', true)).toBe(true);
    expect(core.selfReferencing('ara sıra', 'bazen', true)).toBe(false);
  });

  it('dedupes case-insensitively, keeping the first', () => {
    expect(core.dedupe(['Banka', 'banka', 'kıyı'], (x) => core.lowerTr(x))).toEqual(['Banka', 'kıyı']);
  });
});

describe('bilingual: examples and equivalents', () => {
  it('keeps an example pair only when both sides are clean and in the right language', () => {
    const tr = { textTr: true, translationTr: false, lexicon };
    expect(core.readExample({ text: 'Boş zamanlarında kitap okur musun?', english: 'Do you read books in your free time?' }, tr)).toEqual({
      text: 'Boş zamanlarında kitap okur musun?',
      translation: 'Do you read books in your free time?',
    });
    // Translation in the wrong language: the sentence stays, its "translation" is dropped.
    expect(core.readExample({ text: 'Boş zamanlarında kitap okur musun?', english: 'Boş zamanlarında' }, tr)).toEqual({ text: 'Boş zamanlarında kitap okur musun?', translation: null });
    expect(core.readExample({ text: 'Do you read books?' }, tr)).toBeNull(); // not Turkish
    expect(core.readExample({ text: '[[kitap]] okur' }, tr)).toBeNull();
    expect(core.readExample(null, tr)).toBeNull();
  });

  it('an equivalent is a short clean word or phrase of the target language; never a proper noun', () => {
    expect(core.readEquivalent('teneke kutu', { tr: true, lexicon })).toBe('teneke kutu');
    expect(core.readEquivalent('İstanbul', { tr: true, lexicon: new Set(['istanbul']) })).toBeNull();
    expect(core.readEquivalent('flower', { tr: true, lexicon })).toBeNull();
    expect(core.readEquivalent('bir iki üç dört', { tr: true, lexicon })).toBeNull();
    expect(core.readEquivalent('rose', { tr: false })).toBe('rose');
    expect(core.readEquivalent('Rose', { tr: false })).toBeNull();
    expect(core.readEquivalent('gül', { tr: false })).toBeNull();
    expect(core.readEquivalent('(1) sun', { tr: false })).toBeNull();
    expect(core.readEquivalent('kanamak [-ar]', { tr: true, lexicon: new Set(['kanamak', 'ar']) })).toBeNull();
    expect(core.readEquivalent('ya ... ya', { tr: true, lexicon: new Set(['ya']) })).toBeNull();
  });

  it('reads the head words of an English gloss', () => {
    expect(core.glossHeads('sun (light and warmth received from the sun)')).toEqual(['sun']);
    expect(core.glossHeads('face, surface, cutting edge')).toEqual(['face', 'surface', 'cutting edge']);
    expect(core.glossHeads('to swim')).toEqual(['swim']);
  });
});

describe('bilingual: sense alignment', () => {
  it('a sense label matches a definition on shared content words, not on generic ones', () => {
    // BANK: the money sense is not the river sense.
    expect(core.labelMatches('financial institution', 'a financial institution that accepts deposits', false)).toBe(true);
    expect(core.labelMatches('financial institution', 'sloping land (especially the slope beside a body of water)', false)).toBe(false);
    // "container" alone proves nothing (a watering can is not a food can).
    expect(core.labelMatches('a container used to carry and dispense water', 'airtight sealed metal container for food or drink', false)).toBe(false);
    // Plural and singular meet.
    expect(core.labelMatches('tin for foods', 'airtight sealed metal container for food or drink', false)).toBe(true);
    // Turkish suffixes: "sayı" meets "sayının".
    expect(core.labelMatches('sayı', 'Doksan dokuzdan sonra gelen sayının adı.', true)).toBe(true);
    expect(core.labelMatches('anatomi', 'Doksan dokuzdan sonra gelen sayının adı.', true)).toBe(false);
  });

  it('LIGHT: weight is not radiation', () => {
    expect(core.labelMatches('having little mass', 'of comparatively little physical weight or density', false)).toBe(true);
    expect(core.labelMatches('visible electromagnetic radiation', 'of comparatively little physical weight or density', false)).toBe(false);
  });
});

describe('bilingual: alignment rules (stems, verbs, cleanup)', () => {
  it('a Turkish shared beginning of five letters is one stem; shorter ones are different words', () => {
    // "Hristiyanlarca ibadethane" is the church label of kilise, "Hristiyanların ibadet … yer" its definition.
    expect(core.labelMatches('Hristiyanlarca ibadethane', 'Hristiyanların ibadet etmek için toplandıkları yer', true)).toBe(true);
    // kalem (pen) is not kale (castle); göz (eye) is not gözlük (glasses).
    expect(core.labelMatches('kale', 'yazı yazmaya yarayan kalem', true)).toBe(false);
    expect(core.labelMatches('gözlük', 'gözleri korumaya yarayan araç', true)).toBe(false);
  });

  it('a Turkish verb equivalent ends in -mak / -mek', () => {
    expect(core.isTurkishVerb('dikmek')).toBe(true);
    expect(core.isTurkishVerb('ağaca çıkarmak')).toBe(true);
    expect(core.isTurkishVerb('ağaç')).toBe(false);
    expect(core.isTurkishVerb('kaymak')).toBe(true); // spelled like a verb: the rule is about form only
  });

  it('a definition cut before its example loses the colon or comma that led into it', () => {
    expect(core.trimDangling('Yerden uzaklığı az olan, yüksek karşıtı:')).toBe('Yerden uzaklığı az olan, yüksek karşıtı');
    expect(core.trimDangling('Bir şeyin yere bakan yanı,')).toBe('Bir şeyin yere bakan yanı');
    expect(core.trimDangling('el çırpma')).toBe('el çırpma');
  });

  it('an "example" that is only the quoted author is no example', () => {
    expect(core.readExample({ text: '- Y. Atılgan' }, { textTr: true, translationTr: false, lexicon })).toBeNull();
    expect(core.readExample({ text: 'Bir demet gül.' }, { textTr: true, translationTr: false, lexicon })?.text).toBe('Bir demet gül.');
  });
});

describe('bilingual: coverage counter', () => {
  it('counts numerators against one denominator', () => {
    expect(core.coverage(['a', 'b', 'c'], { x: (w) => w !== 'b', y: () => false })).toEqual({ total: 3, x: 2, y: 0 });
  });
});
