import { barPercent } from './bars';

describe('barPercent', () => {
  it('0% and 0 wins draw no fill at all', () => {
    expect(barPercent(0, 100)).toBe(0);
    expect(barPercent(0, 5)).toBe(0);
    expect(barPercent(Number.NaN, 100)).toBe(0);
    expect(barPercent(3, 0)).toBe(0);
  });
  it('small positive values stay visible; others are proportional and capped', () => {
    expect(barPercent(1, 100)).toBe(3);
    expect(barPercent(1, 100, 5)).toBe(5);
    expect(barPercent(67, 100)).toBe(67);
    expect(barPercent(2, 4)).toBe(50);
    expect(barPercent(120, 100)).toBe(100);
  });
});
