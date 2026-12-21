import { answerStems, checkHintText, fold, leaksAnswer, MASK, meaningHintFromEntry, similarToAnswer } from './meaningHint';
import type { LearningEntry } from './resolver';

function entry(over: Partial<LearningEntry> & Pick<LearningEntry, 'word' | 'wordLanguage' | 'interfaceLanguage'>): LearningEntry {
  return {
    partOfSpeech: 'noun',
    primaryDefinition: null,
    translations: [],
    examples: [],
    translatedExamples: [],
    extraSenses: [],
    sourceReferences: [],
    availability: 'none',
    ...over,
  };
}

describe('folding and leaks', () => {
  it('compares case-, accent- and Turkish-I-insensitively, NFC and NFD alike', () => {
    expect(fold('IŞIK', 'tr')).toBe('isik');
    expect(fold('İzmir', 'tr')).toBe('izmir');
    expect(fold('Cafe\u0301', 'en')).toBe('cafe');
    expect(fold('café', 'en')).toBe('cafe');
    expect(leaksAnswer('Bir IŞIK kaynağı', 'ışık', 'tr')).toBe(true);
    expect(leaksAnswer('bir ışık kaynağı'.normalize('NFD'), 'IŞIK', 'tr')).toBe(true);
    expect(leaksAnswer('A large CRANE', 'crane', 'en')).toBe(true);
    expect(leaksAnswer('a large bird', 'crane', 'en')).toBe(false);
  });
  it('catches inflected forms and the answer inside a longer word', () => {
    expect(answerStems('kitap', 'tr')).toContain('kitab');
    expect(leaksAnswer('kitabı okudu', 'kitap', 'tr')).toBe(true);
    expect(leaksAnswer('burnu kanadı', 'burun', 'tr')).toBe(true);
    expect(leaksAnswer('çocuğu sevdi', 'çocuk', 'tr')).toBe(true);
    expect(leaksAnswer('she was making tea', 'make', 'en')).toBe(true);
    expect(leaksAnswer('they stopped', 'stop', 'en')).toBe(true);
    expect(leaksAnswer('a lighthouse', 'house', 'en')).toBe(true);
    // Most of the answer: a root or a compound part.
    expect(leaksAnswer('içine yoğurt katılmış', 'yoğurtlu', 'tr')).toBe(true);
    expect(leaksAnswer('the board of directors', 'boardroom', 'en')).toBe(true);
    expect(leaksAnswer('a room for meetings', 'boardroom', 'en')).toBe(false);
    expect(leaksAnswer('cezaya ilişkin', 'cezai', 'tr')).toBe(true);
  });
});

describe('checkHintText', () => {
  it('masks the answer and keeps a readable hint', () => {
    const v = checkHintText('a crane is a large bird that wades in shallow water', 'crane', 'en');
    expect(v.ok && v.text).toBe(`a ${MASK} is a large bird that wades in shallow water`);
    expect(v.ok && v.masked).toBe(1);
  });
  it('refuses empty, punctuation-only, too short, over-masked, pointer, unsafe and offensive text', () => {
    expect(checkHintText('', 'crane', 'en')).toEqual({ ok: false, reason: 'empty' });
    expect(checkHintText('— ; …', 'crane', 'en')).toEqual({ ok: false, reason: 'empty' });
    expect(checkHintText('ok', 'crane', 'en')).toEqual({ ok: false, reason: 'too-short' });
    expect(checkHintText('crane cranes', 'crane', 'en')).toEqual({ ok: false, reason: 'over-masked' });
    expect(checkHintText('kitap işi', 'kitap', 'tr')).toEqual({ ok: false, reason: 'over-masked' });
    expect(checkHintText('ideoloji ile ilgili', 'ideolojik', 'tr')).toEqual({ ok: false, reason: 'over-masked' });
    expect(checkHintText('plural of goose', 'geese', 'en')).toEqual({ ok: false, reason: 'pointer' });
    expect(checkHintText('alternative spelling of colour', 'color', 'en')).toEqual({ ok: false, reason: 'pointer' });
    expect(checkHintText('gitmek sözcüğünün çekimi', 'gitti', 'tr')).toEqual({ ok: false, reason: 'pointer' });
    expect(checkHintText('(ethnic slur) an offensive term for a person', 'xxxx', 'en')).toEqual({ ok: false, reason: 'unsafe' });
    expect(checkHintText('aşağılayıcı bir söz', 'yyyy', 'tr')).toEqual({ ok: false, reason: 'unsafe' });
    expect(checkHintText('a mean whore of a word', 'zzzz', 'en')).toEqual({ ok: false, reason: 'unsafe' });
  });
  it('accepts a one-word synonym, shortens long text at a word', () => {
    expect(checkHintText('feline', 'cat', 'en').ok).toBe(true);
    const v = checkHintText(`${'word '.repeat(60)}end`, 'crane', 'en');
    expect(v.ok && v.text.length).toBeLessThanOrEqual(160);
    expect(v.ok && v.text.endsWith('…')).toBe(true);
  });
});

describe('equivalents spelled like the answer', () => {
  it.each([
    ['taksi', 'taxi'],
    ['radyo', 'radio'],
    ['otel', 'hotel'],
    ['müzik', 'music'],
    ['banka', 'bank'],
  ])('%s gives away %s', (item, answer) => expect(similarToAnswer(item, answer, 'tr', 'en')).toBe(true));
  it.each([
    ['çay', 'tea'],
    ['kedi', 'cat'],
    ['araba', 'car'],
    ['deniz', 'sea'],
  ])('%s does not give away %s', (item, answer) => expect(similarToAnswer(item, answer, 'tr', 'en')).toBe(false));
});

describe('meaningHintFromEntry', () => {
  const def = { partOfSpeech: 'noun' as const, definition: 'a small domesticated feline', example: 'the cat sat on the mat', source: 'oewn' as const };
  it('other interface language: a sense-aligned equivalent, labelled in the interface language', () => {
    const e = entry({ word: 'cat', wordLanguage: 'en', interfaceLanguage: 'tr', primaryDefinition: def, translations: [{ partOfSpeech: 'noun', text: 'kedi, pisi', aligned: true, source: 'ew' }] });
    const r = meaningHintFromEntry(e, 'CAT', 'en', 'tr');
    expect(r.hint).toEqual({ kind: 'translation', text: 'kedi, pisi', language: 'tr', partOfSpeech: 'noun', masked: 0, source: 'ew' });
  });
  it('never uses a word-level (unaligned) equivalent: falls back to the definition in the word’s language', () => {
    const e = entry({ word: 'cat', wordLanguage: 'en', interfaceLanguage: 'tr', primaryDefinition: def, translations: [{ partOfSpeech: 'noun', text: 'kedi', aligned: false, source: 'ew' }] });
    const r = meaningHintFromEntry(e, 'CAT', 'en', 'tr');
    expect(r.hint?.kind).toBe('definition');
    expect(r.hint?.language).toBe('en');
    expect(r.rejected).toEqual([{ kind: 'translation', text: 'kedi', reason: 'unaligned' }]);
  });
  it('drops equivalent items that give the answer away, keeps the rest', () => {
    const e = entry({ word: 'taxi', wordLanguage: 'en', interfaceLanguage: 'tr', translations: [{ partOfSpeech: 'noun', text: 'taksi, kiralık otomobil', aligned: true, source: 'ew' }] });
    expect(meaningHintFromEntry(e, 'TAXI', 'en', 'tr').hint?.text).toBe('kiralık otomobil');
    const only = entry({ word: 'taxi', wordLanguage: 'en', interfaceLanguage: 'tr', translations: [{ partOfSpeech: 'noun', text: 'taksi', aligned: true, source: 'ew' }] });
    const r = meaningHintFromEntry(only, 'TAXI', 'en', 'tr');
    expect(r.hint).toBeNull();
    expect(r.rejected[0]?.reason).toBe('similar');
  });
  it('same language: the definition, never the example, answer masked', () => {
    const e = entry({ word: 'kitap', wordLanguage: 'tr', interfaceLanguage: 'tr', primaryDefinition: { partOfSpeech: 'noun', definition: 'ciltli, basılı sayfalardan oluşan eser; kitabın sayfaları', example: 'kitap okudu', source: 'tw' } });
    const r = meaningHintFromEntry(e, 'KİTAP', 'tr', 'tr');
    expect(r.hint?.kind).toBe('definition');
    expect(r.hint?.text).toBe(`Ciltli, basılı sayfalardan oluşan eser; ${MASK} sayfaları`);
    expect(r.hint?.text).not.toMatch(/okudu/);
  });
  it('nothing reliable → no hint (no empty card)', () => {
    expect(meaningHintFromEntry(null, 'x', 'en', 'en').hint).toBeNull();
    expect(meaningHintFromEntry(entry({ word: 'abc', wordLanguage: 'en', interfaceLanguage: 'en' }), 'abc', 'en', 'en').hint).toBeNull();
  });
});

describe('roots of derived answers give the answer away', () => {
  it.each([
    ['Amacı olmayan, gayesiz', 'AMAÇSIZ'],
    ['Sebebi olmayan, nedensiz', 'SEBEPSİZ'],
    ['Çok gol atan oyuncu', 'GOLCÜ'],
    ['Beli olan', 'BELLİ'],
    ['Tuzu çok olan', 'TUZLU'],
    ['Kitapları satan kimse', 'KİTAPÇI'],
    ['Anlama işi, telakki', 'ANLAYIŞ'],
  ])('TR: "%s" leaks %s', (text, answer) => expect(leaksAnswer(text, answer, 'tr')).toBe(true));
  it.each([
    ['Without any hope', 'HOPELESS'],
    ['The state of being kind', 'KINDNESS'],
    ['Full of power', 'POWERFUL'],
  ])('EN: "%s" leaks %s', (text, answer) => expect(leaksAnswer(text, answer, 'en')).toBe(true));
  it('a short root masks only close forms, not every word that starts like it', () => {
    expect(leaksAnswer('Belirli bir yer', 'BELLİ', 'tr')).toBe(false);
    expect(leaksAnswer('Golfle ilgili', 'GOLCÜ', 'tr')).toBe(true); // close form: masked on purpose
    expect(leaksAnswer('Gölgede kalan', 'GOLCÜ', 'tr')).toBe(false);
  });
  it('a masked root leaves a usable hint when real words remain', () => {
    const v = checkHintText('Sebebi olmayan, nedensiz', 'SEBEPSİZ', 'tr');
    expect(v).toEqual({ ok: true, text: `${MASK} olmayan, nedensiz`, masked: 1 });
    expect(checkHintText('Beli olan', 'BELLİ', 'tr').ok).toBe(false);
  });
});

describe('word-formation notes are not meanings', () => {
  it.each([['Ya ve ile kelimelerinin kaynaşması'], ['Bu ve ile sözcüklerinin birleşmesinden oluşur']])('"%s" is rejected', (text) =>
    expect(checkHintText(text, 'YAYLA', 'tr')).toEqual({ ok: false, reason: 'pointer' }),
  );
});

describe('equivalents read as words, not as a cut-up gloss', () => {
  const tr = (text: string) => entry({ word: 'x', wordLanguage: 'tr', interfaceLanguage: 'en', translations: [{ partOfSpeech: 'noun', text, aligned: true, source: 'ew' }] });
  it('short equivalents are shown; a gloss cut at its commas is left out when they exist (NANE)', () => {
    const r = meaningHintFromEntry(tr('peppermint, a hybrid herb of the mint family (Mentha × piperita), formed by crossing watermint and spearmint'), 'NANE', 'tr', 'en');
    expect(r.hint?.text).toBe('peppermint');
  });
  it('no stray end punctuation (KORNA: "hooter, klaxon." → "hooter, klaxon")', () => {
    const r = meaningHintFromEntry(tr('The horn on motor vehicles or bicycles; hooter, klaxon.'), 'KORNA', 'tr', 'en');
    expect(r.hint?.text).toBe('hooter, klaxon');
  });
  it('only a gloss: the gloss is the hint (first item, as written)', () => {
    const r = meaningHintFromEntry(tr('a hybrid herb of the mint family'), 'NANE', 'tr', 'en');
    expect(r.hint?.text).toBe('a hybrid herb of the mint family');
  });
  it('pieces of a gloss are never shown as equivalents (only the words before the gloss count)', () => {
    const cases: [string, string, string][] = [
      ['LEYLAK', 'any large, flowering shrub of the genus Syringa, especially Syringa vulgaris', 'any large, flowering shrub of the genus Syringa, especially Syringa vulgaris'],
      ['PEKMEZ', 'kind of thick and sweet syrup produced by crushing and boiling sweet fruits, such as grapes, figs, carobs', 'kind of thick and sweet syrup produced by crushing and boiling sweet fruits, such as grapes, figs'],
      ['SEZGİSEL', 'Of, relating to or resulting from intuition, intuitive.', 'Of, relating to or resulting from intuition, intuitive'],
      ['YANDIK', 'camelthorn, any shrub of the species Alhagi maurorum, native to Eurasia', 'camelthorn'],
      ['ADA', 'island, isle, a contiguous area of land totally surrounded by water', 'island, isle'],
      // A sentence-style gloss (capital first letter) is kept as written, never cut to its first word.
      ['UĞULTU', 'Loud, hoarse and disturbing noise, a humming or howling sound.', 'Loud, hoarse and disturbing noise, a humming or howling sound'],
    ];
    for (const [answer, text, shown] of cases) expect(meaningHintFromEntry(tr(text), answer, 'tr', 'en').hint?.text).toBe(shown);
  });
  it('Turkish equivalents starting with "bir" are equivalents (MYRIAD: "bir sürü")', () => {
    const e = entry({ word: 'myriad', wordLanguage: 'en', interfaceLanguage: 'tr', translations: [{ partOfSpeech: 'noun', text: 'çok büyük sayı, pek çok, bir sürü', aligned: true, source: 'ew' }] });
    expect(meaningHintFromEntry(e, 'MYRIAD', 'en', 'tr').hint?.text).toBe('çok büyük sayı, pek çok, bir sürü');
  });
  it('idioms are equivalents, not gloss pieces ("of course", "in a hurry", "the other day")', () => {
    expect(meaningHintFromEntry(tr('self-evident, of course'), 'ELBET', 'tr', 'en').hint?.text).toBe('self-evident, of course');
    expect(meaningHintFromEntry(tr('hurriedly, in a hurry, hastily'), 'ACELEYLE', 'tr', 'en').hint?.text).toBe('hurriedly, in a hurry, hastily');
    expect(meaningHintFromEntry(tr('recently, the other day, lately'), 'GEÇENLERDE', 'tr', 'en').hint?.text).toBe('recently, the other day, lately');
  });
  it('a rare equivalent alone keeps its gloss (ORUÇ: "sawm" is not a common English word); a common one does not', () => {
    const common = (w: string) => ['grape', 'small', 'round', 'ritual', 'practice', 'fasting'].includes(w.toLowerCase());
    const oruc = tr('sawm, the ritual practice of fasting and the third of the five pillars of Islam');
    expect(meaningHintFromEntry(oruc, 'ORUÇ', 'tr', 'en', common).hint?.text).toBe('sawm, the ritual practice of fasting and the third of the five pillars of Islam');
    expect(meaningHintFromEntry(tr('grape, a small, round'), 'ÜZÜM', 'tr', 'en', common).hint?.text).toBe('grape');
  });
  it('order of short equivalents is kept (the source lists the usual one first)', () => {
    const r = meaningHintFromEntry(tr('nun, nurse'), 'SÖR', 'tr', 'en');
    expect(r.hint?.text).toBe('nun, nurse');
  });
});
