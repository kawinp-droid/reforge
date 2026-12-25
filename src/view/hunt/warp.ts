/**
 * Lean, shear and squash in one. Phaser can only turn and scale, but a turn, a scale and another turn inside it make
 * any of these: the outer object takes `turn`, `sx`, `sy`, what is inside it takes `inner`. Pure.
 */
export interface Warp { turn: number; sx: number; sy: number; inner: number }

/**
 * About the feet. `side` 1 or -1: the way the picture is to look (in between while it turns round; a picture that is
 * drawn to the left goes in with its own `sx` negative). `tip`: turned forward, radians. `shear`: the head goes forward
 * by this part of the height while the feet stay flat on the ground.
 */
export function warp(out: Warp, side: number, tip: number, shear: number, sx: number, sy: number): Warp {
  const c = Math.cos(tip);
  const s = Math.sin(tip);
  const a = side * c * sx;
  const b = side * (-c * shear - s) * sy;
  const p = s * sx;
  const d = (-s * shear + c) * sy;
  const e = (a + d) / 2;
  const f = (a - d) / 2;
  const g = (p + b) / 2;
  const h = (p - b) / 2;
  const q = Math.hypot(e, h);
  const r = Math.hypot(f, g);
  const a1 = r > 1e-9 ? Math.atan2(g, f) : 0;
  const a2 = Math.atan2(h, e);
  out.sx = q + r;
  out.sy = q - r;
  out.turn = (a2 + a1) / 2;
  out.inner = (a2 - a1) / 2;
  return out;
}
