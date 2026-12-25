/**
 * The fight of a hunt, as rules only: the screen draws `HuntRun` and the events, the tests and the bot play the same
 * thing. Everything lies on flat ground, `x` across and `y` down; the screen shows `y` shortened by HUNT.tilt.
 * A floor is one run: a map of rooms (huntMap.ts), each with a sleeping pack, and the lair, sealed until enough packs
 * are cleared. Walking into it stops everything (`meet`) until the screen calls beginLair.
 * `step` changes the run in place: at 60 steps a second there is nothing left over to clear up.
 */
import { EXPEDITION, HUNT, SHOP, SUPPLIES } from './config';
import { BASE_MATERIALS, HUNTS, dungeon } from './data';
import { BEATS, rollTier } from './expedition';
import { type HuntMap, free, inside, keepOn, makeMap, route, sees, way } from './huntMap';
import { pick } from './rng';
import type { Dungeon, HuntFloor, HuntMob, HuntMove, HuntPlace, Rng, Supply, Weapon } from './types';

export const STEP = 1 / 60;

export type MobId = 'a' | 'b' | 'boss';
export interface Mob {
  id: number;
  /** 'boss' is the master of the lair: the boss, or the miniboss (`elite`). */
  is: MobId; kind: HuntMob; hp: number; max: number;
  pack: number; elite?: boolean; champion?: boolean;
  /** Asleep it strays about its home and harms nobody. */
  awake: boolean; homeX: number; homeY: number;
  /** Whether it sees him, and where it walks when it does not. */
  sight: boolean; goX: number; goY: number;
  /** Seconds left of what his weapon's element does to it; `tick` counts to the next harm. */
  burn: number; poison: number; slow: number; tick: number;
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
export interface Drop { id: number; pack: number; item: string; x: number; y: number; t: number; pulled: boolean }

/** The monsters of one room. `hidden` is the loot still inside them, `loot` all of it; `hold`: seconds it will not give up. */
export interface Pack { id: number; room: number; lair: boolean; champion: boolean; awake: boolean; cleared: boolean; left: number; hidden: string[]; loot: string[]; hold: number }
/** The stick, on the ground, at most 1 long. */
export interface Input { dx: number; dy: number; roll?: boolean }

export type HuntEvent =
  | { type: 'swing'; aim: number; seconds: number }
  | { type: 'blow'; aim: number; x: number; y: number; hits: number }
  | { type: 'hit'; id: number; x: number; y: number; amount: number; crit: boolean; edge: -1 | 0 | 1; aim: number; dead: boolean; by?: 'burn' | 'poison' }
  | { type: 'hurt'; x: number; y: number; amount: number }
  | { type: 'heal'; x: number; y: number; amount: number; by: 'potion' | 'holy' | 'pack' }
  | { type: 'warn'; id: number; kind: HuntMove['kind'] }
  | { type: 'act'; id: number; kind: HuntMove['kind'] }
  | { type: 'blast'; mark: Mark }
  | { type: 'wake'; pack: number }
  /** `n`: packs cleared on this floor; `loot`: all that is his now, to be saved at once. */
  | { type: 'pack'; pack: number; n: number; last: boolean; loot: string[] }
  | { type: 'unseal' }
  | { type: 'meet'; id: number }
  | { type: 'roll'; dx: number; dy: number }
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
  map: HuntMap; packs: Pack[];
  hero: { x: number; y: number; hp: number; safe: number; face: number; aim: number; moving: boolean; vx: number; vy: number;
    /** t > 0 while rolling; `cool` seconds until the next. */
    roll: { t: number; cool: number; dx: number; dy: number } };
  /** The blow he is in the middle of; `t` counts up to `every`. */
  swing: { on: boolean; t: number; landed: boolean; target: number };
  /** What he carries, and whether the potion is still full. */
  supplies: readonly Supply[]; potion: boolean;
  /** The floor he is on, 1 at the top, and whether its boss has the sure best piece for him. */
  floor: number; prize: boolean;
  /** The level of his bag, and the pieces it adds on this floor. */
  bag: number; extra: number;
  /** Packs cleared, and how many open the lair. `locked`: he fights in the lair, and neither he nor its pack can leave. */
  cleared: number; need: number; sealed: boolean; locked: boolean;
  /** The rooms he has been in. */
  seen: boolean[];
  phase: 'idle' | 'fight' | 'meet' | 'down' | 'clear' | 'beaten';
  mobs: Mob[]; marks: Mark[]; shots: Shot[]; drops: Drop[];
  /** What he has picked up from packs not cleared yet. */
  picked: string[];
  t: number; phaseT: number; nextId: number;
  events: HuntEvent[];
}

const { cos, sin, hypot, max, min, PI } = Math;
export const turn = (a: number, b: number): number => {
  const d = (b - a) % (2 * PI);
  return d > PI ? d - 2 * PI : d < -PI ? d + 2 * PI : d;
};

export function createRun(dungeonId: string, weapon: Weapon, supplies: readonly Supply[] = [], floor = 1, bag = 1): HuntRun {
  const d = dungeon(dungeonId);
  const edge = !weapon.element ? 0 : BEATS[weapon.element] === d.element ? 1 : BEATS[d.element] === weapon.element ? -1 : 0;
  return {
    place: HUNTS[dungeonId], dungeon: d, weapon, edge, supplies, potion: supplies.includes('potion'), floor, prize: true, bag, extra: 0,
    power: weapon.stats.power * (edge > 0 ? EXPEDITION.elementWin : edge < 0 ? EXPEDITION.elementLose : 1),
    luck: weapon.stats.beauty / (weapon.stats.beauty + HUNT.luckBeauty),
    map: { w: HUNT.map.w, h: HUNT.map.h, rooms: [], halls: [], start: 0, lair: 0 }, packs: [],
    hero: { x: 0, y: 0, hp: HUNT.life, safe: 0, face: 1, aim: 0, moving: false, vx: 0, vy: 0, roll: { t: 0, cool: 0, dx: 0, dy: 0 } },
    swing: { on: false, t: 0, landed: false, target: 0 },
    cleared: 0, need: 0, sealed: true, locked: false, seen: [], phase: 'idle', mobs: [], marks: [], shots: [], drops: [],
    picked: [], t: 0, phaseT: 0, nextId: 1, events: [],
  };
}

export const floorOf = (run: HuntRun): HuntFloor => HUNT.floors[run.floor - 1];
/** Whether he faces the boss or the miniboss. */
export const onBoss = (run: HuntRun): boolean => (run.locked || run.phase === 'meet') && (!!floorOf(run).boss || !!floorOf(run).elite);

/** Keeps something on the walkable ground: `lair` in the lair, otherwise out of it. */
function keep(run: HuntRun, o: { x: number; y: number }, body: number, lair: boolean): void {
  keepOn(run.map, o, body);
  const l = run.map.rooms[run.map.lair];
  const d = hypot(o.x - l.x, o.y - l.y) || 1;
  const r = lair ? min(d, l.r - body) : max(d, l.r + HUNT.wall);
  if (r === d) return;
  o.x = l.x + ((o.x - l.x) / d) * r;
  o.y = l.y + ((o.y - l.y) / d) * r;
  // out of the lair there is only its hall
  if (!lair) keepOn(run.map, o, body);
}
const wallOf = (m: Mob): number => (m.is === 'boss' ? m.kind.body : min(m.kind.body, 40));
const keepMob = (run: HuntRun, m: Mob, o: { x: number; y: number }): void => keep(run, o, wallOf(m), run.packs[m.pack].lair);
/** In the lair he fights only its pack, and outside never that one. */
const open = (run: HuntRun, m: Mob): boolean => run.locked === run.packs[m.pack].lair;

/** Makes the floor and all that is on it, and sets him at its start. A short rest gives some life back after a floor. */
export function startFloor(run: HuntRun, floor: number, rng: Rng): void {
  const h = run.hero;
  if (run.phase === 'clear') h.hp = min(HUNT.life, h.hp + HUNT.floorHeal);
  run.floor = floor;
  run.map = makeMap(rng, floor);
  run.phase = 'fight';
  run.phaseT = 0;
  run.cleared = 0;
  run.sealed = true;
  run.locked = false;
  run.events.length = run.mobs.length = run.marks.length = run.shots.length = run.drops.length = run.picked.length = 0;
  run.swing.on = false;
  const { rooms, start } = run.map;
  run.seen = rooms.map(r => r.id === start);
  Object.assign(h, { x: rooms[start].x, y: rooms[start].y, vx: 0, vy: 0, moving: false, safe: 0, roll: { t: 0, cool: 0, dx: 0, dy: 0 } });
  // what the bag adds, once a floor; at level 1 nothing is rolled
  const more = Math.round(run.place.loot * floorOf(run).loot) * SHOP.bagPerLevel * (run.bag - 1);
  run.extra = more > 0 ? Math.floor(more) + (rng.next() < more - Math.floor(more) ? 1 : 0) : 0;
  const f = floorOf(run);
  run.packs = rooms.filter(r => r.kind !== 'start').map((r, id) => {
    const lair = r.kind === 'lair';
    return { id, room: r.id, lair, champion: r.kind === 'side' || (lair && !f.boss && !f.elite), awake: false, cleared: false, left: 0, hidden: [], loot: [], hold: 0 };
  });
  run.need = Math.ceil((run.packs.length - 1) * HUNT.need);
  const counts = lootCounts(run);
  for (const p of run.packs) {
    p.loot = rollLoot(run, p, counts[p.id], rng);
    p.hidden = p.loot.slice();
    fill(run, p, rng);
  }
}

/** The screen calls this when the cutscene is over: the fight in the lair begins. */
export function beginLair(run: HuntRun): void {
  if (run.phase !== 'meet') return;
  run.phase = 'fight';
  run.locked = true;
  const p = run.packs.find(x => x.lair)!;
  p.awake = true;
  run.mobs.filter(m => m.pack === p.id).forEach((m, i) => {
    m.awake = true;
    m.cool = HUNT.firstWait + i * 0.3;
  });
}

/** How many pieces each pack of this floor holds: the floor's share of the dungeon's, most of it beside the way and in the lair. */
export function lootCounts(run: HuntRun): number[] {
  const total = Math.round(run.place.loot * floorOf(run).loot) + run.extra;
  const weights = run.packs.map(p => HUNT.lootWeight[run.map.rooms[p.room].kind as keyof typeof HUNT.lootWeight]);
  const sum = weights.reduce((a, b) => a + b, 0);
  const counts = weights.map(w => Math.floor((total * w) / sum));
  // what is over goes where the most is missing, to the lair first
  const missing = run.packs.map(p => ({ p, by: (total * weights[p.id]) / sum - counts[p.id] + (p.lair ? 1 : 0) }));
  missing.sort((a, b) => b.by - a.by);
  for (let i = 0, left = total - counts.reduce((a, b) => a + b, 0); i < left; i++) counts[missing[i % missing.length].p.id]++;
  return counts;
}

/** The loot of a pack: better the deeper, the further in and the more beautiful the weapon. */
export function rollLoot(run: HuntRun, pack: Pack, n: number, rng: Rng): string[] {
  const d = run.dungeon;
  const rooms = route(run.map, run.map.start, pack.room).length - 2;
  const luck = min(HUNT.luckMax, run.luck + HUNT.luckPerFloor * (run.floor - 1) + HUNT.luckPerRoom * rooms);
  const of = (tier: number) => pick(BASE_MATERIALS.filter(m => m.tier === tier), rng).id;
  const loot = Array.from({ length: n }, () => {
    let tier = rollTier(d, rng);
    if (rng.next() < luck) tier = max(tier, rollTier(d, rng));
    // the lucky charm
    if (run.supplies.includes('charm')) for (let i = 0; i < SUPPLIES.charmRolls; i++) tier = max(tier, rollTier(d, rng));
    return of(tier);
  });
  if (run.prize && pack.lair && floorOf(run).boss && n) loot[0] = of(max(...d.drops.map(([tier]) => tier)));
  return loot;
}

/** The monster as it is on this floor. */
function kindOf(run: HuntRun, is: MobId, strong: 'elite' | 'champion' | null): HuntMob {
  const base = run.place[is];
  const f = floorOf(run);
  const e = strong ? HUNT[strong] : { hp: 1, body: 1, dmg: 1, speed: 1 };
  const { mini } = run.place;
  const times = strong === 'elite' ? mini.times : 1;
  const dmg = f.dmg * e.dmg * times;
  const speed = f.speed * e.speed;
  const moves = strong === 'elite' ? [...run.place[f.elite!].moves, base.moves[mini.move]] : base.moves;
  return {
    ...base,
    hp: base.hp * f.hp * e.hp * times, body: base.body * e.body, speed: base.speed * speed,
    moves: moves.map(m => ({ ...m, dmg: Math.round(m.dmg * dmg), rest: m.rest / speed })),
  };
}

/** Puts the monsters of a pack into its room, standing apart. */
function fill(run: HuntRun, p: Pack, rng: Rng): void {
  const f = floorOf(run);
  const room = run.map.rooms[p.room];
  if (p.lair && (f.boss || f.elite)) {
    addMob(run, p, 'boss', room.x, room.y - room.r * 0.25, rng);
    return;
  }
  const n = f.pack[0] + Math.floor(rng.next() * (f.pack[1] - f.pack[0] + 1));
  const turned = rng.next() * 2 * PI;
  for (let i = 0; i < n; i++) {
    // the champion in the middle, the others in a ring around it
    const middle = p.champion && i === 0;
    const a = turned + ((i + rng.next() * 0.4) / (p.champion ? n - 1 : n)) * 2 * PI;
    const far = middle ? 0 : room.r * (0.45 + rng.next() * 0.25);
    addMob(run, p, middle || rng.next() < f.b ? 'b' : 'a', room.x + cos(a) * far, room.y + sin(a) * far, rng, middle);
  }
}

function addMob(run: HuntRun, p: Pack, is: MobId, x: number, y: number, rng: Rng, champion = false): void {
  const elite = is === 'boss' && !floorOf(run).boss;
  const kind = kindOf(run, is, elite ? 'elite' : champion ? 'champion' : null);
  const hp = kind.hp * run.dungeon.power;
  const m: Mob = {
    id: run.nextId++, is, kind, hp, max: hp, pack: p.id, elite, champion, x, y, kx: 0, ky: 0,
    awake: false, homeX: x, homeY: y, sight: false, goX: x, goY: y, burn: 0, poison: 0, slow: 0, tick: 0,
    state: 'walk', t: 0, of: 0, move: null, last: -1, cool: rng.next() * 3,
    aim: 0, fromX: 0, fromY: 0, midX: 0, midY: 0, toX: 0, toY: 0, face: rng.next() < 0.5 ? -1 : 1, angry: false, moving: false,
  };
  keepMob(run, m, m);
  [m.homeX, m.homeY] = [m.x, m.y];
  run.mobs.push(m);
  p.left++;
}

function wake(run: HuntRun, p: Pack, rng: Rng): void {
  p.hold = HUNT.holdSeconds;
  if (p.awake || p.cleared) return;
  p.awake = true;
  for (const m of run.mobs) if (m.pack === p.id) {
    m.awake = true;
    m.sight = false;
    [m.goX, m.goY] = [m.x, m.y];
    m.cool = HUNT.firstWait + rng.next() * 1.6;
  }
  run.events.push({ type: 'wake', pack: p.id });
}

/** It gives up and walks home. */
function sleep(run: HuntRun, p: Pack): void {
  p.awake = false;
  for (const m of run.mobs) if (m.pack === p.id) {
    dropMarks(run, m.id);
    Object.assign(m, { awake: false, state: 'walk', t: 0, cool: 0, sight: false, goX: m.homeX, goY: m.homeY });
  }
}

/** The number of the step, for what need not be looked at every time. */
const tickOf = (run: HuntRun): number => Math.round(run.t / STEP);

function runPacks(run: HuntRun, rng: Rng): void {
  if (run.locked) return;
  const h = run.hero;
  for (const p of run.packs) {
    if (p.lair || p.cleared) continue;
    const room = run.map.rooms[p.room];
    const far = hypot(room.x - h.x, room.y - h.y);
    if (p.awake) {
      p.hold -= STEP;
      if (far > HUNT.homeAt && p.hold <= 0) sleep(run, p);
    } else if (far < HUNT.homeAt * 0.9 && (tickOf(run) + p.id) % 6 === 0) {
      if (run.mobs.some(m => m.pack === p.id && hypot(m.x - h.x, m.y - h.y) < HUNT.wakeAt && sees(run.map, m, h))) wake(run, p, rng);
    }
  }
}

/** The last of a pack has fallen: its loot is his, wherever it lies. */
function finish(run: HuntRun, p: Pack): void {
  p.cleared = true;
  p.awake = false;
  run.cleared++;
  const loot = p.loot.slice();
  const lying = run.drops.filter(d => d.pack === p.id).map(d => d.item);
  for (const item of loot) {
    const at = lying.indexOf(item);
    if (at >= 0) lying.splice(at, 1);
    else run.picked.splice(run.picked.indexOf(item), 1);
  }
  // nothing he has picked up is lost with the floor done
  if (p.lair) loot.push(...run.picked.splice(0));
  run.events.push({ type: 'pack', pack: p.id, n: run.cleared, last: p.lair, loot });
  if (p.lair) {
    run.phase = 'down';
    run.phaseT = 0;
    run.marks.length = 0;
    run.shots = run.shots.filter(s => s.mine);
    run.drops = run.drops.filter(d => run.packs[d.pack].cleared);
    run.events.push({ type: 'down' });
    return;
  }
  for (const d of run.drops) if (d.pack === p.id) d.pulled = true;
  heal(run, HUNT.heal, 'pack');
  if (run.sealed && run.cleared >= run.need) {
    run.sealed = false;
    run.events.push({ type: 'unseal' });
  }
}

function heal(run: HuntRun, most: number, by: 'potion' | 'holy' | 'pack'): void {
  const h = run.hero;
  const amount = min(HUNT.life - h.hp, most);
  if (amount <= 0) return;
  h.hp += amount;
  run.events.push({ type: 'heal', x: h.x, y: h.y, amount, by });
}

/** He has walked into the open lair. */
function meet(run: HuntRun): void {
  for (const p of run.packs) if (p.awake) sleep(run, p);
  run.marks.length = run.shots.length = 0;
  run.swing.on = false;
  run.hero.moving = false;
  run.hero.roll.t = 0;
  run.phase = 'meet';
  const lair = run.mobs.filter(m => run.packs[m.pack].lair);
  run.events.push({ type: 'meet', id: (lair.find(m => m.is === 'boss' || m.champion) ?? lair[0]).id });
}

/** Moves the fight on by one step. The events are of this step only. */
export function step(run: HuntRun, input: Input, rng: Rng): HuntEvent[] {
  run.events.length = 0;
  if (run.phase !== 'fight' && run.phase !== 'down') return run.events;
  run.t += STEP;
  run.phaseT += STEP;
  const h = run.hero;
  walk(run, input);
  if (run.phase === 'fight') {
    runPacks(run, rng);
    strike(run, rng);
    suffer(run, rng);
    const near = run.mobs.filter(m => m.awake || hypot(m.x - h.x, m.y - h.y) < HUNT.stirAt);
    for (const m of near) moveMob(run, m, rng);
    apart(run, near);
    runMarks(run);
  }
  runShots(run, rng);
  runDrops(run);

  if (h.hp <= 0) {
    run.phase = 'beaten';
    run.events.push({ type: 'beaten' });
  } else if (run.phase === 'fight') {
    for (const p of run.packs) if (!p.left && !p.cleared) finish(run, p);
    const l = run.map.rooms[run.map.lair];
    if (!run.sealed && !run.locked && hypot(h.x - l.x, h.y - l.y) < l.r - HUNT.meetIn) meet(run);
  } else {
    // the last pieces fly to him before the floor counts as cleared
    for (const d of run.drops) if (run.phaseT > 0.35) d.pulled = true;
    if (!run.drops.length && run.phaseT >= HUNT.clearSeconds) {
      run.phase = 'clear';
      run.events.push({ type: 'clear' });
    }
  }
  return run.events;
}

function walk(run: HuntRun, input: Input): void {
  const h = run.hero;
  const { roll } = h;
  h.safe = max(0, h.safe - STEP);
  roll.cool = max(0, roll.cool - STEP);
  const long = hypot(input.dx, input.dy);
  const [x, y] = [h.x, h.y];
  h.moving = long > 0.12;
  if (input.roll && roll.cool <= 0 && roll.t <= 0 && run.phase === 'fight') {
    roll.t = HUNT.roll.seconds;
    roll.cool = HUNT.roll.every;
    // where the stick points, or the way he looks
    [roll.dx, roll.dy] = h.moving ? [input.dx / long, input.dy / long] : [h.face, 0];
    if (Math.abs(roll.dx) > 0.08) h.face = roll.dx < 0 ? -1 : 1;
    run.swing.on = false;
    run.events.push({ type: 'roll', dx: roll.dx, dy: roll.dy });
  }
  if (roll.t > 0) {
    const go = (HUNT.roll.length / HUNT.roll.seconds) * min(STEP, roll.t);
    roll.t = max(0, roll.t - STEP);
    h.x += roll.dx * go;
    h.y += roll.dy * go;
    h.moving = true;
  } else if (h.moving) {
    const go = ((HUNT.speed * (run.swing.on && !run.swing.landed ? HUNT.swingSpeed : 1)) / max(1, long)) * STEP;
    h.x += input.dx * go;
    h.y += input.dy * go;
    if (!run.swing.on && Math.abs(input.dx) > 0.08) h.face = input.dx < 0 ? -1 : 1;
  }
  if (run.sealed || run.locked) keep(run, h, HUNT.wall, run.locked);
  else keepOn(run.map, h, HUNT.wall);
  h.vx = (h.x - x) / STEP;
  h.vy = (h.y - y) / STEP;
  for (const r of run.map.rooms) if (!run.seen[r.id] && hypot(r.x - h.x, r.y - h.y) < r.r) run.seen[r.id] = true;
}

/** From his middle to the monster's edge. */
const gapTo = (run: HuntRun, m: Mob): number => hypot(m.x - run.hero.x, m.y - run.hero.y) - m.kind.body;

function nearest(run: HuntRun, reach: number): Mob | null {
  let best: Mob | null = null;
  let gap = reach;
  for (const m of run.mobs) {
    const g = gapTo(run, m);
    if (g <= gap && open(run, m) && sees(run.map, run.hero, m)) [best, gap] = [m, g];
  }
  return best;
}

function strike(run: HuntRun, rng: Rng): void {
  const w = HUNT.weapon[run.weapon.recipe.type];
  const { swing, hero } = run;
  if (hero.roll.t > 0) return;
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
    if (!on || !open(run, m) || !sees(run.map, h, m)) continue;
    hits++;
    hurtMob(run, m, dmg, crit, w.shape === 'slam' ? Math.atan2(m.y - sy, m.x - sx) : h.aim, w.knock, w.stun, rng);
  }
  run.events.splice(at, 0, { type: 'blow', aim: h.aim, x: w.shape === 'slam' ? sx : h.x, y: w.shape === 'slam' ? sy : h.y, hits });
}

function hurtMob(run: HuntRun, m: Mob, dmg: number, crit: boolean, aim: number, knock: number, stun: boolean, rng: Rng): void {
  wake(run, run.packs[m.pack], rng);
  const e = HUNT.element;
  if (run.weapon.element === 'fire') m.burn = e.fire.seconds;
  if (run.weapon.element === 'poison') m.poison = e.poison.seconds;
  if (run.weapon.element === 'ice') m.slow = e.ice.seconds;
  if (harm(run, m, dmg, crit, aim, rng)) return;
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
}

/** Takes life from a monster; whether it fell. */
function harm(run: HuntRun, m: Mob, dmg: number, crit: boolean, aim: number, rng: Rng, by?: 'burn' | 'poison'): boolean {
  m.hp -= dmg;
  const dead = m.hp <= 0;
  run.events.push({ type: 'hit', id: m.id, x: m.x, y: m.y, amount: max(1, Math.round(dmg)), crit, edge: by ? 0 : run.edge, aim, dead, ...(by && { by }) });
  if (dead) kill(run, m, rng);
  else if (m.is === 'boss' && !m.elite && !m.angry && m.hp < m.max * HUNT.rageAt) {
    m.angry = true;
    m.cool = min(m.cool, 0.5);
    run.events.push({ type: 'rage', id: m.id });
  }
  return dead;
}

/** What the element goes on doing. */
function suffer(run: HuntRun, rng: Rng): void {
  const e = HUNT.element;
  for (let i = run.mobs.length - 1; i >= 0; i--) {
    const m = run.mobs[i];
    m.slow = max(0, m.slow - STEP);
    if (m.burn <= 0 && m.poison <= 0) continue;
    m.tick += STEP;
    if (m.tick >= HUNT.dotEvery) {
      m.tick -= HUNT.dotEvery;
      const by = m.burn > 0 ? 'burn' : 'poison';
      harm(run, m, run.power * HUNT.dotEvery * (by === 'burn' ? e.fire.harm : e.poison.harm), false, 0, rng, by);
    }
    m.burn = max(0, m.burn - STEP);
    m.poison = max(0, m.poison - STEP);
  }
}

const dropMarks = (run: HuntRun, by: number): void => {
  for (let i = run.marks.length - 1; i >= 0; i--) if (run.marks[i].by === by) run.marks.splice(i, 1);
};

function kill(run: HuntRun, m: Mob, rng: Rng): void {
  run.mobs.splice(run.mobs.indexOf(m), 1);
  dropMarks(run, m.id);
  const p = run.packs[m.pack];
  p.left--;
  if (run.weapon.element === 'holy') heal(run, HUNT.element.holy.heal, 'holy');
  // spread what is left over those still to fall; the last one drops the rest
  let n = p.hidden.length;
  if (p.left && n) {
    const share = n / (p.left + 1);
    n = Math.floor(share) + (rng.next() < share % 1 ? 1 : 0);
  }
  for (const item of p.hidden.splice(0, n)) {
    const [a, far] = [rng.next() * 2 * PI, 20 + rng.next() * 45];
    const drop: Drop = { id: run.nextId++, pack: p.id, item, x: m.x + cos(a) * far, y: m.y + sin(a) * far, t: 0, pulled: false };
    keep(run, drop, HUNT.wall, p.lair);
    run.drops.push(drop);
    run.events.push({ type: 'drop', drop });
  }
}

function hurtHero(run: HuntRun, dmg: number): boolean {
  const h = run.hero;
  if (h.safe > 0 || h.hp <= 0 || h.roll.t > 0) return false;
  dmg = Math.round(dmg * HUNT.weapon[run.weapon.recipe.type].guard * (run.supplies.includes('salve') ? SUPPLIES.salveDamage : 1));
  h.hp = max(0, h.hp - dmg);
  h.safe = HUNT.safeSeconds;
  run.events.push({ type: 'hurt', x: h.x, y: h.y, amount: dmg });
  if (run.potion && h.hp > 0 && h.hp < SUPPLIES.potion.under) {
    run.potion = false;
    heal(run, SUPPLIES.potion.heal, 'potion');
  }
  return true;
}

/** Walks towards a point, not past it. */
function goTo(m: Mob, x: number, y: number, speed: number): void {
  const [dx, dy] = [x - m.x, y - m.y];
  const far = hypot(dx, dy);
  if (far < 6 || !speed) return;
  const go = min(far, speed * STEP);
  m.x += (dx / far) * go;
  m.y += (dy / far) * go;
  m.moving = true;
  if (Math.abs(dx) > 14) m.face = dx < 0 ? -1 : 1;
}

/** Asleep: about its home, or on the way back to it. */
function stray(run: HuntRun, m: Mob, rng: Rng): void {
  const home = { x: m.homeX, y: m.homeY };
  if (m.hp < m.max) m.hp = min(m.max, m.hp + m.max * HUNT.mend * STEP);
  if (hypot(m.x - home.x, m.y - home.y) > HUNT.stray * 1.8) {
    if ((tickOf(run) + m.id) % 6 === 0) {
      const p = way(run.map, m, home);
      [m.goX, m.goY] = [p.x, p.y];
    }
    m.cool = 0;
    return goTo(m, m.goX, m.goY, m.kind.speed);
  }
  if (m.cool <= 0) {
    const [a, far] = [rng.next() * 2 * PI, rng.next() * HUNT.stray];
    [m.goX, m.goY] = [home.x + cos(a) * far, home.y + sin(a) * far];
    m.cool = 1.5 + rng.next() * 3.5;
  }
  goTo(m, m.goX, m.goY, m.kind.speed * HUNT.straySpeed);
}

function moveMob(run: HuntRun, m: Mob, rng: Rng): void {
  const h = run.hero;
  const slow = m.slow > 0 ? HUNT.element.ice.slow : 1;
  const speed = m.kind.speed * (m.angry ? HUNT.rageSpeed : 1) * slow;
  m.x += m.kx * STEP;
  m.y += m.ky * STEP;
  m.kx *= 0.86;
  m.ky *= 0.86;
  m.t += STEP;
  m.cool -= STEP * slow;
  m.moving = false;
  if (!m.awake) {
    stray(run, m, rng);
    return keepMob(run, m, m);
  }
  const [dx, dy] = [h.x - m.x, h.y - m.y];
  const far = hypot(dx, dy) || 1;
  if ((tickOf(run) + m.id) % 6 === 0) {
    m.sight = sees(run.map, m, h);
    if (!m.sight) {
      const p = way(run.map, m, h);
      [m.goX, m.goY] = [p.x, p.y];
    }
  }

  if (m.state === 'walk' && !m.sight) goTo(m, m.goX, m.goY, speed);
  else if (m.state === 'walk') {
    if (Math.abs(dx) > 14) m.face = dx < 0 ? -1 : 1;
    if (m.cool <= 0) begin(run, m, far, rng);
    if (m.state === 'walk' && !m.kind.rooted) {
      const off = far - m.kind.keep;
      // inside its favourite distance it circles; too close, it backs away slowly
      const go = off > 12 ? 1 : off < -50 && m.is !== 'boss' ? -0.5 : 0;
      // each comes in from its own side, straightening out as it gets there
      const lean = go === 1 && m.is !== 'boss' ? ((m.id % 5) - 2) * HUNT.approach * min(1, off / 160) : 0;
      let [wx, wy] = [dx * cos(lean) - dy * sin(lean), dx * sin(lean) + dy * cos(lean)];
      // not into the side of a doorway
      if (lean && !inside(run.map, m.x + (wx / far) * 60, m.y + (wy / far) * 60, m.kind.body)) [wx, wy] = [dx, dy];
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
  keepMob(run, m, m);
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
    mark(run, m, 'line', m.x, m.y, wind, { aim: m.aim, len: free(run.map, m, m.aim, move.len!, wallOf(m)), size, dmg: 0 });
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
      if (i) keep(run, p, 0, run.locked);
      mark(run, m, 'circle', p.x, p.y, wind + i * 0.13, { size });
    }
  } else if (move.kind === 'lines') {
    for (let i = 0; i < count; i++) {
      const aim = m.aim + (i - (count - 1) / 2) * (move.spread ?? 0);
      mark(run, m, 'line', m.x, m.y, wind, { aim, len: free(run.map, m, aim, move.len!), size });
    }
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
      const len = max(40, free(run.map, m, m.aim, move.len!, wallOf(m)));
      m.toX = m.x + cos(m.aim) * len;
      m.toY = m.y + sin(m.aim) * len;
      m.of = len / move.speed!;
    } else {
      // a curve that passes through where he stands now and ends off to the side
      const aim = Math.atan2(h.y - m.y, h.x - m.x) + (rng.next() < 0.5 ? 0.55 : -0.55);
      const k = 0.55;
      m.toX = h.x + cos(aim) * 210;
      m.toY = h.y + sin(aim) * 210;
      const end = { x: m.toX, y: m.toY };
      keepMob(run, m, end);
      [m.toX, m.toY] = [end.x, end.y];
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
function apart(run: HuntRun, mobs: Mob[]): void {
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
      keepMob(run, a, a);
      keepMob(run, b, b);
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
  const { shots, hero, map } = run;
  const l = map.rooms[map.lair];
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i];
    s.x += s.vx * STEP;
    s.y += s.vy * STEP;
    // walls stop them, and so does the edge of the lair while it is shut
    const out = hypot(s.x - l.x, s.y - l.y) > l.r;
    let gone = !inside(map, s.x, s.y) || (run.locked ? out : run.sealed && !out);
    if (s.mine) {
      for (let j = run.mobs.length - 1; j >= 0 && !gone; j--) {
        const m = run.mobs[j];
        if (s.hits.includes(m.id) || !open(run, m) || hypot(m.x - s.x, m.y - s.y) > m.kind.body + s.size) continue;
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
      if (!run.packs[d.pack].cleared) run.picked.push(d.item);
      run.events.push({ type: 'pick', item: d.item, x: h.x, y: h.y });
    } else {
      d.x += (dx / far) * go;
      d.y += (dy / far) * go;
    }
  }
}
