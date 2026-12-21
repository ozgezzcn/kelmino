/**
 * The committed bilingual data (scripts/bilingual/build.js): shape, hygiene, sources and
 * scope. Spot checks are facts a reader can verify in the sources (gül is "rose", kitap is
 * "book"), not values copied from the build output.
 */
import { TURKISH } from '@/game/language';

import enData from './generated/bilingual-en.json';
import manifest from './generated/bilingual-manifest.json';
import trData from './generated/bilingual-tr.json';
import enLists from './generated/wordlists.json';
import trLists from './generated/wordlists-tr.json';

type Equivalent = readonly [string, string, string | 0, string | 0, string, number];
const tr = trData.words as unknown as Record<string, { d?: readonly (readonly [string, string, string | 0])[]; e?: readonly Equivalent[] }>;
const en = enData.words as unknown as Record<string, { t?: readonly Equivalent[] }>;

const unpack = (groups: Record<string, string>) => Object.entries(groups).flatMap(([n, p]) => Array.from({ length: p.length / Number(n) }, (_, i) => p.slice(i * Number(n), i * Number(n) + Number(n))));
const enAnswers = new Set(unpack(enLists.answers).map((w) => w.toLowerCase()));
const trAnswers = new Set(unpack(trLists.answers).map((w) => TURKISH.toLower(w)));
const POS = new Set(['noun', 'verb', 'adjective', 'adverb', 'numeral', 'pronoun', 'postposition', 'preposition', 'conjunction', 'interjection']);
const MARKUP = /\[\[|\]\]|\{\{|\}\}|<\/?[a-z][^>]*>|''|https?:\/\/|\|/i;
const BROKEN = /�|[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;
const strings = (v: unknown): string[] => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : []);

describe('bilingual data: scope and shape', () => {
  it('only answer words, each under its own language (no raw dictionary in the app)', () => {
    expect(Object.keys(tr).filter((w) => !trAnswers.has(w))).toEqual([]);
    expect(Object.keys(en).filter((w) => !enAnswers.has(w))).toEqual([]);
    expect(Object.keys(tr).length).toBeLessThanOrEqual(trAnswers.size);
    expect(Object.keys(en).length).toBeLessThanOrEqual(enAnswers.size);
  });

  it('every record has a known part of speech, non-empty text, and at most one aligned equivalent (the first)', () => {
    for (const rec of Object.values(tr)) {
      for (const [pos, text] of rec.d ?? []) expect([POS.has(pos), text.trim().length > 1]).toEqual([true, true]);
      const e = rec.e ?? [];
      expect(e.slice(1).some((x) => x[5] === 1)).toBe(false);
      for (const [pos, text, , , source] of e) expect([POS.has(pos), text.trim().length > 0, ['ew', 'tw'].includes(source)]).toEqual([true, true, true]);
    }
    for (const rec of Object.values(en)) {
      const t = rec.t ?? [];
      expect(t.length).toBeGreaterThan(0);
      expect(t.slice(1).some((x) => x[5] === 1)).toBe(false);
      for (const [pos, text, , , source] of t) expect([POS.has(pos), text.trim().length > 0, ['ew', 'tw'].includes(source)]).toEqual([true, true, true]);
    }
  });

  it('no markup, templates, links, broken Unicode or non-NFC text anywhere', () => {
    const all = [...strings(Object.values(tr).map((r) => [r.d, r.e])), ...strings(Object.values(en).map((r) => r.t))];
    expect(all.length).toBeGreaterThan(10000);
    expect(all.filter((s) => MARKUP.test(s) || BROKEN.test(s) || s !== s.normalize('NFC') || s !== s.trim())).toEqual([]);
  });

  it('an example translation never appears without its sentence', () => {
    for (const rec of [...Object.values(tr).map((r) => r.e ?? []), ...Object.values(en).map((r) => r.t ?? [])])
      for (const [, , example, translation] of rec) if (translation) expect(typeof example === 'string' && example.length > 0).toBe(true);
  });

  it('Turkish equivalents of English words use Turkish letters only (no English text in the Turkish field)', () => {
    // Turkish letters, spaces and ordinary punctuation ("yeter!", "dağılan/dağılmış").
    const turkish = /^[a-zçğıöşüâîû ,’'!?;/-]+$/;
    const bad = Object.entries(en).flatMap(([w, r]) => (r.t ?? []).filter((x) => x[4] === 'ew' && !turkish.test(x[1])).map((x) => `${w}: ${x[1]}`));
    expect(bad).toEqual([]);
  });

  it('names each source with licence, URL and pinned SHA-256', () => {
    expect(manifest.sources.map((s) => s.id).sort()).toEqual(['wiktionary-en', 'wiktionary-en-tr', 'wiktionary-tr']);
    for (const s of manifest.sources) {
      expect(s.license).toMatch(/CC BY-SA 4\.0/);
      expect(s.url).toMatch(/^https:\/\/kaikki\.org\//);
      expect(s.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });
});

describe('bilingual data: coverage targets (§9)', () => {
  const pct = (c: { total: number; translated: number }) => c.translated / c.total;
  it('daily words: ≥ 90% translated in each direction, ≥ 90% Turkish definitions', () => {
    expect(pct(manifest.coverage.enDailyToTr)).toBeGreaterThanOrEqual(0.9);
    expect(pct(manifest.coverage.trDailyToEn)).toBeGreaterThanOrEqual(0.9);
    expect(manifest.coverage.trDailyToEn.turkishDefinition / manifest.coverage.trDailyToEn.total).toBeGreaterThanOrEqual(0.9);
  });

  it('all answers: ≥ 80% translated overall, ≥ 80% Turkish definitions', () => {
    const c = manifest.coverage;
    expect((c.enAnswersToTr.translated + c.trAnswersToEn.translated) / (c.enAnswersToTr.total + c.trAnswersToEn.total)).toBeGreaterThanOrEqual(0.8);
    expect(c.trAnswersToEn.turkishDefinition / c.trAnswersToEn.total).toBeGreaterThanOrEqual(0.8);
  });
});

describe('bilingual data: spot checks from the sources', () => {
  const firstEq = (w: string) => tr[w]?.e?.[0];
  it('GÜL is "rose", aligned with the flower sense, with its example pair', () => {
    expect(firstEq('gül')?.[1]).toBe('rose');
    expect(firstEq('gül')?.[5]).toBe(1);
    expect(firstEq('gül')?.[2]).toBe('bir demet gül');
    expect(firstEq('gül')?.[3]).toBe('a bundle of roses');
  });

  it('YÜZ (hundred / face) and KIR (grey / countryside) keep both readings', () => {
    const yuz = (tr['yüz']?.e ?? []).map((x) => x[1]);
    expect(yuz).toEqual(expect.arrayContaining(['hundred', 'face']));
    const kir = (tr['kır']?.e ?? []).map((x) => x[1]).join(' | ');
    expect(kir).toMatch(/grey|gray/);
    expect(kir).toMatch(/countryside/);
  });

  it('Turkish definitions are Turkish: çiçek is explained in Turkish, never as "flower"', () => {
    const def = tr['çiçek']?.d?.[0]?.[1] ?? '';
    expect(def).toMatch(/bitki/i);
    expect(def).not.toMatch(/flower/i);
  });

  it('BANK: the money word is not claimed for the river-bank definition', () => {
    const bank = en.bank?.t ?? [];
    const banka = bank.find((x) => x[1].split(', ').includes('banka'));
    expect(banka).toBeDefined();
    expect(banka?.[5]).toBe(0);
  });

  it('LIGHT (not heavy) gets "hafif"; RIGHT has "sağ" and "doğru" among its equivalents', () => {
    expect(en.light?.t?.[0]?.[1]).toMatch(/hafif/);
    const right = (en.right?.t ?? []).map((x) => x[1]).join(', ');
    expect(right).toMatch(/sağ/);
    expect(right).toMatch(/doğru/);
  });

  it('same spelling, two languages, two entries: CAN, SON, TEN', () => {
    expect(tr.can?.d?.[0]?.[1]).toMatch(/ruh|varlık/); // Turkish "can" = soul
    expect(en.can?.t?.map((x) => x[1]).join(' ')).toMatch(/kutu/); // English "can" = tin
    expect(tr.son?.d?.[0]?.[0]).toBe('adjective'); // Turkish "son" = last
    expect(en.son?.t?.[0]?.[1]).toMatch(/oğul/); // English "son" = oğul
    expect(tr.ten?.d?.[0]?.[1]).toMatch(/cilt|vücut/); // Turkish "ten" = skin
    expect(en.ten?.t?.[0]?.[1]).toBe('on'); // English "ten" = on
  });

  it('reviewed main senses: the common meaning leads, not a rare, archaic or sexist one', () => {
    // Expectations written from the dictionary meaning of each word, not from the build.
    expect(tr.yedek?.d?.[0]?.[0]).toBe('adjective'); // spare, not "a led riding horse"
    expect(tr.acemi?.d?.[0]?.[1]).not.toMatch(/cariye/); // inexperienced, not "harem concubine"
    expect(tr.güzel?.d?.[0]?.[1]).not.toMatch(/kadın|kız/); // beautiful, not "a pleasing woman or girl"
    expect(tr.sakar?.d?.[0]?.[1]).toMatch(/kaza/); // clumsy, not "a horse's blaze"
    expect(tr.düşük?.d?.[0]?.[1]).not.toMatch(/dölüt/);
    expect(tr.nefis?.d?.[0]?.[0]).toBe('adjective'); // delicious
    expect(tr.gözde?.d?.[0]?.[1]).not.toMatch(/kadın/); // favourite, not "the woman an important person favours"
  });

  // Reviewed words. Each expectation is the dictionary meaning of the word, checked against the
  // source labels (English Wiktionary / Vikisözlük), not copied from the build output.
  const aligned = (r?: readonly Equivalent[]) => r?.find((x) => x[5] === 1)?.[1] ?? null;
  it('STAFF is "personel" (employees), not "baston" (a stick)', () => {
    expect(aligned(en.staff?.t)).toBe('personel');
    expect(en.staff?.t?.[0]?.[1]).toBe('personel');
  });

  it('GUILD has no aligned equivalent: "esnaf" (tradespeople) is not a formal association of any kind', () => {
    expect(aligned(en.guild?.t)).toBeNull();
    expect(en.guild?.t?.map((x) => x[1])).toContain('esnaf');
  });

  it('TREE (noun) is "ağaç"; the verb "to chase up a tree" never borrows the noun', () => {
    expect(aligned(en.tree?.t)).toBe('ağaç');
    expect((en.tree?.t ?? []).filter((x) => x[0] === 'verb' && x[1] === 'ağaç')).toEqual([]);
  });

  it('MATCH is "kibrit" (the main OEWN sense is the matchstick); AISLE is not aligned to "reyon"', () => {
    expect(aligned(en.match?.t)).toMatch(/kibrit/);
    expect(aligned(en.aisle?.t)).not.toBe('reyon');
  });

  it('KÖMÜR leads with the fuel (noun) and is "coal"; the colour is not its main meaning', () => {
    expect(tr['kömür']?.d?.[0]?.[0]).toBe('noun');
    expect(tr['kömür']?.d?.[0]?.[1]).toMatch(/yakıt/);
    expect(aligned(tr['kömür']?.e)).toBe('coal');
  });

  it('NAMLU (gun barrel first in Vikisözlük) is "barrel" before "blade"', () => {
    expect(tr.namlu?.d?.[0]?.[1]).toMatch(/ateşli/);
    expect(tr.namlu?.e?.[0]?.[1]).toMatch(/^barrel/);
  });

  it('KİLİSE is "church", GÖZLÜK is "spectacles"; HESAP (arithmetic) is not aligned to "bill"', () => {
    expect(aligned(tr.kilise?.e)).toBe('church');
    expect(aligned(tr['gözlük']?.e)).toMatch(/spectacles/);
    expect(aligned(tr.hesap?.e)).not.toBe('bill');
  });

  it('DELİ leads with "mad" (akli dengesi bozulmuş), not a plant seed', () => {
    expect(tr.deli?.d?.[0]?.[1]).toMatch(/akli dengesi/);
  });

  it('daily-conflict words: KIYAK leads with "excellent" (not the dated "cruel"), GOTİK with "of the Goths", HAÇLI never "cruciferous" (botany)', () => {
    expect(tr['kıyak']?.d?.[0]?.[1]).not.toMatch(/zalim/);
    expect(tr.gotik?.d?.[0]?.[1]).not.toMatch(/Barbarca/);
    expect((tr['haçlı']?.e ?? []).map((x) => x[1]).join(' ')).not.toMatch(/cruciferous/);
  });

  it('LAMA (the blade first) is not aligned to "llama"; İLİM (science) never "laic"', () => {
    expect(tr.lama?.d?.[0]?.[1]).toMatch(/kesmek/);
    expect(aligned(tr.lama?.e)).toBeNull();
    expect((tr.ilim?.e ?? []).map((x) => x[1]).join(' ')).not.toMatch(/laic/);
  });

  it('no definition ends in a dangling colon or comma; no example is only an author name', () => {
    const defs = Object.entries(tr).flatMap(([w, r]) => (r.d ?? []).map((d) => [w, d] as const));
    expect(defs.filter(([, d]) => /[:;,]$/.test(d[1])).map(([w]) => w)).toEqual([]);
    expect(defs.filter(([, d]) => typeof d[2] === 'string' && /^[-–—]\s/.test(d[2])).map(([w]) => w)).toEqual([]);
  });
});
