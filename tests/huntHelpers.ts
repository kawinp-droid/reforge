/** Shortcuts into a floor, for the hunt tests. */
import { testWeapon } from '../scripts/huntBot';
import { HUNT } from '../src/core/config';
import { WEAPON_TYPES, dungeon } from '../src/core/data';
import { STEP, beginLair, createRun, startFloor, step, type HuntEvent, type HuntRun } from '../src/core/hunt';
import { rngFrom } from '../src/core/rng';
import type { Rng, Supply } from '../src/core/types';

export const STILL = { dx: 0, dy: 0 };

export interface Setup { type?: (typeof WEAPON_TYPES)[number]; place?: string; power?: number; seed?: number; floor?: number; supplies?: Supply[]; bag?: number }
/** At the start of a floor. */
export function floorRun({ type = 'sword', place = 'meadow', power = dungeon(place).power, seed = 3, floor = 1, supplies = [], bag = 1 }: Setup = {}): { run: HuntRun; rng: Rng } {
  const rng = rngFrom(seed);
  const run = createRun(place, testWeapon(type, power), supplies, floor, bag);
  startFloor(run, floor, rng);
  return { run, rng };
}
/** Among a pack, which is awake. */
export function enter(run: HuntRun, rng: Rng, pack = 0): void {
  const room = run.map.rooms[run.packs[pack].room];
  [run.hero.x, run.hero.y] = [room.x, room.y];
  for (let i = 0; i < 30 && !run.packs[pack].awake; i++) step(run, STILL, rng);
}
/** In the lair, the fight with its pack begun. */
export function enterLair(run: HuntRun, rng: Rng): void {
  const lair = run.map.rooms[run.map.lair];
  run.sealed = false;
  [run.hero.x, run.hero.y] = [lair.x, lair.y + lair.r - HUNT.meetIn - 40];
  for (let i = 0; i < 10 && run.phase === 'fight'; i++) step(run, STILL, rng);
  if (run.phase === 'meet') beginLair(run);
}
/** Steps until an event of this kind comes. */
export function until(run: HuntRun, rng: Rng, type: HuntEvent['type'], seconds = 20, input = STILL): HuntEvent | undefined {
  for (let i = 0; i < seconds / STEP; i++) {
    const found = step(run, input, rng).find(e => e.type === type);
    if (found) return found;
  }
}
/** Goes from pack to pack with monsters that fall at a touch, until the floor is done; all events. */
export function sweep(run: HuntRun, rng: Rng, packs = run.packs.map(p => p.id)): HuntEvent[] {
  const all: HuntEvent[] = [];
  const order = [...packs].sort((a, b) => Number(run.packs[a].lair) - Number(run.packs[b].lair));
  for (const id of order) {
    const p = run.packs[id];
    if (p.lair) enterLair(run, rng);
    else enter(run, rng, id);
    for (let i = 0; i < 60 / STEP && !p.cleared; i++) {
      run.hero.hp = HUNT.life;
      const m = run.mobs.find(o => o.pack === id);
      for (const o of run.mobs) if (o.pack === id) o.hp = Math.min(o.hp, 1);
      if (m) [run.hero.x, run.hero.y] = [m.x + 40, m.y];
      all.push(...step(run, STILL, rng));
    }
  }
  for (let i = 0; i < 3 / STEP && run.phase === 'down'; i++) all.push(...step(run, STILL, rng));
  return all;
}
