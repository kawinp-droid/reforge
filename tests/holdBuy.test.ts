import { describe, expect, it } from 'vitest';
import { HOLD, createHoldBuy } from '../src/view/holdBuy';

/** Everything asked for while the finger stays down for `ms`, at 60 frames a second. */
function held(ms: number): number[] {
  const hold = createHoldBuy();
  return Array.from({ length: Math.round(ms / 16) }, () => hold.advance(16));
}
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('holding a buy button', () => {
  it('a tap asks for nothing: the button itself buys the one', () => {
    expect(sum(held(HOLD.waitMs - 40))).toBe(0);
  });
  it('starts with a single one', () => {
    expect(held(HOLD.waitMs + 40).filter(n => n > 0)).toEqual([1]);
  });
  it('gets faster the longer it is held', () => {
    const [one, two, three] = [1000, 2000, 3000].map(ms => sum(held(HOLD.waitMs + ms)));
    expect(two - one).toBeGreaterThan(one);
    expect(three - two).toBeGreaterThan(two - one);
    expect(three).toBeGreaterThan(50);
  });
  it('does not run away: the speed has a ceiling', () => {
    expect(sum(held(HOLD.waitMs + 11000)) - sum(held(HOLD.waitMs + 10000))).toBeLessThanOrEqual(HOLD.topPerSec + HOLD.topPerSec * 0.1);
  });
  it('buys in steps, not every frame, so the save is not written 60 times a second', () => {
    expect(held(HOLD.waitMs + 5000).filter(n => n > 0).length).toBeLessThanOrEqual(5000 / HOLD.stepMs + 1);
  });
  it('one long frame does not buy a heap', () => {
    const hold = createHoldBuy();
    hold.advance(HOLD.waitMs);
    expect(hold.advance(60000)).toBeLessThan(5);
  });
});
