/**
 * The fight of a hunt, as rules only: the screen draws `HuntRun` and the events, the tests and the bot play the same
 * thing. Everything lies on flat ground, `x` across and `y` down; the screen shows `y` shortened by HUNT.tilt.
 * `step` changes the run in place: at 60 steps a second there is nothing left over to clear up.
 */
import { EXPEDITION, HUNT, SHOP, SUPPLIES } from './config';
import { BASE_MATERIALS, HUNTS, dungeon } from './data';
import { BEATS, rollTier } from './expedition';
import { pick } from './rng';
import type { Dungeon, HuntFloor, HuntMob, HuntMove, HuntPlace, Rng, Supply, Weapon } from './types';

export const STEP = 1 / 60;
const TILT = HUNT.tilt;

export type MobId = 'a' | 'b' | 'boss';
export interface Mob {
  id: number; is: MobId; kind: HuntMob; hp: number; max: number;
  /** The strong one of its floor. */
  elite?: boolean;
  x: number; y: number; kx: number; ky: number;
  /** wind: the warning before `move`; act: the charge, swoop or jump itself. */
  state: 'walk' | 'wind' | 'act' | 'rest'; t: number; of: number; move: HuntMove | null; last: number;
  /** Seconds until it may strike again. */
  cool: number;
  aim: number; fromX: number; fromY: number; midX: number; midY: number; toX: number; toY: number;
  /** -1 looks left, 1 right. */
  face: number; angry: boolean; moving: boolean;
}
/** A warning on the ground. After `life` seconds it strikes, unless it only shows where a charge will go (dmg 0). */
export interface Mark {
  id: number; by: number; shape: 'circle' | 'line' | 'ring'; x: number; y: number;
  /** circle, ring: the radius; line: half the width. */
  size: number; inner: number; len: number; aim: number; t: number; life: number; dmg: number;
}
export interface Shot { id: number; mine: boolean; x: number; y: number; vx: number; vy: number; size: number; dmg: number; left: number; hits: number[]; crit: boolean;
  /** A boss's shot does no harm until it has flown this far, so that he may stand close. */
  safe?: number }
export interface Drop { id: number; item: string; x: number; y: number; t: number; pulled: boolean }

export type HuntEvent =
  | { type: 'swing'; aim: number; seconds: number }
  | { type: 'blow'; aim: number; x: number; y: number; hits: number }
  | { type: 'hit'; id: number; x: number; y: number; amount: number; crit: boolean; edge: -1 | 0 | 1; aim: number; dead: boolean }
  | { type: 'hurt'; x: number; y: number; amount: number }
  | { type: 'heal'; x: number; y: number; amount: number }
  | { type: 'warn'; id: number; kind: HuntMove['kind'] }
  | { type: 'act'; id: number; kind: HuntMove['kind'] }
  | { type: 'blast'; mark: Mark }
  | { type: 'spawn'; id: number }
  | { type: 'drop'; drop: Drop }
  | { type: 'pick'; item: string; x: number; y: number }
  | { type: 'rage'; id: number }
  | { type: 'down' }
  | { type: 'clear' }
  | { type: 'beaten' };

export interface HuntRun {
  place: HuntPlace; dungeon: Dungeon; weapon: Weapon;
  /** What one blow of dmg 1 takes from a monster, element included; edge: 1 the element wins, -1 it loses. */
  power: number; edge: -1 | 0 | 1; luck: number;
  ground: { y: number; left: number; right: number }[];
  hero: { x: number; y: number; hp: number; safe: number; face: number; aim: number; moving: boolean; vx: number; vy: number };
  /** The blow he is in the middle of; `t` counts up to `every`. */
  swing: { on: boolean; t: number; landed: boolean; target: number };
  /** What he carries, and whether the potion is still full. */
  supplies: readonly Supply[]; potion: boolean;
  /** The floor he is on, 1 at the top, and whether its boss has the sure best piece for him. */
  floor: number; prize: boolean;
  /** The level of his bag, and the pieces it adds on this floor. */
  bag: number; extra: number;
  wave: number; phase: 'idle' | 'fight' | 'down' | 'clear' | 'beaten';
  mobs: Mob[]; marks: Mark[]; shots: Shot[]; drops: Drop[];
  groups: [a: number, b: number][]; groupIn: number;
  /** Loot still inside the monsters of this wave, and what he has picked up in it. */
  hidden: string[]; toSpawn: number; picked: string[];
  t: number; phaseT: number; nextId: number;
  events: HuntEvent[];
}

const { cos, sin, hypot, max, min, PI } = Math;
export const turn = (a: number, b: number): number => {
  const d = (b - a) % (2 * PI);
  return d > PI ? d - 2 * PI : d < -PI ? d + 2 * PI : d;
};

/**
 * The open ground for a screen of 720 x `height`: the picture (9:16) covers the screen, so a tall phone cuts its sides.
 */
export function groundOf(place: HuntPlace, height: number): HuntRun['ground'] {
  const wide = max(720, (height * 9) / 16);
  const tall = (wide * 16) / 9;
  return place.ground.map(([y, left, right]) => ({
    y: (height / 2 + (y - 0.5) * tall) / TILT,
    left: max(46, 360 + (left - 0.5) * wide),
    right: min(674, 360 + (right - 0.5) * wide),
  }));
}

export function createRun(dungeonId: string, weapon: Weapon, height: number, supplies: readonly Supply[] = [], floor = 1, bag = 1): HuntRun {
  const place = HUNTS[dungeonId];
  const d = dungeon(dungeonId);
  const edge = !weapon.element ? 0 : BEATS[weapon.element] === d.element ? 1 : BEATS[d.element] === weapon.element ? -1 : 0;
  const ground = groundOf(place, height);
  const top = (height * HUNT.top) / TILT;
  const bottom = (height * HUNT.bottom) / TILT;
  // cut the ground to where he may stand
  const at = (y: number) => ({ y, ...span(ground, y) });
  return {
    place, dungeon: d, weapon, edge, supplies, potion: supplies.includes('potion'), floor, prize: true, bag, extra: 0,
    power: weapon.stats.power * (edge > 0 ? EXPEDITION.elementWin : edge < 0 ? EXPEDITION.elementLose : 1),
    luck: weapon.stats.beauty / (weapon.stats.beauty + HUNT.luckBeauty),
    ground: [at(top), ...ground.filter(g => g.y > top && g.y < bottom), at(bottom)],
    hero: { x: 360, y: top + (bottom - top) * 0.72, hp: HUNT.life, safe: 0, face: 1, aim: 0, moving: false, vx: 0, vy: 0 },
    swing: { on: false, t: 0, landed: false, target: 0 },
    wave: 0, phase: 'idle', mobs: [], marks: [], shots: [], drops: [], groups: [], groupIn: 0,
    hidden: [], toSpawn: 0, picked: [], t: 0, phaseT: 0, nextId: 1, events: [],
  };
}

function span(ground: HuntRun['ground'], y: number): { left: number; right: number } {
  let i = 1;
  while (i < ground.length - 1 && ground[i].y < y) i++;
  const [a, b] = [ground[i - 1], ground[i]];
  const k = min(1, max(0, (y - a.y) / (b.y - a.y)));
  return { left: a.left + (b.left - a.left) * k, right: a.right + (b.right - a.right) * k };
}

/** Keeps something on the open ground; `room` is how far from its edge. */
function keepIn(run: HuntRun, o: { x: number; y: number }, room: number): void {
  const g = run.ground;
  o.y = min(g[g.length - 1].y, max(g[0].y, o.y));
  let i = 1;
  while (i < g.length - 1 && g[i].y < o.y) i++;
  const k = (o.y - g[i - 1].y) / (g[i].y - g[i - 1].y || 1);
  const left = g[i - 1].left + (g[i].left - g[i - 1].left) * k + room;
  const right = g[i - 1].right + (g[i].right - g[i - 1].right) * k - room;
  o.x = left > right ? (left + right) / 2 : min(right, max(left, o.x));
}

/** A monster keeps to the ground too; a boss is tall, and stays far enough down for its head to be seen. */
function keepMob(run: HuntRun, m: Mob, o: { x: number; y: number }): void {
  if (m.is === 'boss') o.y = max(o.y, (run.ground[0].y * HUNT.bossTop) / HUNT.top);
  keepIn(run, o, m.is === 'boss' ? 95 : 10);
}

export const floorOf = (run: HuntRun): HuntFloor => HUNT.floors[run.floor - 1];
const bossWave = (run: HuntRun, wave: number): boolean => !!floorOf(run).boss && wave > floorOf(run).waves.length;
export const onBoss = (run: HuntRun): boolean => bossWave(run, run.wave);

/** Goes down to another floor: the ground is empty again, and a short rest gives some life back. */
export function toFloor(run: HuntRun, floor: number): void {
  run.hero.hp = min(HUNT.life, run.hero.hp + HUNT.floorHeal);
  run.floor = floor;
  run.wave = 0;
  run.phase = 'idle';
  run.mobs.length = run.marks.length = run.shots.length = run.drops.length = 0;
  run.groups = [];
  run.hidden = [];
  run.picked = [];
}

/** How many pieces a wave of this floor gives: the floor's share of the dungeon's, the later waves taking what is over. */
export function waveLoot(run: HuntRun, wave: number): number {
  const f = floorOf(run);
  const waves = f.waves.length + (f.boss ? 1 : 0);
  const total = Math.round(run.place.loot * f.loot) + run.extra;
  return Math.floor(total / waves) + (wave > waves - (total % waves) ? 1 : 0);
}

/** The loot of a wave: fixed in number, and better the deeper, the further in and the more beautiful the weapon. */
export function rollWaveLoot(run: HuntRun, wave: number, rng: Rng): string[] {
  const d = run.dungeon;
  const luck = min(HUNT.luckMax, run.luck + HUNT.luckPerFloor * (run.floor - 1) + HUNT.luckPerWave * (wave - 1));
  const of = (tier: number) => pick(BASE_MATERIALS.filter(m => m.tier === tier), rng).id;
  const loot = Array.from({ length: waveLoot(run, wave) }, () => {
    let tier = rollTier(d, rng);
    if (rng.next() < luck) tier = max(tier, rollTier(d, rng));
    // the lucky charm
    if (run.supplies.includes('charm')) for (let i = 0; i < SUPPLIES.charmRolls; i++) tier = max(tier, rollTier(d, rng));
    return of(tier);
  });
  if (run.prize && bossWave(run, wave)) loot[0] = of(max(...d.drops.map(([tier]) => tier)));
  return loot;
}

export function startWave(run: HuntRun, wave: number, rng: Rng): void {
  run.wave = wave;
  run.phase = 'fight';
  run.phaseT = 0;
  if (wave > 1) run.hero.hp = min(HUNT.life, run.hero.hp + HUNT.heal);
  run.events.length = run.mobs.length = run.marks.length = run.shots.length = run.drops.length = 0;
  run.picked = [];
  // the bag is worked out once a floor; at level 1 nothing is rolled
  if (wave === 1) {
    const more = Math.round(run.place.loot * floorOf(run).loot) * SHOP.bagPerLevel * (run.bag - 1);
    run.extra = more > 0 ? Math.floor(more) + (rng.next() < more - Math.floor(more) ? 1 : 0) : 0;
  }
  run.hidden = rollWaveLoot(run, wave, rng);
  run.swing.on = false;
  const f = floorOf(run);
  if (bossWave(run, wave)) {
    run.groups = [];
    run.toSpawn = 1;
    addMob(run, 'boss', rng);
  } else {
    run.groups = f.waves[wave - 1].slice();
    const elite = wave === f.waves.length ? f.elite : undefined;
    run.toSpawn = run.groups.reduce((sum, [a, b]) => sum + a + b, elite ? 1 : 0);
    nextGroup(run, rng);
    if (elite) addMob(run, elite, rng, true);
  }
}

function nextGroup(run: HuntRun, rng: Rng): void {
  const [a, b] = run.groups.shift()!;
  for (let i = 0; i < a; i++) addMob(run, 'a', rng);
  for (let i = 0; i < b; i++) addMob(run, 'b', rng);
  run.groupIn = HUNT.groupGap;
}

/** The monster as it is on this floor. */
function kindOf(run: HuntRun, is: MobId, elite: boolean): HuntMob {
  const base = run.place[is];
  const f = floorOf(run);
  const e = elite ? HUNT.elite : { hp: 1, body: 1, dmg: 1, speed: 1 };
  const dmg = f.dmg * e.dmg;
  const speed = f.speed * e.speed;
  return {
    ...base,
    hp: base.hp * f.hp * e.hp, body: base.body * e.body, speed: base.speed * speed,
    moves: base.moves.map(m => ({ ...m, dmg: Math.round(m.dmg * dmg), rest: m.rest / speed })),
  };
}

function addMob(run: HuntRun, is: MobId, rng: Rng, elite = false): void {
  const kind = kindOf(run, is, elite);
  const g = run.ground;
  const [top, bottom] = [g[0].y, g[g.length - 1].y];
  const spot = { x: 360, y: top + (bottom - top) * 0.2 };
  if (is !== 'boss') {
    // anywhere open that is not on top of him: the furthest of a few tries
    let best = -1;
    for (let i = 0; i < 6; i++) {
      const p = { x: 60 + rng.next() * 600, y: top + (bottom - top) * rng.next() * (kind.rooted ? 0.8 : 0.62) };
      keepIn(run, p, kind.body);
      let near = min(330, hypot(p.x - run.hero.x, p.y - run.hero.y));
      for (const m of run.mobs) near = min(near, hypot(p.x - m.x, p.y - m.y) * 1.6);
      if (near > best) [best, spot.x, spot.y] = [near, p.x, p.y];
    }
  }
  const hp = kind.hp * run.dungeon.power;
  const mob: Mob = {
    id: run.nextId++, is, kind, hp, max: hp, elite, x: spot.x, y: spot.y, kx: 0, ky: 0,
    state: 'walk', t: 0, of: 0, move: null, last: -1, cool: HUNT.firstWait + rng.next() * (is === 'boss' ? 0.4 : 1.6),
    aim: 0, fromX: 0, fromY: 0, midX: 0, midY: 0, toX: 0, toY: 0, face: spot.x > run.hero.x ? -1 : 1, angry: false, moving: false,
  };
  run.mobs.push(mob);
  run.toSpawn--;
  run.events.push({ type: 'spawn', id: mob.id });
}

/** Moves the fight on by one step. `input` is the stick, on the ground, at most 1 long. The events are of this step only. */
export function step(run: HuntRun, input: { dx: number; dy: number }, rng: Rng): HuntEvent[] {
  run.events.length = 0;
  if (run.phase !== 'fight' && run.phase !== 'down') return run.events;
  run.t += STEP;
  run.phaseT += STEP;
  walk(run, input);
  if (run.phase === 'fight') {
    strike(run, rng);
    for (let i = run.mobs.length - 1; i >= 0; i--) moveMob(run, run.mobs[i], rng);
    apart(run);
    runMarks(run);
  }
  runShots(run, rng);
  runDrops(run);

  if (run.hero.hp <= 0) {
    run.phase = 'beaten';
    run.events.push({ type: 'beaten' });
  } else if (run.phase === 'fight') {
    run.groupIn -= STEP;
    if (run.groups.length && (!run.mobs.length || run.groupIn <= 0)) nextGroup(run, rng);
    if (!run.mobs.length && !run.groups.length) {
      run.phase = 'down';
      run.phaseT = 0;
      run.marks.length = 0;
      run.shots = run.shots.filter(s => s.mine);
      run.events.push({ type: 'down' });
    }
  } else if (run.phase === 'down') {
    // the last pieces fly to him before the wave counts as cleared
    for (const d of run.drops) if (run.phaseT > 0.35) d.pulled = true;
    if (!run.drops.length && run.phaseT >= HUNT.clearSeconds) {
      run.phase = 'clear';
      run.events.push({ type: 'clear' });
    }
  }
  return run.events;
}

function walk(run: HuntRun, input: { dx: number; dy: number }): void {
  const h = run.hero;
  h.safe = max(0, h.safe - STEP);
  const long = hypot(input.dx, input.dy);
  const k = long > 1 ? 1 / long : 1;
  const speed = HUNT.speed * (run.swing.on && !run.swing.landed ? HUNT.swingSpeed : 1);
  const [x, y] = [h.x, h.y];
  h.moving = long > 0.12;
  if (h.moving) {
    h.x += input.dx * k * speed * STEP;
    h.y += input.dy * k * speed * STEP;
    if (!run.swing.on && Math.abs(input.dx) > 0.08) h.face = input.dx < 0 ? -1 : 1;
  }
  keepIn(run, h, 6);
  h.vx = (h.x - x) / STEP;
  h.vy = (h.y - y) / STEP;
}

/** From his middle to the monster's edge. */
const gapTo = (run: HuntRun, m: Mob): number => hypot(m.x - run.hero.x, m.y - run.hero.y) - m.kind.body;

function nearest(run: HuntRun, reach: number): Mob | null {
  let best: Mob | null = null;
  let gap = reach;
  for (const m of run.mobs) {
    const g = gapTo(run, m);
    if (g <= gap) [best, gap] = [m, g];
  }
  return best;
}

function strike(run: HuntRun, rng: Rng): void {
  const w = HUNT.weapon[run.weapon.recipe.type];
  const { swing, hero } = run;
  if (swing.on) {
    swing.t += STEP;
    if (!swing.landed) {
      const target = run.mobs.find(m => m.id === swing.target);
      if (target) aimAt(run, target);
      if (swing.t >= w.every * w.hit) {
        swing.landed = true;
        land(run, rng);
      }
    }
    if (swing.t < w.every) return;
    swing.on = false;
  }
  const target = nearest(run, w.reach);
  if (!target) return;
  swing.on = true;
  swing.t = 0;
  swing.landed = false;
  swing.target = target.id;
  aimAt(run, target);
  run.events.push({ type: 'swing', aim: hero.aim, seconds: w.every });
}

function aimAt(run: HuntRun, m: Mob): void {
  const h = run.hero;
  h.aim = Math.atan2(m.y - h.y, m.x - h.x);
  if (Math.abs(m.x - h.x) > 8) h.face = m.x < h.x ? -1 : 1;
}

function land(run: HuntRun, rng: Rng): void {
  const w = HUNT.weapon[run.weapon.recipe.type];
  const h = run.hero;
  const [ux, uy] = [cos(h.aim), sin(h.aim)];
  const crit = rng.next() < HUNT.critChance;
  const dmg = w.dmg * run.power * (1 + (rng.next() * 2 - 1) * HUNT.spread) * (crit ? HUNT.critMult : 1);
  if (w.shape === 'shot') {
    run.shots.push({ id: run.nextId++, mine: true, x: h.x + ux * 30, y: h.y + uy * 30, vx: ux * HUNT.arrowSpeed, vy: uy * HUNT.arrowSpeed, size: w.arc, dmg, left: HUNT.arrowPierce, hits: [], crit });
    run.events.push({ type: 'blow', aim: h.aim, x: h.x, y: h.y, hits: 0 });
    return;
  }
  // the hammer comes down on the ground in front of him
  const [sx, sy] = [h.x + ux * w.reach * 0.62, h.y + uy * w.reach * 0.62];
  const at = run.events.length;
  let hits = 0;
  for (let i = run.mobs.length - 1; i >= 0; i--) {
    const m = run.mobs[i];
    const [dx, dy] = [m.x - h.x, m.y - h.y];
    const body = m.kind.body;
    let on: boolean;
    if (w.shape === 'slam') on = hypot(m.x - sx, m.y - sy) <= w.arc + body * 0.8;
    else if (w.shape === 'line') {
      const along = dx * ux + dy * uy;
      on = along > -body && along - body <= w.reach + 12 && Math.abs(dx * uy - dy * ux) <= w.arc + body * 0.8;
    } else {
      const far = hypot(dx, dy);
      on = far - body <= w.reach + 12 && (far < body || Math.abs(turn(h.aim, Math.atan2(dy, dx))) <= w.arc + Math.asin(min(1, body / far)) * 0.7);
    }
    if (!on) continue;
    hits++;
    hurtMob(run, m, dmg, crit, w.shape === 'slam' ? Math.atan2(m.y - sy, m.x - sx) : h.aim, w.knock, w.stun, rng);
  }
  run.events.splice(at, 0, { type: 'blow', aim: h.aim, x: w.shape === 'slam' ? sx : h.x, y: w.shape === 'slam' ? sy : h.y, hits });
}

function hurtMob(run: HuntRun, m: Mob, dmg: number, crit: boolean, aim: number, knock: number, stun: boolean, rng: Rng): void {
  m.hp -= dmg;
  const dead = m.hp <= 0;
  run.events.push({ type: 'hit', id: m.id, x: m.x, y: m.y, amount: max(1, Math.round(dmg)), crit, edge: run.edge, aim, dead });
  if (dead) {
    kill(run, m, rng);
    return;
  }
  const push = m.is === 'boss' ? 0.08 : m.elite ? 0.25 : m.kind.rooted ? 0 : m.state === 'act' ? 0.3 : 1;
  m.kx += cos(aim) * knock * push * 4;
  m.ky += sin(aim) * knock * push * 4;
  if (stun && m.is !== 'boss' && !m.elite && m.state !== 'act') {
    // a hammer blow breaks off what it was about to do
    dropMarks(run, m.id);
    m.state = 'rest';
    m.t = 0;
    m.of = 0.45;
    m.cool = max(m.cool, 0.8);
  }
  if (m.is === 'boss' && !m.angry && m.hp < m.max * HUNT.rageAt) {
    m.angry = true;
    m.cool = min(m.cool, 0.5);
    run.events.push({ type: 'rage', id: m.id });
  }
}

const dropMarks = (run: HuntRun, by: number): void => {
  for (let i = run.marks.length - 1; i >= 0; i--) if (run.marks[i].by === by) run.marks.splice(i, 1);
};

function kill(run: HuntRun, m: Mob, rng: Rng): void {
  run.mobs.splice(run.mobs.indexOf(m), 1);
  dropMarks(run, m.id);
  // spread what is left over those still to fall; the last one drops the rest
  const others = run.mobs.length + run.toSpawn;
  let n = others ? 0 : run.hidden.length;
  if (others && run.hidden.length) {
    const share = run.hidden.length / (others + 1);
    n = Math.floor(share) + (rng.next() < share % 1 ? 1 : 0);
  }
  for (const item of run.hidden.splice(0, n)) {
    const [a, far] = [rng.next() * 2 * PI, 20 + rng.next() * 45];
    const drop: Drop = { id: run.nextId++, item, x: m.x + cos(a) * far, y: m.y + sin(a) * far, t: 0, pulled: false };
    keepIn(run, drop, 0);
    run.drops.push(drop);
    run.events.push({ type: 'drop', drop });
  }
}

function hurtHero(run: HuntRun, dmg: number): boolean {
  const h = run.hero;
  if (h.safe > 0 || h.hp <= 0) return false;
  dmg = Math.round(dmg * HUNT.weapon[run.weapon.recipe.type].guard * (run.supplies.includes('salve') ? SUPPLIES.salveDamage : 1));
  h.hp = max(0, h.hp - dmg);
  h.safe = HUNT.safeSeconds;
  run.events.push({ type: 'hurt', x: h.x, y: h.y, amount: dmg });
  if (run.potion && h.hp > 0 && h.hp < SUPPLIES.potion.under) {
    run.potion = false;
    const amount = min(HUNT.life - h.hp, SUPPLIES.potion.heal);
    h.hp += amount;
    run.events.push({ type: 'heal', x: h.x, y: h.y, amount });
  }
  return true;
}

function moveMob(run: HuntRun, m: Mob, rng: Rng): void {
  const h = run.hero;
  const speed = m.kind.speed * (m.angry ? HUNT.rageSpeed : 1);
  m.x += m.kx * STEP;
  m.y += m.ky * STEP;
  m.kx *= 0.86;
  m.ky *= 0.86;
  m.t += STEP;
  m.cool -= STEP;
  m.moving = false;
  const [dx, dy] = [h.x - m.x, h.y - m.y];
  const far = hypot(dx, dy) || 1;

  if (m.state === 'walk') {
    if (Math.abs(dx) > 14) m.face = dx < 0 ? -1 : 1;
    if (m.cool <= 0) begin(run, m, far, rng);
    if (m.state === 'walk' && !m.kind.rooted) {
      const off = far - m.kind.keep;
      // inside its favourite distance it circles; too close, it backs away slowly
      const go = off > 12 ? 1 : off < -50 && m.is !== 'boss' ? -0.5 : 0;
      // each comes in from its own side, straightening out as it gets there
      const lean = go === 1 && m.is !== 'boss' ? ((m.id % 5) - 2) * HUNT.approach * min(1, off / 160) : 0;
      const [wx, wy] = [dx * cos(lean) - dy * sin(lean), dx * sin(lean) + dy * cos(lean)];
      const round = go === 1 || m.is === 'boss' ? 0 : (m.id % 2 ? 1 : -1) * 0.45;
      if (go || round) {
        m.x += ((wx * go - dy * round) / far) * speed * STEP;
        m.y += ((wy * go + dx * round) / far) * speed * STEP;
        m.moving = true;
      }
    }
  } else if (m.state === 'wind') {
    const move = m.move!;
    if (move.kind === 'leap') {
      // off the ground for the last part of the warning, down as it ends
      const k = max(0, (m.t / m.of - 0.5) * 2);
      m.x = m.fromX + (m.toX - m.fromX) * k;
      m.y = m.fromY + (m.toY - m.fromY) * k;
    }
    if (m.t >= m.of) act(run, m, move, rng);
  } else if (m.state === 'act') {
    const k = min(1, m.t / m.of);
    if (m.move!.kind === 'swoop') {
      m.x = (1 - k) ** 2 * m.fromX + 2 * k * (1 - k) * m.midX + k * k * m.toX;
      m.y = (1 - k) ** 2 * m.fromY + 2 * k * (1 - k) * m.midY + k * k * m.toY;
    } else {
      m.x = m.fromX + (m.toX - m.fromX) * k;
      m.y = m.fromY + (m.toY - m.fromY) * k;
    }
    if (hypot(h.x - m.x, h.y - m.y) < max(m.kind.body, m.move!.size ?? 0) * 0.8 + HUNT.body * 0.7) hurtHero(run, m.move!.dmg);
    if (k >= 1) rest(m);
  } else if (m.t >= m.of) {
    m.state = 'walk';
    m.t = 0;
  }
  if (!(m.kind.fly && m.state === 'act')) keepMob(run, m, m);
}

function rest(m: Mob): void {
  const wait = m.move!.rest * (m.angry ? HUNT.rageRest : 1);
  m.state = 'rest';
  m.t = 0;
  m.of = wait * 0.45;
  m.cool = wait;
}

function mark(run: HuntRun, m: Mob, shape: Mark['shape'], x: number, y: number, life: number, more: Partial<Mark>): void {
  run.marks.push({ id: run.nextId++, by: m.id, shape, x, y, size: 0, inner: 0, len: 0, aim: 0, t: 0, life, dmg: m.move!.dmg, ...more });
}

/** Picks an attack that reaches him, and shows its warning. */
function begin(run: HuntRun, m: Mob, far: number, rng: Rng): void {
  const moves = m.kind.moves;
  let n = Math.floor(rng.next() * moves.length);
  for (let i = 0; i < moves.length && (moves[n].range < far || (n === m.last && moves.length > 1)); i++) n = (n + 1) % moves.length;
  const move = moves[n];
  if (move.range < far) return;
  const h = run.hero;
  const wind = m.is === 'boss' ? max(HUNT.markMin, move.wind * (m.angry ? HUNT.rageWind : 1)) : move.wind;
  const count = (move.n ?? 1) + (m.angry ? move.more ?? 0 : 0);
  const size = move.size ?? 0;
  m.last = n;
  m.move = move;
  m.state = 'wind';
  m.t = 0;
  m.of = wind;
  m.aim = Math.atan2(h.y - m.y, h.x - m.x);
  m.fromX = m.x;
  m.fromY = m.y;
  if (move.kind === 'dash') {
    mark(run, m, 'line', m.x, m.y, wind, { aim: m.aim, len: move.len!, size, dmg: 0 });
  } else if (move.kind === 'slam') {
    const out = min(far, m.kind.body + size * 0.45);
    mark(run, m, 'circle', m.x + cos(m.aim) * out, m.y + sin(m.aim) * out, wind, { size });
  } else if (move.kind === 'leap') {
    m.toX = h.x;
    m.toY = h.y;
    mark(run, m, 'circle', h.x, h.y, wind, { size });
  } else if (move.kind === 'drop') {
    for (let i = 0; i < count; i++) {
      // the first under his feet, the rest around him, one after the other
      const [a, r] = [rng.next() * 2 * PI, i ? 70 + rng.next() * 190 : 0];
      const p = { x: h.x + cos(a) * r, y: h.y + sin(a) * r };
      if (i) keepIn(run, p, 0);
      mark(run, m, 'circle', p.x, p.y, wind + i * 0.13, { size });
    }
  } else if (move.kind === 'lines') {
    for (let i = 0; i < count; i++) mark(run, m, 'line', m.x, m.y, wind, { aim: m.aim + (i - (count - 1) / 2) * (move.spread ?? 0), len: move.len!, size });
  } else if (move.kind === 'ring') {
    mark(run, m, 'ring', m.x, m.y, wind, { size, inner: move.inner! });
  }
  run.events.push({ type: 'warn', id: m.id, kind: move.kind });
}

/** The warning is over. Marks strike by themselves. */
function act(run: HuntRun, m: Mob, move: HuntMove, rng: Rng): void {
  const h = run.hero;
  run.events.push({ type: 'act', id: m.id, kind: move.kind });
  if (move.kind === 'dash' || move.kind === 'swoop') {
    m.state = 'act';
    m.t = 0;
    m.fromX = m.x;
    m.fromY = m.y;
    if (move.kind === 'dash') {
      m.toX = m.x + cos(m.aim) * move.len!;
      m.toY = m.y + sin(m.aim) * move.len!;
      const end = { x: m.toX, y: m.toY };
      keepMob(run, m, end);
      // stops where the open ground does, still on its line
      const part = min(1, max(0.25, hypot(end.x - m.x, end.y - m.y) / move.len!));
      m.toX = m.x + (m.toX - m.x) * part;
      m.toY = m.y + (m.toY - m.y) * part;
      m.of = (move.len! * part) / move.speed!;
    } else {
      // a curve that passes through where he stands now and ends off to the side
      const aim = Math.atan2(h.y - m.y, h.x - m.x) + (rng.next() < 0.5 ? 0.55 : -0.55);
      const k = 0.55;
      m.toX = h.x + cos(aim) * 210;
      m.toY = h.y + sin(aim) * 210;
      m.midX = (h.x - (1 - k) ** 2 * m.x - k * k * m.toX) / (2 * k * (1 - k));
      m.midY = (h.y - (1 - k) ** 2 * m.y - k * k * m.toY) / (2 * k * (1 - k));
      m.of = (hypot(h.x - m.x, h.y - m.y) + 210) / move.speed!;
      m.face = m.toX < m.x ? -1 : 1;
    }
    return;
  }
  if (move.kind === 'shots') {
    const count = (move.n ?? 1) + (m.angry ? move.more ?? 0 : 0);
    const aim = Math.atan2(h.y - m.y, h.x - m.x);
    for (let i = 0; i < count; i++) {
      const a = aim + (count > 1 ? (i / (count - 1) - 0.5) * (move.spread ?? 0) : 0);
      run.shots.push({
        id: run.nextId++, mine: false, x: m.x + cos(a) * m.kind.body, y: m.y + sin(a) * m.kind.body,
        vx: cos(a) * move.speed!, vy: sin(a) * move.speed!, size: move.size!, dmg: move.dmg, left: 1, hits: [], crit: false,
        safe: m.is === 'boss' ? HUNT.shotSafe : 0,
      });
    }
  }
  rest(m);
}

/** They do not stand in one another, and leave room between, so that each can be told apart. */
function apart(run: HuntRun): void {
  const { mobs } = run;
  for (let i = 0; i < mobs.length; i++) {
    for (let j = i + 1; j < mobs.length; j++) {
      const [a, b] = [mobs[i], mobs[j]];
      if (a.state === 'act' || b.state === 'act') continue;
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      // the screen shortens y and the figures stand tall: one above another needs more room than side by side
      const d = hypot(dx, dy * 0.8) || 1;
      const boss = a.is === 'boss' || b.is === 'boss';
      const over = (a.kind.body + b.kind.body) * (boss ? 0.95 : HUNT.spacing) - d;
      if (over <= 0) continue;
      const push = (over * 0.08) / d;
      if (!a.kind.rooted) { a.x -= dx * push; a.y -= dy * push; }
      if (!b.kind.rooted) { b.x += dx * push; b.y += dy * push; }
    }
  }
}

/** Whether a mark would touch someone standing at x, y. */
export function inMark(k: Mark, x: number, y: number, body = HUNT.body): boolean {
  const [dx, dy] = [x - k.x, y - k.y];
  if (k.shape === 'line') {
    const along = dx * cos(k.aim) + dy * sin(k.aim);
    return along > -body && along < k.len + body * 0.5 && Math.abs(dx * sin(k.aim) - dy * cos(k.aim)) < k.size + body * 0.5;
  }
  const d = hypot(dx, dy);
  return d < k.size + body * 0.4 && d > k.inner - body * 0.4;
}

function runMarks(run: HuntRun): void {
  for (let i = 0; i < run.marks.length; i++) {
    const k = run.marks[i];
    k.t += STEP;
    if (k.t < k.life) continue;
    run.marks.splice(i--, 1);
    if (!k.dmg) continue;
    run.events.push({ type: 'blast', mark: k });
    if (inMark(k, run.hero.x, run.hero.y)) hurtHero(run, k.dmg);
  }
}

function runShots(run: HuntRun, rng: Rng): void {
  const { shots, hero, ground } = run;
  const [top, bottom] = [ground[0].y - 260, ground[ground.length - 1].y + 260];
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i];
    s.x += s.vx * STEP;
    s.y += s.vy * STEP;
    let gone = s.x < -40 || s.x > 760 || s.y < top || s.y > bottom;
    if (s.mine) {
      for (let j = run.mobs.length - 1; j >= 0 && !gone; j--) {
        const m = run.mobs[j];
        if (s.hits.includes(m.id) || hypot(m.x - s.x, m.y - s.y) > m.kind.body + s.size) continue;
        s.hits.push(m.id);
        hurtMob(run, m, s.dmg, s.crit, Math.atan2(s.vy, s.vx), HUNT.weapon.bow.knock, false, rng);
        s.dmg *= HUNT.arrowLater;
        gone = --s.left <= 0;
      }
    } else if (s.safe! > 0) s.safe! -= hypot(s.vx, s.vy) * STEP;
    else if (hypot(hero.x - s.x, hero.y - s.y) < s.size + HUNT.body * 0.7) gone = hurtHero(run, s.dmg);
    if (gone) shots.splice(i, 1);
  }
}

function runDrops(run: HuntRun): void {
  const h = run.hero;
  for (let i = run.drops.length - 1; i >= 0; i--) {
    const d = run.drops[i];
    d.t += STEP;
    const [dx, dy] = [h.x - d.x, h.y - d.y];
    const far = hypot(dx, dy);
    if (!d.pulled && d.t > 0.4 && far < HUNT.magnet) d.pulled = true;
    if (!d.pulled) continue;
    const go = HUNT.magnetSpeed * STEP;
    if (far <= go + 16) {
      run.drops.splice(i, 1);
      run.picked.push(d.item);
      run.events.push({ type: 'pick', item: d.item, x: h.x, y: h.y });
    } else {
      d.x += (dx / far) * go;
      d.y += (dy / far) * go;
    }
  }
}
