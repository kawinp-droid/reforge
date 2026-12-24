#!/usr/bin/env node
// Cuts the pictures of the masters' stories: people, places and forge sets, from the owner's green-screen sheets.
//
//   node scripts/story-art.mjs <art folder> [set ...]     default: every set in SHIP
//   STORY_OUT=<folder>: write there instead of public/assets (to try a set that is not built yet)
//
// Writes the pictures, and src/view/storyPics.ts with what the game must know of them. Every set sheet has the same
// six places, so a new set is: its name in SHIP, its sheets in PEOPLE, and this script run again.

import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { wholeBlade } from './story-blade.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [FROM, ...asked] = process.argv.slice(2);
if (!FROM) throw new Error('which folder are the sheets in?');
const TRY = process.env.STORY_OUT;
const OUT = TRY ? resolve(TRY) : resolve(ROOT, 'public/assets');
mkdirSync(OUT, { recursive: true });

const SHIP = ['village', 'ice', 'dragon', 'moon', 'dwarf'];
const sets = asked.length ? asked : SHIP;

/**
 * People. `box`: where to look on the sheet (the figure is the largest thing in it), `mid`: x of the body's middle,
 * `head`: crown to chin, both in pixels of the sheet; `hand`: where something held or given is. Every pose comes out
 * with the head HEAD px tall.
 */
const HEAD = 176;
const PEOPLE = {
  'chief-poses': [
    { name: 'chief-talk', box: [40, 120, 850, 1664], head: 330, mid: 455 },
    { name: 'chief-ask', box: [860, 120, 1746, 1664], head: 330, mid: 1330 },
    { name: 'chief-glad', box: [1720, 120, 2450, 1664], head: 330, mid: 2090 },
  ],
  'village-smith-poses': [
    { name: 'smith1-back', box: [160, 100, 810, 990], head: 220, mid: 500 },
    { name: 'smith1-raised', box: [950, 20, 1520, 1000], head: 200, mid: 1210 },
    // drawn without the brass band the hammer has everywhere else: the head from the set sheet is laid over it
    { name: 'smith1-struck', box: [1680, 150, 2420, 930], head: 220, mid: 1900, hammer: { set: 'village', x: 2344, y: 822, angle: 14.5, tall: 200 } },
    { name: 'smith1-tongs', box: [450, 880, 1290, 1664], head: 238, mid: 760 },
    { name: 'smith1-give', box: [1300, 860, 2030, 1664], head: 240, mid: 1650 },
  ],
  'wolf-smith-poses': [
    { name: 'smith2-frozen', box: [74, 21, 807, 849], head: 218, mid: 417 },
    { name: 'smith2-cracking', box: [849, 21, 1624, 849], head: 218, mid: 1244 },
    { name: 'smith2-raised', box: [1677, 0, 2496, 849], head: 180, mid: 2059 },
    { name: 'smith2-struck', box: [96, 913, 1268, 1664], head: 207, mid: 531 },
    { name: 'smith2-give', box: [1273, 881, 2218, 1664], head: 228, mid: 1884 },
  ],
  'dragon-smith-poses': [
    { name: 'smith3-arms', box: [96, 32, 764, 849], head: 154, mid: 414 },
    { name: 'smith3-raised', box: [881, 0, 1624, 849], head: 170, mid: 1252 },
    { name: 'smith3-struck', box: [1656, 96, 2496, 849], head: 186, mid: 1995 },
    { name: 'smith3-breath', box: [350, 891, 1189, 1664], head: 191, mid: 722 },
    { name: 'smith3-give', box: [1263, 865, 2069, 1664], head: 196, mid: 1767 },
  ],
  'elf-smith-poses': [
    { name: 'smith4-calm', box: [149, 101, 679, 849], head: 191, mid: 371 },
    { name: 'smith4-raised', box: [785, 21, 1480, 849], head: 164, mid: 1236 },
    { name: 'smith4-struck', box: [1486, 138, 2393, 854], head: 191, mid: 1868 },
    { name: 'smith4-reach', box: [340, 860, 1273, 1664], head: 183, mid: 722 },
    { name: 'smith4-give', box: [1316, 865, 2059, 1664], head: 218, mid: 1677 },
  ],
  'dwarf-master-poses': [
    { name: 'smith5-back', box: [74, 48, 833, 897], head: 164, mid: 419 },
    { name: 'smith5-raised', box: [809, 42, 1571, 897], head: 180, mid: 1311 },
    { name: 'smith5-struck', box: [1581, 191, 2467, 897], head: 186, mid: 1900 },
    { name: 'smith5-quench', box: [403, 934, 1284, 1664], head: 207, mid: 722 },
    { name: 'smith5-give', box: [1286, 925, 2255, 1664], head: 204, mid: 1677 },
  ],
};
const PEOPLE_OF = {
  village: ['chief-poses', 'village-smith-poses'],
  ice: ['wolf-smith-poses'],
  dragon: ['dragon-smith-poses'],
  moon: ['elf-smith-poses'],
  dwarf: ['dwarf-master-poses'],
};
/** Places: [sheet, name, width, height, quality]. A forge is the size of bg-forge, which it takes the place of. */
const PLACES_OF = {
  village: [['bg-village', 'bg-village', 1080, 1920, 78]],
  ice: [['bg-ice-forge', 'bg-ice-forge', 900, 1600, 76]],
  dragon: [['bg-lava-forge', 'bg-lava-forge', 900, 1600, 76]],
  moon: [['bg-moon-lake', 'bg-moon-lake', 900, 1600, 78]],
};
/** Eyes from edge to edge: [name, first row, last row] on the sheet cutin-eyes, without the green between them. */
const EYES_OF = { dragon: ['cutin-dragon', 0, 830], dwarf: ['cutin-dwarf', 922, 1752] };

/** The flat green goes; what is half covered gets its own colour back. */
async function keyOut(file) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const px = Buffer.alloc(w * h * 4);
  // the green of this sheet: the median of its top rows
  const greens = [];
  for (let i = 0; i < w * 20; i += 7) greens.push(data[i * 3 + 1] - Math.max(data[i * 3], data[i * 3 + 2]));
  greens.sort((a, b) => a - b);
  const full = greens[greens.length >> 1];
  for (let i = 0; i < w * h; i++) {
    const [r, g, b] = [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
    const m = (g - Math.max(r, b)) / full;
    const a = Math.min(1, Math.max(0, (0.66 - m) / 0.5));
    px[i * 4] = r;
    px[i * 4 + 1] = m > 0.02 ? Math.min(g, Math.max(r, b)) : g;
    px[i * 4 + 2] = b;
    px[i * 4 + 3] = Math.round(a * 255);
  }
  // one pixel in: the ring of mixed colour round everything goes
  const alpha = Buffer.alloc(w * h);
  for (let i = 0; i < w * h; i++) alpha[i] = px[i * 4 + 3];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      px[i * 4 + 3] = Math.min(alpha[i], alpha[i - 1], alpha[i + 1], alpha[i - w], alpha[i + w]);
    }
  }
  return { px, w, h };
}

/** The largest thing inside a box, alone on its own picture. */
function largest({ px, w }, [x0, y0, x1, y1]) {
  const [bw, bh] = [x1 - x0, y1 - y0];
  const mark = new Int32Array(bw * bh);
  let best = null;
  let n = 0;
  for (let s = 0; s < bw * bh; s++) {
    const solid = i => px[((y0 + ((i / bw) | 0)) * w + x0 + (i % bw)) * 4 + 3] > 24;
    if (mark[s] || !solid(s)) continue;
    const stack = [s];
    mark[s] = ++n;
    const it = { n, size: 0, l: bw, r: 0, t: bh, b: 0 };
    while (stack.length) {
      const i = stack.pop();
      const x = i % bw;
      const y = (i / bw) | 0;
      it.size++;
      it.l = Math.min(it.l, x); it.r = Math.max(it.r, x); it.t = Math.min(it.t, y); it.b = Math.max(it.b, y);
      for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < bw - 1], [i - bw, y > 0], [i + bw, y < bh - 1]]) {
        if (ok && !mark[j] && solid(j)) { mark[j] = n; stack.push(j); }
      }
    }
    if (!best || it.size > best.size) best = it;
  }
  const [cw, ch] = [best.r - best.l + 1, best.b - best.t + 1];
  const out = Buffer.alloc(cw * ch * 4);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const i = (y + best.t) * bw + x + best.l;
      if (mark[i] !== best.n) continue;
      const from = ((y0 + y + best.t) * w + x0 + x + best.l) * 4;
      px.copy(out, (y * cw + x) * 4, from, from + 4);
    }
  }
  return { px: out, w: cw, h: ch, x: x0 + best.l, y: y0 + best.t };
}

const pic = (p) => sharp(p.px, { raw: { width: p.w, height: p.h, channels: 4 } });
const save = async (img, name, quality = 86) => {
  const file = resolve(OUT, `${name}.webp`);
  const info = await img.webp({ quality, alphaQuality: 90, effort: 6 }).toFile(file);
  console.log(name.padEnd(24), `${info.width}x${info.height}`, `${Math.round(statSync(file).size / 1024)} KB`);
  return info;
};

const sheets = new Map();
const sheet = async (name) => {
  if (!sheets.has(name)) sheets.set(name, await keyOut(resolve(FROM, `${name}.jpg`)));
  return sheets.get(name);
};

/** One of the six pieces of a set: 3 across, 2 down. */
const piece = async (set, col, row) => {
  const s = await sheet(`ui-${set}`);
  const cx = [0, 0.335, 0.675, 1];
  // the lower row's three pieces are not as wide as the upper row's, and the first sheet has them further left
  const lx = set === 'village' ? [0, 0.21, 0.59, 1] : [0, 0.28, 0.665, 1];
  const xs = (row ? lx : cx).map(k => Math.round(k * s.w));
  return largest(s, [xs[col], Math.round((row ? 0.47 : 0) * s.h), xs[col + 1], Math.round((row ? 1 : 0.47) * s.h)]);
};
const at = (p, x, y) => p.px[(Math.round(y) * p.w + Math.round(x)) * 4 + 3];

/** How far right the head of a lying hammer goes: the last column that is much taller than the handle. */
function headOf(p) {
  const tall = Array.from({ length: p.w }, (_, x) => {
    let [t, b] = [-1, -1];
    for (let y = 0; y < p.h; y++) if (at(p, x, y) > 128) { if (t < 0) t = y; b = y; }
    return [t, b];
  });
  const mid = tall[Math.round(p.w * 0.6)];
  const handle = mid[1] - mid[0];
  let end = Math.round(p.w * 0.55);
  while (end > 0 && tall[end][1] - tall[end][0] < handle * 1.9) end--;
  return { end, y: (mid[0] + mid[1]) / 2, handle };
}

const figures = {};
const kits = {};

for (const set of sets) {
  // --- the hammer, lying with its head to the left
  const ham = await piece(set, 0, 0);
  const head = headOf(ham);
  const hk = 440 / ham.w;
  const hi = await save(pic(ham).resize({ width: 440 }), `set-${set}-hammer`);
  const hammer = { w: hi.width, h: hi.height, head: Math.round(head.end * hk), y: Math.round(head.y * hk), handle: Math.round(head.handle * hk) };

  // --- the ring: its middle and its inner edge, measured between the marks
  const ring = await piece(set, 1, 0);
  const [cx, cy] = [ring.w / 2, ring.h / 2];
  const inner = [];
  for (let i = 0; i < 360; i++) {
    let r = 0;
    while (r < cx && at(ring, cx + Math.cos(i * Math.PI / 180) * r, cy + Math.sin(i * Math.PI / 180) * r) < 128) r++;
    inner.push(r);
  }
  inner.sort((a, b) => a - b);
  const ri = await save(pic(ring).resize({ width: 400 }), `set-${set}-ring`);
  const rings = { w: ri.width, h: ri.height, inner: Math.round(inner[230] * 400 / ring.w) };

  const target = await piece(set, 2, 0);
  const ti = await save(pic(target).resize({ width: 280 }), `set-${set}-target`);

  // --- the gauge: made so that its hole is exactly the game's tube, 60 x 540
  const g = await piece(set, 0, 1);
  const gx = Math.round(g.w / 2);
  const gy = Math.round(g.h / 2 - g.h * 0.08);
  const reach = (dx, dy) => { let n = 0; while (at(g, gx + dx * n, gy + dy * n) < 128) n++; return n; };
  const hole = { l: gx - reach(-1, 0), r: gx + reach(1, 0), t: gy - reach(0, -1), b: gy + reach(0, 1) };
  // its own rounded or pointed ends stand a little over the tube, so nothing of the tube shows outside
  const [kx, ky] = [60 / (hole.r - hole.l), 540 / (hole.b - hole.t)];
  const gi = await save(pic(g).resize(Math.round(g.w * kx), Math.round(g.h * ky), { fit: 'fill' }), `set-${set}-gauge`);
  const gauge = { w: gi.width, h: gi.height, x: Math.round(hole.l * kx), y: Math.round(hole.t * ky) };

  const panel = await piece(set, 1, 1);
  const pi = await save(pic(panel).resize({ width: 260 }), `set-${set}-panel`);
  const button = await piece(set, 2, 1);
  const bi = await save(pic(button).resize({ height: 120 }), `set-${set}-button`);
  kits[set] = { hammer, ring: rings, target: { w: ti.width, h: ti.height }, gauge, panel: { w: pi.width, h: pi.height }, button: { w: bi.width, h: bi.height } };

  // --- the forge itself, over bg-forge's own measure
  await save(sharp(resolve(FROM, `bg-forge-${set}.jpg`)).resize(720, 1280, { fit: 'fill' }), `bg-forge-${set}`, 80);
  for (const [from, name, w, h, q] of PLACES_OF[set] ?? []) await save(sharp(resolve(FROM, `${from}.jpg`)).resize(w, h, { fit: 'cover' }), name, q);

  if (EYES_OF[set]) {
    const [name, top, end] = EYES_OF[set];
    const { width } = await sharp(resolve(FROM, 'cutin-eyes.jpg')).metadata();
    await save(sharp(resolve(FROM, 'cutin-eyes.jpg')).extract({ left: 0, top, width, height: end - top }).resize({ width: 1100 }), name, 80);
  }

  for (const file of PEOPLE_OF[set] ?? []) {
    const s = await sheet(file);
    for (const p of PEOPLE[file]) {
      const cut = largest(s, p.box);
      let img = pic(cut);
      let [left, top, w, h] = [cut.x, cut.y, cut.w, cut.h];
      if (p.hammer) {
        const m = await piece(p.hammer.set, 0, 0);
        const q = headOf(m);
        const k = p.hammer.tall / m.h;
        // the head and its collar, mirrored: the handle leaves to the left; the middle of the head in the middle of the canvas
        const wide = Math.round((q.end + (q.end * 0.1)) * k);
        const small = await pic(m).extract({ left: 0, top: 0, width: Math.min(m.w, Math.round(q.end * 1.1)), height: m.h }).resize(wide, p.hammer.tall, { fit: 'fill' }).flop().png().toBuffer();
        const turned = await sharp(small).rotate(p.hammer.angle, { background: '#0000' }).png().toBuffer({ resolveWithObject: true });
        const pad = 40;
        img = sharp(await img.extend({ top: pad, bottom: pad, left: pad, right: pad, background: '#0000' }).png().toBuffer())
          .composite([{ input: turned.data, left: Math.round(p.hammer.x - left + pad - turned.info.width / 2), top: Math.round(p.hammer.y - top + pad - turned.info.height / 2) }]);
        img = sharp(await img.png().toBuffer());
        [left, top, w, h] = [left - pad, top - pad, w + pad * 2, h + pad * 2];
      }
      const k = HEAD / p.head;
      img = img.resize({ width: Math.round(w * k) });
      if (p.name === 'smith1-tongs') {
        const { tongs, blade } = await wholeBlade(await img.png().toBuffer());
        await save(sharp(blade), 'smith1-blade', 88);
        img = sharp(tongs);
      }
      const i = await save(img, p.name, 84);
      figures[p.name] = { key: p.name, w: i.width, h: i.height, footX: Math.round((p.mid - left) * k), footY: i.height };
    }
  }
}

if (!TRY) {
  const lines = (o) => Object.entries(o).map(([k, v]) => `  '${k}': ${JSON.stringify(v).replace(/"(\w+)":/g, '$1: ').replace(/"/g, "'").replace(/,(?=\w)/g, ', ').replace(/\{/g, '{ ').replace(/\}/g, ' }')},`).join('\n');
  writeFileSync(resolve(ROOT, 'src/view/storyPics.ts'), `// Written by scripts/story-art.mjs: change it there.

/** The people of the stories; \`footX\` is the middle of the body, \`footY\` where the picture ends. */
export const PEOPLE = {
${lines(figures)}
} as const;

/** What the game must know of a set's pictures: \`hammer\` lies with its head to the left (\`head\`: where the head ends,
 * \`y\`: the middle of the handle), \`ring.inner\` is its inner radius, \`gauge.x, y\` the corner of its 60x540 hole. */
export interface Kit {
  hammer: { w: number; h: number; head: number; y: number; handle: number };
  ring: { w: number; h: number; inner: number };
  target: { w: number; h: number };
  gauge: { w: number; h: number; x: number; y: number };
  panel: { w: number; h: number };
  button: { w: number; h: number };
}
export const KITS: Record<string, Kit> = {
${lines(kits)}
};
`);
}
