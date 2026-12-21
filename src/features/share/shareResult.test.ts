import { Platform, Share } from 'react-native';

import { shareText } from './shareResult';

const TEXT = 'Kelmino EN #350 — 3/6\n\n🟩🟩🟩🟩🟩';

function setNavigator(nav: unknown) {
  Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true, writable: true });
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe('native share sheet', () => {
  it('shares only the given text, and only when called', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    expect(share).not.toHaveBeenCalled();
    await expect(shareText(TEXT)).resolves.toBe('shared');
    expect(share).toHaveBeenCalledWith({ message: TEXT });
  });

  it('cancelling is not an error', async () => {
    jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.dismissedAction, activityType: undefined });
    await expect(shareText(TEXT)).resolves.toBe('dismissed');
  });

  it('a failing sheet reports failed instead of throwing', async () => {
    jest.spyOn(Share, 'share').mockRejectedValue(new Error('no activity'));
    await expect(shareText(TEXT)).resolves.toBe('failed');
  });
});

describe('web', () => {
  const original = globalThis.navigator;
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'web');
  });
  afterEach(() => setNavigator(original));

  it('uses the Web Share API when present; AbortError means dismissed', async () => {
    const share = jest.fn().mockResolvedValue(undefined);
    setNavigator({ share });
    await expect(shareText(TEXT)).resolves.toBe('shared');
    expect(share).toHaveBeenCalledWith({ text: TEXT });
    const abort = Object.assign(new Error('cancel'), { name: 'AbortError' });
    setNavigator({ share: jest.fn().mockRejectedValue(abort) });
    await expect(shareText(TEXT)).resolves.toBe('dismissed');
  });

  it('falls back to the clipboard without a share sheet (or when it fails)', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    setNavigator({ clipboard: { writeText } });
    await expect(shareText(TEXT)).resolves.toBe('copied');
    expect(writeText).toHaveBeenCalledWith(TEXT);
    setNavigator({ share: jest.fn().mockRejectedValue(new Error('NotAllowed')), clipboard: { writeText } });
    await expect(shareText(TEXT)).resolves.toBe('copied');
  });

  it('reports failed when neither is available or the clipboard refuses', async () => {
    setNavigator({});
    await expect(shareText(TEXT)).resolves.toBe('failed');
    setNavigator({ clipboard: { writeText: jest.fn().mockRejectedValue(new Error('denied')) } });
    await expect(shareText(TEXT)).resolves.toBe('failed');
  });
});
