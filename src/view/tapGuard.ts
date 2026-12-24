/**
 * A double tap must not press whatever came up under the finger: a tap on something else, at about the
 * same place, right after one, is ignored. The same thing tapped again, or another place, is not.
 */
export const GUARD_MS = 350;
export const GUARD_PX = 72;

export function createTapGuard() {
  let last: { target: object; x: number; y: number; at: number } | null = null;
  return (target: object, x: number, y: number, now: number): boolean => {
    if (last && last.target !== target && now - last.at < GUARD_MS && Math.hypot(x - last.x, y - last.y) <= GUARD_PX) return false;
    last = { target, x, y, at: now };
    return true;
  };
}
