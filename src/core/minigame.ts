import { FORGE } from './config';
import { material } from './data';
import { rngFrom } from './rng';
import type { Quality, Recipe } from './types';

export interface ForgeRules { heatBand: number; hits: number; ringMs: number; mercy: boolean }
export interface HeatState { temp: number; progress: number; inBandMs: number; totalMs: number }

export function forgeRules(r: Recipe, furnace: number, blessing: number): ForgeRules {
  const traits = [r.metal, r.core, r.grip].flatMap(id => material(id).traits);
  const swift = traits.includes('swift');
  const heavy = traits.includes('heavy');
  return {
    heatBand: (FORGE.heatBand + FORGE.bandPerFurnace * (furnace - 1)) * (traits.includes('brittle') ? FORGE.brittleBand : 1),
    hits: traits.includes('tough') ? FORGE.toughHits : FORGE.hits,
    ringMs: swift === heavy ? FORGE.ringMs : swift ? FORGE.swiftRingMs : FORGE.heavyRingMs,
    mercy: blessing >= FORGE.mercyLevel,
  };
}

export const heatDone = (h: HeatState): boolean => h.progress >= 1 || h.totalMs >= FORGE.heatLimitMs;

export function stepHeat(h: HeatState, holding: boolean, dtMs: number, rules: ForgeRules): HeatState {
  let s = h;
  for (let left = dtMs; left > 0 && !heatDone(s); ) {
    const ms = Math.min(16, left, FORGE.heatLimitMs - s.totalMs);
    left -= ms;
    const temp = Math.min(1, Math.max(0, s.temp + ((holding ? FORGE.heatRise : -FORGE.heatFall) * ms) / 1000));
    const inBandMs = s.inBandMs + (Math.abs(temp - FORGE.heatTarget) <= rules.heatBand / 2 ? ms : 0);
    s = { temp, inBandMs, totalMs: s.totalMs + ms, progress: Math.min(1, inBandMs / FORGE.heatFillMs) };
  }
  return s;
}

/** The first heatGraceMs are free, so warming up costs nothing. */
export function heatScore(h: HeatState): number {
  if (h.inBandMs === 0) return 0;
  return (FORGE.heatMaxScore * Math.min(1, h.progress) * h.inBandMs) / Math.max(h.inBandMs, h.totalMs - FORGE.heatGraceMs);
}

export function hitScore(offsetMs: number): 0 | 0.6 | 1 {
  const off = Math.abs(offsetMs);
  return off <= FORGE.perfectMs ? 1 : off <= FORGE.okMs ? (FORGE.okScore as 0.6) : 0;
}

export type BlowKind = 'tap' | 'heavy' | 'draw' | 'rush';
/**
 * One blow of the tune. `at`: -1 to 1 along the blade. `gapMs`: from the end of the blow before (its beat, or the
 * end of a rush) to this beat. `dir`: which way to draw, in degrees (0 right, 180 left, -45 up right).
 */
export interface Blow { kind: BlowKind; at: number; gapMs: number; dir?: number }

const DRAW_DIRS = [0, 180, -45, -135];

/** The same text always gives the same number. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * The blows of a recipe, always the same for the same recipe. Heavy, swift and tough materials bring in their
 * own kind; the first is a tap, the last the finisher, at most half are special (the finisher counts).
 */
export function strikePlan(r: Recipe, tutorial = false): Blow[] {
  const { hits, ringMs } = forgeRules(r, 1, 1);
  const traits = [r.metal, r.core, r.grip].flatMap(id => material(id).traits);
  const rng = rngFrom(hash(`${r.type}:${r.metal}:${r.core}:${r.grip}`));
  const kinds: BlowKind[] = Array(hits).fill('tap');
  const own = tutorial ? [] : (['heavy', 'draw', 'rush'] as const).filter(k => traits.includes(({ heavy: 'heavy', draw: 'swift', rush: 'tough' } as const)[k]));
  kinds[hits - 1] = 'heavy';
  if (own.length) {
    const specials = Math.floor(hits / 2) - 1;
    const spin = Math.floor(rng.next() * own.length);
    // each kind in turn, so all of them appear
    const bag = Array.from({ length: specials }, (_, i) => own[(i + spin) % own.length]);
    const clash = () => kinds.some((k, i) => i > 1 && k !== 'tap' && k === kinds[i - 1] && k === kinds[i - 2]);
    do {
      const free = Array.from({ length: hits - 2 }, (_, i) => i + 1);
      kinds.fill('tap', 1, hits - 1);
      for (const kind of bag) kinds[free.splice(Math.floor(rng.next() * free.length), 1)[0]] = kind;
    } while (clash());
  }
  const gaps = [FORGE.gapShort, FORGE.gapEven, FORGE.gapLong];
  const isTap = (i: number) => kinds[i] === 'tap' && i > 0 && kinds[i - 1] === 'tap';
  const tapPairs = kinds.map((_, i) => i).filter(isTap);
  // one double beat in every tune that has room, two when it is all taps
  const doubles = tutorial ? [] : [Math.floor(rng.next() * tapPairs.length)].map(i => tapPairs[i]);
  if (!tutorial && !own.length) doubles.push(...tapPairs.filter(i => Math.abs(i - doubles[0]) >= 2).slice(0, 1));
  let at = 0;
  let last = -1;
  return kinds.map((kind, i) => {
    const end = i === hits - 1;
    let gap = tutorial ? FORGE.gapEven : gaps[Math.floor(rng.next() * gaps.length)];
    // an even tune is no tune
    if (!tutorial && gap === last) gap = gaps[(gaps.indexOf(gap) + 1) % gaps.length];
    if (end) gap = FORGE.gapFinisher;
    else if (doubles.includes(i)) gap = FORGE.gapDouble;
    else if (i > 0 && !isTap(i)) gap = Math.max(gap, FORGE.gapSpecial);
    last = gap;
    // the spot moves to the other side, or a good step along
    const step = 0.45 + rng.next() * 0.5;
    const to = at > 0 ? at - step : at + step;
    at = end ? 0 : Math.round(Math.min(0.9, Math.max(-0.9, to)) * 100) / 100;
    const gapMs = i === 0 ? 0 : Math.round(gap === FORGE.gapDouble ? Math.max(FORGE.doubleMinMs, gap * ringMs) : gap * ringMs);
    return kind === 'draw' ? { kind, at, gapMs, dir: DRAW_DIRS[Math.floor(rng.next() * DRAW_DIRS.length)] } : { kind, at, gapMs };
  });
}

/** How long before its beat a blow's ring appears. */
export const blowLeadMs = (b: Blow, ringMs: number, finisher: boolean): number => ringMs * (finisher ? FORGE.finisherLead : FORGE.lead[b.kind]);
/** How long after its beat a blow goes on. */
export const blowEndMs = (b: Blow): number => (b.kind === 'rush' ? FORGE.rushMs : 0);
/** The latest a blow can still score, after its beat. */
export const blowOkMs = (b: Blow, easy = false): number =>
  b.kind === 'heavy' ? FORGE.heavyOkMs * (easy ? FORGE.easyWindow : 1) : b.kind === 'draw' ? FORGE.drawOkMs : b.kind === 'rush' ? FORGE.rushMs : FORGE.okMs;

const inWindow = (offsetMs: number, perfect: number, ok: number): 0 | 0.6 | 1 =>
  Math.abs(offsetMs) <= perfect ? 1 : Math.abs(offsetMs) <= ok ? (FORGE.okScore as 0.6) : 0;

/** Judged where the finger lets go. */
export function heavyScore(offsetMs: number, heldMs: number, easy = false): 0 | 0.6 | 1 {
  const wide = easy ? FORGE.easyWindow : 1;
  const score = inWindow(offsetMs, FORGE.heavyPerfectMs * wide, FORGE.heavyOkMs * wide);
  return heldMs >= FORGE.heavyHoldMs || !score ? score : (FORGE.okScore as 0.6);
}

/**
 * Whether letting go of a heavy blow is judged at all: further out than `reachMs` before the beat, or an early
 * hold cut short, is not a blow.
 */
export const heavyCounts = (offsetMs: number, heldMs: number, reachMs: number, easy = false): boolean =>
  offsetMs >= -reachMs && (heldMs >= FORGE.heavyHoldMs || offsetMs >= -FORGE.heavyOkMs * (easy ? FORGE.easyWindow : 1));

/** `dx`,`dy`: how the finger moved; `dir`: the arrow, in degrees. */
export function drawScore(offsetMs: number, dx: number, dy: number, dir: number): 0 | 0.6 | 1 {
  const off = Math.abs(((Math.atan2(dy, dx) * 180) / Math.PI - dir + 540) % 360 - 180);
  return off <= FORGE.drawDegrees ? inWindow(offsetMs, FORGE.drawPerfectMs, FORGE.drawOkMs) : 0;
}

export const rushScore = (taps: number): 0 | 0.6 | 1 =>
  taps >= FORGE.rushTaps ? 1 : taps >= FORGE.rushTaps * FORGE.rushOkShare ? (FORGE.okScore as 0.6) : 0;

export function hammerScore(hits: number[], anvil: number, mercy: boolean): number {
  if (!hits.length) return 0;
  let sum = hits.reduce((a, b) => a + b, 0);
  if (mercy && hits.includes(0)) sum += FORGE.okScore;
  return Math.min(FORGE.hammerMaxScore, FORGE.hammerMaxScore * (sum / hits.length) * (1 + FORGE.anvilBonus * (anvil - 1)));
}

export function quenchScore(offsetMs: number, tub = 1): number {
  const { perfect, zero } = quenchWindow(tub);
  const off = Math.min(zero, Math.max(perfect, Math.abs(offsetMs)));
  return (FORGE.quenchMaxScore * (zero - off)) / (zero - perfect);
}

/** How long after the steam turns the pull is still perfect, and when it is worth nothing, by the water tub. */
export function quenchWindow(tub = 1): { perfect: number; zero: number } {
  const more = FORGE.quenchTubMs * (tub - 1);
  return { perfect: FORGE.quenchPerfectMs + more, zero: FORGE.quenchZeroMs + more };
}

/**
 * Where the quench needle stands, 0-1 along its gauge, `offsetMs` from the moment: it runs for `runMs` to the
 * middle at one speed, and has as far to go after it.
 */
export const quenchTrack = (offsetMs: number, runMs: number): number => Math.min(1, Math.max(0, 0.5 + offsetMs / (2 * runMs)));

export function qualityFor(score: number, streak: number, roll: number): { quality: Quality; streak: number } {
  if (score < FORGE.superbAt) return { quality: score < FORGE.normalAt ? 'rough' : score < FORGE.goodAt ? 'normal' : 'good', streak };
  if (roll < FORGE.masterpieceChance || streak >= FORGE.masterpieceStreak) return { quality: 'masterpiece', streak: 0 };
  return { quality: 'superb', streak: streak + 1 };
}
