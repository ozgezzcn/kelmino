import { overflowsClamp } from './expandable';

describe('overflowsClamp', () => {
  it('a text that fits its lines offers no "Read more"', () => {
    expect(overflowsClamp(75, 75)).toBe(false);
    expect(overflowsClamp(76.5, 75)).toBe(false); // sub-pixel rounding
  });
  it('a text taller than its clamp offers "Read more"', () => {
    expect(overflowsClamp(125, 100)).toBe(true);
  });
  it('nothing measured yet: no button (no flash of a button on short texts)', () => {
    expect(overflowsClamp(0, 0)).toBe(false);
    expect(overflowsClamp(120, 0)).toBe(false);
    expect(overflowsClamp(0, 100)).toBe(false);
  });
});
