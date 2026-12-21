import { createDeferredOpen } from './deferredOpen';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('createDeferredOpen (the meaning card opening after the hints list has gone)', () => {
  it('opens after the delay while its game is still the one on screen', () => {
    const open = jest.fn();
    const d = createDeferredOpen();
    d.schedule(280, () => true, open);
    jest.advanceTimersByTime(279);
    expect(open).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(open).toHaveBeenCalledTimes(1);
    expect(d.pending()).toBe(false);
  });

  it('a game closed, replaced or switched meanwhile: never opens on the game now on screen', () => {
    const open = jest.fn();
    let session = 1;
    const d = createDeferredOpen();
    const asked = session;
    d.schedule(280, () => session === asked, open);
    session = 2; // back, new game, other game language
    jest.runAllTimers();
    expect(open).not.toHaveBeenCalled();
  });

  it('cancel (unmount, game change) clears the timer', () => {
    const open = jest.fn();
    const d = createDeferredOpen();
    d.schedule(280, () => true, open);
    d.cancel();
    expect(d.pending()).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
    jest.runAllTimers();
    expect(open).not.toHaveBeenCalled();
  });

  it('a quick double tap opens once (the second replaces the first)', () => {
    const open = jest.fn();
    const d = createDeferredOpen();
    d.schedule(280, () => true, open);
    d.schedule(280, () => true, open);
    expect(jest.getTimerCount()).toBe(1);
    jest.runAllTimers();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('Reduced Motion (no delay) still waits for the list to close: opens on the next tick, same checks', () => {
    const open = jest.fn();
    const d = createDeferredOpen();
    d.schedule(0, () => false, open);
    jest.runAllTimers();
    expect(open).not.toHaveBeenCalled();
    d.schedule(0, () => true, open);
    jest.runAllTimers();
    expect(open).toHaveBeenCalledTimes(1);
  });
});
