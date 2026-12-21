import { readRepoFile } from '@/data/testing/repoFiles';
import { DAILY_SCHEDULE } from '@/data/wordData';

import LEARNING from '../../data/generated/learning.json';
import MANIFEST from '../../data/generated/learning-manifest.json';
import WORDLISTS from '../../data/generated/wordlists.json';
import { createLearningLookup, displayDefinition, learning, normalizeLookup, type RawLearningData } from './learningData';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const pipeline = require('../../../scripts/learning/core') as { mentions(text: string, word: string): boolean; sha256(text: string): string };

const FIXTURE: RawLearningData = {
  version: 'test',
  source: 'fixture',
  words: {
    crane: [
      ['n', 'lifts and moves heavy objects', 0, '03131358-n'],
      ['v', 'stretch (the neck) so as to see better', 'The women craned their necks', '00028160-v'],
    ],
    broken: [['x', 'bad part of speech', 0, '1-n'], ['n', '', 0, '2-n']],
  },
};

describe('learning lookup', () => {
  const lookup = createLearningLookup(() => FIXTURE);

  it('normalizes without locale rules', () => {
    expect(normalizeLookup('CRANE')).toBe('crane');
    expect(normalizeLookup(' Crane ')).toBe('crane');
    expect(normalizeLookup('İNK')).toBeNull();
    expect(normalizeLookup('')).toBeNull();
  });

  it('valid definition, missing example, multiple senses', () => {
    expect(lookup.lookup('CRANE')).toEqual({
      word: 'crane',
      senses: [
        { partOfSpeech: 'noun', definition: 'lifts and moves heavy objects', example: null, reference: 'oewn-03131358-n' },
        { partOfSpeech: 'verb', definition: 'stretch (the neck) so as to see better', example: 'The women craned their necks', reference: 'oewn-00028160-v' },
      ],
    });
  });

  it('missing definition: the word comes back with no senses (no invented text); invalid entries are skipped', () => {
    expect(lookup.lookup('zebra')).toEqual({ word: 'zebra', senses: [] });
    expect(lookup.hasDefinition('zebra')).toBe(false);
    expect(lookup.lookup('broken')?.senses).toEqual([]);
    expect(lookup.lookup('can’t')).toBeNull();
  });

  it('loads lazily, once', () => {
    const load = jest.fn(() => FIXTURE);
    const lazy = createLearningLookup(load);
    expect(load).not.toHaveBeenCalled();
    lazy.lookup('crane');
    lazy.hasDefinition('crane');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('display only capitalises the first letter', () => {
    expect(displayDefinition('lifts and moves')).toBe('Lifts and moves');
    expect(displayDefinition('')).toBe('');
  });
});

describe('production learning data (Open English WordNet 2026)', () => {
  const words = LEARNING.words as unknown as Record<string, [string, string, string | 0, string][]>;
  const answers = new Set(
    Object.entries(WORDLISTS.answers).flatMap(([len, packed]) => (packed.match(new RegExp(`.{${len}}`, 'g')) ?? []).map((w) => w.toLowerCase())),
  );

  it('is the pinned build: version, source and checksum match the manifest', () => {
    expect(LEARNING.version).toBe(MANIFEST.learningVersion);
    expect(LEARNING.source).toBe('oewn-2026');
    expect(MANIFEST.source.sha256).toBe('4be64823834af267cb311995bcd46fca7a64f1c7d5b5f21c3fd747f78b861c5c');
    expect(pipeline.sha256(readRepoFile('src/data/generated/learning.json') + '\n')).toBe(MANIFEST.outputSha256);
    expect(learning.version()).toBe('learn-2');
  });

  it('covers only game answers (no dictionary dump, no test fixtures), with valid references', () => {
    for (const [word, senses] of Object.entries(words)) {
      expect(answers.has(word)).toBe(true);
      expect(senses.length).toBeGreaterThan(0);
      expect(senses.length).toBeLessThanOrEqual(3);
      for (const [pos, definition, example, ref] of senses) {
        expect(['n', 'v', 'a', 'r']).toContain(pos);
        expect(definition.trim().length).toBeGreaterThan(2);
        expect(ref).toMatch(/^\d{8}-[nvasr]$/);
        if (example !== 0) expect(pipeline.mentions(example, word)).toBe(true);
      }
    }
  });

  it('coverage matches the manifest; the daily schedule is at least 99% covered', () => {
    const all = [...answers];
    expect(all.filter((w) => words[w]).length).toBe(MANIFEST.coverage.allAnswers.withDefinition);
    const daily = DAILY_SCHEDULE.words.map((w) => w.toLowerCase());
    const covered = daily.filter((w) => words[w]).length;
    expect(covered).toBe(MANIFEST.coverage.daily.withDefinition);
    expect(covered / daily.length).toBeGreaterThanOrEqual(0.99);
    expect(MANIFEST.coverage.allAnswers.withPronunciation).toBe(0);
  });

  it('a word without a definition still works (fallback, no invented text)', () => {
    const missing = [...answers].find((w) => !words[w])!;
    expect(missing).toBeDefined();
    expect(learning.lookup(missing)).toEqual({ word: missing, senses: [] });
  });
});

describe('Turkish words have no English definitions', () => {
  it('a Turkish word spelled like an English one (CAN, SET) gets no English meaning', () => {
    expect(learning.lookup('can', 'en')?.senses.length).toBeGreaterThan(0);
    expect(learning.lookup('CAN', 'tr')).toEqual({ word: 'can', senses: [] });
    expect(learning.hasDefinition('set', 'en')).toBe(true);
    expect(learning.hasDefinition('set', 'tr')).toBe(false);
  });

  it('Turkish case rules for the shown word (IŞIK → ışık)', () => {
    expect(learning.lookup('IŞIK', 'tr')).toEqual({ word: 'ışık', senses: [] });
  });
});
