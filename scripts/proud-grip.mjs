// Bends the wrist of hero-proud so that his closed fingers lie along a weapon held corner to corner.
// Starts from the picture as it was first drawn (kept in git), so running it again gives the same result.
//   node scripts/proud-grip.mjs            -> public/assets/hero-proud.webp
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';

const SOURCE = process.env.PROUD_SOURCE ?? 'ab5caa8:public/assets/hero-proud.webp';
const BEND = (30 * Math.PI) / 180;
const PAD = 40; // room on the left for the leaning hand
const WRIST = { x: 28, from: 222, over: 46 }; // the arm bends over this many px above `from`
const HAND_TOP = 100; // nothing of him is higher
const FAR = 100; // the hand is left of this
const FINE = 3; // samples per px, each way

const raw = execFileSync('git', ['show', SOURCE], { maxBuffer: 1e8 });
const { data, info } = await sharp(raw).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: w, height: h } = info;
const at = (x, y, c) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : data[(y * w + x) * 4 + c]);
/** Colour (times alpha) and alpha at a point between pixels. */
function sample(x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, out = [0, 0, 0, 0];
  for (const [dx, dy, k] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
    const a = (at(x0 + dx, y0 + dy, 3) / 255) * k;
    for (let c = 0; c < 3; c++) out[c] += at(x0 + dx, y0 + dy, c) * a;
    out[3] += a;
  }
  return out;
}

// the middle line of the arm, bent: a point and a direction every quarter px
const line = [];
for (let s = 0, x = WRIST.x, y = WRIST.from; s < 150; s += 0.25) {
  const t = Math.min(1, s / WRIST.over);
  const angle = BEND * t * t * (3 - 2 * t);
  line.push({ s, x, y, ux: -Math.sin(angle), uy: -Math.cos(angle) });
  x -= Math.sin(angle) * 0.25;
  y -= Math.cos(angle) * 0.25;
}
/** Where a point of the new picture was in the old one. */
function before(x, y) {
  let best = line[0], least = Infinity;
  for (const p of line) {
    const d = (x - p.x) ** 2 + (y - p.y) ** 2;
    if (d < least) [least, best] = [d, p];
  }
  const dx = x - best.x, dy = y - best.y;
  return { x: WRIST.x + dx * -best.uy + dy * best.ux, y: WRIST.from - best.s - (dx * best.ux + dy * best.uy) };
}

const W = w + PAD;
const out = Buffer.alloc(W * h * 4);
for (let y = 0; y < h; y++) {
  for (let X = 0; X < W; X++) {
    const x = X - PAD, i = (y * W + X) * 4;
    if (y >= WRIST.from || x >= FAR) {
      for (let c = 0; c < 4; c++) out[i + c] = at(x, y, c);
      continue;
    }
    if (y < HAND_TOP - 20) continue;
    const sum = [0, 0, 0, 0];
    for (let j = 0; j < FINE * FINE; j++) {
      const p = before(x + ((j % FINE) + 0.5) / FINE - 0.5, y + (Math.floor(j / FINE) + 0.5) / FINE - 0.5);
      if (p.x < FAR) sample(p.x, p.y).forEach((v, c) => (sum[c] += v));
    }
    for (let c = 0; c < 3; c++) out[i + c] = sum[3] ? Math.round(sum[c] / sum[3]) : 0;
    out[i + 3] = Math.round((sum[3] / (FINE * FINE)) * 255);
  }
}
/** Where a point of the old hand is now, 0-1 in the new picture. */
function after(x, y) {
  const p = line[Math.min(line.length - 1, Math.round((WRIST.from - y) * 4))], u = x - WRIST.x;
  return { x: +((p.x + u * -p.uy + PAD) / W).toFixed(3), y: +((p.y + u * p.ux) / h).toFixed(3) };
}
const file = process.env.PROUD_OUT ?? 'public/assets/hero-proud.webp';
await sharp(out, { raw: { width: W, height: h, channels: 4 } }).webp({ quality: 92 }).toFile(file);
console.log(file, W, h, 'fist', after(47, 138), 'footX', +((0.619 * w + PAD) / W).toFixed(3));
