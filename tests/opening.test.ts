import { describe, expect, it } from 'vitest';
import { TUTORIAL } from '../src/core/config';
import { openingDue } from '../src/core/opening';
import { newGame } from '../src/core/game';

const fresh = newGame(1, 0);
const morning = { last: 'Mon', today: 'Tue', fromLogin: false, choosing: false };

describe('openingDue', () => {
  it('greets a new player and the first arrival of a day', () => {
    expect(openingDue(fresh, { ...morning, last: null })).toBe(true);
    expect(openingDue({ ...fresh, introDone: true, tutorial: TUTORIAL.done }, morning)).toBe(true);
  });

  it('plays once a day', () => {
    expect(openingDue(fresh, { ...morning, last: 'Tue' })).toBe(false);
  });

  it('stays out of the way of whatever is being done', () => {
    expect(openingDue({ ...fresh, introDone: true, tutorial: 2 }, morning)).toBe(false);
    expect(openingDue(fresh, { ...morning, fromLogin: true })).toBe(false);
    expect(openingDue(fresh, { ...morning, choosing: true })).toBe(false);
  });
});
