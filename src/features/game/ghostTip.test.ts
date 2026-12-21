import { en } from '@/i18n/en';
import { tr } from '@/i18n/tr';
import { parseSettings, serializeSettings, DEFAULT_SETTINGS } from '@/store/settingsStore';

import { showGhostTip } from './ghostTip';
import { helperMessage, type HelperInput } from './messages';

const base: HelperInput = { mode: 'practice', status: 'playing', guesses: [], maxAttempts: 6, wordLength: 5, error: undefined, missing: 0 };

describe('the faint-letter tip: once, when faint letters first appear', () => {
  const at = (o: Partial<Parameters<typeof showGhostTip>[0]>) =>
    showGhostTip({ ghosts: true, playing: true, seen: false, shownAt: null, rowKey: 's1:1', ...o });

  it('shows on the first row with a faint letter', () => expect(at({})).toBe(true));
  it('not for the first letter an Easy game starts with: Mino already says to type the whole word', () => {
    expect(at({ startLetterOnly: true })).toBe(false);
  });
  it('not without faint letters, nor after the game', () => {
    expect(at({ ghosts: false })).toBe(false);
    expect(at({ playing: false })).toBe(false);
  });
  it('stays for the row it was first shown on, though it is now marked seen', () => {
    expect(at({ seen: true, shownAt: 's1:1' })).toBe(true);
  });
  it('never again: not on the next guess, not in another game, not after a restart', () => {
    expect(at({ seen: true, shownAt: 's1:1', rowKey: 's1:2' })).toBe(false);
    expect(at({ seen: true, shownAt: 's1:1', rowKey: 's2:1' })).toBe(false);
    expect(at({ seen: true, shownAt: null })).toBe(false);
  });

  it('Mino says it in the interface language, fitting the bubble; errors and the result come first', () => {
    for (const m of [en, tr]) {
      const regular = helperMessage({ ...base, ghostTip: true }, 'regular', m);
      const compact = helperMessage({ ...base, ghostTip: true }, 'compact', m);
      expect(regular.text).toBe(m.game.mino.ghostTip[0]);
      expect(compact.text).toBe(m.game.mino.ghostTip[1]);
      expect(regular.text.length).toBeLessThanOrEqual(48);
      expect(compact.text.length).toBeLessThanOrEqual(24);
      expect(helperMessage({ ...base, ghostTip: true, error: 'WORD_NOT_FOUND' }, 'regular', m).text).toBe(m.game.mino.notFound[0]);
      expect(helperMessage({ ...base, ghostTip: true, status: 'won' }, 'regular', m).text).toBe(m.game.mino.won[0]);
    }
    expect(tr.game.mino.ghostTip[0]).toBe('Soluk harfler ipucun. Yazarken onları da ekle!');
  });

  it('"seen" is a plain setting (no migration): saved, restored, and off by default', () => {
    expect(DEFAULT_SETTINGS.ghostTipSeen).toBe(false);
    expect(serializeSettings({ ...DEFAULT_SETTINGS, ghostTipSeen: true }).ghost_tip).toBe('1');
    expect(parseSettings({ ghost_tip: '1' }).values.ghostTipSeen).toBe(true);
    expect(parseSettings({}).values.ghostTipSeen).toBe(false);
  });
});
