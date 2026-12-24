/** How a held buy button repeats: the wait before it starts, the least time between steps, the speed. */
export const HOLD = { waitMs: 360, stepMs: 80, frameMs: 100, perSec: 4, gain: 12, topPerSec: 60 };

/** Counts while a buy button is held down. `advance` gives how many to buy now, most often 0. */
export function createHoldBuy(): { advance(ms: number): number } {
  let waited = 0;
  let ran = 0;
  let step = HOLD.stepMs;
  // the first one comes the moment the wait is over
  let due = 1;
  return {
    advance(ms) {
      // a stalled frame counts as a short one
      const dt = Math.min(ms, HOLD.frameMs);
      waited += dt;
      if (waited < HOLD.waitMs) return 0;
      due += (Math.min(HOLD.topPerSec, HOLD.perSec + HOLD.gain * ran) * dt) / 1000;
      ran += dt / 1000;
      step += dt;
      if (step < HOLD.stepMs || due < 1) return 0;
      const n = Math.floor(due);
      due -= n;
      step = 0;
      return n;
    },
  };
}
