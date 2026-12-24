/** What the alchemy screens show and how the rune trace reads a finger. No drawing here. */
import { alchemyOpen, canMix, comboKey, type MixBlock } from '../core/alchemy';
import { ALCHEMY } from '../core/config';
import { MATERIALS, REAGENTS, RECIPES, slotOf } from '../core/data';
import { wholesalePrice } from '../core/game';
import type { GameState, Smoke } from '../core/types';

export interface Point { x: number; y: number }

/** A thumb may be this far from a rune's middle and still take it (so each is 128 px across). */
export const DOT_HIT = 64;
export const TRACE_W = 500;
export const TRACE_H = 560;

/**
 * Five runes each, in a 1 x 1 box. No step goes steeply downwards: the hand covers what is below the
 * finger, so the next rune must be above it or well to one side.
 */
export const SHAPES: [number, number][][] = [
  [[0, 1], [0.75, 0.75], [0.15, 0.5], [0.9, 0.25], [0.4, 0]],
  [[0, 0.45], [0.45, 0.05], [1, 0.35], [0.55, 0.75], [0, 1]],
  [[0, 0.1], [1, 0.1], [0.5, 0.5], [0, 0.9], [1, 0.9]],
  [[0, 0.9], [0.5, 0.7], [1, 0.9], [0.8, 0.2], [0.2, 0]],
  [[0.5, 1], [0, 0.55], [0.5, 0.05], [1, 0.48], [0.5, 0.55]],
  [[1, 1], [0, 0.7], [1, 0.4], [0, 0.1], [0.6, 0]],
];

/** A shape other than the last one, sometimes mirrored. `r` and `r2` are 0 to 1. */
export function nextShape(last: number, r: number, r2: number): { index: number; mirrored: boolean } {
  const others = SHAPES.map((_, i) => i).filter(i => i !== last);
  return { index: others[Math.min(others.length - 1, Math.floor(r * others.length))], mirrored: r2 < 0.5 };
}

export function runes(shape: { index: number; mirrored: boolean }, cx: number, cy: number): Point[] {
  return SHAPES[shape.index].map(([u, v]) => ({
    x: cx + ((shape.mirrored ? 1 - u : u) - 0.5) * TRACE_W,
    y: cy + (v - 0.5) * TRACE_H,
  }));
}

export const near = (p: Point, q: Point, within = DOT_HIT): boolean => Math.hypot(p.x - q.x, p.y - q.y) <= within;

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const k = len ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return Math.hypot(p.x - a.x - k * dx, p.y - a.y - k * dy);
}

/** How many runes are lit after the finger moved from `from` to `to`: in order only, fast strokes included. */
export function advance(dots: Point[], reached: number, from: Point, to: Point): number {
  let n = reached;
  while (n < dots.length && distToSegment(dots[n], from, to) <= DOT_HIT) n++;
  return n;
}

/** Puts an ingredient in the circle or takes it out; `full` when there was no room. */
export function toggle(chosen: readonly string[], id: string): { chosen: string[]; full: boolean } {
  if (chosen.includes(id)) return { chosen: chosen.filter(x => x !== id), full: false };
  if (chosen.length >= ALCHEMY.maxParts) return { chosen: [...chosen], full: true };
  return { chosen: [...chosen, id], full: false };
}

export const missingFor = (s: GameState, ids: readonly string[]): string[] => ids.filter(id => !(s.materials[id] > 0));

/** Why the cast button is off; null when it may be pressed. */
export function castBlock(s: GameState, ids: readonly string[]): { reason: MixBlock; missing: string[]; smoke: Smoke | null } | null {
  const check = canMix(s, ids);
  if (check.ok) return null;
  return { reason: check.reason, missing: missingFor(s, ids), smoke: s.alchemy.tried[comboKey(ids)] ?? null };
}

/** What may go in the circle: reagents first, then materials in their order. */
export const pickable = (s: GameState): string[] =>
  [...REAGENTS, ...MATERIALS].map(x => x.id).filter(id => s.materials[id] > 0);

/** Riddles whose recipe is still to be found, oldest first. */
export const openRiddles = (s: GameState): string[] => s.alchemy.riddles.filter(id => !s.alchemy.found.includes(id));

export const unseenRiddles = (s: GameState, seen: readonly string[]): string[] => openRiddles(s).filter(id => !seen.includes(id));

export const foundRecipes = (s: GameState) =>
  s.alchemy.found.flatMap(out => RECIPES.filter(r => r.out === out));

export const failedSets = (s: GameState): { ids: string[]; smoke: Smoke }[] =>
  Object.entries(s.alchemy.tried).map(([key, smoke]) => ({ ids: key.split('+'), smoke })).reverse();

/** Whether the player has mixed anything yet. */
export const hasMixed = (s: GameState): boolean => s.alchemy.found.length > 0 || Object.keys(s.alchemy.tried).length > 0;

/** Materials the store room lists: what is sold, what is in store, and what the player has mixed before. */
export const stockShows = (s: GameState, id: string): boolean =>
  wholesalePrice(id) !== null || s.materials[id] > 0 || s.alchemy.found.includes(id);

/** Reagents are no use before the table opens. */
export const stockReagents = (s: GameState): string[] =>
  REAGENTS.map(r => r.id).filter(id => alchemyOpen(s) || s.materials[id] > 0);

export const isReagent = (id: string): boolean => slotOf(id) === undefined;
