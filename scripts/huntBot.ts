/** Plays a hunt with the real rules, as an ordinary player would: keeps the weapon's distance and walks out of the marks. */
import { HUNT } from '../src/core/config';
import { createRun, inMark, startWave, step, toFloor, STEP, type HuntRun, type Mob } from '../src/core/hunt';
import { FLOORS, wavesOf } from '../src/core/hunting';
import { rngFrom } from '../src/core/rng';
import type { Rng, Supply, Weapon, WeaponType } from '../src/core/types';

export type Play = 'dodge' | 'chase' | 'idle';
export interface HuntResult { won: boolean; wave: number; seconds: number; life: number; loot: string[]; waves: string[][]; run: HuntRun }

export const testWeapon = (type: WeaponType, power: number, beauty = 0): Weapon => ({
  id: 1, recipe: { type, metal: 'copper', core: 'bone', grip: 'oak' }, quality: 'normal',
  stats: { power, durability: 40, beauty }, element: null, pair: null, name: null, wear: 0,
});

/** Seconds before the bot sees a mark for what it is. */
const REACTION = 0.3;

function danger(run: HuntRun, x: number, y: number): number {
  let bad = 0;
  for (const k of run.marks) if (k.t > REACTION && inMark(k, x, y, HUNT.body + 10)) bad += 60;
  for (const s of run.shots) {
    if (s.mine) continue;
    const dx = x - s.x;
    const dy = y - s.y;
    const v = Math.hypot(s.vx, s.vy);
    const along = (dx * s.vx + dy * s.vy) / v;
    const beside = Math.abs(dx * s.vy - dy * s.vx) / v;
    if (along > 0 && along < 190 && beside < s.size + HUNT.body + 6) bad += 40;
  }
  for (const m of run.mobs) {
    // something coming through the air: aside, across its way
    if (m.state !== 'act' || m.move?.kind !== 'swoop') continue;
    const near = Math.hypot(m.x - x, m.y - y);
    if (near < 120) bad += (120 - near) * 0.4;
  }
  return bad;
}

export function steer(run: HuntRun, play: Play): { dx: number; dy: number } {
  if (play === 'idle') return { dx: 0, dy: 0 };
  const h = run.hero;
  const want = HUNT.weapon[run.weapon.recipe.type].reach * 0.75;
  let target: Mob | null = null;
  let gap = Infinity;
  for (const m of run.mobs) {
    const g = Math.hypot(m.x - h.x, m.y - h.y) - m.kind.body;
    if (g < gap) {
      gap = g;
      target = m;
    }
  }
  const [top, bottom] = [run.ground[0].y, run.ground[run.ground.length - 1].y];
  const cost = (x: number, y: number): number => {
    let c = play === 'dodge' ? danger(run, x, y) : 0;
    if (target) c += Math.abs(Math.hypot(target.x - x, target.y - y) - target.kind.body - want) * 0.12;
    // off the open ground there is no way on
    if (y < top || y > bottom || x < 70 || x > 650) c += 25;
    return c;
  };
  let best = cost(h.x, h.y) - 1;
  const way = { dx: 0, dy: 0 };
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 2 * Math.PI;
    for (const far of [45, 110]) {
      const c = cost(h.x + Math.cos(a) * far, h.y + Math.sin(a) * far) + (far > 50 ? 1 : 0);
      if (c >= best) continue;
      best = c;
      way.dx = Math.cos(a);
      way.dy = Math.sin(a);
    }
  }
  return way;
}

/** Fights all the waves of the floor the run is on. `waves` gets what was picked up in each, the one he fell in too. */
function playFloor(run: HuntRun, rng: Rng, play: Play, clock: { steps: number }): { cleared: number; won: boolean; waves: string[][] } {
  const waves: string[][] = [];
  const start = clock.steps;
  let input = { dx: 0, dy: 0 };
  for (let wave = 1; wave <= wavesOf(run.floor); wave++) {
    startWave(run, wave, rng);
    while (run.phase === 'fight' || run.phase === 'down') {
      // a thumb changes its mind some eight times a second
      if (clock.steps % 8 === 0) input = steer(run, play);
      clock.steps++;
      step(run, input, rng);
      if ((clock.steps - start) * STEP > 900) return { cleared: wave - 1, won: false, waves };
    }
    waves.push([...run.picked]);
    if (run.phase === 'beaten') return { cleared: wave - 1, won: false, waves };
  }
  return { cleared: wavesOf(run.floor), won: true, waves };
}

/** One floor from full life; the last one, with the boss, unless another is named. `wave` is the waves cleared. */
export function playHunt(dungeonId: string, weapon: Weapon, seed: number, play: Play = 'dodge', height = 1560, supplies: readonly Supply[] = [], floor = FLOORS): HuntResult {
  const rng = rngFrom(seed);
  const run = createRun(dungeonId, weapon, height, supplies, floor);
  const clock = { steps: 0 };
  const f = playFloor(run, rng, play, clock);
  return { won: f.won, wave: f.cleared, seconds: clock.steps * STEP, life: run.hero.hp, loot: f.waves.slice(0, f.cleared).flat(), waves: f.waves, run };
}

export interface FloorResult { floor: number; cleared: number; waves: string[][] }
export interface Outing { floors: FloorResult[]; beaten: boolean; seconds: number; life: number }

/** From floor `from` down, as long as `goOn` says so after a floor cleared. */
export function playOuting(dungeonId: string, weapon: Weapon, seed: number, from: number, goOn: (run: HuntRun, done: number) => boolean, supplies: readonly Supply[] = [], prize = true, bag = 1): Outing {
  const rng = rngFrom(seed);
  const run = createRun(dungeonId, weapon, 1560, supplies, from, bag);
  run.prize = prize;
  const clock = { steps: 0 };
  const floors: FloorResult[] = [];
  for (;;) {
    const f = playFloor(run, rng, 'dodge', clock);
    floors.push({ floor: run.floor, cleared: f.cleared, waves: f.waves });
    if (!f.won || run.floor >= FLOORS || !goOn(run, floors.length)) return { floors, beaten: !f.won, seconds: clock.steps * STEP, life: run.hero.hp };
    toFloor(run, run.floor + 1);
  }
}
