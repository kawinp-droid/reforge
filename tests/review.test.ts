import { describe, expect, it } from 'vitest';
import { xpToNext } from '../src/core/blessing';
import { forge, newGame, sell, setTutorial, tick } from '../src/core/game';
import type { GameState, Recipe } from '../src/core/types';
import { takeData } from '../src/view/sceneData';
import { createTapGuard } from '../src/view/tapGuard';
import { hiddenVisitor, shownBlessing, tripRows } from '../src/view/shopLogic';

describe('scene data', () => {
  it('is read once: a start with none finds nothing', () => {
    const kept: { rest?: boolean } = { rest: true };
    expect(takeData(kept)).toEqual({ rest: true });
    expect(takeData(kept)).toEqual({});
  });
});

describe('tap guard', () => {
  const [a, b] = [{}, {}];
  it('ignores a second tap on something else at the same place', () => {
    const accept = createTapGuard();
    expect(accept(a, 100, 100, 0)).toBe(true);
    expect(accept(b, 110, 130, 200)).toBe(false);
    expect(accept(b, 110, 130, 340)).toBe(false);
    expect(accept(b, 110, 130, 600)).toBe(true);
  });
  it('lets the same thing, and other places, be tapped quickly', () => {
    const accept = createTapGuard();
    expect(accept(a, 100, 100, 0)).toBe(true);
    expect(accept(a, 100, 100, 260)).toBe(true);
    expect(accept(b, 300, 100, 300)).toBe(true);
  });
});

const T = 1_000_000;
const recipe: Recipe = { type: 'sword', metal: 'iron', core: 'bone', grip: 'leather' };
const base = setTutorial(newGame(T, 1), 6);

/** A first clear of the meadow that has come home and not been opened. */
function cleared(before: GameState): GameState {
  const made = forge(before, recipe, 80).state;
  const sent = sell(made, made.shelf[made.shelf.length - 1].id, T);
  const sure = { ...sent, town: sent.town.map(a => (a.trip ? { ...a, trip: { ...a.trip, success: true, lost: false } } : a)) };
  return tick(sure, T + 3_600_000, 0);
}

describe('the blessing shown while the door is shut', () => {
  it('is the level from before the clear', () => {
    // far enough below that forging the weapon alone does not reach the level
    const s = cleared({ ...base, blessing: { level: 1, xp: xpToNext(1) - 75 } });
    expect(s.blessing.level).toBe(2);
    expect(shownBlessing(s, null)).toBe(1);
    expect(shownBlessing({ ...s, returned: [] }, null)).toBe(2);
  });
  it('is the real level when nothing hidden raised it', () => {
    const s = cleared({ ...base, blessing: { level: 2, xp: 0 }, cleared: { meadow: 1 } });
    expect(shownBlessing(s, null)).toBe(s.blessing.level);
  });
  it('at the cap, is the level last told', () => {
    const s = cleared({ ...base, blessing: { level: 4, xp: xpToNext(4) - 1 } });
    expect(s.blessing.level).toBe(5);
    expect(shownBlessing(s, 4)).toBe(4);
    expect(shownBlessing(s, 5)).toBe(5);
  });
});

describe('a newcomer before the loss is told', () => {
  const made = forge(base, recipe, 80).state;
  const sent = sell(made, made.shelf[0].id, T);
  const doomed = { ...sent, town: sent.town.map(a => (a.trip ? { ...a, trip: { ...a.trip, success: false, lost: true, loot: [] } } : a)) };
  const s = tick(doomed, T + 3_600_000, 0);
  const newcomer = s.town[s.town.length - 1];
  const visit: GameState = { ...s, visitor: { kind: 'adventurer', adventurerId: newcomer.id, dungeon: 'meadow', order: null } };

  it('does not stand at the counter', () => {
    expect(hiddenVisitor(visit)).toBe(true);
    expect(hiddenVisitor({ ...visit, returned: [] })).toBe(false);
  });
  it('is not listed as out', () => {
    const out = { ...visit, town: visit.town.map(a => (a === newcomer ? { ...a, trip: { ...s.returned[0].trip, endsAt: T * 2 } } : a)) };
    expect(tripRows(out).map(r => r.id)).not.toContain(newcomer.id);
    expect(tripRows({ ...out, returned: [] }).map(r => r.id)).toContain(newcomer.id);
  });
});
