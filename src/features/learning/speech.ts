import * as Speech from 'expo-speech';
import { Platform } from 'react-native';

import { languageProfile, type GameLanguage } from '@/game/language';

/**
 * Pronunciation with the device's own text-to-speech (expo-speech), in the word's game
 * language (en-US, tr-TR): no network service is used by the app. Whether a voice is installed, and whether it works offline,
 * depends on the device. On iPhone nothing is heard while the ringer is set to silent.
 */
export type SpeechSupport = 'unknown' | 'available' | 'unavailable';

const noEngine = Platform.OS === 'web' && typeof globalThis.speechSynthesis === 'undefined';
const voices = new Map<GameLanguage, Promise<string | null>>();
const support = new Map<GameLanguage, SpeechSupport>();
const supportOf = (language: GameLanguage): SpeechSupport => (noEngine ? 'unavailable' : (support.get(language) ?? 'unknown'));

type Voice = { identifier: string; language: string; quality?: string };

/** Best voice for a BCP 47 tag ("en-US", "tr-TR"): exact region first, enhanced preferred; none → null. */
export function pickVoice(voices: readonly Voice[], tag: string): string | null {
  const [base] = tag.split('-');
  const same = voices.filter((v) => new RegExp(`^${base}([-_]|$)`, 'i').test(v.language));
  const exact = new RegExp(`^${tag.replace('-', '[-_]')}`, 'i');
  const score = (v: Voice) => (exact.test(v.language) ? 2 : 0) + (v.quality === 'Enhanced' ? 1 : 0);
  return same.slice().sort((a, b) => score(b) - score(a))[0]?.identifier ?? null;
}


function voiceFor(language: GameLanguage): Promise<string | null> {
  let voice = voices.get(language);
  if (!voice) {
    voice = Speech.getAvailableVoicesAsync()
      .then((list) => {
        const id = pickVoice(list, languageProfile(language).locale);
        // An empty list happens before some engines are ready: try anyway with the language tag.
        if (list.length > 0 && !id) support.set(language, 'unavailable');
        else if (supportOf(language) === 'unknown') support.set(language, 'available');
        return id;
      })
      .catch(() => null);
    voices.set(language, voice);
  }
  return voice;
}

/** Whether a voice of the language is installed ('unknown' until first asked). */
export function speechSupport(language: GameLanguage = 'en'): SpeechSupport {
  return supportOf(language);
}

export interface SpeakCallbacks {
  onStart?: () => void;
  onDone?: () => void;
  onError?: () => void;
}

let token = 0;
/** The end callback of the request that owns the voice now, if any. */
let owner: (() => void) | null = null;

/** The current request is over (finished, superseded or stopped): its owner hears it once. */
function release(): void {
  const end = owner;
  owner = null;
  end?.();
}

/**
 * Stops anything playing, then says the word once, in its own language's voice: a Turkish
 * word is never read by an English voice (or the reverse). Never queues a second utterance.
 * A request that a newer one (or stopSpeaking) replaces gets onDone once, so its button
 * never stays in the "Stop" state; late engine callbacks of an old request are ignored.
 */
export async function speakWord(word: string, callbacks: SpeakCallbacks = {}, language: GameLanguage = 'en'): Promise<void> {
  const mine = ++token;
  release();
  owner = () => callbacks.onDone?.();
  await Speech.stop().catch(() => undefined);
  const id = await voiceFor(language);
  if (mine !== token) return; // a newer request (or stop) won
  if (supportOf(language) === 'unavailable') {
    owner = null;
    callbacks.onError?.();
    return;
  }
  const end = () => {
    if (mine === token) release();
  };
  const profile = languageProfile(language);
  const spoken = profile.normalizeWord(word);
  Speech.speak(spoken.ok ? profile.toLower(spoken.value) : word, {
    language: profile.locale,
    ...(id ? { voice: id } : {}),
    rate: 0.9,
    onStart: () => {
      if (mine === token) callbacks.onStart?.();
    },
    onDone: end,
    onStopped: end,
    onError: () => {
      if (mine !== token) return;
      owner = null;
      callbacks.onError?.();
    },
  });
}

export function stopSpeaking(): void {
  token++;
  release();
  void Speech.stop().catch(() => undefined);
}
