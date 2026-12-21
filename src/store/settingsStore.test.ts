import { DEFAULT_SETTINGS, difficultyFor, parseSettings, playableGameLanguage, serializeSettings, useSettings } from './settingsStore';

describe('settings store', () => {
  beforeEach(() => useSettings.setState(DEFAULT_SETTINGS));

  it('starts with system theme, normal colours, haptics on and motion following the system', () => {
    const s = useSettings.getState();
    expect([s.themePreference, s.accessibleColors, s.hapticsEnabled, s.reduceMotion]).toEqual(['system', false, true, false]);
  });

  it('updates each setting independently', () => {
    const s = useSettings.getState();
    s.setThemePreference('dark');
    s.setAccessibleColors(true);
    s.setHapticsEnabled(false);
    s.setReduceMotion(true);
    const next = useSettings.getState();
    expect([next.themePreference, next.accessibleColors, next.hapticsEnabled, next.reduceMotion]).toEqual(['dark', true, false, true]);
    next.setThemePreference('light');
    expect(useSettings.getState().accessibleColors).toBe(true);
  });
});

describe('settings persistence format', () => {
  it('round-trips every setting', () => {
    const values = { themePreference: 'dark', accessibleColors: true, hapticsEnabled: false, reduceMotion: true, practiceLength: 9, onboardingDone: true, ghostTipSeen: true, appLanguage: 'tr', gameLanguage: 'tr', difficultyEn: 'hard', difficultyTr: 'normal' } as const;
    expect(parseSettings(serializeSettings(values))).toEqual({ values, invalid: [] });
  });
  it('a fresh install gets the defaults', () => {
    expect(parseSettings({})).toEqual({ values: DEFAULT_SETTINGS, invalid: [] });
  });
  it('an invalid stored value falls back for that key only', () => {
    const { values, invalid } = parseSettings({ theme: 'purple', haptics: '0', colour_blind: 'yes', reduce_motion: '1', extra: 'x' });
    expect(values).toEqual({ themePreference: 'system', accessibleColors: false, hapticsEnabled: false, reduceMotion: true, practiceLength: 5, onboardingDone: false, ghostTipSeen: false, appLanguage: 'system', gameLanguage: 'en', difficultyEn: 'easy', difficultyTr: 'easy' });
    expect(invalid).toEqual(['theme', 'colour_blind']);
  });
  it('last practice length: default 5, only supported lengths are kept', () => {
    expect(DEFAULT_SETTINGS.practiceLength).toBe(5);
    for (const bad of ['2', '11', '5.5', 'seven', '']) {
      const { values, invalid } = parseSettings({ practice_length: bad });
      expect(values.practiceLength).toBe(5);
      expect(invalid).toEqual(['practice_length']);
    }
    expect(parseSettings({ practice_length: '10' }).values.practiceLength).toBe(10);
    useSettings.getState().setPracticeLength(8);
    useSettings.getState().setPracticeLength(12);
    expect(useSettings.getState().practiceLength).toBe(8);
    expect(serializeSettings(useSettings.getState()).practice_length).toBe('8');
  });
});

describe('introduction flag', () => {
  it('defaults to not done, stores 1/0, ignores invalid values, and can be replayed', () => {
    expect(DEFAULT_SETTINGS.onboardingDone).toBe(false);
    expect(parseSettings({ onboarding: '1' }).values.onboardingDone).toBe(true);
    expect(parseSettings({ onboarding: 'yes' })).toMatchObject({ values: { onboardingDone: false }, invalid: ['onboarding'] });
    useSettings.getState().setOnboardingDone(true);
    expect(serializeSettings(useSettings.getState()).onboarding).toBe('1');
    useSettings.getState().setOnboardingDone(false);
    expect(serializeSettings(useSettings.getState()).onboarding).toBe('0');
  });
});


describe('language settings', () => {
  beforeEach(() => useSettings.setState(DEFAULT_SETTINGS));

  it('app language: system by default; stored as system / tr / en; anything else falls back for that key only', () => {
    expect(DEFAULT_SETTINGS.appLanguage).toBe('system');
    expect(parseSettings({ app_language: 'tr' }).values.appLanguage).toBe('tr');
    expect(parseSettings({ app_language: 'en' }).values.appLanguage).toBe('en');
    expect(parseSettings({ app_language: 'de', theme: 'dark' })).toMatchObject({
      values: { appLanguage: 'system', themePreference: 'dark' },
      invalid: ['app_language'],
    });
    useSettings.getState().setAppLanguage('tr');
    expect(serializeSettings(useSettings.getState()).app_language).toBe('tr');
    useSettings.getState().setAppLanguage('fr' as never);
    expect(useSettings.getState().appLanguage).toBe('tr');
  });

  it('changing the app language leaves the game language and every other setting alone', () => {
    useSettings.getState().setPracticeLength(7);
    const before = useSettings.getState();
    before.setAppLanguage('tr');
    const after = useSettings.getState();
    expect([after.gameLanguage, after.practiceLength, after.themePreference]).toEqual([before.gameLanguage, 7, before.themePreference]);
  });

  it('game language is stored and both shipped languages are playable; English is the default', () => {
    expect(parseSettings({ game_language: 'tr' }).values.gameLanguage).toBe('tr');
    expect(parseSettings({ game_language: 'xx' }).invalid).toEqual(['game_language']);
    expect(parseSettings({}).values.gameLanguage).toBe('en');
    expect(playableGameLanguage('en')).toBe('en');
    expect(playableGameLanguage('tr')).toBe('tr');
  });
});

describe('practice difficulty per game language', () => {
  beforeEach(() => useSettings.setState(DEFAULT_SETTINGS));
  it('defaults to Easy in both languages', () => {
    expect(DEFAULT_SETTINGS.difficultyEn).toBe('easy');
    expect(DEFAULT_SETTINGS.difficultyTr).toBe('easy');
    expect(parseSettings({}).values).toMatchObject({ difficultyEn: 'easy', difficultyTr: 'easy' });
  });
  it('keeps English and Turkish apart', () => {
    useSettings.getState().setDifficulty('tr', 'hard');
    expect(difficultyFor(useSettings.getState(), 'tr')).toBe('hard');
    expect(difficultyFor(useSettings.getState(), 'en')).toBe('easy');
    useSettings.getState().setDifficulty('en', 'normal');
    expect(difficultyFor(useSettings.getState(), 'en')).toBe('normal');
    expect(difficultyFor(useSettings.getState(), 'tr')).toBe('hard');
    expect(serializeSettings(useSettings.getState())).toMatchObject({ difficulty_en: 'normal', difficulty_tr: 'hard' });
  });
  it('stores plain keys, ignores unknown values key by key', () => {
    const { values, invalid } = parseSettings({ difficulty_en: 'normal', difficulty_tr: 'expert' });
    expect(values.difficultyEn).toBe('normal');
    expect(values.difficultyTr).toBe('easy');
    expect(invalid).toEqual(['difficulty_tr']);
    useSettings.getState().setDifficulty('en', 'classic' as never);
    expect(useSettings.getState().difficultyEn).toBe('easy');
  });
});
