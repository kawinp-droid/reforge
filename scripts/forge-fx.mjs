#!/usr/bin/env node
// The hot iron, the instruments and the seals of the forge, drawn by rule and lit like metal:
//
//   node scripts/forge-fx.mjs     -> public/assets/forge-fx.webp and src/scenes/forge/atlas.ts (where each piece lies)
//
// Every piece is a shape (SVG). Its distance to the edge gives it a bevel, the bevel a normal, the normal the
// light; an uneven ink line goes round it, as round the painted figures. Light is drawn the same way: white hot
// in the middle of a stroke, its colour at the edge, ink behind it so that it reads on fire too.

import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** Drawn this much larger, then brought down. */
const S = 3;

// ---------- numbers ----------

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const hash = (x, y, s = 0) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const wrap = (v, n) => (n ? ((v % n) + n) % n : v);
/** Smooth noise 0-1; repeats every `px`/`py` cells when given. */
function noise(x, y, s = 0, px = 0, py = 0) {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j].map(k => k * k * (3 - 2 * k));
  const at = (a, b) => hash(wrap(i + a, px), wrap(j + b, py), s);
  return lerp(lerp(at(0, 0), at(1, 0), u), lerp(at(0, 1), at(1, 1), u), v);
}
const fbm = (x, y, s = 0, px = 0, py = 0) => noise(x, y, s, px, py) * 0.55 + noise(x * 2, y * 2, s + 1, px * 2, py * 2) * 0.3 + noise(x * 4, y * 4, s + 2, px * 4, py * 4) * 0.15;
/** The nearest of scattered points: how far, a number of its own, and the way to it. */
function cell(x, y, s) {
  let [near, id, vx, vy] = [9, 0, 0, 0];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const [cx, cy] = [i + a, j + b];
    const [dx, dy] = [cx + hash(cx, cy, s) - x, cy + hash(cx, cy, s + 1) - y];
    const d = Math.hypot(dx, dy);
    if (d < near) [near, id, vx, vy] = [d, hash(cx, cy, s + 2), dx, dy];
  }
  return [near, id, vx, vy];
}

const hex = c => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const ramp = (...stops) => {
  const rgb = stops.map(([at, c]) => [at, hex(c)]);
  return v => {
    if (v <= rgb[0][0]) return rgb[0][1];
    for (let i = 1; i < rgb.length; i++) if (v <= rgb[i][0]) { const k = (v - rgb[i - 1][0]) / (rgb[i][0] - rgb[i - 1][0]); return rgb[i][1].map((c, n) => lerp(rgb[i - 1][1][n], c, k)); }
    return rgb.at(-1)[1];
  };
};

const GOLD = ramp([0, 0x3b1c0a], [0.25, 0x8a4f1b], [0.5, 0xd08d35], [0.72, 0xf0bf5f], [0.88, 0xffe59a], [1, 0xfffbe2]);
const IRON = ramp([0, 0x0d0c11], [0.25, 0x272730], [0.5, 0x474a56], [0.72, 0x747a88], [0.88, 0xa9b1be], [1, 0xeef3f8]);
const STEEL = ramp([0, 0x1b1c22], [0.25, 0x474a54], [0.5, 0x7f838e], [0.72, 0xb2b7c0], [0.88, 0xdfe3e9], [1, 0xffffff]);
const HOT = ramp([0, 0x24080a], [0.16, 0x5e120d], [0.32, 0xb02410], [0.5, 0xf0560f], [0.66, 0xff9620], [0.82, 0xffd257], [0.94, 0xfff2ae], [1, 0xfffdf0]);
const INK = hex(0x160a08);
const GEMS = {
  gold: ramp([0, 0x5a2604], [0.3, 0xb8640c], [0.55, 0xffb024], [0.8, 0xffe27a], [1, 0xfffdf0]),
  red: ramp([0, 0x3a0408], [0.3, 0x99101a], [0.55, 0xf53a28], [0.8, 0xff9a70], [1, 0xfff2ea]),
  cyan: ramp([0, 0x04254a], [0.3, 0x0c6aa6], [0.55, 0x2cc4f5], [0.8, 0x9af2ff], [1, 0xf6ffff]),
  violet: ramp([0, 0x210640], [0.3, 0x5c1fa8], [0.55, 0xa650ff], [0.8, 0xdcb0ff], [1, 0xfcf4ff]),
};
/** Light, from the edge of a stroke to its heart. */
const LIGHT = {
  gold: ramp([0, 0xd06a08], [0.35, 0xffb52e], [0.7, 0xffe69a], [1, 0xfffdf2]),
  red: ramp([0, 0xb30c10], [0.35, 0xff3d22], [0.7, 0xff9468], [1, 0xfff0e4]),
  cyan: ramp([0, 0x0a6cc8], [0.35, 0x2fcfff], [0.7, 0xa4f4ff], [1, 0xf8ffff]),
  violet: ramp([0, 0x6a1cd0], [0.35, 0xb060ff], [0.7, 0xdfb8ff], [1, 0xfdf6ff]),
  white: ramp([0, 0xb8b8b8], [0.5, 0xffffff], [1, 0xffffff]),
};

// ---------- a sheet to draw on ----------

/** Squared distance to the nearest pixel where `seen` is false (Felzenszwalb). */
function distance(seen, w, h) {
  const out = new Float32Array(w * h);
  const n = Math.max(w, h);
  const [f, d, v, z] = [new Float64Array(n), new Float64Array(n), new Int32Array(n), new Float64Array(n + 1)];
  const line = len => {
    let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
    for (let q = 1; q < len; q++) {
      let s;
      do { const r = v[k]; s = (f[q] + q * q - f[r] - r * r) / (2 * q - 2 * r); } while (s <= z[k] && --k > -1);
      k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]]; }
  };
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = seen[y * w + x] ? 1e12 : 0; line(h); for (let y = 0; y < h; y++) out[y * w + x] = d[y]; }
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = out[y * w + x]; line(w); for (let x = 0; x < w; x++) out[y * w + x] = Math.sqrt(Math.min(d[x], 1e8)) / S; }
  return out;
}

const L = (([x, y, z]) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; })([-0.42, -0.78, 0.62]);

class Sheet {
  /** `ox, oy`: where the origin of the shapes lies. */
  constructor(w, h, ox = w / 2, oy = h / 2) {
    Object.assign(this, { w, h, ox, oy, W: w * S, H: h * S, px: new Float32Array(w * h * S * S * 4) });
  }
  async mask(svg) {
    const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="${this.W}" height="${this.H}" viewBox="${-this.ox} ${-this.oy} ${this.w} ${this.h}" fill="#fff" stroke-linejoin="round">${svg}</svg>`;
    const raw = await sharp(Buffer.from(doc)).ensureAlpha().extractChannel(3).raw().toBuffer();
    return Uint8Array.from(raw, v => (v > 127 ? 1 : 0));
  }
  /** Lays a colour (0-255) over what is there. */
  over(i, [r, g, b], a) {
    const p = this.px; const k = i * 4; const rest = 1 - a;
    p[k] = r * a + p[k] * rest; p[k + 1] = g * a + p[k + 1] * rest; p[k + 2] = b * a + p[k + 2] * rest; p[k + 3] = a + p[k + 3] * rest;
  }
  each(fn) { for (let y = 0, i = 0; y < this.H; y++) for (let x = 0; x < this.W; x++, i++) fn(i, x / S - this.ox, y / S - this.oy, x, y); }
  /** An uneven line of ink round a shape. */
  ink(m, width, alpha = 1, color = INK) {
    if (!width) return;
    const out = distance(m.map(v => 1 - v), this.W, this.H);
    this.each((i, x, y) => { if (!m[i] && out[i] < width + 1) this.over(i, color, alpha * clamp((width * (0.72 + 0.56 * noise(x / 9, y / 9, 5)) - out[i]) * 2)); });
  }
  /** Beaten or cast metal. `bevel`: how wide its slope is; `round`: a cushion instead of a facet. */
  async metal(svg, { mat = GOLD, bevel = 4, ink = 3, steep = 1.1, round = false, grain = 0.05, lift = 0, hammered = 0, warm = 0.16, seed = 1 } = {}) {
    const m = await this.mask(svg);
    this.ink(m, ink);
    const d = distance(m, this.W, this.H);
    const height = new Float32Array(d.length);
    this.each((i, x, y) => {
      if (!m[i]) return;
      const k = clamp(d[i] / bevel);
      height[i] = bevel * steep * (round ? Math.sqrt(1 - (1 - k) ** 2) : k);
      if (hammered) { const [d1] = cell(x / 11, y / 11, seed); height[i] += hammered * d1 * d1 * 4 * k; }
    });
    const { W, H } = this;
    this.each((i, x, y, px, py) => {
      if (!m[i]) return;
      const at = (a, b) => { const j = clamp(py + b, 0, H - 1) * W + clamp(px + a, 0, W - 1); return m[j] ? height[j] : 0; };
      const [nx, ny] = [((at(-1, 0) - at(1, 0)) * S) / 2, ((at(0, -1) - at(0, 1)) * S) / 2];
      const l = Math.hypot(nx, ny, 1);
      const lit = (nx * L[0] + ny * L[1] + L[2]) / l;
      let v = 0.5 + (lit - L[2]) * 0.72 + lift;
      // flat steps of light, softened: painted, not rendered
      v = lerp(v, Math.round(v * 6) / 6, 0.45);
      v += (fbm(x / 3, y / 26, seed) - 0.5) * grain * 3 + (noise(x / 14, y / 14, seed + 4) - 0.5) * grain * 2;
      // the worn edge catches the light
      const edge = 1 - clamp(Math.abs(d[i] - bevel) / 1.1);
      v += edge * (ny + nx * 0.5 < 0 || lit > L[2] ? 0.28 : 0.05);
      v -= (1 - clamp(d[i] / 1.4)) * 0.12;
      const c = [...mat(clamp(v))];
      // the fire below gives back a warm edge
      const back = clamp((ny * 0.8 + nx * 0.3) / l) * warm * 2;
      c[0] = lerp(c[0], 255, back); c[1] = lerp(c[1], 122, back); c[2] = lerp(c[2], 40, back);
      this.over(i, c, 1);
    });
    return this;
  }
  /** A cut stone: flat facets round a table, light gathered at its foot, one sharp glint. */
  async gem(svg, color, { cx = 0, cy = 0, r = 10, facets = 8, ink = 2.5, turn = 0, lit = 0 } = {}) {
    const m = await this.mask(svg);
    this.ink(m, ink);
    const d = distance(m, this.W, this.H);
    let deep = 0;
    for (const v of d) deep = Math.max(deep, v);
    this.each((i, x, y) => {
      if (!m[i]) return;
      const [dx, dy] = [(x - cx) / r, (y - cy) / r];
      const table = d[i] > deep * 0.45;
      const a = Math.round(((Math.atan2(dy, dx) - turn) / (Math.PI * 2)) * facets) * ((Math.PI * 2) / facets) + turn;
      let v = table ? 0.52 - dx * 0.12 - dy * 0.2 : 0.46 - Math.cos(a) * 0.22 - Math.sin(a) * 0.3;
      if (table && dx + dy * 1.4 < -0.25) v += 0.2;
      v += smooth(0.1, 1, dy) * 0.38 * (table ? 1 : 0.5) + lit;
      if (Math.abs(d[i] - deep * 0.45) < 0.55) v += 0.22;
      v += 0.75 * smooth(0.2, 0.05, Math.hypot(dx + 0.34, dy + 0.42));
      this.over(i, GEMS[color](clamp(v)), 1);
    });
    return this;
  }
  /** Drawn light. */
  async light(svg, color, { ink = 3, shade = 0.85, core = 1, heart = 4, alpha = 1 } = {}) {
    const m = await this.mask(svg);
    this.ink(m, ink, shade);
    const d = distance(m, this.W, this.H);
    this.each((i, x, y) => { if (m[i]) this.over(i, LIGHT[color](clamp((d[i] / heart) * core * (0.75 + 0.5 * noise(x / 7, y / 7, 9)))), alpha); });
    return this;
  }
  /** One value for each point. `fn(x, y)` gives [rgb, alpha] or nothing. */
  field(fn) { this.each((i, x, y) => { const c = fn(x, y); if (c) this.over(i, c[0], clamp(c[1])); }); return this; }
  async done(blur = 0) {
    const out = Buffer.alloc(this.W * this.H * 4);
    for (let i = 0; i < out.length; i += 4) { const a = this.px[i + 3]; if (a > 0) { for (let c = 0; c < 3; c++) out[i + c] = clamp(this.px[i + c] / a, 0, 255); out[i + 3] = a * 255; } }
    let img = sharp(out, { raw: { width: this.W, height: this.H, channels: 4 } });
    if (blur) img = sharp(await img.blur(blur * S).raw().toBuffer(), { raw: { width: this.W, height: this.H, channels: 4 } });
    return { w: this.w, h: this.h, data: await img.resize(this.w, this.h, { kernel: 'lanczos3' }).png().toBuffer() };
  }
}

// ---------- shapes ----------

const P = pts => `M${pts.map(p => p.map(v => v.toFixed(2)).join(' ')).join('L')}Z`;
const pol = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
const DEG = Math.PI / 180;
const poly = (...pts) => `<path d="${P(pts)}"/>`;
const ring = (r, w, extra = '') => `<circle r="${r}" fill="none" stroke="#fff" stroke-width="${w}" ${extra}/>`;
const disc = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const rect = (x, y, w, h, r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
const ngon = (n, r, turn = 0) => Array.from({ length: n }, (_, i) => pol(r, turn + (i * Math.PI * 2) / n));
const hoop = (n, r, w, turn = 0) => `<path d="${P(ngon(n, r, turn))}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linejoin="miter"/>`;
const around = (n, fn, turn = 0) => Array.from({ length: n }, (_, i) => `<g transform="rotate(${turn + (i * 360) / n})">${fn(i)}</g>`).join('');
const diamond = (x, y, a, b = a) => poly([x, y - b], [x + a, y], [x, y + b], [x - a, y]);
/** A sickle of light along a circle: thin at its tail, wide at its head. */
const sickle = (r, from, span, w, out = 1) => {
  const [a, b] = [[], []];
  for (let i = 0; i <= 24; i++) { const k = i / 24; const t = (from + span * k) * DEG; const wide = w * k ** 1.6 * (k > 0.93 ? (1 - k) / 0.07 : 1); a.push(pol(r + wide * out, t)); b.push(pol(r - Math.min(1.5, wide * 0.3), t)); }
  return poly(...a, ...b.reverse());
};
/** Signs of our own: drops, sparks, waves and arcs of the forge, no letters. */
function runes(n, r, size, seed, w) {
  let s = seed;
  const next = k => (s = (s * 48271) % 2147483647) % k;
  const k = size;
  const signs = [
    `<path d="M${-k * 0.8} ${k * 0.5}A${k * 0.9} ${k * 0.9} 0 0 1 ${k * 0.8} ${k * 0.5}"/><circle cy="${k * 0.45}" r="${w * 0.45}"/>`,
    `<path d="M0 ${-k}Q${k * 0.9} ${k * 0.2} 0 ${k * 0.8}Q${-k * 0.9} ${k * 0.2} 0 ${-k}"/>`,
    `<path d="M${-k * 0.8} ${-k * 0.3}Q${-k * 0.4} ${-k} 0 ${-k * 0.3}T${k * 0.8} ${-k * 0.3}M${-k * 0.8} ${k * 0.6}Q${-k * 0.4} ${-k * 0.1} 0 ${k * 0.6}T${k * 0.8} ${k * 0.6}"/>`,
    `<circle r="${k * 0.62}"/><circle r="${w * 0.3}"/>`,
    `<path d="M${-k * 0.7} ${-k * 0.6}L0 ${k * 0.1}L${k * 0.7} ${-k * 0.6}"/><circle cy="${k * 0.75}" r="${w * 0.4}"/>`,
    `<path d="M0 ${-k}L${k * 0.55} 0L0 ${k}L${-k * 0.55} 0Z"/>`,
  ];
  let last = -1;
  return `<g fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round">${around(n, () => {
    let pick = next(signs.length);
    if (pick === last) pick = (pick + 1) % signs.length;
    last = pick;
    return `<g transform="translate(0 ${-r})">${signs[pick]}</g>`;
  })}</g>`;
}

const pieces = {};
const add = async (name, sheet, blur) => { pieces[name] = await sheet.done(blur); };

// ---------- the iron ----------
// Drawn at 2:1. The body lies `BAR.pad` inside the picture; src/scenes/forge/metal.ts bends it.
const BAR = { w: 500, h: 148, pad: 14 };
async function bar() {
  const { w, h, pad } = BAR;
  const bh = h - pad * 2;
  // a cast ingot: straight, sharp, its corners cut
  const c = 15;
  const shape = poly([pad + c, pad], [w - pad - c, pad], [w - pad, pad + c], [w - pad, h - pad - c], [w - pad - c, h - pad], [pad + c, h - pad], [pad, h - pad - c], [pad, pad + c]);
  // a wide bevel runs round a raised front face, and the smith's mark is struck in the front
  const lip = { l: pad + 36, r: w - pad - 36, t: pad + 33, b: h - pad - 27 };
  const marks = [[w / 2 - 74, 13], [w / 2, 20], [w / 2 + 74, 13]];
  /** `heat` null: cold. Otherwise how hot the heart is. No noise anywhere: streaks and specks read as wood. */
  const draw = async heat => {
    const s = new Sheet(w, h, 0, 0);
    const m = await s.mask(shape);
    s.ink(m, 9, 1, heat === null ? INK : hex([0x1d0807, 0x2c0c06, 0x4a1808][heat]));
    const d = distance(m, s.W, s.H);
    s.each((i, x, y) => {
      if (!m[i]) return;
      // how far out on each bevel: the greatest one owns the point, so they meet in a clean mitre
      const out = { t: (lip.t - y) / (lip.t - pad), b: (y - lip.b) / (h - pad - lip.b), l: (lip.l - x) / (lip.l - pad), r: (x - lip.r) / (w - pad - lip.r) };
      const [side, far] = Object.entries(out).sort((p, q) => q[1] - p[1])[0];
      const front = far <= 0;
      const k = clamp((y - lip.t) / (lip.b - lip.t));
      // polished: a bright sky above, a hard dark horizon, light thrown back from below
      let v = front ? (k < 0.46 ? lerp(0.74, 0.56, k / 0.46) : lerp(0.27, 0.5, (k - 0.46) / 0.54))
        : { t: lerp(0.86, 0.95, far), b: lerp(0.2, 0.1, far), l: 0.68 - 0.3 * clamp((y - pad) / bh), r: 0.34 - 0.18 * clamp((y - pad) / bh) }[side];
      // slanted glints
      const band = x + y * 0.8;
      const glint = Math.max(...[[128, 17], [158, 5], [372, 11], [394, 4]].map(([at, half]) => smooth(half + 1.5, half - 1.5, Math.abs(band - at))));
      if (front) v += glint * 0.24;
      // the mark: diamonds sunk in, dark above and bright on the far wall
      let sunk = 0;
      if (front) for (const [cx, r] of marks) {
        const [dx, dy] = [x - cx, y - (lip.t + lip.b) / 2];
        const q = (Math.abs(dx) + Math.abs(dy)) / r;
        if (q < 1) { sunk = 1; v = q < 0.5 ? 0.2 : dy < 0 ? 0.1 : 0.72; }
        else if (q < 1 + 3.5 / r && dy > 0) v = 0.96;
      }
      // worn bright edges where the faces meet
      const edge = front ? Math.min(y - lip.t, lip.b - y, x - lip.l, lip.r - x) : Infinity;
      const worn = smooth(3.4, 1.2, edge) * (y < (lip.t + lip.b) / 2 ? 1 : 0.72);
      const rim = 1 - clamp(d[i] / 4);
      if (heat === null) {
        if (side === 't' || side === 'l') v += rim * 0.15;
        s.over(i, STEEL(clamp(Math.max(v, worn))), 1);
        return;
      }
      // glowing: the light comes from inside, the faces still turn, the edges cool first
      const depth = clamp(d[i] / 44);
      let t = [0.3, 0.55, 0.78][heat] + [0.12, 0.17, 0.2][heat] * (depth ** 0.7 - 0.55) + (v - 0.5) * [0.36, 0.4, 0.4][heat];
      t += worn * [0.16, 0.16, 0.12][heat] - sunk * [0.03, 0.06, 0.08][heat] - rim * [0.05, 0.1, 0.14][heat];
      s.over(i, HOT(clamp(t)), 1);
    });
    return s;
  };
  await add('bar-cold', await draw(null));
  for (const n of [0, 1, 2]) await add(`bar-hot-${n + 1}`, await draw(n));
  // its light on the air around
  await add('bar-bloom', new Sheet(256, 128).field((x, y) => {
    const d = Math.hypot(Math.max(0, Math.abs(x) - 62), y * 1.05);
    return [[255, 255, 255], smooth(62, 0, d) ** 1.7];
  }));
  // a wisp of hot air
  await add('wisp', new Sheet(48, 128).field((x, y) => {
    const k = (y + 64) / 128;
    const off = Math.sin(k * 7) * 7 * (1.2 - k);
    return [[255, 255, 255], smooth(11 * (0.4 + k), 0, Math.abs(x - off)) * Math.sin(Math.PI * clamp(k)) ** 1.2 * 0.8];
  }));
}

// ---------- the tongs ----------
/** The origin is where the jaws bite: the middle of the bar, `TONGS.x` in from the left of the picture. */
const TONGS = { w: 380, h: 190, x: 24, y: 66 };
async function tongs() {
  const s = new Sheet(TONGS.w, TONGS.h, TONGS.x, TONGS.y);
  const limb = (d, w) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="butt"/>`;
  const iron = { mat: IRON, bevel: 5, ink: 4, hammered: 0.5, grain: 0.07, lift: 0.03, warm: 0.28 };
  // the limb that ends in the upper jaw goes behind
  await s.metal(limb('M92 -8C120 4 128 22 170 40C230 62 300 84 380 112', 15) , iron);
  await s.metal(`<path d="M-12 -44L46 -46C70 -46 84 -34 98 -14L112 8L92 22L78 2C68 -14 60 -22 44 -22L2 -21L-8 -24Z"/>`, iron);
  await s.metal(limb('M92 10C124 6 140 4 176 12C240 26 310 44 380 66', 15), iron);
  await s.metal(`<path d="M-12 45L46 46C72 46 88 34 100 20L114 2L98 -14L80 4C70 18 60 23 44 23L2 22L-8 25Z"/>`, iron);
  // teeth in the jaws, the rivet, and a collar on the handles
  for (const x of [4, 18, 32]) { await s.metal(rect(x, -25, 6, 8, 1), { ...iron, bevel: 2, ink: 2 }); await s.metal(rect(x, 18, 6, 8, 1), { ...iron, bevel: 2, ink: 2 }); }
  await s.metal(disc(98, 3, 15), { mat: IRON, bevel: 5, ink: 3.5, lift: 0.08 });
  await s.metal(disc(98, 3, 8.5), { mat: GOLD, bevel: 6, ink: 2, round: true });
  await add('tongs', s);
  // the jaws take the colour of what they hold
  const m = await s.mask(`<path d="M-12 -44L46 -46C70 -46 84 -34 98 -14L78 2C68 -14 60 -22 44 -22L2 -21L-8 -24Z"/><path d="M-12 45L46 46C72 46 88 34 100 20L80 4C70 18 60 23 44 23L2 22L-8 25Z"/>`);
  const hot = new Sheet(TONGS.w, TONGS.h, TONGS.x, TONGS.y);
  hot.each((i, x, y) => {
    if (!m[i]) return;
    const near = smooth(26, 0, Math.abs(y) - 20) * smooth(78, 0, x - 8);
    if (near > 0.01) hot.over(i, HOT(0.28 + near * 0.34), near * 0.95);
  });
  await add('tongs-hot', hot);
}

// ---------- the vessel ----------
/** The glass is `tube` wide and `tall` high; the picture's origin is its upper left corner. */
const VESSEL = { w: 144, h: 660, x: 42, y: 92, tube: 60, tall: 540 };
async function vessel() {
  const { w, h, x: ox, y: oy, tube, tall } = VESSEL;
  const mid = tube / 2;
  const back = new Sheet(w, h, ox, oy);
  await back.metal(rect(-20, -16, tube + 40, tall + 34, 16), { mat: IRON, bevel: 5, ink: 4, hammered: 0.7, lift: -0.08 });
  const hollow = await back.mask(rect(-3, -8, tube + 6, tall + 16, 18));
  back.each((i, x, y) => {
    if (!hollow[i]) return;
    const side = Math.abs(x - mid) / mid;
    const soot = fbm(x / 12, y / 20, 61);
    back.over(i, [lerp(30, 12, side) + soot * 12, lerp(16, 7, side) + soot * 6, lerp(15, 8, side) + soot * 5], 1);
  });
  await add('vessel-back', back);

  const s = new Sheet(w, h, ox, oy);
  // the glass: a long cold gleam on one side, a thin one on the other, darker where it turns away
  s.field((x, y) => {
    if (x < 0 || x > tube || y < -6 || y > tall + 6) return null;
    const side = Math.abs(x - mid) / mid;
    return [[14, 6, 10], smooth(0.62, 1, side) * 0.62];
  });
  s.field((x, y) => {
    if (y < 14 || y > tall - 16) return null;
    const broken = smooth(0.34, 0.42, noise(1, y / 46, 71));
    const a = smooth(4.6, 3.4, Math.abs(x - 12 - 1.2 * noise(y / 30, 0, 3))) * 0.62 * broken + smooth(1.6, 0.6, Math.abs(x - 52)) * 0.5 * smooth(0.4, 0.5, noise(2, y / 60, 72));
    return a > 0.01 ? [[255, 250, 236], a * smooth(14, 44, y) * smooth(tall - 16, tall - 50, y)] : null;
  });
  // rails, with the scale cut into the left one
  const rail = { mat: GOLD, bevel: 4.5, ink: 3 };
  await s.metal(rect(-17, -10, 17, tall + 20, 5), rail);
  await s.metal(rect(tube, -10, 17, tall + 20, 5), { ...rail, seed: 7 });
  for (let i = 1; i < 20; i++) {
    const y = tall - (tall * i) / 20;
    const long = i % 2 === 0;
    s.field((x, py) => {
      const a = smooth(1.7, 0.9, Math.abs(py - y)) * (x > (long ? -15 : -10) && x < -2 ? 1 : 0);
      const lip = smooth(1.1, 0.4, Math.abs(py - y - 2.1)) * (x > (long ? -14 : -9) && x < -2 ? 0.7 : 0);
      return a > 0 ? [hex(0x3a1a08), a] : lip > 0 ? [hex(0xffeeb0), lip] : null;
    });
  }
  // iron straps over the rails
  for (const y of [tall * 0.03, tall * 0.485, tall * 0.965]) for (const x of [-22, tube - 5]) {
    await s.metal(rect(x, y - 13, 27, 26, 4), { mat: IRON, bevel: 4, ink: 3, hammered: 0.5, lift: 0.05 });
    await s.metal(disc(x + 13.5, y, 5), { mat: GOLD, bevel: 4, ink: 2, round: true });
  }
  // the crown: a vent of brass with horns, and a stone
  const crown = side => `<path d="M${mid} -34C${mid + side * 26} -34 ${mid + side * 38} -26 ${mid + side * 52} -40C${mid + side * 56} -22 ${mid + side * 53} 4 ${mid + side * 46} 10L${mid} 10Z"/>`;
  await s.metal(`<path d="M${mid - 15} -30L${mid - 9} -68L${mid} -86L${mid + 9} -68L${mid + 15} -30Z"/>`, { bevel: 7, ink: 3.5 });
  await s.metal(crown(1) + crown(-1), { bevel: 6, ink: 4 });
  await s.metal(rect(-24, -3, tube + 48, 15, 6), { mat: GOLD, bevel: 5, ink: 3, round: true });
  await s.metal(disc(mid, -25, 17), { bevel: 5, ink: 3 });
  await s.gem(disc(mid, -25, 11), 'cyan', { cx: mid, cy: -25, r: 11, ink: 2 });
  // the foot: a cup
  await s.metal(`<path d="M-24 ${tall - 6}L${tube + 24} ${tall - 6}C${tube + 22} ${tall + 14} ${tube + 6} ${tall + 24} ${mid} ${tall + 24}C-6 ${tall + 24} -22 ${tall + 14} -24 ${tall - 6}Z"/>`, { bevel: 7, ink: 4 });
  await s.metal(rect(-26, tall - 10, tube + 52, 13, 6), { bevel: 5, ink: 3, round: true });
  await add('vessel', s);

  // molten metal, repeating every MELT.period downwards
  const melt = (x, y, px, py) => {
    const [bend, sway] = [fbm(x, y, 81, px, py), fbm(x + 3.3, y, 85, px, py)];
    const v = fbm(x + bend * 1.6, y + sway * 1.6, 90, px, py);
    const vein = 1 - Math.abs(fbm(x * 1 + sway, y * 1, 97, px, py) - 0.5) * 6;
    return 0.36 + v * 0.44 + clamp(vein) * 0.22;
  };
  await add('melt', new Sheet(tube, tall + 240, 0, 0).field((x, y) => {
    const side = Math.abs(x - mid) / mid;
    const t = melt(x / 20, y / 30, 0, 8) - side ** 3 * 0.18;
    return [HOT(clamp(lerp(t, Math.round(t * 9) / 9, 0.55))), 1];
  }));
  await add('stream', new Sheet(606 + 240, 32, 0, 0).field((x, y) => {
    const side = Math.abs(y - 16) / 16;
    const t = melt(x / 30, y / 17, 8, 0) - side ** 3 * 0.2 + (y < 12 && y > 6 ? 0.08 : 0);
    return [HOT(clamp(lerp(t, Math.round(t * 9) / 9, 0.55))), 1];
  }));
  // its surface: a boiling lip
  await add('melt-top', new Sheet(72, 40).field((x, y) => {
    const lip = 7 + 2.4 * Math.sin(x / 6) + 1.6 * Math.sin(x / 3.1 + 1);
    const e = Math.hypot(x / 31, y / lip);
    if (Math.abs(x) > 30) return null;
    return [HOT(clamp(1.06 - e * 0.3)), smooth(1.12, 0.94, e)];
  }));
  await add('bubble', new Sheet(32, 32).field((x, y) => {
    const r = Math.hypot(x, y);
    const v = 0.72 + smooth(8, 13, r) * 0.2 + (x + y < -7 && r < 10 ? 0.26 : 0) - (r < 9 ? 0.1 : 0);
    return [r > 12.4 ? hex(0x7a2408) : HOT(clamp(v)), smooth(14.4, 13.4, r) * (r > 8.6 ? 1 : 0.72)];
  }));

  // the pointer: a brass hand with a burning stone; its point is at the origin
  const hand = new Sheet(92, 64, 86, 32);
  await hand.metal(poly([-1, 0], [-34, -24], [-46, -27], [-42, -13], [-62, -15], [-80, -5], [-72, 0], [-80, 5], [-62, 15], [-42, 13], [-46, 27], [-34, 24]), { bevel: 7, ink: 4.5 });
  await hand.gem(diamond(-36, 0, 13, 13), 'red', { cx: -36, cy: 0, r: 13, facets: 4, turn: Math.PI / 4, lit: 0.1 });
  await add('pointer', hand);

  // one edge of the good band: a clasp over glass and rails
  const clasp = new Sheet(136, 30);
  await clasp.metal(`<path d="M-50 -4L-30 -3L-22 0L-30 3L-50 4Z"/><path d="M50 -4L30 -3L22 0L30 3L50 4Z"/>`, { bevel: 3, ink: 3 });
  await clasp.light(rect(-31, -1.6, 62, 3.2, 1.5), 'gold', { ink: 2.5, heart: 1.4 });
  for (const x of [-51, 51]) { await clasp.metal(diamond(x, 0, 12), { bevel: 4, ink: 3 }); await clasp.gem(diamond(x, 0, 6), 'gold', { cx: x, r: 6, facets: 4, ink: 1.2, turn: Math.PI / 4, lit: 0.12 }); }
  await add('clasp', clasp);
  // the sign of the good heat
  const sign = new Sheet(64, 64);
  await sign.light(`<path d="M0 -25C7 -14 17 -8 14 6C12 17 6 21 0 25C-6 21 -12 17 -14 6C-15 -2 -8 -4 -7 -11C-3 -8 -2 -4 -2 0C3 -6 3 -16 0 -25Z" fill="none" stroke="#fff" stroke-width="4.4"/>${diamond(0, 11, 5, 7)}`, 'gold', { ink: 2.5, heart: 2 });
  await add('sign-heat', sign);
  await add('band', new Sheet(64, 64).field((x, y) => [[255, 255, 255], 0.35 + 0.65 * smooth(0.45, 1, Math.max(Math.abs(y) / 32, Math.abs(x) / 32))]));

  // the trough
  const trough = new Sheet(668, 84, 31, 26);
  const long = 606;
  await trough.metal(`<path fill-rule="evenodd" d="M-16 -14H${long + 16}V46H-16ZM2 0V32H${long - 2}V0Z"/>`, { mat: IRON, bevel: 6, ink: 4, hammered: 0.7, lift: 0.03 });
  await trough.metal(`<path fill-rule="evenodd" d="M-4 -5H${long + 4}V37H-4ZM0 0V32H${long}V0Z"/>`, { bevel: 2.4, ink: 1.4 });
  for (let i = 1; i < 10; i++) if (i !== 5) for (const y of [-9.5, 41.5]) await trough.metal(disc((long * i) / 10, y, 3.4), { bevel: 3, ink: 1.4, round: true });
  await trough.metal(poly([long / 2 - 34, -15], [long / 2 - 22, -22], [long / 2 + 22, -22], [long / 2 + 34, -15], [long / 2 + 22, -3], [long / 2 - 22, -3]), { bevel: 4, ink: 3 });
  await trough.gem(diamond(long / 2, -12.5, 9, 6), 'cyan', { cx: long / 2, cy: -12.5, r: 8, facets: 4, ink: 1.4 });
  for (const [x, side] of [[0, -1], [long, 1]]) {
    const at = (a, b) => [x + side * a, 16 + b];
    await trough.metal(poly(at(-14, -34), at(14, -36), at(25, -24), at(20, -12), at(28, 0), at(20, 12), at(25, 24), at(14, 36), at(-14, 34), at(-7, 14), at(-16, 0), at(-7, -14)), { bevel: 6, ink: 4 });
    await trough.gem(disc(x + side * 7, 16, 8.5), 'cyan', { cx: x + side * 7, cy: 16, r: 8.5, ink: 2 });
  }
  // light along the glass of the channel
  trough.field((x, y) => (x > 12 && x < long - 12 && y > 3 && y < 8 ? [[255, 246, 226], 0.3 * smooth(0.35, 0.5, noise(x / 70, 2, 14))] : null));
  await add('trough', trough);

  // the badge for the time
  const badge = new Sheet(168, 66);
  await badge.metal(poly([-60, -24], [60, -24], [68, -14], [78, 0], [68, 14], [60, 24], [-60, 24], [-68, 14], [-78, 0], [-68, -14]), { bevel: 5, ink: 4 });
  const inner = await badge.mask(poly([-57, -16], [57, -16], [64, 0], [57, 16], [-57, 16], [-64, 0]));
  badge.ink(inner, 1.6);
  badge.each((i, x, y) => { if (inner[i]) { const v = fbm(x / 9, y / 7, 44); badge.over(i, [58 + v * 26 - y * 0.5, 22 + v * 12, 16 + v * 8], 1); } });
  await add('badge', badge);
}

// ---------- the seals ----------
// Drawn with the circle to hit at SEAL.r; the closing rings twice, at RING.far and RING.near.
const SEAL = { r: 75, final: 74 };
const RING = { far: 150, near: 75 };

const chevrons = (k, gap = 0) => [-0.62, 0.06].map((dy, i) => `<path d="${P([[-0.8, dy], [-0.62, dy - 0.1], [0, dy + 0.3], [0.62, dy - 0.1], [0.8, dy], [0.7, dy + 0.36], [0, dy + 0.82], [-0.7, dy + 0.36]].map(([x, y]) => [x * k, y * k + i * gap]))}"/>`).join('');
const arrow = k => poly(...[[-0.95, -0.12], [-0.7, -0.24], [0.02, -0.2], [-0.12, -0.66], [0.98, 0], [-0.12, 0.66], [0.02, 0.2], [-0.7, 0.24], [-0.95, 0.12], [-0.72, 0]].map(([x, y]) => [x * k, y * k]));
const slashes = k => [-0.6, 0, 0.6].map((x, i) => { const l = i === 1 ? 0.92 : 0.7; return poly(...[[x + 0.34, -l], [x + 0.2, 0.1], [x - 0.34, l], [x - 0.12, -0.1]].map(([a, b]) => [a * k, b * k])); }).join('');
const star = k => poly(...Array.from({ length: 8 }, (_, i) => pol(k * (i % 2 ? 0.34 : i % 4 ? 0.8 : 1), (i * Math.PI) / 4 - Math.PI / 2)));

async function seals() {
  const T = SEAL.r;
  // The mark is a solid medal: dark, one strong rim, a big sign. The ring that closes is the only other line there.
  const medal = async (name, color, size, r, shapes, studs = '') => {
    const s = new Sheet(size, size);
    s.field((x, y) => { const d = Math.hypot(x, y); return d < r + 4 ? [hex(0x1c0b0a).map((c, i) => c + [20, 12, 14][i] * smooth(r, 0, Math.hypot(x, y + r * 0.35))), 0.9 * smooth(r + 4, r - 1, d)] : null; });
    for (const shape of shapes) await s.light(shape, color, { ink: 4, heart: 5 });
    await s.light(ring(r, 12), color, { ink: 5, heart: 4.6 });
    if (studs) await s.light(studs, color, { ink: 3.4, heart: 3.4 });
    await add(name, s);
  };
  await medal('seal-tap', 'gold', 236, T, [], around(4, () => diamond(0, -T, 9, 14)));
  await medal('seal-heavy', 'red', 256, T, [], around(4, () => poly([-13, -T - 11], [13, -T - 11], [0, -T + 13]), 45));
  // draw: its head points the way (turned by the game)
  await medal('seal-draw', 'cyan', 288, T, [poly([T + 56, 0], [T + 6, -44], [T + 6, 44])]);
  // rush: three blades flung round
  await medal('seal-rush', 'violet', 272, T, [around(3, () => sickle(T + 14, 0, 74, 20))]);
  const F = SEAL.final;
  await medal('seal-final', 'red', 346, F, [], around(8, () => poly([-10, -F - 12], [10, -F - 12], [0, -F + 12])));
  // the medal alight: press now
  await add('seal-lit', new Sheet(180, 180).field((x, y) => { const d = Math.hypot(x, y); return d < 80 ? [[255, 255, 255], smooth(80, 73, d) * lerp(0.5, 1, smooth(0, 74, d))] : null; }));
  const gild = new Sheet(346, 346);
  await gild.light(ring(F + 13, 3), 'gold', { ink: 2.6, heart: 3 });
  await add('seal-final-gold', gild);

  // the signs that turn round every seal; white, to be tinted
  const crown = new Sheet(236, 236);
  await crown.light(ring(107, 2.6) + ring(83, 1.6) + runes(14, 95, 6.5, 7919, 2.6), 'white', { ink: 2.2, shade: 0.75 });
  await add('runes', crown);
  const great = new Sheet(332, 332);
  await great.light(ring(160, 3.2) + ring(131, 1.8) + runes(22, 145.5, 8.5, 104729, 3), 'white', { ink: 2.4, shade: 0.75 });
  await add('runes-great', great);

  const glyph = async (name, color, svg, size = 124) => { const s = new Sheet(size, size); await s.light(svg, color, { ink: 4.5, shade: 1, heart: 7 }); await add(`glyph-${name}`, s); };
  await glyph('tap', 'gold', star(34));
  await glyph('heavy', 'red', chevrons(44));
  await glyph('draw', 'cyan', arrow(52));
  await glyph('rush', 'violet', slashes(42));
  await glyph('final', 'gold', chevrons(50, 2), 140);

  // ---- the rings that close ----
  // Each is drawn large for its way in, and small with a strong line for the moment it arrives.
  const closing = async (name, color, shapes, w = 9) => {
    for (const [part, R, q, line] of [['', RING.far, 1, w], ['-near', RING.near, 0.6, w * 0.85]]) {
      const size = Math.round((R + 52 * q) * 2);
      const s = new Sheet(size, size);
      await s.light(ring(R, line), color, { ink: 5 * q + 1, shade: 0.75, heart: line * 0.42 });
      await s.light(shapes(R, q), color, { ink: 4 * q + 1, shade: 0.75, heart: 6 * q });
      // its breath, outside only: what counts is the inner edge
      const under = new Sheet(size, size);
      const tint = LIGHT[color](0.32);
      under.field((x, y) => { const d = (Math.hypot(x, y) - R) / q; if (d < -8 || d > 40) return null; const a = Math.atan2(y, x); return [tint, 0.5 * smooth(40, 0, d) * smooth(-8, 0, d) * (0.45 + 0.75 * noise(Math.cos(a) * 5 + 40, Math.sin(a) * 5 + 40, 33))]; });
      for (let i = 0; i < s.px.length; i += 4) { const rest = 1 - s.px[i + 3]; for (let c = 0; c < 4; c++) s.px[i + c] += under.px[i + c] * rest; }
      await add(`ring-${name}${part}`, s);
    }
  };
  // One plain white ring for every blow, unlike any mark; four wedges show that it moves inwards.
  await closing('close', 'white', (R, q) => around(4, () => poly([-17 * q, -R - 30 * q], [17 * q, -R - 30 * q], [0, -R - 3 * q]), 45), 14);
  // the moment itself: white fire
  await add('ring-hot', new Sheet(210, 210).field((x, y) => {
    const d = Math.hypot(x, y) - RING.near;
    if (Math.abs(d) > 28) return null;
    const lick = 0.6 + 0.8 * noise(x / 14, y / 14, 41);
    return [[255, 255, 255], Math.max(smooth(5.5, 3, Math.abs(d)), smooth(28, 0, Math.abs(d)) ** 2.2 * 0.8 * lick)];
  }));

  // ---- what is left of them ----
  // splinters of a ring, white
  for (const [n, [span, w, cut]] of [[34, 15, 7], [20, 19, -6], [12, 24, 4]].entries()) {
    const s = new Sheet(72, 56, 36, 28 + 78);
    const a = -span / 2; const b = span / 2;
    const at = (r, t) => pol(r, (t - 90) * DEG);
    await s.light(poly(at(78 - w / 2, a + cut), at(78 - w * 0.1, a), at(78 + w / 2, a + span * 0.3), at(78 + w * 0.3, b), at(78 - w / 2, b - span * 0.25)), 'white', { ink: 2.6, shade: 0.8, heart: 4 });
    await add(`splinter-${n + 1}`, s);
  }
  const crack = new Sheet(190, 190);
  let seed = 11;
  const jag = (a, len, w) => {
    const [l, r] = [[], []];
    let t = a;
    let [x, y] = [0, 0];
    for (let i = 0; i <= 5; i++) { const k = 1 - i / 5; l.push([x + Math.cos(t + 1.57) * w * k, y + Math.sin(t + 1.57) * w * k]); r.push([x - Math.cos(t + 1.57) * w * k, y - Math.sin(t + 1.57) * w * k]); t = a + (hash(i, seed++, 3) - 0.5) * 1.5; x += (Math.cos(t) * len) / 5; y += (Math.sin(t) * len) / 5; }
    return poly(...l, ...r.reverse());
  };
  const lines = [0.3, 1.5, 2.7, 3.6, 4.7, 5.6].map((a, i) => jag(a, 62 + (i % 3) * 17, 4.6)).join('');
  const cm = await crack.mask(lines);
  crack.ink(cm, 1.8, 0.85, hex(0xffb9a0));
  crack.each(i => { if (cm[i]) crack.over(i, hex(0x140508), 1); });
  await add('crack', crack);
  // a star of light, for the perfect ones
  await add('flare', new Sheet(300, 300).field((x, y) => {
    const d = Math.hypot(x, y);
    if (d > 150) return null;
    const a = Math.atan2(y, x);
    const ray = Math.max(Math.abs(Math.cos(a * 2)) ** 90, 0.62 * Math.abs(Math.sin(a * 2)) ** 60, 0.4 * Math.abs(Math.cos(a * 8 + 0.4)) ** 24);
    return [[255, 255, 255], smooth(150, 10, d) ** 1.5 * ray + smooth(52, 0, d) ** 1.6];
  }));
  const run = new Sheet(40, 48);
  await run.light(poly([-14, -19], [4, 0], [-14, 19], [-3, 19], [15, 0], [-3, -19]), 'white', { ink: 2.6 });
  await add('dart', run);
}

// ---------- the tune ----------
async function tune() {
  // the bed the stones lie in; nine-sliced, 46 px at the ends
  const rail = new Sheet(180, 92);
  await rail.metal(`<path d="M-62 -34H62L76 -20L84 0L76 20L62 34H-62L-76 20L-84 0L-76 -20Z"/>`, { bevel: 5, ink: 4 });
  const bed = await rail.mask(poly([-58, -25], [58, -25], [69, -14], [74, 0], [69, 14], [58, 25], [-58, 25], [-69, 14], [-74, 0], [-69, -14]));
  rail.ink(bed, 2);
  rail.each((i, x, y) => { if (bed[i]) { const v = fbm(x / 10, y / 7, 77); const deep = smooth(-25, -12, y); rail.over(i, [lerp(16, 46, deep) + v * 16, lerp(8, 22, deep) + v * 8, lerp(9, 19, deep) + v * 7], 1); } });
  await add('rail', rail);

  const cut = {
    tap: [disc(0, 0, 17), 'gold', 17, 8, 0],
    heavy: [poly(...ngon(6, 20, Math.PI / 2)), 'red', 18, 6, 0],
    draw: [poly([-18, -10], [-2, -17], [21, 0], [-2, 17], [-18, 10], [-10, 0]), 'cyan', 18, 6, 0],
    rush: [poly([0, -20], [20, 14], [-20, 14]), 'violet', 18, 3, Math.PI / 6],
  };
  for (const [kind, [svg, color, r, facets, turn]] of Object.entries(cut)) {
    const s = new Sheet(64, 64);
    const y = kind === 'rush' ? 2 : 0;
    await s.metal(`<g stroke="#fff" stroke-width="11">${svg}</g>`, { bevel: 4.5, ink: 3 });
    await s.gem(svg, color, { r, facets, turn, cy: y, ink: 1.8 });
    await add(`gem-${kind}`, s);
  }
  // white light over a set stone, for the one that counts and the ones struck well
  await add('halo', new Sheet(110, 110).field((x, y) => {
    const d = Math.hypot(x, y);
    const a = Math.atan2(y, x);
    return [[255, 255, 255], smooth(54, 20, d) ** 1.6 * (0.55 + 0.5 * Math.abs(Math.cos(a * 4)) ** 8) * smooth(12, 24, d)];
  }));
  const gone = new Sheet(64, 64);
  await gone.metal(disc(0, 0, 22), { mat: IRON, bevel: 4.5, ink: 3 });
  const hole = await gone.mask(disc(0, 0, 15.5));
  gone.each((i, x, y) => { if (hole[i]) gone.over(i, [34 - y * 0.6, 12, 12], 1); });
  await gone.light(`<g transform="rotate(45)">${poly([-15, -3.4], [15, -2.4], [15, 2.4], [-15, 3.4])}${poly([-3, -15], [3, -15], [2.6, 15], [-2.6, 15])}</g>`, 'red', { ink: 2, heart: 4 });
  await add('gem-lost', gone);
}

// ---------- everything on one sheet ----------

await Promise.all([bar(), tongs(), vessel(), seals(), tune()]);
const WIDE = 2040;
const order = Object.entries(pieces).sort((a, b) => b[1].h - a[1].h);
// shelves, each piece where it first fits
const shelves = [];
let tall = 0;
const frames = {};
for (const [name, { w, h }] of order) {
  let on = shelves.find(s => s.x + w + 2 <= WIDE && h <= s.h && s.h - h < Math.max(60, s.h * 0.45));
  if (!on) { on = { x: 0, y: tall, h }; shelves.push(on); tall += h + 2; }
  frames[name] = [on.x, on.y, w, h];
  on.x += w + 2;
}
const sheet = await sharp({ create: { width: WIDE, height: tall, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(order.map(([name, { data }]) => ({ input: data, left: frames[name][0], top: frames[name][1] }))).png().toBuffer();
const info = await sharp(sheet).webp({ quality: 88, alphaQuality: 95, effort: 6 }).toFile(resolve(ROOT, 'public/assets/forge-fx.webp'));
const list = Object.entries(frames).sort(([a], [b]) => a.localeCompare(b)).map(([name, r]) => `  '${name}': [${r.join(', ')}],`).join('\n');
writeFileSync(resolve(ROOT, 'src/scenes/forge/atlas.ts'), `// Made by scripts/forge-fx.mjs. Do not edit.
/** Where each piece lies on public/assets/forge-fx.webp: x, y, width, height. */
export const PIECES = {
${list}
} as const;
export const BAR = ${JSON.stringify(BAR)};
export const TONGS = ${JSON.stringify(TONGS)};
export const VESSEL = ${JSON.stringify(VESSEL)};
export const SEAL = ${JSON.stringify(SEAL)};
export const RING = ${JSON.stringify(RING)};
`.replace(/"(\w+)":/g, ' $1: ').replace(/,\s+(\w+):/g, ', $1:').replace(/\{\s+(\w+): /g, '{ $1: ').replace(/(\d)\};/g, '$1 };'));
console.log(`${Object.keys(pieces).length} pieces, ${WIDE}x${tall}, ${(info.size / 1024).toFixed(0)} KB`);
