import { useSettings } from '@/store/settingsStore';

import { en } from './en';
import { formatNumber, formatPercent, NATIVE_LANGUAGE_NAME, plural, resolveAppLanguage, resolveSystemLanguage, upperCase } from './format';
import { messagesFor, t, useI18n } from './index';
import { tr } from './tr';

type Tree = Record<string, unknown>;

/** Every leaf, with functions called on sample arguments (0, 1, 2, 3, 21 and words). */
function leaves(tree: unknown, path = ''): { path: string; value: unknown }[] {
  if (typeof tree === 'function') {
    const out: { path: string; value: unknown }[] = [];
    for (const k of [0, 1, 2, 3, 21]) {
      const args = Array.from({ length: Math.max(tree.length, 1) }, (_, i) => (i % 3 === 2 ? 'ROGUE' : k));
      let value: unknown;
      try {
        value = tree(...args);
      } catch {
        // A text-only signature (e.g. a filter label): call it with words instead.
        value = tree(...args.map(() => 'Saved'));
      }
      out.push({ path: `${path}(${k})`, value });
    }
    return out;
  }
  if (Array.isArray(tree)) return tree.flatMap((v, i) => leaves(v, `${path}[${i}]`));
  if (tree && typeof tree === 'object') return Object.entries(tree as Tree).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k));
  return [{ path, value: tree }];
}

function shape(tree: unknown): unknown {
  if (typeof tree === 'function') return 'function';
  if (Array.isArray(tree)) return tree.map(shape);
  if (tree && typeof tree === 'object') return Object.fromEntries(Object.keys(tree).sort().map((k) => [k, shape((tree as Tree)[k])]));
  return typeof tree;
}

describe('catalogues', () => {
  it('Turkish and English have exactly the same keys and array sizes', () => {
    expect(shape(tr)).toEqual(shape(en));
  });

  it.each([['en', en], ['tr', tr]] as const)('%s: no empty text, raw key, undefined, NaN or old brand name', (_, catalog) => {
    for (const { path, value } of leaves(catalog)) {
      const texts = Array.isArray(value) ? value : [value];
      for (const text of texts) {
        expect([path, typeof text]).toEqual([path, 'string']);
        const s = text as string;
        expect([path, s.trim().length > 0]).toEqual([path, true]);
        expect([path, /undefined|NaN|null|\[object|\{\w+\}|Lexora|Lexi\b/.test(s)]).toEqual([path, false]);
      }
    }
  });

  it('Turkish never puts a plural suffix after a number ("1 tahminler", "2 kelimeler", "0 günler")', () => {
    for (const { path, value } of leaves(tr)) {
      for (const s of Array.isArray(value) ? value : [value]) {
        expect([path, /\d+\s+\p{L}+(ler|lar)\b/u.test(s as string)]).toEqual([path, false]);
      }
    }
  });

  it('English plurals follow the number', () => {
    expect(en.common.tries(1)).toBe('1 try');
    expect(en.common.tries(6)).toBe('6 tries');
    expect(en.common.letters(1)).toBe('1 letter');
    expect(en.game.mino.missing(1)).toBe('Add one more letter.');
    expect(en.game.mino.missing(2)).toBe('Add two more letters.');
    expect(en.game.mino.locked(2)).toBe('Two letters locked in!');
    expect(en.home.streak(0)).toBe('Daily streak: none yet');
    expect(en.home.streak(1)).toBe('Daily streak: 1 day');
    expect(en.wordDetail.reviewed(1)).toBe('reviewed 1 time');
  });

  it('Turkish reads naturally with numbers and ordinals', () => {
    expect(tr.common.tries(1)).toBe('1 tahmin');
    expect(tr.common.tries(6)).toBe('6 tahmin');
    expect(tr.result.solvedOnGuess(3)).toBe('Harika! 3. tahminde bildin.');
    expect(tr.game.mino.locked(2)).toBe('İki harfin yeri doğru!');
    expect(tr.game.mino.missing(1)).toBe('Bir harf daha ekle.');
    expect(tr.common.dailyNumber(350)).toBe('Günün Kelimesi #350');
    expect(`${tr.common.letters(5)} · ${tr.game.statusWon(3, 6)}`).toBe('5 harf · 3. tahminde bildin');
    expect(tr.home.streak(0)).toBe('Günlük seri: henüz yok');
    expect(tr.stats.lengthValue(12, 62.4)).toBe('12 oyun · %62');
  });

  it('practice share title: interface wording, game language code, brand Kelmino', () => {
    expect(en.share.practice('TR', 7, 'X/8')).toBe('Kelmino TR Practice · 7 letters — X/8');
    expect(tr.share.practice('EN', 7, 'X/8')).toBe('Kelmino EN Pratik · 7 harf — X/8');
  });
});

describe('formatting', () => {
  it('numbers and percentages use each language’s separators and sign position', () => {
    expect(formatNumber('en', 1234.5, 1)).toBe('1,234.5');
    expect(formatNumber('tr', 1234.5, 1)).toBe('1.234,5');
    expect(formatNumber('tr', 3.42, 1)).toBe('3,4');
    expect(formatNumber('en', Number.NaN)).toBe('0');
    expect(formatNumber('en', -0.01, 1)).toBe('0.0');
    expect(formatNumber('en', -12)).toBe('-12');
    expect(formatPercent('en', 62.4)).toBe('62%');
    expect(formatPercent('tr', 62.4)).toBe('%62');
    expect(formatPercent('tr', Number.POSITIVE_INFINITY)).toBe('%0');
  });

  it('upper case follows the language, never the device: DİL, KELİME ŞUYDU; English unchanged', () => {
    expect(upperCase('tr', 'Dil')).toBe('DİL');
    expect(upperCase('tr', tr.result.eyebrowLost)).toBe('KELİME ŞUYDU');
    expect(upperCase('tr', 'ışık')).toBe('IŞIK');
    expect(upperCase('en', 'Language')).toBe('LANGUAGE');
    expect(upperCase('en', 'idiom')).toBe('IDIOM');
    expect(NATIVE_LANGUAGE_NAME).toEqual({ en: 'English', tr: 'Türkçe' });
    expect(plural('tr', 5, 'gün', 'günler')).toBe('gün');
    expect(plural('en', 0, 'day', 'days')).toBe('days');
  });
});

describe('language resolution', () => {
  it('Turkish device → Turkish; any other or unknown locale → English', () => {
    expect(resolveSystemLanguage(['tr-TR'])).toBe('tr');
    expect(resolveSystemLanguage(['tr'])).toBe('tr');
    expect(resolveSystemLanguage(['TR_tr'])).toBe('tr');
    expect(resolveSystemLanguage(['en-GB', 'tr-TR'])).toBe('en');
    expect(resolveSystemLanguage(['de-DE'])).toBe('en');
    expect(resolveSystemLanguage(['trk'])).toBe('en');
    expect(resolveSystemLanguage([])).toBe('en');
    expect(resolveSystemLanguage([null, undefined, '', 'tr-CY'])).toBe('tr');
  });

  it('a manual choice overrides the system', () => {
    expect(resolveAppLanguage('system', 'tr')).toBe('tr');
    expect(resolveAppLanguage('en', 'tr')).toBe('en');
    expect(resolveAppLanguage('tr', 'en')).toBe('tr');
  });

  it('switching the setting changes the text immediately, without touching other settings', () => {
    useI18n.setState({ system: 'en' });
    useSettings.getState().setAppLanguage('system');
    useI18n.getState().apply('system');
    expect(t().tabs.words).toBe('Words');
    const before = useSettings.getState();
    useSettings.getState().setAppLanguage('tr');
    expect(useI18n.getState().language).toBe('tr');
    expect(t().tabs.words).toBe('Kelimelerim');
    expect(t()).toBe(messagesFor('tr'));
    const after = useSettings.getState();
    expect([after.gameLanguage, after.practiceLength, after.themePreference]).toEqual([before.gameLanguage, before.practiceLength, before.themePreference]);
    useSettings.getState().setAppLanguage('en');
    expect(t().tabs.stats).toBe('Stats');
    // Back to "system": follows the device again.
    useI18n.setState({ system: 'tr' });
    useSettings.getState().setAppLanguage('system');
    expect(t().tabs.stats).toBe('İstatistikler');
  });
});
