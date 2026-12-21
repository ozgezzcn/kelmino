const core = require('./core');

/** A tiny WN-LMF lexicon in the real file's shape (entries first, then synsets). */
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<LexicalResource xmlns:dc="https://globalwordnet.github.io/schemas/dc/">
  <Lexicon id="oewn" version="2026">
    <LexicalEntry id="oewn-crane-n">
      <Lemma writtenForm="crane" partOfSpeech="n"><Pronunciation>kɹeɪn</Pronunciation></Lemma>
      <Sense id="oewn-crane__1.06.00.." synset="oewn-001-n"/>
      <Sense id="oewn-crane__1.05.00.." synset="oewn-002-n">
        <SenseRelation relType="derivation" target="oewn-crane__2.29.00.."/>
      </Sense>
    </LexicalEntry>
    <LexicalEntry id="oewn-crane-v">
      <Lemma writtenForm="crane" partOfSpeech="v"/>
      <Sense id="oewn-crane__2.29.00.." synset="oewn-003-v"/>
    </LexicalEntry>
    <LexicalEntry id="oewn-Crane-n">
      <Lemma writtenForm="Crane" partOfSpeech="n"/>
      <Sense id="oewn-Crane__1.18.00.." synset="oewn-004-n"/>
    </LexicalEntry>
    <LexicalEntry id="oewn-screw-n">
      <Lemma writtenForm="screw" partOfSpeech="n"/>
      <Sense id="oewn-screw__1" synset="oewn-010-n">
        <SenseRelation relType="exemplifies" target="oewn-slang-n"/>
      </Sense>
      <Sense id="oewn-screw__2" synset="oewn-011-n"/>
      <Sense id="oewn-screw__3" synset="oewn-012-n"/>
    </LexicalEntry>
    <LexicalEntry id="oewn-slang-n">
      <Lemma writtenForm="slang" partOfSpeech="n"/>
      <Sense id="oewn-slang__1" synset="oewn-slang-n"/>
    </LexicalEntry>
    <LexicalEntry id="oewn-obscenity-n">
      <Lemma writtenForm="obscenity" partOfSpeech="n"/>
      <Sense id="oewn-obscenity__1" synset="oewn-obsc-n"/>
    </LexicalEntry>
    <LexicalEntry id="oewn-bush-n">
      <Lemma writtenForm="bush" partOfSpeech="n"/>
      <Sense id="oewn-bush__1" synset="oewn-020-n"/>
      <Sense id="oewn-bush__2" synset="oewn-021-n"/>
      <Sense id="oewn-bush__3" synset="oewn-022-n"/>
    </LexicalEntry>
    <LexicalEntry id="oewn-sound-a">
      <Lemma writtenForm="sound" partOfSpeech="s"/>
      <Sense id="oewn-sound__a1" synset="oewn-030-a"/>
      <Sense id="oewn-sound__a2" synset="oewn-031-a"/>
      <Sense id="oewn-sound__a3" synset="oewn-032-a"/>
    </LexicalEntry>
    <LexicalEntry id="oewn-sound-n">
      <Lemma writtenForm="sound" partOfSpeech="n"/>
      <Sense id="oewn-sound__n1" synset="oewn-033-n"/>
      <Sense id="oewn-sound__n2" synset="oewn-034-n"/>
    </LexicalEntry>
    <Synset id="oewn-001-n" partOfSpeech="n" members="oewn-crane-n"><Definition>lifts and moves heavy objects</Definition></Synset>
    <Synset id="oewn-002-n" partOfSpeech="n" members="oewn-crane-n">
      <Definition>large long-necked wading bird</Definition>
      <Example>a heron is not a stork</Example>
    </Synset>
    <Synset id="oewn-003-v" partOfSpeech="v" members="oewn-crane-v">
      <Definition>stretch (the neck) so as to see better</Definition>
      <Example dc:source="A.Lincoln">&quot;he craned his neck, said the president&quot;</Example>
      <Example>&quot;The women craned their necks to see&quot;</Example>
    </Synset>
    <Synset id="oewn-004-n" partOfSpeech="n" members="oewn-Crane-n"><Definition>United States poet</Definition></Synset>
    <Synset id="oewn-010-n" partOfSpeech="n"><Definition>someone who guards prisoners</Definition></Synset>
    <Synset id="oewn-011-n" partOfSpeech="n"><Definition>a simple machine with a threaded rod</Definition><Example>turn the screw tightly</Example></Synset>
    <Synset id="oewn-012-n" partOfSpeech="n"><Definition>a simple machine with a threaded rod</Definition></Synset>
    <Synset id="oewn-slang-n" partOfSpeech="n"><Definition>informal language</Definition></Synset>
    <Synset id="oewn-obsc-n" partOfSpeech="n"><Definition>an obscene word</Definition></Synset>
    <Synset id="oewn-020-n" partOfSpeech="n"><Definition>a low woody plant</Definition><Example>a bush covered in badword berries</Example></Synset>
    <Synset id="oewn-021-n" partOfSpeech="n"><Definition>a word for something rude</Definition><SynsetRelation relType="exemplifies" target="oewn-obsc-n"/></Synset>
    <Synset id="oewn-022-n" partOfSpeech="n"><Definition>(offensive) a rude term</Definition></Synset>
    <Synset id="oewn-030-a" partOfSpeech="s"><Definition>financially secure</Definition></Synset>
    <Synset id="oewn-031-a" partOfSpeech="s"><Definition>in good condition</Definition></Synset>
    <Synset id="oewn-032-a" partOfSpeech="s"><Definition>deep and complete</Definition></Synset>
    <Synset id="oewn-033-n" partOfSpeech="n"><Definition>the particular auditory effect produced by a cause</Definition><Example>the sound of rain on the roof</Example></Synset>
    <Synset id="oewn-034-n" partOfSpeech="n"><Definition>a narrow channel of the sea</Definition></Synset>
  </Lexicon>
</LexicalResource>`;

const WORDS = new Set(['crane', 'screw', 'bush', 'sound', 'zebra']);
const parse = () => core.parseLmf(XML, WORDS, new Set([...core.BLOCKED_USAGE_LEMMAS, ...core.MARKED_USAGE_LEMMAS]));
const build = (deny = []) => core.buildLearning(WORDS, parse(), ['badword'], deny);

describe('learning data pipeline (Open English WordNet → learning.json)', () => {
  it('parses lower-case lemmas only: capitalised names never match a game word', () => {
    const { entries } = parse();
    expect(entries.get('crane').map((e) => e.pos)).toEqual(['n', 'v']);
    expect(entries.has('Crane')).toBe(false);
  });

  it('keeps WordNet sense order inside a part of speech; main sense first', () => {
    const data = build();
    expect(data.crane[0]).toEqual(['n', 'lifts and moves heavy objects', 0, '001-n']);
  });

  it('extra senses show another part of speech first, then the rest; max three', () => {
    expect(build().crane.map((s) => s[0])).toEqual(['n', 'v', 'n']);
    for (const senses of Object.values(build())) expect(senses.length).toBeLessThanOrEqual(core.MAX_SENSES);
  });

  it('examples belong to their own sense, must use the word, and literary quotes are skipped', () => {
    const data = build();
    // The bird synset's example does not contain "crane": no example rather than a borrowed one.
    expect(data.crane[2]).toEqual(['n', 'large long-necked wading bird', 0, '002-n']);
    // The attributed (dc:source) quote is skipped; the plain example with "craned" is used, quotes stripped.
    expect(data.crane[1][2]).toBe('The women craned their necks to see');
  });

  it('usage-labelled senses (slang) never lead; duplicates collapse', () => {
    const data = build();
    expect(data.screw[0][1]).toBe('a simple machine with a threaded rod');
    expect(data.screw.map((s) => s[1])).toEqual(['a simple machine with a threaded rod', 'someone who guards prisoners']);
  });

  it('obscene usage domains, offensive labels and bad words in examples are filtered', () => {
    const data = build();
    expect(data.bush).toEqual([['n', 'a low woody plant', 0, '020-n']]);
  });

  it('the main part of speech is weighted toward nouns (sound → noun) and satellites are adjectives', () => {
    const data = build();
    expect(data.sound[0]).toEqual(['n', 'the particular auditory effect produced by a cause', 'the sound of rain on the roof', '033-n']);
    expect(data.sound[1][0]).toBe('a');
  });

  it('reviewed deny list removes a sense; a word with nothing left has no entry', () => {
    expect(build(['010-n']).screw.map((s) => s[3])).toEqual(['011-n']);
    expect(build(['020-n']).bush).toBeUndefined();
  });

  it('a reviewed allow list lifts a usage block for one word and sense, never the text filters', () => {
    const allowed = core.buildLearning(WORDS, parse(), ['badword'], [], [{ word: 'bush', id: '021-n' }]);
    expect(allowed.bush.map((s) => s[3])).toEqual(['020-n', '021-n']);
    // Keyed by word + sense: the same sense reviewed for another word lifts nothing here.
    expect(core.buildLearning(WORDS, parse(), ['badword'], [], [{ word: 'crane', id: '021-n' }]).bush).toEqual(build().bush);
    // Allowing an unrelated id changes nothing; the default stays blocked.
    expect(core.buildLearning(WORDS, parse(), ['badword'], [], [{ word: 'bush', id: '999-n' }]).bush).toEqual(build().bush);
    expect(core.parseDenySenses('# note\n021-n  bush  a word\n\n')).toEqual(['021-n']);
    expect(core.parseWordSenses('# note\n10811668-n  insect  a person who…\n')).toEqual([{ id: '10811668-n', word: 'insect' }]);
    expect(() => core.parseWordSenses('021-n\n')).toThrow();
  });

  it('a reviewed preferred sense becomes the main sense; nothing else changes', () => {
    const plain = build().crane.map((s) => s[3]);
    const preferred = core.buildLearning(WORDS, parse(), ['badword'], [], [], { preferred: [{ word: 'crane', id: '002-n' }] }).crane.map((s) => s[3]);
    expect(plain[0]).toBe('001-n');
    expect(preferred[0]).toBe('002-n');
    expect([...preferred].sort()).toEqual([...plain].sort());
    // A preferred sense that is blocked or missing is never forced in.
    expect(core.buildLearning(WORDS, parse(), ['badword'], [], [], { preferred: [{ word: 'bush', id: '021-n' }] }).bush).toEqual(build().bush);
  });

  it('a word WordNet lists only as a form of a lemma uses that lemma’s reviewed senses, only when WordNet declares the form', () => {
    const xml = `<LexicalResource><Lexicon id="oewn" version="2026">
      <LexicalEntry id="oewn-medium-n"><Lemma writtenForm="medium" partOfSpeech="n"/><Form writtenForm="media"/>
        <Sense id="m1" synset="oewn-00000101-n"/><Sense id="m2" synset="oewn-00000102-n"/></LexicalEntry>
      <LexicalEntry id="oewn-stadium-n"><Lemma writtenForm="stadium" partOfSpeech="n"/><Sense id="s1" synset="oewn-00000103-n"/></LexicalEntry>
      <Synset id="oewn-00000101-n" partOfSpeech="n"><Definition>a middle position</Definition><Example>the medium was calm</Example></Synset>
      <Synset id="oewn-00000102-n" partOfSpeech="n"><Definition>(usually plural) transmissions disseminated widely</Definition><Example>the media reported it</Example></Synset>
      <Synset id="oewn-00000103-n" partOfSpeech="n"><Definition>a large structure for sports</Definition></Synset>
    </Lexicon></LexicalResource>`;
    const words = new Set(['media', 'stadia']);
    const forms = core.parseFormSenses('# x\nmedia  medium  00000102-n\nstadia  stadium  00000103-n\n');
    const parsed = core.parseLmf(xml, words, new Set(['medium', 'stadium']));
    const out = core.buildLearning(words, parsed, [], [], [], { forms });
    expect(out.media).toEqual([['n', '(usually plural) transmissions disseminated widely', 'the media reported it', '00000102-n']]);
    // "stadia" is not declared as a form of "stadium" in this lexicon: no definition is borrowed.
    expect(out.stadia).toBeUndefined();
    expect(() => core.parseFormSenses('media medium\n')).toThrow();
  });

  it('missing words get no entry (the app shows its fallback, never an invented definition)', () => {
    expect(build().zebra).toBeUndefined();
    expect(core.coverage(WORDS, build())).toEqual({
      words: 5,
      withDefinition: 4,
      withExample: 3,
      withMainExample: 2, // screw (machine) and sound (noun)
      withMultipleSenses: 3,
      withPronunciation: 0,
      missing: 1,
    });
  });

  it('pronunciations in the source are not read (provenance undocumented)', () => {
    expect(JSON.stringify(build())).not.toContain('kɹeɪn');
  });

  it('is deterministic: same input, same bytes, sorted keys', () => {
    const a = JSON.stringify(build());
    const b = JSON.stringify(core.buildLearning(new Set([...WORDS].reverse()), parse(), ['badword']));
    expect(a).toBe(b);
    expect(Object.keys(build())).toEqual(['bush', 'crane', 'screw', 'sound']);
  });

  it('word forms and matching', () => {
    expect(core.mentions('She craned her neck', 'crane')).toBe(true);
    expect(core.mentions('The stopped clock', 'stop')).toBe(true);
    expect(core.mentions('cities grow', 'city')).toBe(true);
    expect(core.mentions('a cranberry', 'crane')).toBe(false);
    expect(core.decodeXml('&quot;a&apos;b&quot; &amp; c')).toBe('"a\'b" & c');
    const bad = core.makeBadWordTest(['badword', 'two words']);
    expect(bad('a Badword here')).toBe(true);
    expect(bad('say two words')).toBe(true);
    expect(bad('badwords')).toBe(false);
    expect(core.parseDenySenses('# c\n123-n reason\n\n456-v')).toEqual(['123-n', '456-v']);
  });
});
