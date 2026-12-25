import { type Person } from './Person';
import { calm } from '../ui';
import type { Timeline } from './Timeline';

export interface Spot { x: number; size: number }

export interface Walk {
  from: Spot;
  to: Spot;
  delay?: number;
  /** One step each: how long it takes, and how much of the way it covers. */
  steps: readonly (readonly [ms: number, share: number])[];
  /** How high the body rises over the planted foot, in picture pixels. */
  hop?: number;
  /** From side to side, and into the way they go, in degrees. */
  tilt?: number;
  lean?: number;
  /** A foot has come down (not told when the walk is skipped). */
  onStep?: (i: number) => void;
}

/**
 * Step by step: the body rises over one foot and comes down on the other, tipping from side to side and leaning
 * the way it goes. Short last steps make them slow down before they stop.
 */
export function stroll(play: Timeline, who: Person, w: Walk): number {
  const { from, to, steps, delay = 0, hop = 30, tilt = 3.5, lean = 3 } = w;
  const total = steps.reduce((sum, [ms]) => sum + ms, 0);
  const y = who.y;
  const dir = Math.sign(to.x - from.x);
  const still = calm();
  play.span(delay, total, k => {
    let t = k * total;
    let i = 0;
    let gone = 0;
    while (i < steps.length - 1 && t > steps[i]![0]) {
      t -= steps[i]![0];
      gone += steps[i]![1];
      i++;
    }
    const [ms, share] = steps[i]!;
    const u = Math.min(1, t / ms);
    // never at one speed: slow off the foot, quick over it
    const at = k === 1 ? 1 : gone + share * (0.2 * u + 0.8 * u * u * (3 - 2 * u));
    who.x = from.x + (to.x - from.x) * at;
    who.size = from.size + (to.size - from.size) * at;
    who.y = y;
    const arc = k === 1 || still ? 0 : Math.sin(Math.PI * u ** 0.85);
    // smaller steps lift less
    const big = Math.min(1, 0.4 + share * 1.8);
    const side = i % 2 ? -1 : 1;
    who.walking = k < 1;
    who.lift = arc * hop * big * who.size;
    who.swing = arc * side;
    who.lean = k === 1 || still ? 0 : arc * side * tilt + dir * lean * (1 - k ** 3);
  });
  let end = delay;
  steps.forEach(([ms], i) => {
    end += ms;
    play.show(end, () => {
      who.kick(i === steps.length - 1 ? 0.06 : 0.042);
      w.onStep?.(i);
    });
  });
  return end;
}
