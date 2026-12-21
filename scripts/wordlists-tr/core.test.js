const core = require('./core');

describe('Turkish pipeline: letters and case', () => {
  it('upper-cases by Turkish rules, never by the device locale (§7 examples)', () => {
    const pairs = {
      ışık: 'IŞIK',
      çiçek: 'ÇİÇEK',
      öğrenci: 'ÖĞRENCİ',
      iğne: 'İĞNE',
      sığınak: 'SIĞINAK',
      şehir: 'ŞEHİR',
      üzüm: 'ÜZÜM',
      şiir: 'ŞİİR',
      kırmızı: 'KIRMIZI',
    };
    for (const [lower, upper] of Object.entries(pairs)) expect(core.upperTr(lower)).toBe(upper);
  });

  it('keeps only clean lower-case words of the 29 letters, 3–10 long', () => {
    for (const w of ['ışık', 'çiçek', 'öğrenci', 'kalem', 'güzellik', 'yolculuk']) expect(core.isCleanTurkishWord(w)).toBe(true);
    for (const w of ['Ankara', 'kâr', 'hâlâ', 'taxi', 'wifi', 'quiz', 'ev', 'kar tanesi', "Türkiye'nin", 'alt-üst', 'a1b', 'çokçokçokuzun'])
      expect(core.isCleanTurkishWord(w)).toBe(false);
  });

  it('normalizes to NFC first: a decomposed ç or İ-like input is the same word', () => {
    expect(core.isCleanTurkishWord('çiçek'.normalize('NFD'))).toBe(true);
    expect(core.upperTr('çiçek'.normalize('NFD'))).toBe('ÇİÇEK');
  });

  it('names the reason a raw spelling is rejected', () => {
    expect(core.rejectReason('kar tanesi')).toBe('multi-word');
    expect(core.rejectReason("Türkiye'nin")).toBe('apostrophe-or-hyphen');
    expect(core.rejectReason('alt-üst')).toBe('apostrophe-or-hyphen');
    expect(core.rejectReason('kâr')).toBe('circumflex');
    expect(core.rejectReason('Ankara')).toBe('capitalised');
    expect(core.rejectReason('taxi')).toBe('non-turkish-letter');
    expect(core.rejectReason('ev')).toBe('length');
    expect(core.rejectReason('a\u0007bc')).toBe('other-character');
    expect(core.rejectReason('kalem')).toBeNull();
  });

  it('never flattens a circumflex into another word (kâr is not kar)', () => {
    expect(core.isCleanTurkishWord('kâr')).toBe(false);
    expect(core.readEntry({ lang_code: 'tr', word: 'kâr', pos: 'noun', senses: [{ glosses: ['kazanç'] }] }).word).toBeNull();
  });

  it('splits config lists with comments, Turkish lower case (I → ı, İ → i)', () => {
    expect(core.splitWords('# yorum\nIŞIK İĞNE  kalem # son\n')).toEqual(['ışık', 'iğne', 'kalem']);
  });
});

describe('Turkish pipeline: Wiktionary entries', () => {
  const noun = (word, extra = {}) => ({ lang_code: 'tr', word, pos: 'noun', categories: ['Türkçe adlar'], senses: [{ glosses: ['bir anlam'] }], forms: [], ...extra });

  it('a plain noun with a glossed sense is an answer lemma; its table forms are guess words', () => {
    const e = core.readEntry(noun('kitap', { forms: [{ form: 'kitaplar' }, { form: 'kitabı' }, { form: 'kitap' }, { form: 'kitaplarımızdan' }] }));
    expect(e.answerLemma).toBe(true);
    expect(e.guessWords).toEqual(['kitap', 'kitaplar', 'kitabı', 'kitap']);
    expect(e.forms).toEqual(['kitaplar', 'kitabı']);
  });

  it('verbs, names, abbreviations and phrases are never answers', () => {
    expect(core.readEntry({ ...noun('gelmek'), pos: 'verb' }).answerLemma).toBe(false);
    expect(core.readEntry({ ...noun('Deniz'), pos: 'name' }).answerLemma).toBe(false);
    expect(core.readEntry({ ...noun('tbmm'), pos: 'abbrev' }).answerLemma).toBe(false);
    expect(core.readEntry({ ...noun('ana deniz') }).answerLemma).toBe(false);
  });

  it('inflected-form entries, abbreviations and obsolete words are not answers', () => {
    expect(core.readEntry(noun('evler', { categories: ['Türkçe çekimli adlar'] })).reason).toBe('category');
    expect(core.readEntry(noun('kalemler', { senses: [{ glosses: ['kalem sözcüğünün yalın çoğul çekimi'], tags: ['form-of'] }] })).reason).toBe('no-plain-sense');
    expect(core.readEntry(noun('eski', { categories: ['Türkçe dilinde artık kullanılmayan sözcükler'] })).reason).toBe('category');
  });

  it('a vulgar or offensive sense marks the word sensitive', () => {
    const e = core.readEntry(noun('kaba', { senses: [{ glosses: ['x'], tags: ['vulgar'] }, { glosses: ['y'] }] }));
    expect(e.sensitive).toBe(true);
    expect(e.answerLemma).toBe(false);
  });

  it('a common noun that is also a given name keeps its noun entry (Deniz, Güneş, Umut)', () => {
    const lemmas = new Map();
    core.mergeEntry(lemmas, core.readEntry(noun('deniz', { senses: [{ glosses: ['a'] }, { glosses: ['b'] }] })));
    core.mergeEntry(lemmas, core.readEntry({ lang_code: 'tr', word: 'Deniz', pos: 'name', categories: ['Türkçe kız adları'], senses: [{ glosses: ['bir ad'] }] }));
    expect(lemmas.get('deniz')).toMatchObject({ answerLemma: true, name: true, plainSenses: 2 });
  });

  it('records the base word of a form-of entry (adama → adam) for the homograph check', () => {
    const lemmas = new Map();
    core.mergeEntry(lemmas, core.readEntry(noun('adama', { categories: ['Türkçe çekimli adlar'], senses: [{ glosses: ['adam sözcüğünün yönelme tekil çekimi'], tags: ['form-of'] }] })));
    expect([...lemmas.get('adama').tableOf]).toEqual(['adam']);
  });
});

describe('Turkish pipeline: hunspell-tr expansion', () => {
  const aff = ['SET UTF-8', 'FLAG num', 'SFX 1 Y 1', 'SFX 1 0 lar .', 'SFX 2 Y 1', 'SFX 2 0 ım .', 'SFX 3 Y 1', 'SFX 3 0 0 .'].join('\n');

  it('expands literal suffix rules into whole words and keeps bare stems apart', () => {
    const rules = core.parseAffixes(aff);
    const { forms, stems } = core.expandHunspell('3\nkitap/1,3\nkalem/2\nAnkara/1\n', rules);
    expect([...forms].sort()).toEqual(['kalemım', 'kitap', 'kitaplar']);
    expect([...stems].sort()).toEqual(['kalem', 'kitap']);
  });

  it('refuses rule kinds it cannot expand exactly (prefixes, stripping, conditions)', () => {
    expect(() => core.parseAffixes('PFX A Y 1\nPFX A 0 a .')).toThrow(/prefix/);
    expect(() => core.parseAffixes('SFX 1 Y 1\nSFX 1 k ğı k')).toThrow(/unsupported/);
  });

  it('fails on an unknown flag instead of guessing', () => {
    expect(() => core.expandHunspell('1\nkitap/9\n', core.parseAffixes(aff))).toThrow(/unknown flag/);
  });
});

describe('Turkish pipeline: wordfreq data', () => {
  it('decodes a cBpack (msgpack) list into Zipf values', () => {
    // [{format:'cB', version:1}, [], ['ve','bir'], ['ev']] → buckets 0, 1, 2 centibels
    const header = Buffer.from([0x82, 0xa6, ...Buffer.from('format'), 0xa2, ...Buffer.from('cB'), 0xa7, ...Buffer.from('version'), 0x01]);
    const str = (s) => {
      const b = Buffer.from(s);
      return Buffer.from([0xa0 | b.length, ...b]);
    };
    const buf = Buffer.concat([Buffer.from([0x94]), header, Buffer.from([0x90]), Buffer.from([0x92]), str('ve'), str('bir'), Buffer.from([0x91]), str('ev')]);
    const zipf = core.parseCbPack(core.unpackMsgpack(buf));
    expect([...zipf]).toEqual([['ve', 8.99], ['bir', 8.99], ['ev', 8.98]]);
  });

  it('rejects data that is not a cBpack', () => {
    expect(() => core.parseCbPack([{ format: 'xx' }])).toThrow(/cBpack/);
  });
});

describe('Turkish pipeline: pools', () => {
  const lemma = (extra = {}) => ({ answerLemma: true, sensitive: false, plainSenses: 2, formOf: false, name: false, ...extra });
  const input = () => ({
    lemmas: new Map([
      ['kalem', lemma()],
      ['kitap', lemma()],
      ['şehir', lemma()],
      ['nadir', lemma()],
      ['kaba', lemma({ sensitive: true })],
      ['adama', lemma({ plainSenses: 1, tableOf: new Set(['adam']) })],
      ['sibel', lemma({ plainSenses: 1, name: true })],
      ['deniz', lemma({ plainSenses: 1, name: true })],
      ['özlem', lemma({ name: true })],
      ['yoksöz', lemma()],
      ['çirkef', lemma()],
    ]),
    wiktionaryWords: new Set(['kalem', 'kalemim', 'kitaplar', 'evimiz']),
    hunspell: { forms: new Set(['kalem', 'kalemim', 'kitap', 'kitaplar', 'evimiz', 'şehir', 'nadir', 'adama', 'sibel', 'deniz', 'özlem', 'kaba', 'çirkef', 'uydurma']), stems: new Set() },
    zipf: new Map([['kalem', 4.5], ['kitap', 5], ['şehir', 5.2], ['nadir', 2.1], ['kaba', 4], ['adama', 4.8], ['adam', 5.8], ['sibel', 4.2], ['deniz', 5.4], ['özlem', 4.38], ['kitaplar', 4], ['çirkef', 3.5]]),
    blocked: core.makeBlocklist(['çirkef'], new Map()),
    denyAnswers: new Set(),
    denyDaily: new Set(['şehir']),
    rules: { answerMinZipf: 3, dailyMinZipf: 3.3, dailyLength: 5, nameMinZipf: 4.4 },
  });

  it('answers: frequent, sense-bearing, hunspell-confirmed, not sensitive, not a likelier reading of another word', () => {
    const { answers, report } = core.buildPools(input());
    // deniz: also a given name, but frequent enough (5.4 ≥ 4.4) that the noun is the reading.
    expect([...answers].sort()).toEqual(['deniz', 'kalem', 'kitap', 'özlem', 'şehir']);
    expect(report[5].reasons).toEqual({ 'too-rare': 1, 'homograph-single-sense': 2 });
    expect(report[4].reasons).toEqual({ 'sensitive-sense': 1 });
    expect(report[6].reasons).toEqual({ 'not-in-hunspell': 1, 'offensive-list': 1 });
  });

  it('accepted: hunspell forms confirmed by a second source, plus every answer; never offensive', () => {
    const { accepted, answers } = core.buildPools(input());
    for (const w of ['kalemim', 'kitaplar', 'evimiz']) expect(accepted.has(w)).toBe(true); // §7 inflections, source-attested
    expect(accepted.has('uydurma')).toBe(false); // only one source has it
    expect(accepted.has('çirkef')).toBe(false);
    for (const a of answers) expect(accepted.has(a)).toBe(true);
  });

  it('daily: five letters, frequent, not denied, and no rarer name homograph unless a reviewer allowed it', () => {
    expect(core.buildPools(input()).daily.sort()).toEqual(['deniz', 'kalem', 'kitap']);
    expect(core.buildPools({ ...input(), dailyAllow: new Set(['özlem']) }).daily.sort()).toEqual(['deniz', 'kalem', 'kitap', 'özlem']);
  });

  it('a reviewed allow-list keeps a common word that shares its only sense with a name', () => {
    const { answers } = core.buildPools({ ...input(), answerAllow: new Set(['sibel']) });
    expect(answers.has('sibel')).toBe(true);
  });

  it('blocks offensive bases with their forms, and longer words by prefix only for bases of 4+ letters', () => {
    const blocked = core.makeBlocklist(['göt', 'kaltak'], new Map([['göt', ['götü']]]), ['kaltakçı']);
    expect(blocked('göt')).toBe(true);
    expect(blocked('götü')).toBe(true);
    expect(blocked('götürmek')).toBe(false); // short base: exact matches only
    expect(blocked('kaltaklar')).toBe(true);
    expect(blocked('kaltakçı')).toBe(false); // allow-listed
  });

  it('an allow entry ending in * frees a whole innocent stem (götür- is not götü)', () => {
    const blocked = core.makeBlocklist(['götü'], new Map(), ['götür*']);
    expect(blocked('götü')).toBe(true);
    expect(blocked('götünü')).toBe(true);
    expect(blocked('götürmek')).toBe(false);
    expect(blocked('götürü')).toBe(false);
  });

  it('reads the offensive list one entry per line, so a phrase never blocks its first word', () => {
    expect(core.splitLines('am\notuz birci\nKaltak\n')).toEqual(['am', 'kaltak']);
    expect(core.makeBlocklist(core.splitLines('otuz birci'), new Map())('otuz')).toBe(false);
  });
});

describe('Turkish pipeline: second witness (English Wiktionary Turkish entries)', () => {
  const sense = (gloss, tags = []) => ({ glosses: [gloss], tags });
  const en = (word, ...senses) => core.readEnglishWiktionaryEntry({ lang_code: 'tr', word, senses });

  it('reads an entry as lemma, inflected form, restricted or dated usage', () => {
    expect(en('kitap', sense('book'))).toMatchObject({ lemma: true, formOf: false });
    expect(en('örümcekler', sense('nominative plural of örümcek', ['form-of', 'nominative', 'plural']))).toMatchObject({ lemma: false, formOf: true });
    // A verbal noun and a plain alternative form are ordinary words.
    expect(en('yüzme', sense('verbal noun of yüzmek', ['form-of', 'noun-from-verb']))).toMatchObject({ lemma: true });
    expect(en('elbet', sense('alternative form of elbette', ['alt-of', 'alternative']))).toMatchObject({ lemma: true });
    // A superseded spelling is alt-of + archaic: dated, not a lemma.
    expect(en('unvan', sense('superseded spelling of ünvan', ['alt-of', 'archaic']))).toMatchObject({ lemma: false, dated: true });
    expect(en('dimi', sense('isn\'t it', ['dialectal']))).toMatchObject({ lemma: false, restricted: true });
    expect(en('Kitap', sense('x'))).toBeNull(); // not a clean lower-case Turkish spelling
    expect(core.readEnglishWiktionaryEntry({ lang_code: 'en', word: 'can', senses: [sense('able')] })).toBeNull();
  });

  it('merges several entries of one spelling (noun + verb form): one ordinary sense is enough', () => {
    const map = new Map();
    core.mergeEnglishEntry(map, en('gül', sense('rose')));
    core.mergeEnglishEntry(map, en('gül', sense('imperative of gülmek', ['form-of'])));
    expect(map.get('gül')).toMatchObject({ lemma: true, formOf: true });
  });

  const lemma = (extra = {}) => ({ answerLemma: true, sensitive: false, plainSenses: 2, formOf: false, name: false, ...extra });
  const words = {
    kitap: lemma(),
    örümcekler: lemma(),
    tespit: lemma({ hasEnglish: true }),
    kısas: lemma(),
    jersey: lemma(), // Vikisözlük only, no English translation
    arjantin: lemma({ hasEnglish: true, proper: true }), // translation "stein", but also the country
    stein: lemma({ hasEnglish: true }),
    motorlu: lemma(), // motor + -lu
    motor: lemma(),
    değişmeyen: lemma({ hasEnglish: true }),
    değişmek: { verb: true },
    yetersiz: lemma(),
    sedan: lemma(), // single source, but already scheduled
  };
  const enMap = new Map([
    ['kitap', { lemma: true }],
    ['örümcekler', { lemma: false, formOf: true }],
    ['tespit', { lemma: false, dated: true }],
    ['kısas', { lemma: false, dated: true }],
    ['motor', { lemma: true }],
  ]);
  const zipf = new Map([['kitap', 5], ['örümcekler', 3.2], ['tespit', 5.2], ['kısas', 3.3], ['jersey', 3.1], ['arjantin', 3.9], ['stein', 3], ['motorlu', 4.4], ['motor', 5], ['değişmeyen', 3.9], ['yetersiz', 4.4], ['sedan', 3.6]]);
  const pools = (extra = {}) =>
    core.buildPools({
      lemmas: new Map(Object.entries(words)),
      wiktionaryWords: new Set(),
      hunspell: { forms: new Set(Object.keys(words)), stems: new Set() },
      zipf,
      blocked: () => false,
      denyAnswers: new Set(),
      denyDaily: new Set(),
      rules: { answerMinZipf: 3, dailyMinZipf: 3.3, dailyLength: 5, nameMinZipf: 4.4, datedMinZipf: 3.6 },
      enWiktionary: enMap,
      ...extra,
    });

  it('keeps attested lemmas and derivatives; drops inflected, proper-noun, participle, rare dated and single-source words', () => {
    const { answers, secondWitness } = pools();
    expect([...answers].sort()).toEqual(['kitap', 'motor', 'motorlu', 'stein', 'tespit'].sort());
    expect(Object.fromEntries(secondWitness.map(([w, why]) => [w, why]))).toEqual({
      örümcekler: 'inflected-or-variant',
      kısas: 'dated-and-rare', // tespit is dated too, but common (5.2 ≥ 3.6)
      jersey: 'single-source',
      arjantin: 'proper-noun-homograph',
      değişmeyen: 'verb-form',
      yetersiz: 'single-source', // "yeter" is not attested here, so the -siz derivative has no base
      sedan: 'single-source',
    });
  });

  it('never drops a word already in the published schedule: it is kept and flagged for review', () => {
    const { answers, report } = pools({ scheduled: new Set(['sedan']) });
    expect(answers.has('sedan')).toBe(true);
    expect(report[5].scheduleFlagged).toEqual(['sedan: single-source']);
  });

  it('a reviewed answer-allow word passes, and without the second source nothing changes', () => {
    expect(pools({ answerAllow: new Set(['jersey']) }).answers.has('jersey')).toBe(true);
    const plain = pools({ enWiktionary: null });
    expect(plain.answers.has('jersey')).toBe(true);
    expect(plain.secondWitness).toEqual([]);
  });
});

describe('Turkish pipeline: output shape', () => {
  it('groups by letter count, sorts by code unit and packs fixed-width strings', () => {
    const groups = core.groupByLength(['şiir', 'ışık', 'kalem', 'çiçek', 'iğne']);
    expect(groups[4]).toEqual(['IŞIK', 'ŞİİR', 'İĞNE'].sort());
    expect(core.packGroups(groups)[5]).toBe(['KALEM', 'ÇİÇEK'].sort().join(''));
    expect(core.countByLength(groups)[4]).toBe(3);
  });

  it('the same input always gives the same schedule (seeded shuffle), and appends without reordering', () => {
    const words = ['KALEM', 'KİTAP', 'ŞEHİR', 'ÇİÇEK', 'DENİZ'];
    const a = core.shuffleSchedule(words, 'seed');
    expect(core.shuffleSchedule([...words].reverse(), 'seed')).toEqual(a);
    const extended = core.extendSchedule(a, [...words, 'GÜNEŞ'], 'seed');
    expect(extended.slice(0, a.length)).toEqual(a);
    expect(extended).toHaveLength(6);
  });
});

describe('replaceScheduled (reviewed future daily replacements)', () => {
  const words = ['AAAAA', 'BBBBB', 'CCCCC', 'DDDDD'];
  const reserve = ['EEEEE', 'BBBBB', 'FFFF', 'GGGGG'];
  it('replaces only the named future day with the first unused candidate of the same length', () => {
    const r = core.replaceScheduled(words, 10, [{ day: 12, word: 'CCCCC' }], reserve, 11);
    expect(r.words).toEqual(['AAAAA', 'BBBBB', 'EEEEE', 'DDDDD']);
    expect(r.records).toEqual([{ day: 12, replaced: 'CCCCC', by: 'EEEEE' }]);
  });
  it('never takes a word already in the schedule, nor another word being replaced', () => {
    const r = core.replaceScheduled(words, 10, [{ day: 12, word: 'CCCCC' }, { day: 13, word: 'DDDDD' }], ['DDDDD', 'BBBBB', 'GGGGG', 'EEEEE'], 11);
    expect(r.words).toEqual(['AAAAA', 'BBBBB', 'GGGGG', 'EEEEE']);
    expect(new Set(r.words).size).toBe(4);
  });
  it('refuses a published day (today or earlier)', () => {
    expect(() => core.replaceScheduled(words, 10, [{ day: 11, word: 'BBBBB' }], reserve, 11)).toThrow(/published/);
  });
  it('is idempotent: running again on its own output changes nothing', () => {
    const once = core.replaceScheduled(words, 10, [{ day: 12, word: 'CCCCC' }], reserve, 11);
    const twice = core.replaceScheduled(once.words, 10, [{ day: 12, word: 'CCCCC' }], reserve, 11);
    expect(twice.words).toEqual(once.words);
    expect(twice.records).toEqual(once.records);
  });
  it('fails loudly when the word is on another day or no candidate is left', () => {
    expect(() => core.replaceScheduled(words, 10, [{ day: 13, word: 'CCCCC' }], reserve, 11)).toThrow(/another day/);
    expect(() => core.replaceScheduled(words, 10, [{ day: 12, word: 'CCCCC' }], ['BBBBB'], 11)).toThrow(/no unused/);
  });
});
