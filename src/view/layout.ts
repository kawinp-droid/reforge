export const WIDTH = 720;

/** Logical size: 720 wide, as tall as the screen ratio asks within 1280-1600. */
export function gameSize(w: number, h: number): { width: number; height: number } {
  const ratio = w > 0 && h > 0 ? Math.round((WIDTH * h) / w) : 0;
  return { width: WIDTH, height: Math.min(1600, Math.max(1280, ratio)) };
}
