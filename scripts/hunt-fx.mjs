#!/usr/bin/env node
// The instruments, ground marks and lights of the hunt, drawn by rule and lit like metal:
//
//   node scripts/hunt-fx.mjs     -> public/assets/hunt-fx.webp and src/view/hunt/atlas.ts (where each piece lies)
//
// Everything of the screen (gauges, stick, plates) is drawn at 3:2 of the size it is shown at.

import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { GOLD, IRON, STEEL, INK, Sheet, around, clamp, diamond, disc, fbm, hash, hex, lerp, noise, poly, ramp, rect, ring, smooth } from './paint.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WHITE = [255, 255, 255];
const BONE = ramp([0, 0x2a1410], [0.25, 0x6e4a34], [0.5, 0xb99870], [0.72, 0xe2cba0], [0.88, 0xf8ecca], [1, 0xfffdf2]);
const DARK = [30, 14, 16];

const pieces = {};
const add = async (name, sheet, blur) => { pieces[name] = await sheet.done(blur); };

/** A hollow seen inside a frame: dark, darker under its upper edge. */
async function hollow(s, svg, tint = DARK, ink = 2) {
  const m = await s.mask(svg);
  s.ink(m, ink);
  s.each((i, x, y) => { if (m[i]) { const v = fbm(x / 12, y / 8, 41); s.over(i, tint.map(c => c * (0.65 + 0.7 * v)), 1); } });
}

// ---------- gauges ----------
/** Inside of a gauge, from its middle; shown at 2/3. */
const GAUGE = { half: 234, high: 17 };
async function gauges() {
  const { half, high } = GAUGE;
  const back = new Sheet(half * 2 + 12, high * 2 + 12);
  await hollow(back, rect(-half - 4, -high - 4, half * 2 + 8, high * 2 + 8, 6), [44, 20, 20], 0);
  await add('gauge-back', back);

  const hole = (dx, dy) => `M${-half - dx} ${-high - dy}V${high + dy}H${half + dx}V${-high - dy}Z`;
  for (const boss of [false, true]) {
    const s = new Sheet(600, 100);
    const [rail, cap, gem] = boss ? [IRON, GOLD, 'red'] : [IRON, GOLD, 'cyan'];
    await s.metal(`<path fill-rule="evenodd" d="M${-half - 8} ${-high - 10}H${half + 8}V${high + 10}H${-half - 8}Z${hole(0, 0)}"/>`, { mat: rail, bevel: 4, ink: 3.5, hammered: 0.5 });
    await s.metal([-150, -75, 0, 75, 150].map(x => disc(x, -high - 5, 3.2) + disc(x, high + 5, 3.2)).join(''), { mat: cap, bevel: 3, ink: 1.4, round: true });
    // claws of gold that hold a stone at each end
    for (const d of [-1, 1]) {
      const e = d * half;
      const out = boss
        ? poly([e - d * 16, -30], [e + d * 14, -34], [e + d * 34, -48], [e + d * 34, -22], [e + d * 58, 0], [e + d * 34, 22], [e + d * 34, 48], [e + d * 14, 34], [e - d * 16, 30], [e - d * 2, 0])
        : poly([e - d * 14, -31], [e + d * 24, -34], [e + d * 40, -20], [e + d * 52, 0], [e + d * 40, 20], [e + d * 24, 34], [e - d * 14, 31], [e, 0]);
      await s.metal(out, { mat: cap, bevel: 6, ink: 3.5 });
      await s.metal(disc(e + d * 22, 0, 18), { mat: rail, bevel: 4, ink: 2 });
      await s.gem(disc(e + d * 22, 0, 12.5), gem, { cx: e + d * 22, r: 12.5, ink: 1.8, lit: 0.08 });
    }
    await add(boss ? 'gauge-boss' : 'gauge', s);
  }
  // what fills them: light under a skin, twice the same length so that it can flow
  const long = half * 2;
  const fills = {
    'fill-life': ramp([0, 0x0b3a1c], [0.3, 0x1c8a34], [0.55, 0x58d63c], [0.78, 0xc4f86a], [1, 0xfbffe0]),
    'fill-low': ramp([0, 0x4a0606], [0.3, 0xb01a14], [0.55, 0xff4a28], [0.78, 0xffa060], [1, 0xfff4d8]),
    'fill-boss': ramp([0, 0x3a0414], [0.3, 0x980c24], [0.55, 0xec2c30], [0.78, 0xff7a3a], [1, 0xfff0b0]),
  };
  for (const [name, color] of Object.entries(fills)) {
    await add(name, new Sheet(long * 1.5, high * 2, 0, high).field((x, y) => {
      const u = x / (long / 2);
      const n = fbm(u * 12, y / 10, 60, 12, 0);
      const vein = 1 - Math.abs(noise(u * 9 + 3 * n, y / 9, 71, 9, 0) * 2 - 1);
      const v = 0.46 + (n - 0.5) * 0.5 + 0.24 * vein ** 5 + 0.3 * smooth(-4, -13, y) * smooth(-17, -13, y) - 0.26 * smooth(2, 17, y);
      return [color(clamp(lerp(v, Math.round(v * 7) / 7, 0.4))), 1];
    }));
  }
  await add('tip', new Sheet(60, 60).field((x, y) => {
    const v = smooth(28, 0, Math.hypot(x * 1.8, y)) ** 1.6 + 0.8 * smooth(6, 0, Math.abs(x)) * smooth(17, 13, Math.abs(y));
    return [WHITE, v];
  }));
  // the little one over a monster's head
  const mini = new Sheet(132, 34);
  await mini.metal(rect(-60, -12, 120, 24, 8), { mat: IRON, bevel: 4, ink: 3 });
  for (const d of [-1, 1]) await mini.metal(diamond(d * 56, 0, 9, 13), { bevel: 4, ink: 2 });
  await hollow(mini, rect(-45, -6, 90, 12, 2));
  await add('mini', mini);
}

// ---------- the count of waves ----------
async function skull(size, eyes) {
  const s = new Sheet(Math.round(132 * size), Math.round(116 * size));
  const g = svg => `<g transform="scale(${size}) translate(0 12)">${svg}</g>`;
  const both = svg => svg + `<g transform="scale(-1 1)">${svg}</g>`;
  await s.metal(g(both('<path d="M16 -20C36 -20 44 -32 40 -58C56 -44 64 -26 54 -10C46 2 28 2 18 -4Z"/>')), { mat: BONE, bevel: 8 * size, ink: 3.5, lift: -0.18 });
  await s.metal(g('<path d="M-29 -10C-29 -40 29 -40 29 -10C29 4 22 8 20 16L15 36H-15L-20 16C-22 8 -29 4 -29 -10Z"/>'), { mat: BONE, bevel: 12 * size, ink: 3.5, round: true });
  const holes = await s.mask(g(both('<path d="M4 -6L23 -14C26 2 16 8 7 5Z"/>') + '<path d="M0 6L5 16H-5Z"/><path d="M-8 24V37M0 24V37M8 24V37" stroke="#fff" stroke-width="2.6"/>'));
  s.ink(holes, 0.8, 0.8);
  s.each(i => { if (holes[i]) s.over(i, INK, 1); });
  if (eyes) await s.light(g(both('<path d="M9 -4L20 -9C20 0 15 3 10 2Z"/>')), 'red', { ink: 0, heart: 3.5 * size });
  return s;
}
async function waves() {
  const rail = new Sheet(330, 24);
  await rail.metal(rect(-158, -5, 316, 10, 3), { mat: IRON, bevel: 3, ink: 3 });
  await add('rail', rail);
  const socket = async stone => {
    const s = new Sheet(54, 54);
    await s.metal(disc(0, 0, 20), { bevel: 5, ink: 3 });
    if (stone) await s.gem(disc(0, 0, 13), stone, { r: 13, ink: 1.8, lit: stone === 'cyan' ? 0.12 : 0 });
    else await hollow(s, disc(0, 0, 13));
    return s;
  };
  await add('pip', await socket(null));
  await add('pip-done', await socket('gold'));
  await add('pip-now', await socket('cyan'));
  await add('skull', await skull(1, true));
  await add('skull-big', await skull(1.9, true));
}

// ---------- the stick ----------
async function stick() {
  const s = new Sheet(290, 290);
  await hollow(s, disc(0, 0, 112), [26, 18, 26], 0);
  s.each((i, x, y) => { const d = Math.hypot(x, y); if (d < 113) { const k = i * 4; const a = 0.42 + 0.34 * smooth(60, 112, d); for (let c = 0; c < 4; c++) s.px[k + c] *= a; } });
  await s.metal(ring(116, 15), { mat: IRON, bevel: 5, ink: 3.5, hammered: 0.5 });
  await s.metal(ring(125, 5) + ring(107, 4), { bevel: 2.5, ink: 1.5 });
  // four points show that it goes every way
  await s.metal(around(4, () => poly([0, -142], [18, -118], [9, -104], [-9, -104], [-18, -118])), { bevel: 6, ink: 3.5 });
  for (const [x, y] of [[0, -119], [119, 0], [0, 119], [-119, 0]]) await s.gem(disc(x, y, 7), 'cyan', { cx: x, cy: y, r: 7, ink: 1.6, lit: 0.1 });
  await s.metal(around(4, () => disc(0, -116, 5), 45), { bevel: 4, ink: 1.6, round: true });
  await add('stick', s);
  const k = new Sheet(124, 124);
  await k.metal(disc(0, 0, 54), { bevel: 9, ink: 4 });
  await k.metal(ring(39, 9), { mat: IRON, bevel: 4, ink: 1.8 });
  await k.gem(disc(0, 0, 32), 'cyan', { r: 32, ink: 2.5, facets: 8, turn: 0.39 });
  await add('knob', k);
  // the way he goes: a sweep of light on the rim, pointing right
  const w = new Sheet(110, 220, 0, 110);
  await w.light(poly([64, -76], [86, -48], [94, -20], [108, 0], [94, 20], [86, 48], [64, 76], [78, 40], [82, 0], [78, -40]), 'cyan', { ink: 3, heart: 7 });
  await add('way', w);
}

// ---------- marks on the ground ----------
// One sign for danger: a red field with a white-hot rim on ink. A brighter field grows in it; when it is full, it strikes.
/** Radius of a round mark and the half height of a lane in their pictures. */
const MARK = { r: 236, lane: 60 };
const DANGER = ramp([0, 0x8a0616], [0.45, 0xe01a22], [0.75, 0xff5a30], [1, 0xffc070]);
async function marks() {
  const { r, lane } = MARK;
  await add('mark', new Sheet(512, 512).field((x, y) => {
    const d = Math.hypot(x, y);
    if (d > r) return null;
    const a = Math.atan2(y, x);
    const v = fbm(Math.cos(a) * 4 + 9 + d / 60, Math.sin(a) * 4 + 9 - d / 60, 12);
    return [DANGER(clamp(0.22 + 0.3 * v + 0.3 * smooth(r - 70, r, d))), 0.4 + 0.3 * smooth(r - 90, r, d)];
  }));
  // hot ground: grows from the middle until it touches the rim
  await add('mark-heat', new Sheet(512, 512).field((x, y) => {
    const d = Math.hypot(x, y);
    if (d > r) return null;
    // veins of light, as in lava that has a skin
    const vein = 1 - Math.abs(fbm(x / 66 + 40, y / 66 + 40, 5) * 2 - 1);
    const crack = smooth(0.8, 0.97, vein);
    const edge = smooth(r - 44, r - 6, d);
    return [DANGER(clamp(0.4 + 0.34 * crack + 0.62 * edge)), clamp(0.46 + 0.3 * crack + 0.5 * edge) * smooth(r, r - 3, d)];
  }));
  const rim = new Sheet(512, 512);
  await rim.light(ring(r - 4, 11), 'red', { ink: 8, heart: 5 });
  await rim.light(around(8, () => poly([-15, -r + 2], [15, -r + 2], [0, -r + 40])), 'red', { ink: 5, heart: 6 });
  await add('mark-rim', rim);
  // the inner edge of a ring, and a small mark whose rim must not get thin
  const inner = new Sheet(512, 512);
  await inner.light(ring(r - 4, 11), 'red', { ink: 8, heart: 5 });
  await add('mark-edge', inner);
  const small = new Sheet(256, 256);
  await small.light(ring(r / 2 - 4, 9), 'red', { ink: 7, heart: 4 });
  await small.light(around(4, () => poly([-13, -r / 2 + 2], [13, -r / 2 + 2], [0, -r / 2 + 32]), 45), 'red', { ink: 4, heart: 5 });
  await add('mark-small', small);
  // a lane, stretched along its length, and the arrow at its end
  const strip = new Sheet(64, lane * 2 + 32);
  strip.field((x, y) => (Math.abs(y) > lane ? null : [DANGER(0.3 + 0.35 * smooth(lane - 34, lane, Math.abs(y))), 0.42 + 0.26 * smooth(lane - 34, lane, Math.abs(y))]));
  await strip.light(rect(-60, -lane, 120, 9) + rect(-60, lane - 9, 120, 9), 'red', { ink: 7, heart: 4 });
  await add('lane', strip);
  await add('lane-heat', new Sheet(64, lane * 2).field((x, y) => [DANGER(0.62 + 0.2 * smooth(20, lane, Math.abs(y))), 0.66]));
  const head = new Sheet(120, lane * 2 + 72, 16, lane + 36);
  await head.light(`<path fill-rule="evenodd" d="M0 ${-lane - 22}L84 0L0 ${lane + 22}ZM12 ${-lane + 8}L66 0L12 ${lane - 8}Z"/>`, 'red', { ink: 7, heart: 5 });
  await head.light(poly([16, -lane + 22], [54, 0], [16, lane - 22]), 'red', { ink: 0, heart: 14, core: 0.8, alpha: 0.85 });
  await add('lane-head', head);
  const go = new Sheet(72, 100);
  await go.light(poly([-22, -40], [2, -40], [28, 0], [2, 40], [-22, 40], [2, 0]), 'red', { ink: 5, heart: 9 });
  await add('lane-go', go);
}

// ---------- what flies ----------
async function shots() {
  const colors = {
    venom: ramp([0, 0x2a0a50], [0.3, 0x7a22c8], [0.55, 0xc25cff], [0.8, 0xeec0ff], [1, 0xffffff]),
    fire: ramp([0, 0x5e0a08], [0.3, 0xd42c10], [0.55, 0xff8420], [0.8, 0xffdc60], [1, 0xfffdf0]),
    bog: ramp([0, 0x123a10], [0.3, 0x2f9a24], [0.55, 0x8ce83c], [0.8, 0xdcff80], [1, 0xfdfff0]),
    rune: ramp([0, 0x06284c], [0.3, 0x0e78b8], [0.55, 0x38ccff], [0.8, 0xaaf4ff], [1, 0xffffff]),
  };
  for (const [name, color] of Object.entries(colors)) {
    // flies to the right; the middle of its head lies at 0,0
    const s = new Sheet(176, 84, 130, 42);
    const body = (x, y, grow) => {
      if (x > 0) return Math.hypot(x, y) / (27 + grow);
      const k = -x / 118;
      const wave = (noise(x / 15 + 30, y / 11 + 30, 8) - 0.5) * 26 * k + Math.sin(x / 13) * 5 * k;
      return Math.abs(y + wave) / Math.max(0.01, (27 + grow) * (1 - k ** 0.8) * lerp(1, 0.7 + 0.6 * noise(x / 9 + 9, (y > 0 ? 3 : 7), 4), smooth(0, 0.3, k)));
    };
    s.field((x, y) => { const o = body(x, y, 7); return o < 1 && x > -124 ? [color(0).map(c => c * 0.6), 0.9] : null; });
    s.field((x, y) => { const o = body(x, y, 0); return o < 1 ? [color(clamp(1.02 - o * 0.72 + 0.25 * smooth(13, 0, Math.hypot(x - 4, y + 6)) + 0.12 * (noise(x / 7, y / 7, 6) - 0.5) + x / 420)), 1] : null; });
    await add(`shot-${name}`, s);
  }
  // a boulder with fire in its cracks; the glow takes the tint of the place
  const pts = Array.from({ length: 11 }, (_, i) => { const a = (i / 11) * Math.PI * 2; const l = 44 + 11 * hash(i, 3, 8); return [Math.cos(a) * l, Math.sin(a) * l]; });
  const rock = new Sheet(124, 124);
  await rock.metal(poly(...pts), { mat: ramp([0, 0x1a1418], [0.3, 0x453c40], [0.55, 0x75696a], [0.8, 0xa89c94], [1, 0xe6dcc8]), bevel: 20, ink: 4.5, hammered: 2.4, grain: 0.1, warm: 0.5 });
  await rock.light('<path d="M-30 -8L-12 -2L-4 -20L6 -4L26 -8M-4 -2L-10 18L4 34M6 -4L18 14L34 18" fill="none" stroke="#fff" stroke-width="5"/>', 'gold', { ink: 2, heart: 2.5 });
  await add('rock', rock);
}

// ---------- pieces of the pages ----------
async function pages() {
  // title plaque: gold round dark iron, a stone at each end
  const plaque = async (gem, back) => {
    const s = new Sheet(840, 150);
    await s.metal(poly([-330, -52], [330, -52], [372, -30], [410, 0], [372, 30], [330, 52], [-330, 52], [-372, 30], [-410, 0], [-372, -30]), { bevel: 7, ink: 4.5 });
    await hollow(s, poly([-322, -40], [322, -40], [356, -22], [372, 0], [356, 22], [322, 40], [-322, 40], [-356, 22], [-372, 0], [-356, -22]), back, 2.5);
    await s.metal(`<path d="M-310 -31H310M-310 31H310" stroke="#fff" stroke-width="3.4"/>`, { bevel: 2, ink: 1.4 });
    for (const d of [-1, 1]) {
      await s.metal(diamond(d * 376, 0, 30, 40), { bevel: 7, ink: 3.5 });
      await s.gem(diamond(d * 376, 0, 18, 26), gem, { cx: d * 376, r: 22, facets: 4, ink: 2 });
    }
    await s.metal(poly([-46, -52], [-26, -68], [0, -74], [26, -68], [46, -52], [24, -42], [-24, -42]) + poly([-40, 52], [0, 70], [40, 52], [20, 44], [-20, 44]), { bevel: 6, ink: 3.5 });
    await s.gem(diamond(0, -56, 17, 11), gem, { cy: -56, r: 14, facets: 4, ink: 1.8 });
    return s;
  };
  await add('plaque', await plaque('cyan', [36, 24, 34]));
  await add('plaque-red', await plaque('red', [74, 12, 20]));
  const lock = new Sheet(108, 128);
  await lock.metal('<path d="M-24 -8V-26A24 24 0 0 1 24 -26V-8" fill="none" stroke="#fff" stroke-width="13"/>', { mat: STEEL, bevel: 6, ink: 4, round: true });
  await lock.metal(rect(-42, -14, 84, 66, 12), { bevel: 8, ink: 4.5 });
  for (const x of [-33, 33]) for (const y of [-5, 43]) await lock.metal(disc(x, y, 3.5), { mat: IRON, bevel: 3, ink: 1, round: true });
  await hollow(lock, `${disc(0, 13, 9)}${poly([-5, 15], [5, 15], [8, 36], [-8, 36])}`);
  await add('lock', lock);
  // round one found piece; takes the colour of its tier
  const tile = new Sheet(132, 132);
  await tile.metal(`<path fill-rule="evenodd" d="M-46 -60H46L60 -46V46L46 60H-46L-60 46V-46ZM-42 -49L-49 -42V42L-42 49H42L49 42V-42L42 -49Z"/>`, { mat: STEEL, bevel: 5, ink: 3.5, lift: 0.1 });
  await tile.metal([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => diamond(a * 51, b * 51, 11)).join(''), { mat: STEEL, bevel: 5, ink: 2.4, lift: 0.14 });
  await add('tile', tile);
  const gone = new Sheet(84, 84);
  await gone.light(`<g transform="rotate(45)">${poly([-36, -6], [36, -5], [36, 5], [-36, 6])}${poly([-6, -36], [5, -36], [6, 36], [-5, 36])}</g>`, 'red', { ink: 4, heart: 6 });
  await add('gone', gone);
  // rays that turn slowly behind something won
  await add('rays', new Sheet(512, 512).field((x, y) => {
    const d = Math.hypot(x, y);
    if (d > 255) return null;
    const a = Math.atan2(y, x);
    const ray = smooth(0.1, 0.75, Math.cos(a * 12) * 0.5 + 0.5) * (0.7 + 0.3 * Math.cos(a * 5 + 1));
    return [WHITE, ray * smooth(255, 60, d) * 0.75 + 0.6 * smooth(120, 0, d)];
  }));
  // light that stands over a found piece
  await add('beam', new Sheet(72, 220).field((x, y) => [WHITE, smooth(34, 0, Math.abs(x)) ** 1.8 * smooth(-108, 70, y) * smooth(110, 84, y)]));
  await add('star', new Sheet(96, 96).field((x, y) => { const d = Math.hypot(x, y); return [WHITE, smooth(48, 0, d) * clamp(5 / (0.6 + Math.min(Math.abs(x), Math.abs(y)) * 1.6) - 0.35) + smooth(12, 0, d)]; }));
  const wait = new Sheet(66, 66);
  await wait.metal(rect(-20, -24, 14, 48, 4) + rect(6, -24, 14, 48, 4), { mat: STEEL, bevel: 5, ink: 4 });
  await add('pause', wait);
}

await Promise.all([gauges(), waves(), stick(), marks(), shots(), pages()]);
const WIDE = 1200;
const order = Object.entries(pieces).sort((a, b) => b[1].h - a[1].h);
const shelves = [];
let tall = 0;
const frames = {};
for (const [name, { w, h }] of order) {
  let on = shelves.find(s => s.x + w + 2 <= WIDE && h <= s.h && s.h - h < Math.max(60, s.h * 0.55));
  if (!on) { on = { x: 0, y: tall, h }; shelves.push(on); tall += h + 2; }
  frames[name] = [on.x, on.y, w, h];
  on.x += w + 2;
}
const info = await sharp({ create: { width: WIDE, height: tall, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(order.map(([name, { data }]) => ({ input: data, left: frames[name][0], top: frames[name][1] })))
  .webp({ quality: 86, alphaQuality: 90, effort: 6 }).toFile(resolve(ROOT, 'public/assets/hunt-fx.webp'));
const list = Object.entries(frames).sort(([a], [b]) => a.localeCompare(b)).map(([name, r]) => `  '${name}': [${r.join(', ')}],`).join('\n');
writeFileSync(resolve(ROOT, 'src/view/hunt/atlas.ts'), `// Made by scripts/hunt-fx.mjs. Do not edit.
/** Where each piece lies on public/assets/hunt-fx.webp: x, y, width, height. */
export const PIECES = {
${list}
} as const;
/** The inside of a gauge, from its middle. */
export const GAUGE = { half: ${GAUGE.half}, high: ${GAUGE.high} };
/** The radius of a round mark, and half the height of a lane. */
export const MARK = { r: ${MARK.r}, lane: ${MARK.lane} };
`);
console.log(`${order.length} pieces, ${WIDE}x${tall}, ${(info.size / 1024).toFixed(0)} KB`);
