/**
 * The ground of one floor of a hunt: rooms (circles) joined by halls (capsules) into a tree. Units as in hunt.ts: x
 * across, y down, a smaller y lies deeper in. The way runs from the start at the bottom up to the lair; the side rooms
 * are dead ends beside it. A room's id is its place in `rooms`.
 */
import { HUNT } from './config';
import { rngFrom } from './rng';
import type { Rng } from './types';

export interface Room { id: number; x: number; y: number; r: number; kind: 'start' | 'path' | 'side' | 'lair'; links: number[] }
export interface Hall { a: number; b: number; half: number }
export interface HuntMap { w: number; h: number; rooms: Room[]; halls: Hall[]; start: number; lair: number }
export interface Pt { x: number; y: number }

const M = HUNT.map;
const { cos, sin, hypot, max, min, ceil, PI } = Math;

/** How far p is from the line a-b. */
function offLine(p: Pt, a: Pt, b: Pt): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const k = min(1, max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return hypot(p.x - a.x - dx * k, p.y - a.y - dy * k);
}
const side = (a: Pt, b: Pt, p: Pt): number => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
const between = (a: Pt, b: Pt, c: Pt, d: Pt): number =>
  side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0 ? 0 : min(offLine(a, c, d), offLine(b, c, d), offLine(c, a, b), offLine(d, a, b));

/** Whether the last room, and the hall to it, keep clear of everything they do not belong to. */
function fits(map: HuntMap): boolean {
  const { rooms, halls } = map;
  const room = rooms[rooms.length - 1];
  if (room.x < room.r + M.edge || room.x > map.w - room.r - M.edge || room.y < room.r + M.edge || room.y > map.h - room.r - M.edge) return false;
  for (const o of rooms) if (o !== room && hypot(o.x - room.x, o.y - room.y) < o.r + room.r + (room.links.includes(o.id) ? M.hallMin : M.apart)) return false;
  const hall = halls[halls.length - 1];
  for (const h of halls) {
    const [a, b] = [rooms[h.a], rooms[h.b]];
    if (h !== hall) {
      if (offLine(room, a, b) < room.r + h.half + M.apart / 2) return false;
      if (![h.a, h.b].some(id => id === hall.a || id === hall.b) && between(a, b, rooms[hall.a], rooms[hall.b]) < h.half + hall.half + M.apart / 2) return false;
    } else for (const o of rooms) if (o.id !== h.a && o.id !== h.b && offLine(o, a, b) < o.r + h.half + M.apart / 2) return false;
  }
  return true;
}

function tryMap(rng: Rng, floor: number): HuntMap | null {
  const f = HUNT.floors[floor - 1];
  const map: HuntMap = { w: M.w, h: M.h, rooms: [], halls: [], start: 0, lair: f.path - 1 };
  const { rooms, halls } = map;
  const within = ([from, to]: readonly number[]) => from + rng.next() * (to - from);
  /** Puts a room down, joined to `from`; takes it up again when it does not fit. */
  const add = (kind: Room['kind'], x: number, y: number, r: number, from?: number): boolean => {
    const room: Room = { id: rooms.length, x, y, r, kind, links: [] };
    rooms.push(room);
    if (from === undefined) return true;
    room.links.push(from);
    rooms[from].links.push(room.id);
    halls.push({ a: from, b: room.id, half: within(M.half) });
    if (fits(map)) return true;
    rooms.pop();
    halls.pop();
    rooms[from].links.pop();
    return false;
  };
  const bottom = M.h - M.edge - M.start;
  const top = M.edge + M.lair;
  add('start', M.w * within([0.3, 0.7]), bottom, M.start);
  for (let i = 1; i < f.path; i++) {
    const lair = i === f.path - 1;
    let done = false;
    for (let n = 0; n < 12 && !done; n++) {
      const r = lair ? M.lair : within(M.room);
      const y = lair ? top : bottom + ((top - bottom) * i) / (f.path - 1) + within([-M.shift, M.shift]);
      done = add(lair ? 'lair' : 'path', within([r + M.edge, M.w - r - M.edge]), y, r, i - 1);
    }
    if (!done) return null;
  }
  for (let i = 0; i < f.side; i++) {
    let done = false;
    for (let n = 0; n < 40 && !done; n++) {
      const from = rooms[1 + Math.floor(rng.next() * (f.path - 2))];
      if (from.links.some(id => rooms[id].kind === 'side')) continue;
      const r = within(M.sideRoom);
      const a = rng.next() * 2 * PI;
      const far = from.r + r + within([M.hallMin, M.hallMax]);
      done = add('side', from.x + cos(a) * far, from.y + sin(a) * far, r, from.id);
    }
    if (!done) return null;
  }
  return map;
}

/** The rooms of a floor: how many is in HUNT.floors, where they lie is chance. */
export function makeMap(rng: Rng, floor: number): HuntMap {
  // a layout that does not work out is thrown away; the last tries do not lean on the chance passed in
  for (let i = 0; ; i++) {
    const map = tryMap(i < 300 ? rng : rngFrom(i), floor);
    if (map) return map;
  }
}

const EPS = 1e-6;

/** Whether a body of this radius fits here. */
export function inside(map: HuntMap, x: number, y: number, body = 0): boolean {
  for (const o of map.rooms) {
    const [dx, dy, r] = [x - o.x, y - o.y, o.r - body + EPS];
    if (dx * dx + dy * dy <= r * r) return true;
  }
  const p = { x, y };
  for (const h of map.halls) if (offLine(p, map.rooms[h.a], map.rooms[h.b]) <= h.half - body + EPS) return true;
  return false;
}

/** Moves `o` to the nearest walkable point: he slides along walls. */
export function keepOn(map: HuntMap, o: { x: number; y: number }, body: number): void {
  if (inside(map, o.x, o.y, body)) return;
  let best = Infinity;
  let [x, y] = [o.x, o.y];
  const near = (cx: number, cy: number, r: number) => {
    const d = hypot(o.x - cx, o.y - cy) || 1;
    if (d - r >= best) return;
    best = d - r;
    x = cx + ((o.x - cx) / d) * r;
    y = cy + ((o.y - cy) / d) * r;
  };
  for (const r of map.rooms) near(r.x, r.y, max(0, r.r - body));
  for (const h of map.halls) {
    const [a, b] = [map.rooms[h.a], map.rooms[h.b]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const k = min(1, max(0, ((o.x - a.x) * dx + (o.y - a.y) * dy) / (dx * dx + dy * dy)));
    near(a.x + dx * k, a.y + dy * k, max(0, h.half - body));
  }
  o.x = x;
  o.y = y;
}

/** How far one gets from here in this direction before a wall, at most `len`. */
export function free(map: HuntMap, from: Pt, aim: number, len: number, body = 0): number {
  const [ux, uy] = [cos(aim) * M.look, sin(aim) * M.look];
  for (let i = 1; i * M.look <= len; i++) if (!inside(map, from.x + ux * i, from.y + uy * i, body)) return (i - 1) * M.look;
  return len;
}

/** Whether nothing but open ground lies between two points. */
export function sees(map: HuntMap, a: Pt, b: Pt, body = 0): boolean {
  // both in one room: round, so all between them is open too
  for (const o of map.rooms) if (hypot(a.x - o.x, a.y - o.y) <= o.r - body && hypot(b.x - o.x, b.y - o.y) <= o.r - body) return true;
  const n = max(1, ceil(hypot(b.x - a.x, b.y - a.y) / M.look));
  for (let i = 0; i <= n; i++) if (!inside(map, a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n, body)) return false;
  return true;
}

/** The room a point is in; in a hall the nearer of the two rooms it joins, for another may lie close behind the wall. */
export function roomAt(map: HuntMap, p: Pt): number {
  for (const o of map.rooms) if (hypot(p.x - o.x, p.y - o.y) <= o.r) return o.id;
  let [best, gap] = [0, Infinity];
  for (const h of map.halls) {
    const [a, b] = [map.rooms[h.a], map.rooms[h.b]];
    const d = offLine(p, a, b) - h.half;
    if (d < gap) [best, gap] = [hypot(p.x - a.x, p.y - a.y) - a.r < hypot(p.x - b.x, p.y - b.y) - b.r ? h.a : h.b, d];
  }
  return best;
}

/** The rooms from one to another, both included. There is only one way in a tree. */
export function route(map: HuntMap, from: number, to: number): number[] {
  const walk = (at: number, before: number): number[] | null => {
    if (at === to) return [at];
    for (const id of map.rooms[at].links) {
      const rest = id === before ? null : walk(id, at);
      if (rest) return [at, ...rest];
    }
    return null;
  };
  return walk(from, -1) ?? [from];
}

/** The next point to walk to on the way: `to` itself when it can be seen. */
export function way(map: HuntMap, from: Pt, to: Pt): Pt {
  const [a, b] = [{ x: from.x, y: from.y }, { x: to.x, y: to.y }];
  keepOn(map, a, HUNT.body);
  keepOn(map, b, HUNT.body);
  if (sees(map, a, b, HUNT.body)) return to;
  const ids = route(map, roomAt(map, a), roomAt(map, b));
  for (let i = ids.length - 1; i > 0; i--) if (sees(map, a, map.rooms[ids[i]], HUNT.body)) return map.rooms[ids[i]];
  return map.rooms[ids[0]];
}
