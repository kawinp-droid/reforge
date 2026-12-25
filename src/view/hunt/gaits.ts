import { HUNT } from '../../core/config';
import type { HuntMove } from '../../core/types';
import type { MobLook } from './looks';

/** How a monster is held this instant, about its feet. Pure: nothing here knows of pictures. */
export interface Motion {
  /** Off the ground. */
  up: number;
  /** Turned forward, radians. */
  tip: number;
  /** The head pushed forward over feet that stay, in parts of the height. */
  shear: number;
  sx: number; sy: number;
  /** Moved on the screen. */
  dx: number; dy: number;
}
type Gait = MobLook['gait'];
type Kind = HuntMove['kind'];

const { sin, cos, abs, exp, max, min, PI } = Math;
const TILT = HUNT.tilt;
export const out = (k: number): number => 1 - (1 - k) ** 3;
export const smooth = (k: number): number => k * k * (3 - 2 * k);
export const span = (v: number, a: number, b: number): number => min(1, max(0, (v - a) / (b - a)));
export const mixAt = (a: number, b: number, k: number): number => a + (b - a) * k;

export function still(m: Motion): void {
  m.up = m.tip = m.shear = m.dx = m.dy = 0;
  m.sx = m.sy = 1;
}

/** Ground covered in one round of its steps, so that the feet keep pace with it; how often a foot comes down in it. */
export const strideOf = (gait: Gait, boss: boolean): number => (gait === 'hop' ? 78 : gait === 'gallop' ? 135 : gait === 'sway' ? 150 : boss ? 200 : 104);
export const stepsOf = (gait: Gait): number => (gait === 'stomp' ? 2 : gait === 'hop' || gait === 'gallop' ? 1 : 0);
/** Where in a step the foot comes down. */
export const landsAt = (gait: Gait): number => (gait === 'hop' ? 0.64 : gait === 'gallop' ? 0.52 : 0);

/**
 * Breathing and steps. `k`: how far round its steps it is, 0-1. `go`: 0 stands, 1 walks. `t`: its own clock.
 * `keen`: 0 has not noticed him, 1 awake. `rush`: in the middle of a charge or swoop. `hx`, `hy`: the way it walks.
 */
export function carry(m: Motion, gait: Gait, boss: boolean, k: number, go: number, t: number, keen: number, rush: boolean, hx: number, hy: number): void {
  const idle = 1 - go;
  /** How far the body is ahead of an even pace: it waits on the ground and makes up for it in the air. */
  let ahead = 0;
  if (gait === 'hop') {
    const crouch = k < 0.14 ? sin((k / 0.14) * PI) : 0;
    const a = span(k, 0.14, 0.64);
    const air = 4 * a * (1 - a);
    const l = span(k, 0.64, 1);
    const flat = k >= 0.64 ? exp(-4.5 * l) * cos(l * 9) * (1 - l) : 0;
    const wobble = sin(t * 2.7) * idle;
    m.up = air * 36 * go;
    m.sy = 1 + go * (air * 0.1 - crouch * 0.16 - flat * 0.24) + wobble * 0.035;
    m.sx = 1 + go * (crouch * 0.12 - air * 0.07 + flat * 0.2) - wobble * 0.03;
    m.tip = go * (a > 0 && a < 1 ? -0.15 + 0.3 * a : 0);
    m.shear = sin(t * 1.35) * 0.035 * idle;
    ahead = a - k - 0.1;
  } else if (gait === 'gallop') {
    const c = cos(k * 2 * PI);
    const s = sin(k * 2 * PI);
    const land = exp(-((k + 0.48) % 1) * 11);
    m.up = max(0, s) * (rush ? 11 : 17) * go;
    m.tip = -0.1 * c * go;
    m.sx = 1 + go * (0.06 * max(0, s) + 0.05 * land) - idle * sin(t * 2.6) * 0.012;
    m.sy = 1 - go * (0.04 * max(0, s) + 0.1 * land) + idle * sin(t * 2.6) * 0.026;
    m.shear = go * 0.03 + (rush ? 0.15 : 0);
    ahead = 0.5 * (k < 0.5 ? smooth(k * 2) : 1) + 0.5 * k - k - 0.12;
  } else if (gait === 'fly') {
    const beat = sin(t * (rush ? 25 : mixAt(9.5, 14, max(go, keen))));
    m.up = mixAt(26, 48, keen) - beat * 6 + sin(t * 1.9) * 6;
    m.sx = 1 + beat * 0.08;
    m.sy = 1 - beat * 0.06;
    m.tip = 0.13 * go + (rush ? 0.28 : 0) + sin(t * 1.3) * 0.05 * idle;
    m.dx = sin(t * 1.55) * 7 * (rush ? 0 : 1);
  } else if (gait === 'float') {
    m.up = mixAt(16, 42, keen) + sin(t * 2.1) * 10;
    m.tip = 0.12 * go + sin(t * 1.45) * 0.07;
    m.shear = sin(t * 0.9) * 0.03;
    m.sy = 1 + sin(t * 2.1 + 0.8) * 0.015;
  } else if (gait === 'sway') {
    const s = sin(k * 2 * PI) * go;
    const b = sin(t * 2.3);
    m.shear = sin(t * 1.7) * 0.065 + sin(t * 2.9 + 1) * 0.025 + s * 0.06;
    m.sy = 1 + b * 0.028 - s * 0.035;
    m.sx = 2 - m.sy;
    m.tip = sin(t * 1.7 - 0.9) * 0.025;
    ahead = -sin(k * 2 * PI) * 0.06;
  } else {
    // heavy: from one foot onto the other, each step a drop
    const s = (k * 2) % 1;
    const side = k < 0.5 ? 1 : -1;
    const land = exp(-s * 6.5);
    const b = sin(t * (boss ? 1.9 : 2.5)) * idle;
    m.up = sin(PI * span(s, 0.12, 1)) * (boss ? 13 : 11) * go;
    m.tip = side * sin(PI * s) * (boss ? 0.045 : 0.085) * go;
    m.shear = 0.03 * go + sin(t * 0.95) * 0.014 * idle;
    m.sy = 1 - land * 0.09 * go + b * 0.022;
    m.sx = 1 + land * 0.07 * go - b * 0.014;
    ahead = (smooth(s) - s) * 0.5;
  }
  if (ahead && !rush) {
    const far = ahead * strideOf(gait, boss) * go;
    m.dx += hx * far;
    m.dy += hy * far * TILT;
  }
}

const closeUp = (kind: Kind): boolean => kind === 'dash' || kind === 'swoop' || kind === 'slam' || kind === 'leap';

/** Drawing back before the blow, `p` 0-1. `ax`, `ay`: towards him. True when the second picture belongs to it. */
export function windUp(m: Motion, kind: Kind, gait: Gait, boss: boolean, p: number, t: number, ax: number, ay: number, calm: boolean): boolean {
  const big = boss ? 0.62 : 1;
  if (kind === 'leap' && p > 0.5) {
    // the rules carry it over in the second half
    const j = (p - 0.5) * 2;
    m.up += sin(j * PI) * 260;
    m.sy *= 1 + 0.18 * abs(1 - 2 * j);
    m.sx *= 1 - 0.1 * abs(1 - 2 * j);
    m.tip += -0.3 + 0.6 * j;
    return true;
  }
  const set = kind === 'leap' ? out(min(1, p * 2.4)) : out(min(1, p * 1.7));
  // held at the end of its strength, and in the last moment already on the way
  const go = kind === 'leap' ? 0 : span(p, 0.88, 1);
  if (p > 0.45 && !calm) m.dx += sin(t * 74) * 3.2 * big * span(p, 0.45, 0.9);
  if (kind === 'slam' && gait !== 'hop') {
    // rears up over him
    m.sy *= 1 + 0.15 * set;
    m.sx *= 1 - 0.07 * set;
    m.tip += (-0.24 * set + 0.3 * go * go) * big;
    m.shear -= 0.06 * set;
    m.dx -= ax * 12 * set;
    m.dy -= ay * 8 * set;
    return p > 0.7;
  }
  if (closeUp(kind)) {
    // down on its haunches, weight back
    m.sy *= 1 - 0.19 * set * (1 - go) * big;
    m.sx *= 1 + 0.13 * set * (1 - go) * big;
    m.tip += (-0.13 * set + 0.2 * go) * big;
    m.shear -= 0.1 * set * (1 - go);
    m.dx -= ax * 24 * set * (1 - go) * big;
    m.dy -= ay * 24 * TILT * set * (1 - go) * big;
    return false;
  }
  // draws breath: swells, head thrown back
  m.sy *= 1 + (0.13 * set - 0.16 * go) * big;
  m.sx *= 1 + (0.09 * set + 0.04 * go) * big;
  m.tip += (-0.17 * set + 0.24 * go) * big;
  m.shear -= 0.07 * set * (1 - go);
  m.dx -= ax * 10 * set;
  return go > 0.5;
}

export const STRIKE = 0.5;
/** The blow and what follows it, `q` 0-1 through STRIKE seconds. True while the second picture belongs to it. */
export function strikeOut(m: Motion, kind: Kind, boss: boolean, q: number, ax: number, ay: number): boolean {
  const big = boss ? 0.7 : 1;
  const f = q < 0.16 ? out(q / 0.16) : 1 - smooth(span(q, 0.34, 0.86));
  /** Past the middle on the way back. */
  const over = sin(PI * span(q, 0.7, 1)) * 0.25;
  if (kind === 'slam' || kind === 'leap') {
    const flat = q < 0.1 ? q / 0.1 : exp(-(q - 0.1) * 6) * cos((q - 0.1) * 11);
    m.sy *= 1 - 0.27 * flat * big;
    m.sx *= 1 + 0.22 * flat * big;
    m.tip += 0.17 * f * big;
    m.dx += ax * 20 * f;
    m.dy += ay * 20 * TILT * f;
  } else if (closeUp(kind)) {
    m.sx *= 1 + 0.12 * f;
    m.sy *= 1 - 0.07 * f;
  } else {
    // spat out: the head goes forward, the body is thrown back by it
    m.shear += 0.2 * (f - over) * big;
    m.tip += 0.1 * (f - over) * big;
    m.sy *= 1 - 0.13 * f * big;
    m.sx *= 1 + 0.1 * f * big;
    m.dx -= ax * 13 * f;
    m.dy -= ay * 13 * TILT * f;
  }
  return q < 0.62;
}

export const FLINCH = 0.3;
/** Struck: thrown away from the blow and back again. `q` 1-0, `bx`, `by`: the way the blow goes, `side`: the way it looks. */
export function flinch(m: Motion, boss: boolean, q: number, bx: number, by: number, side: number): void {
  const big = boss ? 0.3 : 1;
  const e = q * q * big;
  const swing = e * cos((1 - q) * 7.5);
  m.dx += bx * 18 * e;
  m.dy += by * 18 * TILT * e;
  m.shear += bx * side * 0.32 * swing;
  m.tip += bx * side * 0.1 * swing;
  m.sx *= 1 + 0.2 * swing * abs(by) - 0.13 * swing * abs(bx);
  m.sy *= 1 - 0.17 * swing;
}

/** Seconds from the last blow until it is gone. */
export const DYING: Record<Gait, number> = { hop: 0.5, gallop: 0.62, fly: 0.56, float: 0.62, stomp: 0.72, sway: 0.62 };

/** Turned about its middle instead of its feet; `a` as seen on the screen. */
function roll(m: Motion, a: number, h: number, side: number): void {
  m.tip += a * side;
  m.dx -= sin(a) * h * 0.5;
  m.up += (1 - cos(a)) * h * 0.5;
}

/** How it falls, `k` 0-1. `way`: 1 thrown to the right, -1 to the left. Returns how much of it can still be seen. */
export function fall(m: Motion, gait: Gait, k: number, h: number, way: number, side: number): number {
  if (gait === 'hop') {
    // bursts flat like a dropped jelly
    const hang = span(k, 0, 0.34);
    const flat = out(span(k, 0.34, 0.75));
    m.up = sin(hang * PI) * 46;
    m.sy = 1 + 0.2 * sin(hang * PI) - 0.86 * flat;
    m.sx = 1 - 0.12 * sin(hang * PI) + 0.75 * flat;
    m.shear = way * side * 0.3 * (1 - flat);
  } else if (gait === 'gallop') {
    // over and over, and lies on its back
    const a = out(span(k, 0, 0.72));
    m.up = abs(sin(min(1, k * 1.35) * PI * 1.5)) * 52 * (1 - span(k, 0, 0.75));
    roll(m, way * a * PI, h, side);
    m.sy = 1 - 0.12 * sin(a * PI);
  } else if (gait === 'fly') {
    // out of the air in a spin
    const f = span(k, 0, 0.7);
    m.up = 48 + sin(f * PI * 0.8) * 34 - 82 * f * f;
    roll(m, way * out(f) * 5.2, h * 0.9, side);
    const hit = span(k, 0.7, 0.85);
    m.sx = 1 + 0.2 * hit;
    m.sy = 1 - 0.3 * hit;
  } else if (gait === 'float') {
    // the power goes out of it: hangs, drops onto its edge, topples
    const drop = span(k, 0.1, 0.38);
    m.up = 42 * (1 - drop * drop);
    m.dx = k < 0.12 ? sin(k * 300) * 5 : 0;
    const a = span(k, 0.38, 0.8);
    m.tip = way * side * a * a * 1.5;
    m.sy = 1 - 0.14 * sin(PI * span(k, 0.38, 0.52));
  } else if (gait === 'sway') {
    // wilts down to one side
    const a = smooth(span(k, 0.05, 0.8));
    m.shear = way * side * a * 0.95;
    m.sy = 1 - 0.76 * a + 0.12 * sin(PI * span(k, 0, 0.2));
    m.sx = 1 + 0.16 * a;
  } else {
    // a tree that is felled: staggers, tips, and shakes the ground
    const a = span(k, 0.14, 0.66);
    const jolt = sin(PI * span(k, 0.66, 0.82)) * 0.12;
    m.tip = way * side * (a * a * 1.48 - jolt + 0.12 * sin(PI * span(k, 0, 0.14)));
    m.sx = 1 - 0.1 * jolt;
  }
  return 1 - smooth(span(k, 0.76, 1));
}
