/**
 * One entry point for everything the app shows about a word's meaning, in every combination
 * of game language (the word's language) and interface language:
 *
 *   EN word, EN UI  English definition + example (Open English WordNet)
 *   EN word, TR UI  Turkish equivalent first, English definition, example, verified Turkish
 *                   translation of an example when a source gives one
 *   TR word, TR UI  Turkish definition + example (Vikisözlük)
 *   TR word, EN UI  English equivalent first, Turkish definition, example, verified English
 *                   translation of the example when a source gives one
 *
 * Lookup key is language + normalised word: Turkish "can" (soul) and English "can" never share
 * an entry, a cache slot or a meaning. Data is loaded per language on first use. Nothing is
 * invented: missing material stays missing and `availability` says what there is.
 */

import { languageProfile, type GameLanguage } from '@/game/language';

import { learning, normalizeLookup, type PartOfSpeech } from './learningData';

export type { PartOfSpeech };
export type SourceId = 'oewn' | 'tw' | 'ew';

export interface SourceReference {
  readonly id: SourceId;
  /** Page of the headword in the source (offline: shown as text, opened only on request). */
  readonly url: string;
}

export interface Equivalent {
  readonly partOfSpeech: PartOfSpeech;
  /** One or more equivalents, as the source lists them ("yüz, sima"). */
  readonly text: string;
  /** Belongs to the main definition's sense; otherwise a word-level equivalent. */
  readonly aligned: boolean;
  readonly source: SourceId;
}

export interface ExampleSentence {
  readonly text: string;
  readonly language: GameLanguage;
  /** Its translation into the interface language, only when a source gives the pair. */
  readonly translation: string | null;
  readonly source: SourceId;
}

export interface Meaning {
  readonly partOfSpeech: PartOfSpeech;
  /** In the word's own language. */
  readonly definition: string;
  readonly example: string | null;
  readonly source: SourceId;
}

/**
 * aligned: definition + an equivalent of that very sense; definition+equivalents: definition
 * and word-level equivalents; translation: equivalents only; definition: definition only (also
 * every same-language card that has one); none: nothing in the offline data.
 */
export type Availability = 'aligned' | 'definition+equivalents' | 'translation' | 'definition' | 'none';

export interface LearningEntry {
  readonly word: string;
  readonly wordLanguage: GameLanguage;
  readonly interfaceLanguage: GameLanguage;
  readonly partOfSpeech: PartOfSpeech | null;
  readonly primaryDefinition: Meaning | null;
  /** Equivalents in the interface language; always empty when it is the word's language. */
  readonly translations: readonly Equivalent[];
  /** At most one: the card's example, with its verified translation if there is one. */
  readonly examples: readonly ExampleSentence[];
  readonly translatedExamples: readonly ExampleSentence[];
  readonly extraSenses: readonly Meaning[];
  readonly sourceReferences: readonly SourceReference[];
  readonly availability: Availability;
}

/** [pos, text, example|0, exampleTranslation|0, source, aligned 1|0] */
export type RawEquivalent = readonly [string, string, string | 0, string | 0, string, number];
/** [pos, definition, example|0] */
export type RawDefinition = readonly [string, string, string | 0];
export interface RawBilingualTr {
  readonly version: string;
  readonly words: Readonly<Record<string, { readonly d?: readonly RawDefinition[]; readonly e?: readonly RawEquivalent[] }>>;
}
export interface RawBilingualEn {
  readonly version: string;
  readonly words: Readonly<Record<string, { readonly t?: readonly RawEquivalent[] }>>;
}

const KNOWN_POS = new Set<string>(['noun', 'verb', 'adjective', 'adverb', 'numeral', 'pronoun', 'postposition', 'preposition', 'conjunction', 'interjection']);
const asPos = (p: string): PartOfSpeech | null => (KNOWN_POS.has(p) ? (p as PartOfSpeech) : null);
const asSource = (s: string): SourceId => (s === 'tw' || s === 'ew' ? s : 'oewn');
const str = (v: string | 0 | undefined): string | null => (typeof v === 'string' && v ? v : null);

/** Normalised lookup key of a word in its own language, or null when it is not a word of it. */
export function learningKey(word: string, language: GameLanguage): string | null {
  if (language === 'en') return normalizeLookup(word);
  const profile = languageProfile(language);
  const r = profile.normalizeWord(word);
  return r.ok && r.value ? profile.toLower(r.value) : null;
}

const pageUrl = (source: SourceId, word: string, wordLanguage: GameLanguage) =>
  source === 'tw'
    ? `https://tr.wiktionary.org/wiki/${encodeURIComponent(word)}`
    : source === 'ew'
      ? `https://en.wiktionary.org/wiki/${encodeURIComponent(word)}#${wordLanguage === 'tr' ? 'Turkish' : 'English'}`
      : `https://en-word.net/lemma/${encodeURIComponent(word)}`;

function equivalents(raw: readonly RawEquivalent[] | undefined): Equivalent[] {
  const out: Equivalent[] = [];
  for (const [p, text, , , source, aligned] of raw ?? []) {
    const partOfSpeech = asPos(p);
    if (partOfSpeech && text) out.push({ partOfSpeech, text, aligned: aligned === 1, source: asSource(source) });
  }
  return out;
}

function availabilityOf(definition: boolean, translations: readonly Equivalent[], sameLanguage: boolean): Availability {
  if (sameLanguage) return definition ? 'definition' : 'none';
  if (definition && translations[0]?.aligned) return 'aligned';
  if (definition && translations.length) return 'definition+equivalents';
  if (translations.length) return 'translation';
  return definition ? 'definition' : 'none';
}

export interface ResolverSources {
  readonly tr: () => RawBilingualTr;
  readonly en: () => RawBilingualEn;
  readonly english: typeof learning;
}

export function createResolver(sources: ResolverSources) {
  let tr: RawBilingualTr | null = null;
  let en: RawBilingualEn | null = null;
  const trData = () => (tr ??= sources.tr());
  const enData = () => (en ??= sources.en());
  /** Results by wordLanguage:interfaceLanguage:key: entries never cross languages. */
  const cache = new Map<string, LearningEntry | null>();

  function build(word: string, wordLanguage: GameLanguage, interfaceLanguage: GameLanguage): LearningEntry | null {
    const key = learningKey(word, wordLanguage);
    if (!key) return null;
    const same = wordLanguage === interfaceLanguage;
    if (wordLanguage === 'en') {
      const senses = sources.english.lookup(key, 'en')?.senses ?? [];
      const [main, ...rest] = senses;
      const raw = same ? undefined : enData().words[key]?.t;
      const translations = same ? [] : equivalents(raw);
      const pair = raw?.[0]?.[5] === 1 && str(raw[0][2]) && str(raw[0][3]) ? { text: str(raw[0][2])!, translation: str(raw[0][3])! } : null;
      const examples: ExampleSentence[] = pair
        ? [{ text: pair.text, language: 'en', translation: pair.translation, source: 'tw' }]
        : main?.example
          ? [{ text: main.example, language: 'en', translation: null, source: 'oewn' }]
          : [];
      const refs: SourceReference[] = [];
      if (main) refs.push({ id: 'oewn', url: pageUrl('oewn', key, 'en') });
      for (const s of new Set(translations.map((t) => t.source).concat(pair ? ['tw'] : []))) refs.push({ id: s, url: pageUrl(s, key, 'en') });
      return {
        word: key,
        wordLanguage,
        interfaceLanguage,
        partOfSpeech: main?.partOfSpeech ?? translations[0]?.partOfSpeech ?? null,
        primaryDefinition: main ? { partOfSpeech: main.partOfSpeech, definition: main.definition, example: main.example, source: 'oewn' } : null,
        translations,
        examples,
        translatedExamples: examples.filter((x) => x.translation),
        extraSenses: rest.map((s) => ({ partOfSpeech: s.partOfSpeech, definition: s.definition, example: s.example, source: 'oewn' as const })),
        sourceReferences: refs,
        availability: availabilityOf(!!main, translations, same),
      };
    }
    // Turkish word.
    const rec = trData().words[key];
    const defs: Meaning[] = [];
    for (const [p, definition, example] of rec?.d ?? []) {
      const partOfSpeech = asPos(p);
      if (partOfSpeech && definition) defs.push({ partOfSpeech, definition, example: str(example), source: 'tw' });
    }
    const [main, ...rest] = defs;
    const raw = same ? undefined : rec?.e;
    const translations = same ? [] : equivalents(raw);
    const first = raw?.[0];
    const pair = first && first[5] === 1 && str(first[2]) && str(first[3]) ? { text: str(first[2])!, translation: str(first[3])!, source: asSource(first[4]) } : null;
    const examples: ExampleSentence[] = pair
      ? [{ text: pair.text, language: 'tr', translation: pair.translation, source: pair.source }]
      : main?.example
        ? [{ text: main.example, language: 'tr', translation: null, source: 'tw' }]
        : [];
    const refs: SourceReference[] = [];
    if (main) refs.push({ id: 'tw', url: pageUrl('tw', key, 'tr') });
    for (const s of new Set(translations.map((t) => t.source).concat(pair ? [pair.source] : []))) if (!refs.some((r) => r.id === s)) refs.push({ id: s, url: pageUrl(s, key, 'tr') });
    return {
      word: key,
      wordLanguage,
      interfaceLanguage,
      partOfSpeech: main?.partOfSpeech ?? translations[0]?.partOfSpeech ?? null,
      primaryDefinition: main ?? null,
      translations,
      examples,
      translatedExamples: examples.filter((x) => x.translation),
      extraSenses: rest,
      sourceReferences: refs,
      availability: availabilityOf(!!main, translations, same),
    };
  }

  return {
    /** The learning entry, or null when `word` is not a word of `wordLanguage` at all. */
    resolve(word: string, wordLanguage: GameLanguage, interfaceLanguage: GameLanguage): LearningEntry | null {
      const key = learningKey(word, wordLanguage);
      if (!key) return null;
      const id = `${wordLanguage}:${interfaceLanguage}:${key}`;
      if (!cache.has(id)) cache.set(id, build(key, wordLanguage, interfaceLanguage));
      return cache.get(id) ?? null;
    },
    /** Something to learn from (flashcards need it): a definition or an equivalent. */
    hasContent(word: string, wordLanguage: GameLanguage, interfaceLanguage: GameLanguage): boolean {
      const e = this.resolve(word, wordLanguage, interfaceLanguage);
      return !!e && e.availability !== 'none';
    },
    /** Plain text of the equivalents (for search in My words); empty for same-language. */
    translationText(word: string, wordLanguage: GameLanguage, interfaceLanguage: GameLanguage): string {
      return (this.resolve(word, wordLanguage, interfaceLanguage)?.translations ?? []).map((t) => t.text).join(', ');
    },
    /**
     * Edition of the data a meaning comes from: definitions of English words are Open English
     * WordNet (learning data), everything else is the bilingual data. Loads that data if needed.
     */
    dataVersion(wordLanguage: GameLanguage, kind: 'translation' | 'definition'): string {
      if (wordLanguage === 'en') return kind === 'definition' ? sources.english.version() : enData().version;
      return trData().version;
    },
    /** For tests and the bundle check: which language data has been loaded so far. */
    loaded: () => ({ tr: tr !== null, en: en !== null }),
  };
}

export type LearningResolver = ReturnType<typeof createResolver>;

/** The app's resolver: each language's data is required (parsed) on first use only. */
export const resolver = createResolver({
  tr: () => require('@/data/generated/bilingual-tr.json') as RawBilingualTr,
  en: () => require('@/data/generated/bilingual-en.json') as RawBilingualEn,
  english: learning,
});
