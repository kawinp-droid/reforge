/**
 * The small movements of someone drawn from the waist up: what they do with their body when something happens,
 * and how they stand while nothing does. Numbers only, in picture pixels; `Person` puts them on the screen.
 */
export type GestureName = 'nod' | 'hop' | 'flinch' | 'slump' | 'proud';

export interface Pose {
  /** To the side, towards where they face. */
  x: number;
  /** Off the ground; below 0 sinks. */
  lift: number;
  /** Degrees, clockwise when they face the front. */
  angle: number;
  /** Below 0 stretches. */
  squash: number;
}

const REST: Pose = { x: 0, lift: 0, angle: 0, squash: 0 };

/** 0 to 1 and back, over `from`..`from + ms`; 0 outside. */
const bump = (t: number, from: number, ms: number): number => (t <= from || t >= from + ms ? 0 : Math.sin(((t - from) / ms) * Math.PI));
/** 0 to 1 over `ms`, easing in and out, then stays. */
const rise = (t: number, ms: number): number => {
  const k = Math.min(1, t / ms);
  return k * k * (3 - 2 * k);
};

const HOP = 250;

/** How long it lasts; a slump and a proud stance are held until the pose changes. */
export const gestureLasts = (name: GestureName, times: number): number =>
  name === 'nod' ? 460 * times : name === 'hop' ? HOP * times + 130 : name === 'flinch' ? 420 : Infinity;

export function gesturePose(name: GestureName, t: number, times: number): Pose {
  if (t >= gestureLasts(name, times)) return REST;
  if (name === 'nod') {
    // a bow from the shoulders, quicker down than up
    const u = (t % 460) / 460;
    const d = u < 0.4 ? Math.sin((u / 0.4) * (Math.PI / 2)) : Math.cos(((u - 0.4) / 0.6) * (Math.PI / 2));
    return { x: 0, lift: -20 * d, angle: 5 * d, squash: 0.07 * d };
  }
  if (name === 'hop') {
    const i = Math.floor(t / HOP);
    const air = i < times ? bump(t, i * HOP + 50, HOP - 50) : 0;
    // gathered before each jump, flattened on landing
    const down = i < times ? bump(t, i * HOP, 80) : bump(t, times * HOP, 130);
    return { x: 0, lift: 52 * air - 14 * down, angle: (i % 2 ? -3 : 3) * air, squash: 0.08 * down - 0.05 * air };
  }
  if (name === 'flinch') {
    const k = 1 - t / 420;
    const d = Math.min(1, t / 70) * k * k;
    return { x: -26 * d + Math.sin(t / 22) * 5 * k * d, lift: -12 * d, angle: -9 * d, squash: 0.09 * d };
  }
  if (name === 'slump') {
    const k = rise(t, 480);
    // a long breath out every so often
    const sigh = bump(t % 2600, 900, 900) * k;
    return { x: 0, lift: -18 * k - 7 * sigh, angle: 3.5 * k, squash: 0.035 * k + 0.02 * sigh };
  }
  const k = rise(t, 300);
  const over = bump(t, 160, 320);
  return { x: 0, lift: 14 * k + 16 * over, angle: -2.5 * k, squash: -0.035 * k - 0.04 * over };
}

/** Standing about: the weight goes to one side and the other, and now and then they look around. */
export class Idle {
  private weight = 0;
  private want = 0;
  private shiftIn = 600 + Math.random() * 3000;
  private lookIn = 1500 + Math.random() * 5000;
  private look = 0;
  private side = 1;

  /** `on` false: they come back to the middle and stay there. */
  step(dt: number, on: boolean): Pose {
    if (on) {
      if ((this.shiftIn -= dt) <= 0) {
        this.shiftIn = 2200 + Math.random() * 3200;
        this.want = (this.want > 0 ? -1 : 1) * (0.45 + Math.random() * 0.55);
      }
      if ((this.lookIn -= dt) <= 0) {
        this.lookIn = 3200 + Math.random() * 5000;
        this.look = 900;
        this.side = Math.random() < 0.5 ? -1 : 1;
      }
    }
    const to = on ? this.want : 0;
    this.weight += (to - this.weight) * (1 - Math.exp(-dt / 300));
    this.look = Math.max(0, this.look - dt);
    const l = on && this.look ? Math.sin((this.look / 900) * Math.PI) * this.side : 0;
    return {
      x: this.weight * 9 + l * 8,
      lift: -7 * Math.abs(to - this.weight),
      angle: this.weight * 1.3 + l * 2.4,
      squash: 0,
    };
  }
}
