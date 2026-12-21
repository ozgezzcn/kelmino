import { router } from 'expo-router';

import { PUSH_GUARD_MS, pushOnce } from './navigation';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(), dismissTo: jest.fn() } }));

describe('pushOnce (double taps never stack screens)', () => {
  it('a second tap within the guard window is ignored; a later tap opens again', () => {
    const push = router.push as jest.Mock;
    let t = 1_000_000;
    expect(pushOnce('/review', () => t)).toBe(true);
    t += 50;
    expect(pushOnce('/review', () => t)).toBe(false);
    expect(pushOnce('/history', () => t)).toBe(false);
    expect(push).toHaveBeenCalledTimes(1);
    t += PUSH_GUARD_MS;
    expect(pushOnce('/history', () => t)).toBe(true);
    expect(push).toHaveBeenCalledTimes(2);
    expect(push.mock.calls[1][0]).toBe('/history');
  });
});
