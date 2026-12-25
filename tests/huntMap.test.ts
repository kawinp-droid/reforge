import { describe, expect, it } from 'vitest';
import { HUNT } from '../src/core/config';
import { FLOORS } from '../src/core/hunting';
import { free, inside, keepOn, makeMap, roomAt, route, sees, way } from '../src/core/huntMap';
import { rngFrom } from '../src/core/rng';

const maps = Array.from({ length: 300 }, (_, i) => ({ floor: (i % FLOORS) + 1, map: makeMap(rngFrom(i + 1), (i % FLOORS) + 1) }));

describe('the map of a floor', () => {
  it('has the rooms its floor asks for, inside the rock', () => {
    for (const { floor, map } of maps) {
      const f = HUNT.floors[floor - 1];
      const count = (kind: string) => map.rooms.filter(r => r.kind === kind).length;
      expect([count('start'), count('path'), count('lair'), count('side')]).toEqual([1, f.path - 2, 1, f.side]);
      expect([map.rooms[map.start].kind, map.rooms[map.lair].kind]).toEqual(['start', 'lair']);
      map.rooms.forEach((r, i) => {
        expect(r.id).toBe(i);
        expect(Math.min(r.x, r.y, map.w - r.x, map.h - r.y) - r.r).toBeGreaterThanOrEqual(0);
      });
    }
  });

  it('joins every room with every other, the lair by one way only and far from the start', () => {
    for (const { map } of maps) {
      for (const r of map.rooms) {
        const path = route(map, map.start, r.id);
        expect(path[path.length - 1] ?? map.start).toBe(r.id);
        for (const id of r.links) expect(map.rooms[id].links).toContain(r.id);
      }
      expect(map.halls).toHaveLength(map.rooms.length - 1);
      const [start, lair] = [map.rooms[map.start], map.rooms[map.lair]];
      expect(lair.links).toHaveLength(1);
      expect(start.links).not.toContain(map.lair);
      expect(Math.hypot(start.x - lair.x, start.y - lair.y)).toBeGreaterThan(map.h / 2);
    }
  });

  it('keeps rooms apart, with rock between those that are not joined', () => {
    for (const { map } of maps) for (const a of map.rooms) for (const b of map.rooms) {
      if (a.id >= b.id) continue;
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r);
    }
  });

  it('is the same from the same seed', () => expect(makeMap(rngFrom(8), 4)).toEqual(makeMap(rngFrom(8), 4)));

  it('can be walked from anywhere to anywhere by `way`', () => {
    for (const { map } of maps.slice(0, 60)) for (const goal of map.rooms) {
      const at = { x: map.rooms[map.start].x, y: map.rooms[map.start].y };
      for (let i = 0; i < 4000 && Math.hypot(goal.x - at.x, goal.y - at.y) > 20; i++) {
        const p = way(map, at, goal);
        const far = Math.hypot(p.x - at.x, p.y - at.y) || 1;
        at.x += ((p.x - at.x) / far) * Math.min(8, far);
        at.y += ((p.y - at.y) / far) * Math.min(8, far);
        keepOn(map, at, HUNT.body);
      }
      expect(Math.hypot(goal.x - at.x, goal.y - at.y)).toBeLessThanOrEqual(20);
      expect(roomAt(map, at)).toBe(goal.id);
    }
  });

  it('brings back what is off the ground, and stops sight at the walls', () => {
    const rng = rngFrom(5);
    for (const { map } of maps.slice(0, 60)) {
      for (let i = 0; i < 40; i++) {
        const p = { x: rng.next() * map.w, y: rng.next() * map.h };
        const was = { ...p };
        const fits = inside(map, p.x, p.y, 30);
        keepOn(map, p, 30);
        expect(inside(map, p.x, p.y, 29.9)).toBe(true);
        if (fits) expect(p).toEqual(was);
      }
      const [start, lair] = [map.rooms[map.start], map.rooms[map.lair]];
      expect(sees(map, start, { x: start.x + start.r * 0.5, y: start.y })).toBe(true);
      // straight down from the start there is only rock
      expect(sees(map, start, { x: start.x, y: start.y + start.r + 60 })).toBe(false);
      expect(free(map, start, Math.PI / 2, 900)).toBeLessThanOrEqual(start.r + 1);
      expect(free(map, lair, -Math.PI / 2, 900)).toBeLessThanOrEqual(lair.r + 1);
    }
  });
});
