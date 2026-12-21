/**
 * Content audit of the meaning hint: every answer of both languages (EN 10,143 and TR
 * 8,200, all lengths; daily words are a subset) in both interface languages = 36,686 word/language
 * combinations. A second, independent leak check (not the one the hint uses) must find nothing.
 * With KELMINO_AUDIT_OUT set, the counts and 100 samples are written there (review package only).
 */
import { wordDataFor } from '@/data/wordData';
import { SUPPORTED_WORD_LENGTHS } from '@/game/rules';

import { meaningHintFromEntry, type MeaningResult } from './meaningHint';
import { resolver } from './resolver';

/** Independent leak check: plain case folding both ways (with and without Turkish rules), NFC and NFD. */
function independentLeak(text: string, answer: string): boolean {
  const forms = (s: string) => {
    const out = new Set<string>();
    for (const n of [s.normalize('NFC'), s.normalize('NFD')]) {
      out.add(n.toLowerCase());
      out.add(n.toLocaleLowerCase('tr'));
      out.add(n.replace(/I/g, 'ı').replace(/İ/g, 'i').toLocaleLowerCase('tr'));
    }
    return [...out].map((x) => x.normalize('NFD').replace(/\p{M}+/gu, '').replace(/ı/g, 'i'));
  };
  const answers = forms(answer);
  for (const t of forms(text)) {
    const tokens = t.match(/\p{L}+/gu) ?? [];
    for (const a of answers) if (tokens.some((w) => w === a || (a.length >= 3 && w.startsWith(a)) || (a.length >= 4 && w.includes(a)))) return true;
  }
  return false;
}

interface Counts {
  words: number;
  translation: number;
  definition: number;
  maskedDefinition: number;
  none: number;
  leaks: number;
  suspicious: number;
  rejected: Record<string, number>;
}

it('every answer × both interface languages: no leak, counts reported', () => {
  const report: Record<string, Counts> = {};
  const samples: { combo: string; word: string; kind: string; language: string; text: string; masked: number }[] = [];
  const leaks: string[] = [];
  let total = 0;
  for (const lang of ['en', 'tr'] as const) {
    const dict = wordDataFor(lang).dictionary;
    for (const ui of ['en', 'tr'] as const) {
      const c: Counts = { words: 0, translation: 0, definition: 0, maskedDefinition: 0, none: 0, leaks: 0, suspicious: 0, rejected: {} };
      const shown: { word: string; kind: string; language: string; text: string; masked: number }[] = [];
      for (const n of SUPPORTED_WORD_LENGTHS) {
        for (const word of dict.answersOfLength(n)) {
          const r: MeaningResult = meaningHintFromEntry(resolver.resolve(word, lang, ui), word, lang, ui);
          c.words++;
          total++;
          for (const x of r.rejected) {
            c.rejected[`${x.kind}:${x.reason}`] = (c.rejected[`${x.kind}:${x.reason}`] ?? 0) + 1;
            if (x.reason === 'similar' || x.reason === 'leak' || x.reason === 'unsafe') c.suspicious++;
          }
          if (!r.hint) {
            c.none++;
            continue;
          }
          if (r.hint.kind === 'translation') c.translation++;
          else if (r.hint.masked > 0) c.maskedDefinition++;
          else c.definition++;
          if (independentLeak(r.hint.text, word)) {
            c.leaks++;
            if (leaks.length < 20) leaks.push(`${lang}>${ui} ${word}: ${r.hint.text}`);
          }
          shown.push({ word, kind: r.hint.kind, language: r.hint.language, text: r.hint.text, masked: r.hint.masked });
        }
      }
      // 25 samples per combination, evenly spread over the list (every word length).
      for (let k = 0; k < 25; k++) samples.push({ combo: `${lang}>${ui}`, ...shown[Math.floor((k * shown.length) / 25)]! });
      report[`${lang.toUpperCase()} game · ${ui.toUpperCase()} UI`] = c;
    }
  }
  expect(total).toBe(36686);
  expect(leaks).toEqual([]);
  expect(samples.length).toBe(100);
  for (const c of Object.values(report)) expect(c.none / c.words).toBeLessThan(0.15);
  const out = process.env.KELMINO_AUDIT_OUT;
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Node only, review package
  if (out) (require('fs') as { writeFileSync(path: string, text: string): void }).writeFileSync(out, JSON.stringify({ total, report, samples }, null, 1));
}, 300000);
