/**
 * Where the scenery of a floor stands, from its map: rock and trees along every edge of the open ground, rows of them
 * further back, a few tall ones that he walks behind. Pure; everything is in the picture's own units (y already times
 * the tilt) and the same map gives the same scenery.
 */
import { HUNT } from '../../core/config';
import type { HuntMap } from '../../core/huntMap';
import { rngFrom } from '../../core/rng';

const { cos, sin, hypot, max, min, abs, floor, PI } = Math;
export const TILT = HUNT.tilt;

/** A thing to put up: its name, its size at scale 1, and how much of it, from the bottom, stands on the ground. */
export interface Kind { name: string; w: number; h: number; base: number }
export interface Stand { name: string; x: number; y: number; k: number; flip: boolean; shade: 0 | 1 | 2; w: number; h: number }
export interface Kinds { wall: Kind[]; low: Kind[]; tall: Kind[]; post: Kind[]; litter: Kind[]; peak: Kind[]; arch?: Kind }
export interface Layout { baked: Stand[]; live: Stand[]; litter: Stand[]; edges: Edge[][] }
/** A point of the edge of the open ground; nx, ny lead out of it (on the ground, not the picture). */
export interface Edge { x: number; y: number; nx: number; ny: number }

/** How deep in the open ground a point of the ground is; below 0 it is in the rock. */
export function openness(map: HuntMap, x: number, y: number): number {
  let best = -Infinity;
  for (const r of map.rooms) best = max(best, r.r - hypot(x - r.x, y - r.y));
  for (const h of map.halls) {
    const [a, b] = [map.rooms[h.a], map.rooms[h.b]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const t = min(1, max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
    best = max(best, h.half - hypot(x - a.x - dx * t, y - a.y - dy * t));
  }
  return best;
}

const STEP = 14;
/** The edge of the open ground, in runs of neighbouring points. */
export function edgesOf(map: HuntMap): Edge[][] {
  const runs: Edge[][] = [];
  let run: Edge[] = [];
  const cut = () => {
    if (run.length > 1) runs.push(run);
    run = [];
  };
  const put = (x: number, y: number, nx: number, ny: number) => {
    if (openness(map, x, y) < 1.5) run.push({ x, y, nx, ny });
    else cut();
  };
  for (const r of map.rooms) {
    const n = floor((2 * PI * r.r) / STEP);
    for (let i = 0; i < n; i++) put(r.x + cos((i / n) * 2 * PI) * r.r, r.y + sin((i / n) * 2 * PI) * r.r, cos((i / n) * 2 * PI), sin((i / n) * 2 * PI));
    cut();
  }
  for (const h of map.halls) {
    const [a, b] = [map.rooms[h.a], map.rooms[h.b]];
    const len = hypot(b.x - a.x, b.y - a.y);
    const [ux, uy] = [(b.x - a.x) / len, (b.y - a.y) / len];
    for (const s of [-1, 1]) {
      for (let d = 0; d <= len; d += STEP) put(a.x + ux * d - uy * s * h.half, a.y + uy * d + ux * s * h.half, -uy * s, ux * s);
      cut();
    }
  }
  return runs;
}

export function layOut(map: HuntMap, kinds: Kinds, seed: number): Layout {
  const rng = rngFrom(seed);
  const next = () => rng.next();
  const any = <T>(list: readonly T[]): T => list[floor(next() * list.length)]!;
  const edges = edgesOf(map);
  const baked: Stand[] = [];
  const live: Stand[] = [];
  const litter: Stand[] = [];

  /** The most open ground a picture standing here would hide, in ground units of depth into it. */
  const hides = (x: number, y: number, w: number, h: number): number => {
    let deep = -Infinity;
    for (const v of [0.12, 0.4, 0.68, 0.9]) for (const u of [-0.34, 0, 0.34]) deep = max(deep, openness(map, x + u * w, (y - v * h) / TILT));
    return deep;
  };
  const stand = (kind: Kind, x: number, y: number, k: number, shade: 0 | 1 | 2): Stand =>
    ({ name: kind.name, x, y, k, flip: next() < 0.5, shade, w: kind.w * k, h: kind.h * k });

  /** Stands one of these here if it fits, else a smaller one, else none. */
  const fit = (list: Kind[], x: number, y: number, size: number, shade: 0 | 1 | 2, allow: number): Stand | null => {
    for (let i = 0; i < 4; i++) {
      const kind = any(list);
      const k = size * (0.85 + next() * 0.35) * (1 - i * 0.16);
      if (hides(x, y + kind.base * k * 0.5, kind.w * k, kind.h * k) > allow) continue;
      const s = stand(kind, x, y + kind.base * k * 0.5, k, shade);
      baked.push(s);
      return s;
    }
    return null;
  };

  for (const run of edges) {
    for (let row = 0; row < 3; row++) {
      const shade = row as 0 | 1 | 2;
      let wait = next() * 30;
      let [px, py] = [run[0]!.x, run[0]!.y * TILT];
      for (const e of run) {
        const [x, y] = [e.x, e.y * TILT];
        wait -= hypot(x - px, y - py);
        [px, py] = [x, y];
        if (wait > 0) continue;
        const north = e.ny < -0.28;
        const south = e.ny > 0.34;
        let s: Stand | null = null;
        if (north) {
          const peak = kinds.peak.length > 0 && next() < (row ? 0.3 : 0.12);
          s = fit(peak ? kinds.peak : kinds.wall, x + e.nx * (20 + row * 85), y - 4 - row * (62 + next() * 26), 1 + row * 0.12, shade, 8 + row * 6);
          wait = s ? s.w * 0.52 : 22;
        } else if (!south) {
          s = fit(row === 0 ? kinds.wall : [...kinds.wall, ...kinds.peak], x + e.nx * (62 + row * 88), y + 6 + e.ny * 20, 0.86 + row * 0.12, shade, 14);
          wait = s ? 46 + row * 14 : 18;
        } else {
          // on our side of the open ground nothing may stand up in front of it: low things, their tops just over the edge
          const list = row ? [...kinds.low, ...kinds.wall] : kinds.low;
          const kind = any(list);
          const k = (0.85 + next() * 0.4) * (row ? 1.15 : 1);
          const foot = y + kind.h * k * 0.8 + row * 62;
          if (hides(x + e.nx * 26, foot, kind.w * k, kind.h * k) < 34) baked.push((s = stand(kind, x + e.nx * 26, foot, k, min(2, row + 1) as 1 | 2)));
          wait = kind.w * k * 0.5;
        }
      }
    }
    // loose things on the ground at the foot of the edge
    for (const e of run) {
      if (next() > 0.075 || !kinds.litter.length) continue;
      const kind = any(kinds.litter);
      const k = 0.6 + next() * 0.4;
      const deep = 6 + next() * 40;
      litter.push(stand(kind, e.x - e.nx * deep, (e.y - e.ny * deep) * TILT + kind.h * k * 0.3, k, 0));
    }
  }

  const free = (x: number, y: number, far: number) => live.every(o => hypot(o.x - x, (o.y - y) * 1.6) > far);
  // two of a kind at the mouth of each hall, as a gate
  for (const h of map.halls) {
    for (const [from, to] of [[h.a, h.b], [h.b, h.a]] as const) {
      const [a, b] = [map.rooms[from]!, map.rooms[to]!];
      const len = hypot(b.x - a.x, b.y - a.y);
      const [ux, uy] = [(b.x - a.x) / len, (b.y - a.y) / len];
      const d = Math.sqrt(max(0, a.r * a.r - h.half * h.half)) + 16;
      if (kinds.arch && abs(uy) > 0.8 && from < to) {
        const k = (h.half * 2 + 46) / (kinds.arch.w * 0.8);
        live.push({ ...stand(kinds.arch, a.x + ux * (d + 40), (a.y + uy * (d + 40)) * TILT + 6, k, 0), flip: false });
        continue;
      }
      const kind = any(kinds.post);
      const k = 0.92 + next() * 0.2;
      for (const s of [-1, 1]) {
        const far = h.half + 10 + kind.w * k * 0.36 * abs(uy);
        const [x, y] = [a.x + ux * d - uy * s * far, a.y + uy * d + ux * s * far];
        if (openness(map, x, y) < 16 && free(x, y * TILT, 60)) live.push({ ...stand(kind, x, y * TILT + kind.base * k * 0.5, k, 0), flip: s < 0 });
      }
    }
  }
  // tall ones on the rims of the rooms: he goes out of sight behind them for a moment
  for (const r of map.rooms) {
    const n = r.kind === 'lair' ? 9 : 6;
    const turn = next();
    for (let i = 0; i < n; i++) {
      const a = ((i + turn + next() * 0.4) / n) * 2 * PI;
      const south = sin(a) > 0.5;
      if (south && next() < 0.45) continue;
      const kind = any(south ? [...kinds.post, ...kinds.tall] : kinds.tall);
      const k = 0.9 + next() * 0.25;
      const out = south ? 20 : 6 + abs(cos(a)) * 18;
      const [x, y] = [r.x + cos(a) * (r.r + out), r.y + sin(a) * (r.r + out)];
      if (openness(map, x, y) > 4 || !free(x, y * TILT, 150)) continue;
      live.push(stand(kind, x, y * TILT + kind.base * k * 0.4, k, 0));
    }
  }
  const byFoot = (a: Stand, b: Stand) => a.y - b.y;
  return { baked: baked.sort(byFoot), live: live.sort(byFoot), litter: litter.sort(byFoot), edges };
}
