/**
 * Plays a hunt with the real rules, as an ordinary player would: walks from room to room, keeps the weapon's distance,
 * walks out of the marks once seen, and rolls when that would come too late. Not perfect: late to see, and it forgets.
 */
import { HUNT } from '../src/core/config';
import { STEP, beginLair, createRun, inMark, startFloor, step, type HuntRun, type Input, type Mob, type Pack } from '../src/core/hunt';
import { inside, roomAt, route, way } from '../src/core/huntMap';
import { FLOORS } from '../src/core/hunting';
import { rngFrom } from '../src/core/rng';
import type { Rng, Supply, Weapon, WeaponType } from '../src/core/types';

export type Play = 'dodge' | 'chase' | 'idle';
/** `packs`: the loot of each pack cleared, in order; `picked`: what he had besides when the run ended. */
export interface HuntResult { won: boolean; cleared: number; seconds: number; life: number; loot: string[]; packs: string[][]; picked: string[]; run: HuntRun }

export const testWeapon = (type: WeaponType, power: number, beauty = 0): Weapon => ({
  id: 1, recipe: { type, metal: 'copper', core: 'bone', grip: 'oak' }, quality: 'normal',
  stats: { power, durability: 40, beauty }, element: null, pair: null, name: null, wear: 0,
});

/** Seconds before the bot sees a mark for what it is. */
const REACTION = 0.3;
/** Below this life it leaves the rooms it need not clear. */
const SPARE = 55;
/** The part of the blows it cannot walk away from that it thinks of rolling through. */
const ROLLS = 0.5;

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

/** The pack it goes for next: the nearest by the rooms between, and the lair once that is open and the rest not worth it. */
export function nextPack(run: HuntRun): Pack | null {
  const left = run.packs.filter(p => !p.cleared && !p.lair);
  const lair = run.packs.find(p => p.lair && !p.cleared) ?? null;
  if (run.locked || (!run.sealed && (!left.length || run.hero.hp < SPARE))) return lair;
  const at = roomAt(run.map, run.hero);
  let best = lair;
  let far = Infinity;
  for (const p of left) {
    const n = route(run.map, at, p.room).length;
    if (n < far) [best, far] = [p, n];
  }
  return best;
}

export function steer(run: HuntRun, play: Play): Input {
  if (play === 'idle') return { dx: 0, dy: 0 };
  const h = run.hero;
  const want = HUNT.weapon[run.weapon.recipe.type].reach * 0.75;
  let target: Mob | null = null;
  let gap = Infinity;
  for (const m of run.mobs) {
    if (!m.awake || !m.sight) continue;
    const g = Math.hypot(m.x - h.x, m.y - h.y) - m.kind.body;
    if (g < gap) [gap, target] = [g, m];
  }
  const walk = (x: number, y: number): Input => {
    const to = way(run.map, h, { x, y });
    const far = Math.hypot(to.x - h.x, to.y - h.y) || 1;
    return { dx: (to.x - h.x) / far, dy: (to.y - h.y) / far };
  };
  if (!target && !run.marks.length && !run.shots.length) {
    // those after him and out of sight first, then the next room
    const p = run.packs.find(o => o.awake) ?? nextPack(run);
    if (!p) return { dx: 0, dy: 0 };
    let to: { x: number; y: number } = run.map.rooms[p.room];
    let far = Infinity;
    if (!p.lair) for (const m of run.mobs) if (m.pack === p.id) {
      const d = Math.hypot(m.x - h.x, m.y - h.y);
      if (d < far) [far, to] = [d, m];
    }
    return walk(to.x, to.y);
  }
  const cost = (x: number, y: number): number => {
    let c = play === 'dodge' ? danger(run, x, y) : 0;
    if (target) c += Math.abs(Math.hypot(target.x - x, target.y - y) - target.kind.body - want) * 0.12;
    // into the rock there is no way on
    if (!inside(run.map, x, y, HUNT.wall)) c += 25;
    return c;
  };
  const here = cost(h.x, h.y);
  let best = here - 1;
  const go: Input = { dx: 0, dy: 0 };
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 2 * Math.PI;
    for (const far of [45, 110]) {
      const c = cost(h.x + Math.cos(a) * far, h.y + Math.sin(a) * far) + (far > 50 ? 1 : 0);
      if (c >= best) continue;
      best = c;
      go.dx = Math.cos(a);
      go.dy = Math.sin(a);
    }
  }
  if (play === 'dodge' && h.roll.cool <= 0) {
    // about to be hit, and walking would come too late: some of the time it thinks of the roll
    const soon = run.marks.some(k => k.dmg && k.t > REACTION && k.life - k.t < 0.22 && inMark(k, h.x, h.y));
    if (soon && (run.nextId * 0.618) % 1 < ROLLS) go.roll = true;
  }
  return go;
}

/** Plays the floor the run is on until it is cleared or he is beaten. */
function playFloor(run: HuntRun, rng: Rng, play: Play, clock: { steps: number }): { won: boolean; packs: string[][]; picked: string[] } {
  const packs: string[][] = [];
  const start = clock.steps;
  let input: Input = { dx: 0, dy: 0 };
  let quiet = 0;
  // one who only stands there does so among the first pack
  if (play === 'idle') while (run.phase === 'fight' && !run.packs.some(p => p.awake) && clock.steps < 3000) {
    clock.steps++;
    step(run, steer(run, 'chase'), rng);
  }
  while (run.phase === 'fight' || run.phase === 'down' || run.phase === 'meet') {
    if (run.phase === 'meet') beginLair(run);
    // a thumb changes its mind some eight times a second
    if (clock.steps % 8 === 0) input = steer(run, play);
    else input.roll = false;
    clock.steps++;
    for (const e of step(run, input, rng)) if (e.type === 'pack') packs.push(e.loot);
    // and gives up once nobody comes any more: standing about clears no floor
    quiet = run.packs.some(p => p.awake) ? 0 : quiet + STEP;
    if (play === 'idle' && quiet > 20) break;
    if ((clock.steps - start) * STEP > 900) break;
  }
  return { won: run.phase === 'clear', packs, picked: [...run.picked] };
}

/** One floor from full life; the last one, with the boss, unless another is named. */
export function playHunt(dungeonId: string, weapon: Weapon, seed: number, play: Play = 'dodge', supplies: readonly Supply[] = [], floor = FLOORS): HuntResult {
  const rng = rngFrom(seed);
  const run = createRun(dungeonId, weapon, supplies, floor);
  startFloor(run, floor, rng);
  const clock = { steps: 0 };
  const f = playFloor(run, rng, play, clock);
  return { ...f, cleared: f.packs.length, seconds: clock.steps * STEP, life: run.hero.hp, loot: f.packs.flat(), run };
}

export interface FloorResult { floor: number; won: boolean; packs: string[][]; picked: string[] }
export interface Outing { floors: FloorResult[]; beaten: boolean; seconds: number; life: number }

/** From floor `from` down, as long as `goOn` says so after a floor cleared. */
export function playOuting(dungeonId: string, weapon: Weapon, seed: number, from: number, goOn: (run: HuntRun, done: number) => boolean, supplies: readonly Supply[] = [], prize = true, bag = 1): Outing {
  const rng = rngFrom(seed);
  const run = createRun(dungeonId, weapon, supplies, from, bag);
  run.prize = prize;
  const clock = { steps: 0 };
  const floors: FloorResult[] = [];
  for (let floor = from; ; floor++) {
    startFloor(run, floor, rng);
    const f = playFloor(run, rng, 'dodge', clock);
    floors.push({ floor, ...f });
    if (!f.won || floor >= FLOORS || !goOn(run, floors.length)) return { floors, beaten: !f.won, seconds: clock.steps * STEP, life: run.hero.hp };
  }
}
