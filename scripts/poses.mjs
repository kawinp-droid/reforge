#!/usr/bin/env node
// Hero forging poses and cut-ins. The tables are the record of every picture: prompt, seed, scale.
//
//   node scripts/poses.mjs try <name> <seed> [<seed> ...]   candidates into art-src/raw/p-<name>-<seed>-klein9b.jpg
//   node scripts/poses.mjs cut [name ...]                   chosen raws -> public/assets/{hero,cutin}-*.webp
//   node scripts/poses.mjs sheet                            screenshots/poses.jpg with the anchor crosses

import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = resolve(ROOT, 'art-src/raw');
const ASSETS = resolve(ROOT, 'public/assets');
const HERO_REF = 'art-src/raw/hero-klein4b.jpg';
const GODDESS_REF = 'art-src/raw/goddess-smile-klein4b.jpg';

const WHO = 'The same young man as the reference image: messy black hair, white shirt with rolled sleeves, brown leather apron, full upper body to the knees, facing right in side three-quarter view.';
const HAMMER = 'a blacksmith sledge hammer with a rectangular dark iron block head and a plain wooden handle';

const POSES = {
  idle: `He stands relaxed and confident, ${HAMMER} resting on his right shoulder, one hand holding the handle, the other hand on his hip, slight smile`,
  'pump-1': 'His hands hold only one long smooth plain wooden rod, level and horizontal in front of his chest, both fists wrapped over the top of the rod side by side, elbows bent and raised, chest up, taking a deep breath, determined face, the rod is bare wood from end to end',
  'pump-2': 'His hands hold only one long smooth plain wooden rod, level and horizontal low in front of his hips, both fists wrapped over the top of the rod side by side, arms straight, pushing it down hard with his whole weight, bent forward, knees bent, gritting teeth, the rod is bare wood from end to end',
  windup: `He raises ${HAMMER} high above and behind his head with both hands on the handle, body arched back, about to smash down, fierce shout`,
  strike: `He has just slammed ${HAMMER} down, both hands on the handle, arms stretched forward and down, the iron hammer head very low at the bottom right corner near knee height, body bent forward, fierce shout`,
  charge: `He crouches low, body coiled and twisted, holding ${HAMMER} drawn far back low behind his hip with both hands, the iron head behind him on the left, glaring forward, clenched teeth`,
  quench: 'He leans forward and plunges a long pair of black iron tongs downward to the lower right, both hands holding the tongs, the tongs gripping a short glowing orange blade, focused face',
  proud: 'He stands triumphant with one empty clenched fist raised straight up high above his head, the other hand on his hip, holding nothing, big confident grin',
  fail: 'He slumps dismayed, shoulders dropped, one hand on top of his head, eyes wide with shock and mouth open, a sweat drop, the other arm hanging empty',
};

const CUTINS = {
  hero: { ref: HERO_REF, prompt: 'Extreme close-up on the fierce eyes and eyebrows of the same young man as the reference image, messy black hair falling over his brow, intense glare, dramatic warm orange rim light, the face fills the whole wide frame edge to edge, dark ember background' },
  goddess: { ref: GODDESS_REF, prompt: 'Extreme close-up on the eyes of the same goddess as the reference image, long pale blonde hair, both irises glowing brilliant gold, serene powerful gaze, the face fills the whole wide frame edge to edge, radiant golden light background' },
};

// The chosen pictures. All numbers are pixels of the 1024x1024 raw: `head` = crown to chin (sets the scale,
// so the head is HEAD px in every pose), `top` = crown, `foot` = x of the body at the ground, `hand` = the anchor.
// `warm` = circle round a glow, whose olive halo from
// the green screen is turned back to orange. `upright` poses are cut off BODY heads below the crown so they end on the same line of the body.
// The quench picture came with a glowing blade in the tongs, but the game draws the player's own weapon there:
// paint the background over the blade and the jaw ends, then draw empty jaws.
const jaw = (d) => ['#000 25', '#2b2a31 16', '#6c6b78 3'].map((l) => {
  const [colour, width] = l.split(' ');
  return `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round"/>`;
}).join('');
const EMPTY_JAWS = `<svg width="1024" height="1024">
  <path d="M776 796 L830 796 L1020 890 L1020 1010 L735 1010 L750 862 L772 830 Z" fill="#0bec0b"/>
  ${jaw('M772 809 C818 838 872 836 884 882')}${jaw('M760 842 C792 868 788 926 846 922')}
</svg>`;

const CHOSEN = {
  idle: { seed: 7, head: 286, top: 28, foot: 530, upright: true },
  'pump-1': { seed: 21, head: 290, top: 56, foot: 526, upright: true },
  'pump-2': { seed: 33, head: 286, top: 60, foot: 462 },
  // drawn facing left, so the raw is flipped; numbers are those of the flipped picture
  windup: { seed: 7, head: 236, top: 220, foot: 574, hand: [316, 204], upright: true, mirror: true },
  strike: { seed: 3, head: 280, top: 80, foot: 484, hand: [802, 922] },
  charge: { seed: 11, head: 232, top: 104, foot: 480, hand: [156, 578] },
  quench: { seed: 3, head: 266, top: 52, foot: 356, hand: [858, 894], patch: EMPTY_JAWS },
  proud: { seed: 3, head: 236, top: 100, foot: 582, hand: [292, 88], upright: true },
  fail: { seed: 7, head: 264, top: 46, foot: 438, upright: true },
};
const CUTIN_SEEDS = { hero: 7, goddess: 3 };
const HEIGHT = 720;
const HEAD = 160;
const BODY = 3.5;

const rawFile = (name, seed) => resolve(RAW, `poses/p-${name}-${seed}-klein9b.jpg`);

/** Key out the flat background, remove colour spill, drop specks. Same as in cut-art.mjs; returns the whole frame
 * (RGBA) and the box of what is left. */
async function keyOut(sharp, input) {
  const key = 'g';
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const chroma = key === 'g'
    ? (i) => data[i + 1] - Math.max(data[i], data[i + 2])
    : (i) => Math.min(data[i], data[i + 2]) - data[i + 1];
  // key strength = median chroma of the top edge and upper side edges (bottom is usually the body)
  const edge = [];
  for (let x = 0; x < w; x += 4) edge.push(chroma((w * 2 + x) * 4));
  for (let y = 0; y < h / 2; y += 4) edge.push(chroma((w * y + 2) * 4), chroma((w * y + w - 3) * 4));
  edge.sort((a, b) => a - b);
  const strength = edge[edge.length >> 1];
  if (strength < 60) throw new Error(`${input}: background is not the key colour (strength ${strength})`);
  const alpha = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    const m = chroma(p * 4) / strength;
    alpha[p] = Math.round(255 * Math.min(1, Math.max(0, (0.62 - m) / 0.42)));
  }
  // drop small islands (specks, stray sparks)
  const label = new Int32Array(w * h);
  const sizes = [0];
  const stack = [];
  for (let p = 0; p < w * h; p++) {
    if (alpha[p] < 24 || label[p]) continue;
    const id = sizes.length;
    let n = 0;
    label[p] = id;
    stack.push(p);
    while (stack.length) {
      const q = stack.pop();
      n++;
      const x = q % w;
      for (const r of [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w]) {
        if (r >= 0 && r < w * h && !label[r] && alpha[r] >= 24) { label[r] = id; stack.push(r); }
      }
    }
    sizes.push(n);
  }
  const big = Math.max(...sizes);
  for (let p = 0; p < w * h; p++) if (label[p] && sizes[label[p]] < big * 0.004) alpha[p] = 0;
  // pull the edge in by one pixel, then despill near the edge
  const out = Uint8Array.from(alpha);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (!alpha[p]) continue;
      const lo = Math.min(x > 0 ? alpha[p - 1] : 255, x < w - 1 ? alpha[p + 1] : 255,
        y > 0 ? alpha[p - w] : 255, y < h - 1 ? alpha[p + w] : 255);
      out[p] = Math.round((alpha[p] + lo) / 2);
    }
  }
  const R = 3;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const i = p * 4;
      data[i + 3] = out[p];
      if (!out[p]) { data[i] = data[i + 1] = data[i + 2] = 0; continue; }
      let near = out[p] < 250;
      for (let d = 1; !near && d <= R; d++) {
        near = (x >= d && out[p - d] < 128) || (x < w - d && out[p + d] < 128) ||
          (y >= d && out[p - d * w] < 128) || (y < h - d && out[p + d * w] < 128);
      }
      const excess = chroma(i);
      // green subjects use magenta, so green spill can be removed everywhere; magenta only at edges (purples stay)
      if (excess > 0 && (near || (key === 'g' && excess > 18))) {
        if (key === 'g') data[i + 1] -= excess;
        else { data[i] -= excess; data[i + 2] -= excess; }
      }
    }
  }
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (out[y * w + x] > 16) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
  }
  return { data, info, x0, y0, x1, y1 };
}

async function cut(names) {
  const sharp = (await import('sharp')).default;
  const want = (n) => !names.length || names.includes(n);
  for (const [name, c] of Object.entries(CHOSEN)) {
    if (!want(name)) continue;
    let raw = rawFile(name, c.seed);
    if (c.mirror) raw = await sharp(raw).flop().png().toBuffer();
    if (c.patch) raw = await sharp(raw).composite([{ input: Buffer.from(c.patch), left: 0, top: 0 }]).png().toBuffer();
    const { data, info, x0, y0, x1, y1 } = await keyOut(sharp, raw);
    const bottom = Math.min(y1 + 1, c.upright ? Math.round(c.top + BODY * c.head) : info.height);
    const s = Math.min(HEAD / c.head, HEIGHT / (bottom - y0));
    const w = Math.round((x1 - x0 + 1) * s);
    const h = Math.round((bottom - y0) * s);
    const figure = await sharp(data, { raw: info }).extract({ left: x0, top: y0, width: x1 - x0 + 1, height: bottom - y0 })
      .resize(w, h, { fit: 'fill' }).png().toBuffer();
    const out = resolve(ASSETS, `hero-${name}.webp`);
    await sharp({ create: { width: w, height: HEIGHT, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: figure, left: 0, top: HEIGHT - h }])
      .webp({ quality: 82, alphaQuality: 90, effort: 6 }).toFile(out);
    const fx = ((c.foot - x0) * s / w).toFixed(3);
    const hand = c.hand ? `, handX: ${((c.hand[0] - x0) * s / w).toFixed(3)}, handY: ${((HEIGHT - (bottom - c.hand[1]) * s) / HEIGHT).toFixed(3)}` : '';
    const key = name.includes('-') ? `'${name}'` : name;
    console.log(`  ${key}: { key: 'hero-${name}', w: ${w}, h: ${HEIGHT}, footX: ${fx}, footY: 1${hand} },  // ${Math.round(statSync(out).size / 1024)} KB`);
  }
  for (const [name, seed] of Object.entries(CUTIN_SEEDS)) {
    if (!want(`cutin-${name}`)) continue;
    const out = resolve(ASSETS, `cutin-${name}.webp`);
    await sharp(rawFile(`cutin-${name}`, seed)).resize(720, 300, { fit: 'cover' }).webp({ quality: 82, effort: 6 }).toFile(out);
    console.log(`cutin-${name} ${Math.round(statSync(out).size / 1024)} KB`);
  }
}

/** Contact sheet of the finished pictures on a dark ground, with the anchors of poses.ts drawn on. */
async function sheet() {
  const sharp = (await import('sharp')).default;
  const text = readFileSync(resolve(ROOT, 'src/view/poses.ts'), 'utf8');
  const W = 620;
  const COLS = 5;
  const layers = [];
  const cross = (x, y, colour) => `<path d="M${x - 16} ${y}H${x + 16}M${x} ${y - 16}V${y + 16}" stroke="#000" stroke-width="7"/><path d="M${x - 16} ${y}H${x + 16}M${x} ${y - 16}V${y + 16}" stroke="${colour}" stroke-width="3"/>`;
  let i = 0;
  for (const [name] of Object.entries(CHOSEN)) {
    const line = text.split('\n').find((l) => l.includes(`key: 'hero-${name}'`));
    const n = (field) => Number(line.match(new RegExp(`\\b${field}: ([\\d.]+)`))?.[1] ?? NaN);
    const w = n('w');
    const left = (i % COLS) * W;
    const top = Math.floor(i / COLS) * 760;
    const x = left + Math.round((W - w) / 2);
    layers.push({ input: resolve(ASSETS, `hero-${name}.webp`), left: x, top });
    let marks = cross(x - left + n('footX') * w, 716, '#3cf');
    if (!Number.isNaN(n('handX'))) marks += cross(x - left + n('handX') * w, n('handY') * HEIGHT, '#f3c');
    layers.push({ input: Buffer.from(`<svg width="${W}" height="760">${marks}<text x="10" y="750" font-size="28" fill="#fff">${name}</text></svg>`), left, top });
    i++;
  }
  let x = 0;
  for (const name of Object.keys(CUTIN_SEEDS)) {
    layers.push({ input: resolve(ASSETS, `cutin-${name}.webp`), left: x, top: 2 * 760 });
    x += 730;
  }
  for (const n of [1, 2]) layers.push({ input: resolve(ASSETS, `fx-bellows-${n}.webp`), left: 1500 + (n - 1) * 340, top: 2 * 760 + 20 });
  mkdirSync(resolve(ROOT, 'screenshots'), { recursive: true });
  await sharp({ create: { width: COLS * W, height: 2 * 760 + 300, channels: 3, background: '#24160f' } })
    .composite(layers).jpeg({ quality: 86 }).toFile(resolve(ROOT, 'screenshots/poses.jpg'));
  console.log('screenshots/poses.jpg');
}

async function tryOne(name, seed) {
  const cut = name.startsWith('cutin-') ? CUTINS[name.slice(6)] : null;
  const args = [resolve(ROOT, 'scripts/cf-image.mjs'), '--name', `poses/p-${name}-${seed}`, '--seed', String(seed), '--model', 'klein9b', '--master',
    ...(cut
      ? ['--ref', cut.ref, '--width', '1536', '--height', '640', '--prompt', cut.prompt]
      : ['--ref', HERO_REF, '--width', '1024', '--height', '1024', '--green', '--prompt', `${WHO} ${POSES[name]}`])];
  try {
    await promisify(execFile)('node', args, { cwd: ROOT });
    console.log('ok', name, seed);
  } catch (e) {
    console.log('FAIL', name, seed, String(e.stderr || e.message).slice(0, 300));
  }
}

/** Forge bellows, drawn here (not by the image service): frame 1 open, frame 2 squeezed, both 300x260 with the
 * nozzle to the right and the lever's grip to the upper left. The top board turns about the hinge. */
function bellowsSvg(angle) {
  const HX = 236;
  const HY = 196;
  const rad = (angle * Math.PI) / 180;
  // a point `d` left of the hinge and `up` above the top board's middle line
  const top = (d, up = 0) => [HX - d * Math.cos(rad) - up * Math.sin(rad), HY - 6 - d * Math.sin(rad) - up * Math.cos(rad)]
    .map((v) => Math.round(v * 10) / 10);
  const poly = (points, fill, width = 5) => `<path d="M${points.join(' L')} Z" fill="${fill}" stroke="#1d120c" stroke-width="${width}" stroke-linejoin="round"/>`;
  const line = (points, colour, width) => `<path d="M${points.join(' L')}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const rivet = ([x, y]) => `<circle cx="${x}" cy="${y}" r="4.5" fill="#8d8f9b" stroke="#1d120c" stroke-width="2.5"/>`;
  const mid = (t) => [Math.round(top(184, -10)[1] + (206 - top(184, -10)[1]) * t)];
  const fold = (t, out) => [46 - out, mid(t)];
  const leather = [top(184, -10), fold(0.25, 18), fold(0.5, 0), fold(0.75, 18), [48, 206], [HX, 206], [HX, HY - 6]];
  const creases = [0.25, 0.5, 0.75].map((t) => line([fold(t, t === 0.5 ? 0 : 16), [HX - 14, Math.round(HY - 1 + (t - 0.5) * 8)]], '#4a2716', 4)
    + line([[fold(t, t === 0.5 ? 0 : 16)[0] + 6, Number(mid(t)) + 5], [130, Math.round(Number(mid(t)) * 0.5 + 101)]], '#c07a45', 3)).join('');
  const grip = top(214, 44);
  return `<svg width="300" height="260" xmlns="http://www.w3.org/2000/svg">
  ${poly([[62, 218], [86, 218], [78, 252], [56, 252]], '#6b4326')}${poly([[196, 218], [220, 218], [228, 252], [206, 252]], '#6b4326')}
  ${poly(leather, '#8a4f2c')}${creases}
  ${poly([[HX - 8, HY - 8], [HX + 24, HY - 2], [HX + 58, HY + 5], [HX + 58, HY + 17], [HX + 24, HY + 20], [HX - 8, HY + 22]], '#4b4d58')}
  ${line([[HX + 26, HY + 3], [HX + 52, HY + 8]], '#9a9daa', 3)}
  ${poly([[30, 204], [HX + 6, 204], [HX + 6, 222], [30, 222]], '#9a6636')}${line([[40, 210], [HX - 10, 210]], '#c48c52', 4)}
  ${[[46, 214], [120, 214], [200, 214]].map(rivet).join('')}
  ${poly([top(198, -8), top(-6, -8), top(-6, 9), top(198, 9)], '#9a6636')}${line([top(188, 3), top(20, 3)], '#c48c52', 4)}
  ${[top(184), top(112), top(34)].map(rivet).join('')}
  ${poly([top(110, 8), top(132, 8), top(130, 34), top(112, 34)], '#4b4d58')}
  ${line([top(72, 22), grip], '#1d120c', 20)}${line([top(72, 22), grip], '#b07a42', 11)}
  ${line([top(196, 45), grip], '#1d120c', 28)}${line([top(196, 45), grip], '#4d2e1c', 19)}
  ${rivet(top(121, 30))}
</svg>`;
}

async function bellows() {
  const sharp = (await import('sharp')).default;
  for (const [n, angle] of [[1, 27], [2, 8]]) {
    await sharp(Buffer.from(bellowsSvg(angle))).webp({ quality: 90, alphaQuality: 95, effort: 6 })
      .toFile(resolve(ASSETS, `fx-bellows-${n}.webp`));
    const rad = (angle * Math.PI) / 180;
    console.log(`fx-bellows-${n} gripX ${((236 - 214 * Math.cos(rad) - 44 * Math.sin(rad)) / 300).toFixed(3)} gripY ${((190 - 214 * Math.sin(rad) - 44 * Math.cos(rad)) / 260).toFixed(3)}`);
  }
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === 'try') {
  const [name, ...seeds] = rest;
  await Promise.all(seeds.map((s) => tryOne(name, Number(s))));
} else if (cmd === 'cut') await cut(rest);
else if (cmd === 'sheet') await sheet();
else if (cmd === 'bellows') await bellows();
