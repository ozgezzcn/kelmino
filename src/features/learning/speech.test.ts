import * as Speech from 'expo-speech';

import { pickVoice, speakWord, speechSupport, stopSpeaking } from './speech';

jest.mock('expo-speech', () => ({
  speak: jest.fn(),
  stop: jest.fn(() => Promise.resolve()),
  getAvailableVoicesAsync: jest.fn(() =>
    Promise.resolve([
      { identifier: 'fr', language: 'fr-FR', quality: 'Enhanced' },
      { identifier: 'gb', language: 'en-GB', quality: 'Default' },
      { identifier: 'us', language: 'en-US', quality: 'Default' },
      { identifier: 'tr', language: 'tr-TR', quality: 'Default' },
    ]),
  ),
}));

const speak = Speech.speak as jest.Mock;
const stop = Speech.stop as jest.Mock;

describe('pronunciation', () => {
  beforeEach(() => {
    speak.mockClear();
    stop.mockClear();
  });

  it('picks an English voice, en-US and enhanced first; none → null (system default)', () => {
    expect(pickVoice([{ identifier: 'a', language: 'en-GB' }, { identifier: 'b', language: 'en-US', quality: 'Enhanced' }], 'en-US')).toBe('b');
    expect(pickVoice([{ identifier: 'a', language: 'de-DE' }], 'en-US')).toBeNull();
    expect(pickVoice([], 'en-US')).toBeNull();
  });

  it('stops whatever is playing before speaking, in English, lower-case word', async () => {
    await speakWord('CRANE');
    expect(stop).toHaveBeenCalled();
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak.mock.calls[0][0]).toBe('crane');
    expect(speak.mock.calls[0][1]).toMatchObject({ language: 'en-US', voice: 'us' });
  });

  it('rapid taps never queue overlapping speech: only the newest request speaks', async () => {
    await Promise.all([speakWord('crane'), speakWord('slate'), speakWord('brass')]);
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak.mock.calls[0][0]).toBe('brass');
  });

  it('stop cancels a pending request; the stopped request ends once, late engine callbacks are ignored', async () => {
    const onDone = jest.fn();
    const pending = speakWord('crane', { onDone });
    stopSpeaking();
    await pending;
    expect(speak).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1); // its button leaves the "Stop" state
    await speakWord('slate', { onDone });
    stopSpeaking();
    expect(onDone).toHaveBeenCalledTimes(2);
    speak.mock.calls[0][1].onDone(); // the engine reports the old utterance late
    speak.mock.calls[0][1].onStopped();
    expect(onDone).toHaveBeenCalledTimes(2);
  });

  it('a second speaker taking over ends the first one (no button stuck in "Stop")', async () => {
    const a = { onDone: jest.fn() };
    const b = { onDone: jest.fn() };
    await speakWord('crane', a);
    await speakWord('slate', b);
    expect(a.onDone).toHaveBeenCalledTimes(1);
    expect(b.onDone).not.toHaveBeenCalled();
    speak.mock.calls[1][1].onDone();
    expect(b.onDone).toHaveBeenCalledTimes(1);
    speak.mock.calls[0][1].onDone(); // late callback of the first utterance
    expect(a.onDone).toHaveBeenCalledTimes(1);
  });

  it('reports start, done and errors of the current utterance only', async () => {
    const cb = { onStart: jest.fn(), onDone: jest.fn(), onError: jest.fn() };
    await speakWord('crane', cb);
    const opts = speak.mock.calls[0][1];
    opts.onStart();
    opts.onDone();
    opts.onError();
    expect(cb.onStart).toHaveBeenCalledTimes(1);
    expect(cb.onDone).toHaveBeenCalledTimes(1);
    expect(cb.onError).toHaveBeenCalledTimes(1);
    expect(speechSupport()).toBe('available');
  });

  it('a failing stop() never blocks speaking', async () => {
    stop.mockImplementationOnce(() => Promise.reject(new Error('busy')));
    await speakWord('crane');
    expect(speak).toHaveBeenCalledTimes(1);
  });
});

/* eslint-disable @typescript-eslint/no-require-imports -- jest.resetModules needs fresh module instances */
describe('device without an English voice', () => {
  it('says so through onError instead of speaking in another language', async () => {
    jest.resetModules();
    jest.doMock('expo-speech', () => ({
      speak: jest.fn(),
      stop: jest.fn(() => Promise.resolve()),
      getAvailableVoicesAsync: jest.fn(() => Promise.resolve([{ identifier: 'de', language: 'de-DE' }])),
    }));
    const fresh = require('./speech') as typeof import('./speech');
    const mocked = require('expo-speech') as { speak: jest.Mock };
    const onError = jest.fn();
    await fresh.speakWord('crane', { onError });
    expect(onError).toHaveBeenCalled();
    expect(mocked.speak).not.toHaveBeenCalled();
    expect(fresh.speechSupport()).toBe('unavailable');
  });

  it('an engine that lists no voices yet is still tried with the language tag', async () => {
    jest.resetModules();
    jest.doMock('expo-speech', () => ({
      speak: jest.fn(),
      stop: jest.fn(() => Promise.resolve()),
      getAvailableVoicesAsync: jest.fn(() => Promise.reject(new Error('not ready'))),
    }));
    const fresh = require('./speech') as typeof import('./speech');
    const mocked = require('expo-speech') as { speak: jest.Mock };
    await fresh.speakWord('crane');
    expect(mocked.speak).toHaveBeenCalledWith('crane', expect.objectContaining({ language: 'en-US' }));
    expect(mocked.speak.mock.calls[0][1].voice).toBeUndefined();
  });
});

describe('Turkish pronunciation', () => {
  beforeEach(() => {
    speak.mockClear();
    stop.mockClear();
  });

  it('a Turkish word is spoken by a tr-TR voice, in Turkish lower case (IŞIK → ışık)', async () => {
    await speakWord('IŞIK', {}, 'tr');
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak.mock.calls[0][0]).toBe('ışık');
    expect(speak.mock.calls[0][1]).toMatchObject({ language: 'tr-TR', voice: 'tr' });
  });

  it('English stays English: a Turkish voice is never used for an English word', async () => {
    await speakWord('CRANE');
    expect(speak.mock.calls[0][1]).toMatchObject({ language: 'en-US', voice: 'us' });
  });
});
