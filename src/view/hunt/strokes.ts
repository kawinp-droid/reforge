import type { WeaponType } from '../../core/types';

/** One blow. Angles in degrees about the aim, as he faces right: minus is above it, plus below. */
export interface Stroke {
  /** Drawn back to `from`, through to `to`. */
  from: number; to: number;
  /** The way of the light that follows it: true when it comes from below. */
  turned: boolean;
  /** How far the body goes with it, 1 for a sword. */
  weight: number;
  /** Off the ground on the way. */
  hop: number;
  /** A shaft or blade that is pushed through the fist: drawn back, thrust out. */
  back: number; reach: number;
  /** The blade in the other hand, when it has a blow of its own. */
  off?: [from: number, to: number];
}
const cut = (from: number, to: number, weight: number, o: Partial<Stroke> = {}): Stroke => ({ from, to, weight, turned: to < from, hop: 0, back: 0, reach: 0, ...o });
const thrust = (tilt: number, weight: number, back: number, reach: number): Stroke => cut(tilt, 0, weight, { turned: false, back, reach });

/** Three blows, then from the first again: one, back again, and a big one to end it. */
export const STROKES: Record<WeaponType, readonly [Stroke, Stroke, Stroke]> = {
  dagger: [cut(-95, 60, 0.8), cut(80, -58, 0.8), thrust(-12, 1.1, 20, 40)],
  sword: [cut(-130, 100, 1), cut(106, -95, 1), cut(-172, 118, 1.35, { hop: 16 })],
  axe: [cut(-155, 135, 1.6), cut(140, -118, 1.5), cut(-195, 128, 1.9, { hop: 34 })],
  spear: [thrust(-8, 1, 34, 62), thrust(12, 1, 34, 62), thrust(-26, 1.4, 48, 80)],
  hammer: [cut(-150, 42, 1.6, { hop: 40 }), cut(-205, 44, 1.7, { hop: 46 }), cut(-235, 48, 2, { hop: 74 })],
  bow: [thrust(0, 1, 0, 0), thrust(0, 1, 0, 0), thrust(0, 1.3, 0, 0)],
  twin: [cut(-112, 72, 0.9), cut(-40, -78, 0.9, { off: [-125, 62], turned: true }), cut(-140, 78, 1.25, { hop: 12, off: [128, -70] })],
  great: [cut(-158, 112, 1.9, { hop: 6 }), cut(138, -112, 1.8), cut(-212, 62, 2.3, { hop: 36 })],
  halberd: [cut(-138, 118, 1.5), cut(126, -112, 1.4), thrust(-10, 1.7, 52, 78)],
};
