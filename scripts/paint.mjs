// A painter for small pieces of metal, cut stones and light, all lit from the same side:
// a shape (SVG) gets its bevel from the distance to its edge, the bevel a normal, the normal the light.
// Used by hunt-fx.mjs.

import sharp from 'sharp';

/** Drawn this much larger, then brought down. */
const S = 3;

// ---------- numbers ----------

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
export const hash = (x, y, s = 0) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const wrap = (v, n) => (n ? ((v % n) + n) % n : v);
/** Smooth noise 0-1; repeats every `px`/`py` cells when given. */
export function noise(x, y, s = 0, px = 0, py = 0) {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j].map(k => k * k * (3 - 2 * k));
  const at = (a, b) => hash(wrap(i + a, px), wrap(j + b, py), s);
  return lerp(lerp(at(0, 0), at(1, 0), u), lerp(at(0, 1), at(1, 1), u), v);
}
export const fbm = (x, y, s = 0, px = 0, py = 0) => noise(x, y, s, px, py) * 0.55 + noise(x * 2, y * 2, s + 1, px * 2, py * 2) * 0.3 + noise(x * 4, y * 4, s + 2, px * 4, py * 4) * 0.15;
/** The nearest of scattered points: how far, a number of its own, and the way to it. */
export function cell(x, y, s) {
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

export const hex = c => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
export const ramp = (...stops) => {
  const rgb = stops.map(([at, c]) => [at, hex(c)]);
  return v => {
    if (v <= rgb[0][0]) return rgb[0][1];
    for (let i = 1; i < rgb.length; i++) if (v <= rgb[i][0]) { const k = (v - rgb[i - 1][0]) / (rgb[i][0] - rgb[i - 1][0]); return rgb[i][1].map((c, n) => lerp(rgb[i - 1][1][n], c, k)); }
    return rgb.at(-1)[1];
  };
};

export const GOLD = ramp([0, 0x3b1c0a], [0.25, 0x8a4f1b], [0.5, 0xd08d35], [0.72, 0xf0bf5f], [0.88, 0xffe59a], [1, 0xfffbe2]);
export const IRON = ramp([0, 0x0d0c11], [0.25, 0x272730], [0.5, 0x474a56], [0.72, 0x747a88], [0.88, 0xa9b1be], [1, 0xeef3f8]);
export const STEEL = ramp([0, 0x1b1c22], [0.25, 0x474a54], [0.5, 0x7f838e], [0.72, 0xb2b7c0], [0.88, 0xdfe3e9], [1, 0xffffff]);
export const INK = hex(0x160a08);
export const GEMS = {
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

export class Sheet {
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
export const pol = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
const DEG = Math.PI / 180;
export const poly = (...pts) => `<path d="${P(pts)}"/>`;
export const ring = (r, w, extra = '') => `<circle r="${r}" fill="none" stroke="#fff" stroke-width="${w}" ${extra}/>`;
export const disc = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
export const rect = (x, y, w, h, r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
export const ngon = (n, r, turn = 0) => Array.from({ length: n }, (_, i) => pol(r, turn + (i * Math.PI * 2) / n));
export const around = (n, fn, turn = 0) => Array.from({ length: n }, (_, i) => `<g transform="rotate(${turn + (i * 360) / n})">${fn(i)}</g>`).join('');
export const diamond = (x, y, a, b = a) => poly([x, y - b], [x + a, y], [x, y + b], [x - a, y]);
/** Signs of our own: drops, sparks, waves and arcs of the forge, no letters. */
export function runes(n, r, size, seed, w) {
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

