import { describe, expect, it } from 'vitest';
import { EXPEDITION, STAGES } from '../src/core/config';
import { xpToLevel } from '../src/core/expedition';
import { newGame, setTutorial } from '../src/core/game';
import { passStage } from '../src/core/stages';
import type { GameState } from '../src/core/types';
import { pathPress, rewardItems, shownLevels, shownPath, stageMarks } from '../src/view/pathLogic';

const base: GameState = { ...setTutorial(newGame(1000, 1), 6), visitor: null };
const { people, level } = STAGES.meadow.miniboss;

/** Stage 2 with `n` of the town just come to the miniboss's level from a trip whose result still waits. */
function behindTheDoor(n: number, latched: boolean): GameState {
  const town = base.town.map((a, i) => (i < n ? { ...a, level, xp: 0 } : a));
  const returned = town.slice(0, n).map(a => ({
    adventurer: a,
    trip: { dungeon: 'meadow', success: true, lost: false },
  })) as unknown as GameState['returned'];
  return { ...base, town, returned, stage: { n: 2, given: false, levels: latched } };
}

describe('levels as they have been seen', () => {
  it('takes back the experience of a trip nobody has looked at', () => {
    const s = behindTheDoor(1, false);
    expect(xpToLevel(level - 1)).toBeGreaterThan(0);
    expect(EXPEDITION.tripXp.meadow).toBeGreaterThan(0);
    expect(shownLevels(s)).toContain(level - 1);
    expect(shownLevels(s)).not.toContain(level);
  });

  it('does not count a level up early, and keeps the button shut with it', () => {
    for (const latched of [false, true]) {
      const q = shownPath(behindTheDoor(people, latched))!;
      expect(q.levels).toMatchObject({ have: 0, done: false });
      expect(q.ready).toBe(false);
      expect(pathPress(behindTheDoor(people, latched), q)).not.toBe('pass');
    }
  });

  it('counts it once the results are read', () => {
    const s = { ...behindTheDoor(people, true), returned: [] };
    expect(shownPath(s)!.levels).toMatchObject({ have: people, done: true });
  });

  it('stays met once latched, even if one of them is gone', () => {
    const s: GameState = { ...base, stage: { n: 2, given: false, levels: true } };
    expect(shownPath(s)!.levels).toMatchObject({ have: people, done: true });
  });

  it('never says met when passStage would refuse', () => {
    const unmet: GameState = { ...base, stage: { n: 2, given: false, levels: false } };
    expect(shownPath(unmet)!.ready).toBe(false);
    expect(passStage(unmet)).toBe(unmet);
  });
});

describe('the card', () => {
  it('marks the stages', () => {
    expect(stageMarks(1)).toEqual(['now', 'next', 'next']);
    expect(stageMarks(3)).toEqual(['done', 'done', 'now']);
    expect(stageMarks(4)).toEqual(['done', 'done', 'done']);
  });

  it('lists the reward piece by piece', () => {
    expect(rewardItems({ materials: { iron: 2, oak: 1 }, coins: 50, riddle: true })).toEqual([
      { kind: 'mat', id: 'iron', n: 2 }, { kind: 'mat', id: 'oak', n: 1 }, { kind: 'coins', n: 50 }, { kind: 'riddle' },
    ]);
    expect(rewardItems({ materials: {}, coins: 0, riddle: false })).toEqual([]);
  });

  it('presses on only when everything is in', () => {
    const ready: GameState = { ...base, cleared: { meadow: STAGES.meadow.explore.trips }, stage: { n: 1, given: true, levels: false } };
    expect(pathPress(ready, shownPath(ready)!)).toBe('pass');
    expect(pathPress(base, shownPath(base)!)).toBe('look');
    const given: GameState = { ...base, stage: { n: 1, given: true, levels: false } };
    expect(pathPress(given, shownPath(given)!)).toBe('wait-trips');
  });

  it('is gone once the game is finished', () => {
    expect(shownPath({ ...base, finished: true })).toBeNull();
  });
});
