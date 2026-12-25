/** What the quest card and its scenes show, worked out from the save. No drawing here. */
import { EXPEDITION } from '../core/config';
import { xpToLevel } from '../core/expedition';
import { huntReady } from '../core/hunting';
import { guildFits, stageReward, stageStatus, type StageStatus } from '../core/stages';
import type { Adventurer, GameState } from '../core/types';
import { shownCleared, visibleTown } from './shopLogic';

/**
 * The levels of the town as the player has seen them: a result still behind the door has not told its level up, and
 * someone lost on it is still there at the level they had.
 */
export function shownLevels(s: GameState): number[] {
  const lost = s.returned.filter(r => r.trip.lost).map(r => r.adventurer);
  return [...visibleTown(s).map(a => before(s, a)), ...lost.map(a => a.level)];
}

/** Their level before the successful trips nobody has looked at: the experience taken back off. */
function before(s: GameState, a: Adventurer): number {
  let { level, xp } = a;
  for (const r of s.returned)
    if (r.adventurer.id === a.id && r.trip.success && !r.trip.lost) xp -= EXPEDITION.tripXp[r.trip.dungeon];
  // at the top level the experience is no longer kept: nothing to take back from
  if (a.level >= EXPEDITION.maxLevel) return level;
  while (xp < 0 && level > 1) xp += xpToLevel(--level);
  return level;
}

/** The count of the level ask. It never says more than is met, nor tells a level up not looked at yet. */
function shownCount(s: GameState, level: number, need: number): number {
  const seen = shownLevels(s).filter(l => l >= level).length;
  // not met yet: never shown as met
  if (!s.stage.levels) return Math.min(seen, need - 1, s.town.filter(a => a.level >= level).length);
  // met: stays met, unless it was met by a level up that is still behind the door
  return seen < need && s.town.filter(a => a.level >= level).length >= need ? seen : need;
}

/** The quest as the town shows it: only what those who have been seen did counts yet. Null once finished. */
export function shownPath(s: GameState): StageStatus | null {
  const real = stageStatus(s);
  if (!real) return null;
  const q = stageStatus({ ...s, cleared: { ...s.cleared, [real.dungeon]: shownCleared(s, real.dungeon) } })!;
  if (q.levels) {
    const { need, level } = q.levels;
    const have = Math.max(0, shownCount(s, level, need));
    q.levels = { have, need, level, done: have >= need };
  }
  q.ready = [q.trips, q.levels, q.weapon, q.floor].every(ask => !ask || ask.done);
  return q;
}

/** The one button of the card. `pass` presses the stage's own; `wait-*` only say what is still to come. */
export type PathPress = 'pass' | 'give' | 'short' | 'look' | 'hunt' | 'wait-trips' | 'wait-levels' | 'wait-floor';

export const canHuntFor = (s: GameState, q: StageStatus): boolean => !!q.floor && !q.floor.done && huntReady(s);

export function pathPress(s: GameState, q: StageStatus): PathPress {
  const short = !!q.coins && !q.coins.done;
  if (q.ready && !short) return 'pass';
  if (guildFits(s).length) return 'give';
  if (q.ready) return 'short';
  if (q.weapon && !q.weapon.done) return 'look';
  if (canHuntFor(s, q)) return 'hunt';
  if (q.trips && !q.trips.done) return 'wait-trips';
  if (q.levels && !q.levels.done) return 'wait-levels';
  return 'wait-floor';
}

export type StageMark = 'done' | 'now' | 'next';
/** The three marks of the row, with stage `n` under way; 4 is all done. */
export const stageMarks = (n: number): StageMark[] => [1, 2, 3].map(i => (i < n ? 'done' : i === n ? 'now' : 'next'));

export type RewardItem = { kind: 'mat'; id: string; n: number } | { kind: 'coins'; n: number } | { kind: 'riddle' };

export function rewardItems(r: ReturnType<typeof stageReward>): RewardItem[] {
  return [
    ...Object.entries(r.materials).map(([id, n]) => ({ kind: 'mat' as const, id, n })),
    ...(r.coins ? [{ kind: 'coins' as const, n: r.coins }] : []),
    ...(r.riddle ? [{ kind: 'riddle' as const }] : []),
  ];
}
