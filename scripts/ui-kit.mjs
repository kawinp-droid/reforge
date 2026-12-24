#!/usr/bin/env node
// The UI kit: painted materials and icons, composed into the game's frames, plates and signs.
//
//   node scripts/ui-kit.mjs gen [name ...]   paint the raw pictures into art-src/raw/ (via cf-image.mjs)
//   node scripts/ui-kit.mjs build            raw -> public/assets/ui-*.webp
//
// Frames are nine-slice pictures: corners of `b` px are kept as they are and everything between repeats
// every 256 px, so `src/view/ui.ts` tiles them to any size without stretching the grain.
// The keys and corner sizes here are mirrored in SKINS in src/view/ui.ts.

import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = resolve(ROOT, 'art-src/raw');
const OUT = resolve(ROOT, 'public/assets');

// ---------- painting ----------

const FLAT = 'seamless flat material texture seen straight from above, fills the whole frame edge to edge, even lighting, hand painted game texture, no objects, no border, no vignette';
const ICON = 'single game icon, centered, chunky readable silhouette, painterly cel shading, thick dark outline, three quarter view, no ground, no shadow';
const PAINT = {
  'ui-tex-oak': { master: true, prompt: `dark oak wooden planks, horizontal boards with deep grain, knots, narrow dark gaps, rich warm brown, ${FLAT}` },
  'ui-tex-iron': { master: false, prompt: 'seamless texture of hand hammered black wrought iron, soft overlapping shallow hammer dents, dark charcoal with slight warm sheen, no rivets, no holes, no cracks, fills the whole frame, flat lighting, hand painted anime game texture' },
  'ui-tex-brass': { master: true, prompt: `brushed antique brass metal surface, warm golden, fine brush strokes, small scratches, ${FLAT}` },
  'ui-tex-parchment': { master: false, prompt: 'blank old parchment paper texture, plain warm cream tan surface filling the whole frame, soft fibres, very faint mottled stains, nothing drawn on it, flat lighting, hand painted anime game texture' },
  'ui-tex-leather': { master: true, prompt: `dark reddish brown tanned leather hide, fine pebbled grain, soft creases, ${FLAT}` },
  'ui-ico-coin': { master: true, green: true, prompt: `a small leather coin pouch tied with cord, overflowing with shiny gold coins, ${ICON}` },
  'ui-ico-gem': { master: true, green: true, prompt: `a glowing sapphire blue faceted crystal gem set in a small golden setting with tiny angel wings, ${ICON}` },
  'ui-ico-shop': { master: true, green: true, prompt: `a wooden hanging shop door with an arched frame and a little iron sign, warm light inside, ${ICON}` },
  'ui-ico-forge': { master: true, green: true, prompt: `a black iron anvil with a blacksmith hammer resting across it, orange spark, ${ICON}` },
  'ui-ico-stock': { master: true, green: true, prompt: `a sturdy wooden treasure chest with iron bands and brass lock, lid closed, ${ICON}` },
  'ui-ico-town': { master: true, green: true, prompt: `a stone medieval town gate with two round towers, red pointed roofs and a small banner, ${ICON}` },
};

function gen(names) {
  for (const [name, p] of Object.entries(PAINT)) {
    if (names.length && !names.includes(name)) continue;
    const args = ['scripts/cf-image.mjs', '--model', 'klein9b', '--name', name, '--prompt', p.prompt];
    if (p.master) args.push('--master');
    if (p.green) args.push('--green');
    execFileSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' });
  }
}

const raw = name => resolve(RAW, `${name}-klein9b.jpg`);

// ---------- materials ----------

const sharp = (await import('sharp')).default;
const P = 256; // the period of every tile and frame edge

/** A 256 px square of a painting that repeats without a seam. */
async function tile(name, { size = 700, left = 160, top = 160, bright = 1, sat = 1, tint, calm = 0 } = {}) {
  let img = sharp(raw(name)).extract({ left, top, width: size, height: size }).resize(P, P).modulate({ brightness: bright, saturation: sat });
  const { data } = await img.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(P * P * 3);
  const mean = [0, 1, 2].map(c => data.reduce((sum, v, i) => (i % 3 === c ? sum + v : sum), 0) / (P * P));
  // blend with itself shifted by half: the shifted copy (seamless at the border) takes over near the edges
  const w = v => Math.min(1, Math.max(0, (Math.abs(v - (P - 1) / 2) / (P / 2) - 0.6) / 0.38));
  for (let y = 0; y < P; y++) {
    for (let x = 0; x < P; x++) {
      const k = Math.max(w(x), w(y));
      const i = (y * P + x) * 3;
      const j = (((y + P / 2) % P) * P + ((x + P / 2) % P)) * 3;
      for (let c = 0; c < 3; c++) {
        let v = data[i + c] * (1 - k) + data[j + c] * k;
        v += (mean[c] - v) * calm; // less contrast, where text stands on it
        if (tint) v *= tint[c];
        out[i + c] = Math.min(255, v);
      }
    }
  }
  return sharp(out, { raw: { width: P, height: P, channels: 3 } }).png().toBuffer();
}

/** The tile repeated over w x h, so that the pixel at (ox, oy) is the tile's first. */
async function spread(t, w, h, ox = 0, oy = 0) {
  const parts = [];
  for (let y = (oy % P) - P; y < h; y += P) for (let x = (ox % P) - P; x < w; x += P) parts.push({ input: t, left: x + P, top: y + P });
  const big = await sharp({ create: { width: w + 2 * P, height: h + 2 * P, channels: 4, background: '#000' } }).composite(parts).png().toBuffer();
  return sharp(big).extract({ left: P, top: P, width: w, height: h }).png().toBuffer();
}

const svg = (w, h, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`);
const box = (x, y, w, h, r, attrs = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${attrs}/>`;

/** A material cut to a shape. */
async function cutTo(t, w, h, shape, ox = 0, oy = 0) {
  const fill = await spread(t, w, h, ox, oy);
  return sharp(fill).composite([{ input: svg(w, h, shape), blend: 'dest-in' }]).png().toBuffer();
}

const canvas = (w, h, layers) => sharp({ create: { width: w, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(layers.filter(Boolean).map(l => (l.input ? l : { input: l }))).png().toBuffer();

let seed = 11;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);

/** Small scratches and nicks along a band, repeating with the frame's period so that edges still tile. */
function wear(w, h, b, depth, n = 14) {
  let out = '';
  for (let i = 0; i < n; i++) {
    const x = b + 12 + rnd() * (P - 40);
    const near = rnd() * depth + 2;
    const len = 4 + rnd() * 16;
    const dy = (rnd() - 0.5) * 3;
    for (const y of [near, h - near]) {
      out += `<path d="M${x} ${y} l${len} ${dy}" stroke="#000" stroke-opacity="0.45" stroke-width="1.6" fill="none"/>`;
      out += `<path d="M${x} ${y + 1.5} l${len} ${dy}" stroke="#fff" stroke-opacity="0.18" stroke-width="1" fill="none"/>`;
    }
  }
  return out;
}

const DEFS = `<defs>
  <linearGradient id="bev" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fff6d8" stop-opacity="0.85"/><stop offset="0.18" stop-color="#fff6d8" stop-opacity="0.18"/>
    <stop offset="0.8" stop-color="#000" stop-opacity="0.2"/><stop offset="1" stop-color="#000" stop-opacity="0.8"/>
  </linearGradient>
  <linearGradient id="sink" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#000" stop-opacity="0.85"/><stop offset="0.5" stop-color="#000" stop-opacity="0.45"/>
    <stop offset="1" stop-color="#ffe9b0" stop-opacity="0.45"/>
  </linearGradient>
  <linearGradient id="rimLit" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fff6d8" stop-opacity="0.85"/><stop offset="0.11" stop-color="#fff6d8" stop-opacity="0.22"/>
    <stop offset="0.89" stop-color="#fff6d8" stop-opacity="0.22"/><stop offset="1" stop-color="#000" stop-opacity="0.6"/>
  </linearGradient>
  <linearGradient id="rimSunk" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#000" stop-opacity="0.85"/><stop offset="0.1" stop-color="#1a0f08" stop-opacity="0.6"/>
    <stop offset="0.9" stop-color="#1a0f08" stop-opacity="0.6"/><stop offset="1" stop-color="#ffe9b0" stop-opacity="0.45"/>
  </linearGradient>
  <radialGradient id="rivet" cx="0.38" cy="0.3" r="0.75">
    <stop offset="0" stop-color="#fff3c4"/><stop offset="0.4" stop-color="#d9a84e"/><stop offset="1" stop-color="#4a2c0c"/>
  </radialGradient>
  <radialGradient id="stud" cx="0.38" cy="0.3" r="0.75">
    <stop offset="0" stop-color="#d8d3cc"/><stop offset="0.45" stop-color="#6c6560"/><stop offset="1" stop-color="#14100e"/>
  </radialGradient>
  <radialGradient id="rune" cx="0.45" cy="0.4" r="0.6">
    <stop offset="0" stop-color="#ffffff"/><stop offset="0.35" stop-color="#7fe6ff"/><stop offset="1" stop-color="#0c4a86"/>
  </radialGradient>
  <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7"/></filter>
</defs>`;

const rivet = (x, y, r = 7, kind = 'rivet') =>
  `<circle cx="${x + 1}" cy="${y + 2.5}" r="${r + 0.5}" fill="#000" opacity="0.6"/><circle cx="${x}" cy="${y}" r="${r}" fill="url(#${kind})" stroke="#1c0f06" stroke-width="1.5"/>`;

/** A shadow that falls inwards from a rounded edge. */
const inner = (w, h, i, r, width = 22, opacity = 0.85) =>
  `<clipPath id="in">${box(i, i, w - 2 * i, h - 2 * i, r)}</clipPath><g clip-path="url(#in)">${box(i, i - 3, w - 2 * i, h - 2 * i + 6, r, `fill="none" stroke="#000" stroke-width="${width}" stroke-opacity="${opacity}" filter="url(#soft)"`)}</g>`;

const ring = (w, h, a, ra, b, rb) => `<path fill="#fff" fill-rule="evenodd" d="${path(w, h, a, ra)} ${path(w, h, b, rb)}"/>`;
function path(w, h, i, r) {
  const x = i, y = i, W = w - 2 * i, H = h - 2 * i;
  return `M${x + r} ${y}h${W - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${H - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(W - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(H - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;
}

/** The four corner plates of a frame: an L of metal with rivets, staying inside the corner of size b. */
async function corners(metal, w, h, arm, thick, gem) {
  const L = `M3 ${arm} V16 Q3 3 16 3 H${arm} Q${arm + 3} ${thick * 0.5} ${arm - 6} ${thick} H${thick + 6} Q${thick} ${thick} ${thick} ${thick + 6} V${arm - 6} Q${thick * 0.5} ${arm + 3} 3 ${arm}Z`;
  const four = [`translate(0 0)`, `translate(${w} 0) scale(-1 1)`, `translate(0 ${h}) scale(1 -1)`, `translate(${w} ${h}) scale(-1 -1)`];
  const shadow = svg(w, h, DEFS + four.map(tf => `<path transform="${tf}" d="${L}" fill="#000" opacity="0.6" stroke="#000" stroke-width="3" filter="url(#soft)"/>`).join(''));
  const plate = await cutTo(metal, w, h, four.map(tf => `<path transform="${tf}" d="${L}" fill="#fff"/>`).join(''));
  const lines = svg(w, h, DEFS + four.map(tf => `<path transform="${tf}" d="${L}" fill="none" stroke="#2a1705" stroke-width="2.5"/>`).join('')
    // the bevel is lit from above whichever way the corner is turned
    + [[0, 0], [1, 0]].map(([fx]) => `<path d="M${fx ? w - 4 : 4} ${arm - 4} V16 Q${fx ? w - 4 : 4} 4 ${fx ? w - 16 : 16} 4 H${fx ? w - arm + 4 : arm - 4}" fill="none" stroke="#fff3c4" stroke-opacity="0.8" stroke-width="2"/>`).join('')
    + [[thick * 0.55, thick * 0.55], [w - thick * 0.55, thick * 0.55], [thick * 0.55, h - thick * 0.55], [w - thick * 0.55, h - thick * 0.55]]
      .map(([x, y]) => (gem ? `<circle cx="${x}" cy="${y}" r="9" fill="#2a1705"/><circle cx="${x}" cy="${y}" r="7" fill="url(#rune)"/>` : rivet(x, y, 5.5))).join(''));
  return [shadow, plate, lines];
}

// ---------- frames ----------

/**
 * A nine-slice panel: a metal rim round a sunken face.
 * The face itself is not in the picture: it is a tile (ui-face-*) the game lays under it in one piece.
 * The light on the rim changes only inside the corners, so that a box of any height joins up.
 * rim: how wide; edge: its tile; trim: a brass hairline inside the rim; arm: corner plates.
 */
async function frame({ b = 48, r = 22, rim = 14, edge, trim, arm, thick = 22, metal, gem, shade = 0.85, glow, studs, nicks = 14 }) {
  const w = 2 * b + P, h = w;
  const ri = Math.max(4, r - rim);
  const layers = [
    svg(w, h, DEFS + inner(w, h, rim, ri, 26, shade)),
    glow && svg(w, h, DEFS + `<clipPath id="g">${box(rim, rim, w - 2 * rim, h - 2 * rim, ri)}</clipPath><g clip-path="url(#g)">${box(rim, rim, w - 2 * rim, h - 2 * rim, ri, `fill="none" stroke="${glow}" stroke-width="16" stroke-opacity="0.75" filter="url(#soft)"`)}</g>`),
    await cutTo(edge, w, h, ring(w, h, 1, r, rim, ri), b, b),
    svg(w, h, DEFS
      + box(1, 1, w - 2, h - 2, r, 'fill="none" stroke="#120a05" stroke-width="2.5"')
      + box(3.5, 3.5, w - 7, h - 7, r - 2, 'fill="none" stroke="url(#rimLit)" stroke-width="3"')
      + box(rim, rim, w - 2 * rim, h - 2 * rim, ri, 'fill="none" stroke="url(#rimSunk)" stroke-width="3.5"')
      + (trim ? box(rim + 6, rim + 6, w - 2 * rim - 12, h - 2 * rim - 12, Math.max(3, ri - 5), `fill="none" stroke="${trim}" stroke-width="2" stroke-opacity="0.75"`) : '')
      + (nicks ? wear(w, h, b, rim - 3, nicks) : '')
      // one stud to a period on the top and bottom rims
      + (studs ? [rim / 2 + 0.5, h - rim / 2 - 0.5].map(y => rivet(b + 64, y, studs, 'stud') + rivet(b + 192, y, studs, 'stud')).join('')
        + [rim / 2 + 0.5, w - rim / 2 - 0.5].map(x => rivet(x, b + 64, studs, 'stud') + rivet(x, b + 192, studs, 'stud')).join('') : '')),
    ...(arm ? await corners(metal, w, h, arm, thick, gem) : []),
  ];
  return canvas(w, h, layers);
}

/**
 * A button: a metal or wood face standing on its own dark side. Pressed, the face has gone down into it.
 * Nine-slice: 40 px ends, and 104 px of height that the game scales to the button's.
 */
async function buttonPic({ face, edge, rim, down, bright = 0, rivets = 'rivet' }) {
  const w = 80 + P, h = 112, b = 40;
  const y = down ? 7 : 0;
  const fh = 102;
  const shape = (inset, r) => box(inset + 1, y + inset + 1, w - 2 * inset - 2, fh - 2 * inset - 2, r, 'fill="#fff"');
  const layers = [
    // the side of the button and its shadow
    svg(w, h, DEFS + box(1, 14, w - 2, h - 15, 24, 'fill="#000" opacity="0.55"') + box(1, 8, w - 2, fh, 22, `fill="${down ? '#1a0e06' : '#2e1a0a'}" stroke="#0d0603" stroke-width="2"`)),
    await cutTo(edge, w, h, shape(0, 22), b, y),
    await cutTo(face, w, h, shape(rim, 22 - rim * 0.8), b, y + rim),
    svg(w, h, DEFS
      // dome of light on the face
      + `<linearGradient id="dome" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="${down ? 0 : 0.34 + bright}"/><stop offset="0.45" stop-color="#fff" stop-opacity="${down ? 0 : 0.06}"/><stop offset="0.55" stop-color="#000" stop-opacity="0.04"/><stop offset="1" stop-color="#000" stop-opacity="0.34"/></linearGradient>`
      + box(rim, y + rim, w - 2 * rim, fh - 2 * rim, 22 - rim * 0.8, 'fill="url(#dome)"')
      + (down ? box(rim, y + rim, w - 2 * rim, fh - 2 * rim, 22 - rim * 0.8, 'fill="#000" opacity="0.2"') : '')
      + box(rim, y + rim, w - 2 * rim, fh - 2 * rim, 22 - rim * 0.8, `fill="none" stroke="${down ? 'url(#bev)' : 'url(#sink)'}" stroke-width="3"`)
      + box(1.5, y + 1.5, w - 3, fh - 3, 21, 'fill="none" stroke="#160b04" stroke-width="2.5"')
      + box(4, y + 4, w - 8, fh - 8, 19, `fill="none" stroke="${down ? 'url(#sink)' : 'url(#bev)'}" stroke-width="3"`)
      + wear(w, y + fh, b, rim + 8, 10)
      + [19, w - 19].map(x => rivet(x, y + fh / 2, 6.5, rivets)).join('')),
  ];
  return canvas(w, h, layers);
}

async function beam({ oak, iron }) {
  const w = 720, h = 116;
  const strap = x => box(x, 0, 30, 100, 0, 'fill="#fff"');
  return canvas(w, h, [
    svg(w, h, DEFS + box(-10, 96, w + 20, 12, 0, 'fill="#000" opacity="0.6" filter="url(#soft)"')),
    await cutTo(oak, w, h, box(0, 0, w, 100, 0, 'fill="#fff"')),
    svg(w, h, DEFS + `<linearGradient id="round" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.45"/><stop offset="0.22" stop-color="#ffd9a0" stop-opacity="0.16"/><stop offset="0.7" stop-color="#000" stop-opacity="0.15"/><stop offset="1" stop-color="#000" stop-opacity="0.65"/></linearGradient>` + box(0, 0, w, 100, 0, 'fill="url(#round)"')),
    await cutTo(iron, w, h, box(0, 96, w, 11, 0, 'fill="#fff"') + strap(0) + strap(w - 30) + strap(218) + strap(w - 248)),
    svg(w, h, DEFS
      + `<path d="M0 96H${w}" stroke="#000" stroke-width="2"/><path d="M0 98H${w}" stroke="#d9a84e" stroke-width="2"/><path d="M0 107H${w}" stroke="#120a05" stroke-width="2"/>`
      + [0, w - 30, 218, w - 248].map(x => `<path d="M${x + 1} 0V96M${x + 29} 0V96" stroke="#0d0704" stroke-width="2"/><path d="M${x + 4} 2V94" stroke="#fff" stroke-opacity="0.18" stroke-width="2"/>` + rivet(x + 15, 16, 6, 'stud') + rivet(x + 15, 82, 6, 'stud')).join('')
      + wear(w, 100, 48, 30, 26)),
  ]);
}

async function board({ oak, iron }) {
  const w = 720, h = 148;
  return canvas(w, h, [
    svg(w, h, DEFS + box(-10, 4, w + 20, 16, 0, 'fill="#000" opacity="0.7" filter="url(#soft)"')),
    await cutTo(oak, w, h, box(0, 12, w, h - 12, 0, 'fill="#fff"')),
    svg(w, h, DEFS + `<linearGradient id="dn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.1"/><stop offset="1" stop-color="#000" stop-opacity="0.6"/></linearGradient>` + box(0, 12, w, h - 12, 0, 'fill="url(#dn)"')),
    await cutTo(iron, w, h, box(0, 8, w, 16, 0, 'fill="#fff"')),
    svg(w, h, DEFS
      + `<path d="M0 9H${w}" stroke="#fff" stroke-opacity="0.3" stroke-width="2"/><path d="M0 24H${w}" stroke="#0d0704" stroke-width="2.5"/><path d="M0 7H${w}" stroke="#d9a84e" stroke-width="2"/>`
      + Array.from({ length: 9 }, (_, i) => rivet(i * 90, 16, 5, 'stud')).join('')
      + [180, 360, 540].map(x => `<path d="M${x} 30V${h}" stroke="#000" stroke-opacity="0.6" stroke-width="5"/><path d="M${x + 3} 30V${h}" stroke="#ffd9a0" stroke-opacity="0.14" stroke-width="2"/>`).join('')),
  ]);
}

/** A carved sign for the bottom bar: an arched top, a brass or iron band round it. */
async function sign({ face, edge, on }) {
  const w = 168, h = 136;
  const d = i => `M${i} ${h - 16 - i * 0.2} V${34 + i * 0.3} Q${i} ${22 + i} ${18 + i * 0.5} ${18 + i} Q${w / 2} ${-12 + i * 1.6} ${w - 18 - i * 0.5} ${18 + i} Q${w - i} ${22 + i} ${w - i} ${34 + i * 0.3} V${h - 16 - i * 0.2} Q${w - i} ${h - i - 2} ${w - 16 - i} ${h - i - 2} H${16 + i} Q${i} ${h - i - 2} ${i} ${h - 16 - i * 0.2}Z`;
  return canvas(w, h, [
    svg(w, h, DEFS + `<path d="${d(3)}" transform="translate(0 6)" fill="#000" opacity="0.65" filter="url(#soft)"/>`),
    await cutTo(edge, w, h, `<path d="${d(3)}" fill="#fff"/>`),
    await cutTo(face, w, h, `<path d="${d(12)}" fill="#fff"/>`),
    svg(w, h, DEFS
      + (on ? `<radialGradient id="warm" cx="0.5" cy="0.4" r="0.6"><stop offset="0" stop-color="#ffc560" stop-opacity="0.55"/><stop offset="1" stop-color="#ff8a2a" stop-opacity="0"/></radialGradient><path d="${d(12)}" fill="url(#warm)"/>` : '')
      + `<path d="${d(12)}" fill="none" stroke="url(#sink)" stroke-width="4"/><path d="${d(3)}" fill="none" stroke="#140a04" stroke-width="3"/><path d="${d(5.5)}" fill="none" stroke="url(#bev)" stroke-width="3"/>`
      + [[14, h - 16], [w - 14, h - 16], [14, 36], [w - 14, 36]].map(([x, y]) => rivet(x, y, 4.5, on ? 'rivet' : 'stud')).join('')),
  ]);
}

/** One link and a half of a hanging chain; repeats every 64 px. */
function chain() {
  const link = y => `<rect x="7" y="${y}" width="18" height="40" rx="9" fill="none" stroke="#14100e" stroke-width="9"/><rect x="7" y="${y}" width="18" height="40" rx="9" fill="none" stroke="#77706a" stroke-width="5"/><path d="M9.5 ${y + 27}V${y + 10}Q10 ${y + 2} 16 ${y + 2}" fill="none" stroke="#e8e0d4" stroke-width="1.6"/>`;
  const bar = y => `<rect x="12" y="${y}" width="8" height="34" rx="4" fill="#4c4641" stroke="#14100e" stroke-width="2"/><path d="M14.5 ${y + 6}v20" stroke="#cfc6ba" stroke-width="1.6"/>`;
  return sharp(svg(32, 64, bar(-17) + link(12) + bar(47))).png().toBuffer();
}

// ---------- icons ----------

/** Cuts a painting off its flat green ground. */
async function keyOut(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const chroma = i => data[i + 1] - Math.max(data[i], data[i + 2]);
  const edge = [];
  for (let x = 0; x < w; x += 4) edge.push(chroma((w * 2 + x) * 4));
  for (let y = 0; y < h; y += 4) edge.push(chroma((w * y + 2) * 4), chroma((w * y + w - 3) * 4));
  edge.sort((a, b) => a - b);
  const strength = edge[edge.length >> 1];
  if (strength < 60) throw new Error(`${file}: background is not green (${strength})`);
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = Math.round(255 * Math.min(1, Math.max(0, (0.62 - chroma(i) / strength) / 0.42)));
      data[i + 3] = a;
      if (chroma(i) > 0) data[i + 1] -= chroma(i);
      if (a > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
  }
  const cut = await sharp(data, { raw: info }).extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }).png().toBuffer();
  return sharp(cut).resize(144, 144, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
}

// ---------- everything ----------

async function build() {
  const oak = await tile('ui-tex-oak', { size: 620, bright: 0.82, sat: 0.95 });
  const oakDark = await tile('ui-tex-oak', { size: 620, bright: 0.42, sat: 0.8 });
  const oakLit = await tile('ui-tex-oak', { size: 620, bright: 1.04 });
  const iron = await tile('ui-tex-iron', { size: 640, bright: 1.05 });
  const ironDark = await tile('ui-tex-iron', { size: 640, bright: 0.62 });
  const brass = await tile('ui-tex-brass', { size: 420, left: 300, top: 300, bright: 1.02, sat: 1.25, tint: [1.08, 0.94, 0.66] });
  const brassDim = await tile('ui-tex-brass', { size: 420, left: 300, top: 300, bright: 0.74, sat: 1.2, tint: [1.05, 0.88, 0.6] });
  const parch = await tile('ui-tex-parchment', { bright: 0.97 });
  const leather = await tile('ui-tex-leather', { size: 560, left: 20, top: 440, bright: 0.76, calm: 0.45 });
  const leatherWarm = await tile('ui-tex-leather', { size: 560, left: 20, top: 440, bright: 1.08, sat: 1.05, calm: 0.45 });
  const lacquer = await tile('ui-tex-leather', { size: 560, left: 20, top: 440, bright: 1.15, sat: 1.25, tint: [1.2, 0.62, 0.55], calm: 0.35 });

  const pics = {
    'ui-wood': await frame({ edge: iron, rim: 16, trim: '#d9a84e', arm: 46, thick: 24, metal: brass }),
    'ui-dark': await frame({ r: 18, edge: iron, rim: 8, shade: 0.9, arm: 26, thick: 14, metal: brassDim, nicks: 6 }),
    'ui-light': await frame({ r: 20, edge: brass, rim: 11, glow: '#ffc04a', shade: 0.6 }),
    'ui-gold': await frame({ edge: brass, rim: 17, trim: '#f6d58a', arm: 46, thick: 25, metal: brass, gem: true }),
    'ui-parch': await frame({ r: 18, edge: iron, rim: 9, shade: 0.28, arm: 30, thick: 16, metal: brass, nicks: 8 }),
    'ui-slot': await frame({ r: 18, edge: iron, rim: 10, shade: 1 }),
    'ui-slot-on': await frame({ r: 18, edge: brass, rim: 11, glow: '#ffd060', shade: 0.6 }),
    'ui-face-oak': oak, 'ui-face-oak-dark': oakDark, 'ui-face-leather': leather, 'ui-face-leather-warm': leatherWarm, 'ui-face-parch': parch, 'ui-face-iron': ironDark,
    'ui-brass': await buttonPic({ face: brass, edge: brassDim, rim: 8, bright: 0.12 }),
    'ui-brass-down': await buttonPic({ face: brass, edge: brassDim, rim: 8, down: true }),
    'ui-iron': await buttonPic({ face: oak, edge: iron, rim: 11, rivets: 'rivet' }),
    'ui-iron-down': await buttonPic({ face: oak, edge: iron, rim: 11, down: true }),
    'ui-red': await buttonPic({ face: lacquer, edge: brass, rim: 8 }),
    'ui-red-down': await buttonPic({ face: lacquer, edge: brass, rim: 8, down: true }),
    'ui-beam': await beam({ oak, iron }),
    'ui-board': await board({ oak: oakDark, iron }),
    'ui-sign': await sign({ face: oak, edge: iron }),
    'ui-sign-on': await sign({ face: oakLit, edge: brass, on: true }),
    'ui-chain': await chain(),
  };
  for (const name of ['coin', 'gem', 'shop', 'forge', 'stock', 'town']) pics[`ui-ico-${name}`] = await keyOut(raw(`ui-ico-${name}`));

  let total = 0;
  for (const [name, png] of Object.entries(pics)) {
    const file = resolve(OUT, `${name}.webp`);
    await sharp(png).webp({ quality: 90, alphaQuality: 95, effort: 6 }).toFile(file);
    total += statSync(file).size;
  }
  console.log(`${Object.keys(pics).length} pictures, ${Math.round(total / 1024)} KB`);
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === 'gen') gen(rest);
else if (cmd === 'build') await build();
else {
  console.error('usage: ui-kit.mjs gen [name ...] | build');
  process.exit(1);
}
