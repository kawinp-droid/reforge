#!/usr/bin/env node
// Pictures the owner supplied (art-request/done/*.jpeg, not in git; asked for in art-request/ART-REQUEST.md)
// -> public/assets/*.webp, plus their anchors in src/view/poses.ts.
//
//   node scripts/owner-art.mjs cut     cut everything and rewrite the generated block of poses.ts
//   node scripts/owner-art.mjs round2  the second delivery: bows, hammer and spell frames, sad faces, effects
//   node scripts/owner-art.mjs fists   only the fists: cut them again out of the finished pictures, correct poses.ts
//   node scripts/owner-art.mjs hunt [meadow,mine,fire,swamp,ruins]  the smith, monsters and grounds of the hunt
//   node scripts/owner-art.mjs newcomers  the tenth delivery: adventurers 9-12, six poses a sheet (art-request/round-10/done)
//   node scripts/owner-art.mjs shop    the fourth delivery: bigger shops, special customers, pedlar, showcase, supplies
//   node scripts/owner-art.mjs sheet   screenshots/owner-poses.jpg: every picture, its anchors, a weapon in each fist
//
// Every point below was read off the source sheet scaled to 1568 px wide ("view" units), top left = 0,0.
// The files win over scripts/cut-art.mjs and scripts/poses.mjs for the names they share.

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = resolve(ROOT, 'art-request/done');
const ASSETS = resolve(ROOT, 'public/assets');
const POSES_TS = resolve(ROOT, 'src/view/poses.ts');
const VIEW = 1568;

// ---------- the record of every picture ----------
// f(face, crown, chin, footX): face centre, top of the hair (not ears, horns, hat) and chin, x of the body's middle.
const f = (face, crown, chin, foot, more = {}) => ({ face, crown, chin, foot, ...more });
// A gripping fist, in pixels of the finished picture (public/assets/adv-N-pose.webp): the middle of the tunnel the
// fingers make, the angle of that tunnel (degrees clockwise from tip straight up; the tip leaves on the thumb's side)
// and the outline of the FINGERS AND THUMB alone. The heel of the hand and the wrist stay out of it: the shaft comes
// out below the little finger and lies over them, and that is what makes it look held.
const grip = (hand, angle, outline) => ({ hand, angle, outline });

const ADV = [
  { // 1 human
    win: f([398, 195], 66, 278, 390, grip([130, 74], 50, [[87, 58], [95, 52], [101, 46], [110, 41], [117, 37], [125, 38], [131, 37], [144, 43], [161, 52], [161, 61], [159, 72], [165, 76], [166, 82], [162, 90], [156, 93], [146, 90], [141, 87], [136, 87], [130, 93], [121, 95], [119, 97], [113, 98], [106, 95], [99, 89], [97, 84], [95, 76], [87, 64]])),
    ask: f([1220, 235], 82, 310, 1150, { cut: 712 }),
    ready: f([378, 995], 842, 1063, 420, grip([161, 248], 28, [[119, 250], [121, 232], [136, 228], [139, 219], [148, 214], [163, 206], [172, 210], [194, 226], [194, 237], [201, 243], [204, 252], [199, 261], [188, 265], [180, 262], [179, 258], [171, 262], [169, 268], [161, 273], [156, 278], [147, 281], [136, 276], [128, 270], [121, 261]])),
    hurt: f([1240, 1010], 862, 1085, 1150),
  },
  { // 2 elf, on magenta
    win: f([400, 225], 98, 325, 415, grip([465, 29], -50, [[431, 15], [441, 9], [461, 4], [468, 5], [475, 2], [483, 6], [492, 9], [499, 16], [503, 22], [502, 28], [500, 36], [495, 44], [486, 51], [477, 53], [472, 53], [467, 51], [459, 50], [456, 45], [450, 50], [441, 53], [434, 49], [430, 43], [430, 38], [436, 36], [433, 26]])),
    ask: f([1222, 240], 98, 333, 1110),
    ready: f([455, 990], 852, 1085, 400, grip([461, 389], -57, [[428, 367], [429, 363], [471, 344], [483, 354], [499, 374], [502, 385], [500, 395], [496, 406], [488, 417], [480, 421], [473, 424], [465, 421], [460, 414], [451, 408], [447, 403], [447, 409], [440, 411], [427, 399], [426, 391], [431, 385]])),
    hurt: f([1095, 1040], 870, 1120, 1170),
  },
  { // 3 dwarf: the figures end in a curve, cut straight above it
    win: f([393, 205], 120, 295, 400, { bottom: 712, ...grip([150, 49], 50, [[94, 29], [106, 22], [117, 13], [128, 4], [137, 2], [148, 5], [158, 2], [172, 10], [200, 24], [202, 33], [199, 53], [206, 57], [209, 71], [202, 83], [190, 84], [179, 80], [171, 75], [166, 77], [158, 77], [153, 81], [144, 84], [137, 87], [128, 87], [117, 83], [108, 77], [106, 71], [108, 65], [96, 55], [90, 42]]) }),
    // the counter the picture was drawn with leaves a line running out to the left
    ask: f([1190, 235], 150, 330, 1080, { cut: 612, erase: [[[830, 668], [886, 668], [886, 700], [830, 700]]] }),
    ready: f([425, 955], 860, 1050, 360, { bottom: 1448, ...grip([729, 297], 2, [[664, 284], [670, 268], [682, 262], [695, 266], [708, 246], [720, 245], [760, 252], [766, 271], [776, 282], [775, 299], [781, 313], [775, 338], [767, 351], [753, 356], [738, 360], [720, 360], [711, 353], [709, 338], [702, 326], [700, 308], [688, 308], [675, 302]]) }),
    hurt: f([1115, 985], 880, 1070, 1165, { bottom: 1445 }),
  },
  { // 4 wolfkin
    win: f([385, 255], 108, 345, 390, grip([132, 121], 50, [[85, 101], [93, 94], [102, 87], [111, 84], [122, 78], [131, 82], [141, 80], [154, 88], [173, 101], [172, 114], [169, 123], [175, 126], [176, 135], [170, 144], [163, 145], [152, 141], [145, 135], [140, 139], [132, 143], [123, 145], [119, 147], [113, 147], [102, 143], [96, 134], [91, 121], [84, 110]])),
    ask: f([1232, 250], 112, 345, 1135, { cut: 743 }),
    ready: f([465, 1015], 875, 1108, 380, grip([618, 349], 0, [[569, 347], [571, 338], [580, 334], [587, 338], [594, 316], [630, 309], [638, 324], [649, 327], [652, 344], [659, 360], [658, 374], [645, 391], [630, 394], [618, 392], [612, 380], [602, 374], [601, 360], [596, 363], [587, 365], [576, 358]])),
    hurt: f([1260, 1025], 875, 1105, 1150),
  },
  { // 5 catkin
    win: f([378, 225], 90, 305, 370, grip([384, 55], -50, [[351, 43], [353, 39], [378, 29], [387, 31], [393, 29], [404, 35], [413, 39], [420, 46], [420, 54], [418, 62], [413, 71], [404, 79], [391, 79], [383, 78], [377, 77], [373, 72], [371, 77], [360, 79], [351, 73], [348, 69], [349, 64], [355, 63]])),
    ask: f([1222, 250], 112, 340, 1100),
    ready: f([445, 1020], 880, 1105, 390, grip([306, 391], 55, [[298, 348], [334, 365], [334, 375], [331, 382], [336, 387], [334, 396], [326, 405], [319, 403], [317, 394], [314, 399], [305, 406], [303, 415], [294, 419], [285, 415], [278, 410], [273, 402], [270, 393], [270, 384], [276, 366], [288, 355]])),
    hurt: f([1240, 1030], 870, 1110, 1130),
  },
  { // 6 dragonkin
    win: f([415, 245], 128, 342, 390, grip([131, 98], 50, [[84, 93], [87, 84], [97, 82], [97, 73], [109, 69], [111, 63], [122, 61], [133, 61], [142, 66], [167, 75], [168, 88], [165, 99], [173, 102], [175, 112], [171, 122], [164, 122], [151, 120], [145, 113], [142, 119], [135, 123], [127, 126], [122, 127], [113, 127], [104, 122], [98, 115], [93, 104], [85, 98]])),
    ask: f([1185, 265], 145, 362, 1200),
    ready: f([440, 1040], 920, 1150, 360, grip([592, 388], 0, [[543, 373], [551, 365], [563, 364], [563, 352], [572, 345], [612, 347], [616, 359], [625, 364], [624, 375], [632, 382], [629, 395], [633, 402], [623, 413], [607, 423], [592, 424], [583, 415], [583, 404], [574, 399], [572, 388], [565, 392], [556, 390], [545, 381]])),
    hurt: f([1130, 1070], 928, 1160, 1150),
  },
  { // 7 dark elf
    win: f([435, 210], 108, 298, 390, grip([181, 35], 50, [[132, 22], [141, 11], [152, 7], [161, 2], [168, 0], [179, 3], [186, 2], [203, 7], [215, 11], [216, 24], [213, 36], [220, 40], [221, 49], [215, 58], [206, 56], [193, 51], [189, 50], [187, 54], [181, 58], [174, 60], [166, 61], [155, 60], [148, 53], [145, 45], [134, 33]])),
    // two ends of the drawn counter line: left of the cloak and right of the raised arm
    ask: f([1210, 265], 125, 360, 1100, { cut: 640, erase: [[[800, 692], [851, 692], [851, 730], [800, 730]], [[1338, 634], [1490, 610], [1490, 636], [1342, 660]]] }),
    ready: f([515, 985], 848, 1072, 440, grip([447, 344], 57, [[442, 295], [452, 299], [487, 313], [485, 330], [481, 336], [488, 341], [485, 350], [480, 362], [471, 365], [467, 357], [461, 362], [454, 368], [452, 377], [440, 383], [431, 379], [423, 370], [422, 361], [418, 342], [422, 317], [431, 301]])),
    hurt: f([1235, 1030], 868, 1112, 1130),
  },
  { // 8 demonkin
    win: f([412, 265], 130, 352, 390, grip([164, 107], 50, [[109, 95], [118, 86], [129, 80], [140, 75], [149, 71], [164, 73], [176, 73], [187, 80], [199, 85], [200, 95], [196, 109], [203, 111], [205, 122], [200, 131], [193, 135], [180, 129], [174, 121], [171, 127], [165, 131], [155, 133], [147, 135], [136, 131], [130, 124], [129, 115], [115, 106]])),
    ask: f([1210, 285], 137, 372, 1130),
    ready: f([445, 1055], 912, 1150, 390, grip([630, 388], 2, [[583, 381], [589, 372], [601, 372], [609, 350], [654, 354], [661, 367], [668, 372], [668, 385], [672, 397], [665, 416], [654, 432], [636, 437], [621, 434], [616, 423], [614, 416], [603, 408], [592, 401]])),
    hurt: f([1130, 1080], 920, 1162, 1150),
  },
];
const VILLAGERS = [
  { ask: f([420, 230], 75, 355, 350), happy: f([1170, 235], 75, 357, 1140) },
  { ask: f([465, 275], 160, 385, 415), happy: f([1165, 275], 155, 380, 1185) },
  { ask: f([460, 325], 185, 418, 420), happy: f([1150, 320], 182, 415, 1150) },
];
const VILLAGER_H = 640;
const GODDESS = { // TL, TR, BL, BR
  bless: f([415, 240], 105, 308, 405),
  tease: f([1118, 270], 135, 348, 1185),
  shock: f([412, 1040], 905, 1120, 420),
  cheer: f([1170, 1030], 915, 1128, 1165),
};
const GODDESS_H = 640; // the head comes out as large as in goddess-smile and -proud
const ALCHEMY = { // hand: the open palm, the two finger tips, -, the raised fist
  cast: f([410, 225], 88, 305, 345, { hand: [672, 300] }),
  rune: f([1200, 222], 86, 300, 1130, { hand: [1358, 298] }),
  soot: f([420, 1005], 885, 1100, 365),
  joy: f([1195, 985], 862, 1075, 1210, { hand: [980, 955] }),
};
const HERO_HEAD = 160; // px crown to chin in every hero pose
const HERO_H = 720;
const HERO_BODY = 550; // px of him kept below the crown: the line the other poses end on
const FORGE = { // view units; hand: the hammer's striking face, the tips of the tongs
  windup: f([555, 265], 150, 337, 440, { hand: [386, 68] }),
  quench: f([1262, 275], 150, 345, 1045, { hand: [1476, 792] }),
};
const FORGE_HEAD = 190; // view units, the same scale in both
const BELLOWS = [{ grip: [110, 196] }, { grip: [813, 384] }];
const CUTIN_EYES = [803 / 2, 205]; // on the source scaled to 800 px wide

// ---------- cutting ----------

/** The whole sheet keyed: RGBA at source size, and the label of each connected figure. */
async function keySheet(name, magenta = false, from = SRC) {
  const { data, info } = await sharp(resolve(from, `${name}.jpeg`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const chroma = magenta
    ? (i) => Math.min(data[i], data[i + 2]) - data[i + 1]
    : (i) => data[i + 1] - Math.max(data[i], data[i + 2]);
  const edge = [];
  for (let x = 0; x < w; x += 4) edge.push(chroma((w * 2 + x) * 4));
  for (let y = 0; y < h / 2; y += 4) edge.push(chroma((w * y + 2) * 4), chroma((w * y + w - 3) * 4));
  edge.sort((a, b) => a - b);
  const strength = edge[edge.length >> 1];
  if (strength < 60) throw new Error(`${name}: background is not the key colour (strength ${strength})`);
  const alpha = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    const m = chroma(p * 4) / strength;
    alpha[p] = Math.round(255 * Math.min(1, Math.max(0, (0.66 - m) / 0.46)));
  }
  // pull the edge in by one pixel, then take the key colour's spill out near the edge
  const out = Uint8Array.from(alpha);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (!alpha[p]) continue;
      out[p] = Math.round((alpha[p] + Math.min(alpha[p - 1], alpha[p + 1], alpha[p - w], alpha[p + w])) / 2);
    }
  }
  const R = 4;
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
      if (excess > 0 && (near || (!magenta && excess > 18))) {
        if (magenta) { data[i] -= excess; data[i + 2] -= excess; } else data[i + 1] -= excess;
      }
    }
  }
  // connected figures
  const label = new Int32Array(w * h);
  const comps = [];
  const stack = new Int32Array(w * h);
  for (let p = 0; p < w * h; p++) {
    if (out[p] < 24 || label[p]) continue;
    const c = { id: comps.length + 1, n: 0, sx: 0, sy: 0 };
    let top = 0;
    stack[top++] = p;
    label[p] = c.id;
    while (top) {
      const q = stack[--top];
      const x = q % w;
      c.n++;
      c.sx += x;
      c.sy += (q / w) | 0;
      for (const r of [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w]) {
        if (r >= 0 && r < w * h && out[r] >= 24 && !label[r]) { label[r] = c.id; stack[top++] = r; }
      }
    }
    comps.push(c);
  }
  return { data, w, h, label, comps, k: w / VIEW };
}

const inside = (poly, x, y) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[j];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
};

/** The figure in cell (col, row) of a sheet, alone, with its box. Neighbours and specks are other labels. */
function figure(sheet, cols, rows, col, row, pose = {}) {
  const { data, w, h, label, comps, k } = sheet;
  const mine = new Set(comps.filter((c) => c.n > 2000 && Math.floor((c.sx / c.n / w) * cols) === col && Math.floor((c.sy / c.n / h) * rows) === row).map((c) => c.id));
  if (!mine.size) throw new Error(`no figure in cell ${col},${row}`);
  const rgba = Buffer.alloc(data.length);
  const bottom = Math.min(h, pose.bottom ? Math.round(pose.bottom * k) : h);
  const erase = (pose.erase ?? []).map((poly) => poly.map(([x, y]) => [x * k, y * k]));
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < bottom; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (!mine.has(label[p]) || erase.some((poly) => inside(poly, x, y))) continue;
      data.copy(rgba, p * 4, p * 4, p * 4 + 4);
      // a figure the sheet's edge cuts through fades out there instead of ending in a ruled line
      const side = Math.min(x, w - 1 - x);
      if (side < 40) rgba[p * 4 + 3] = Math.round((rgba[p * 4 + 3] * side) / 40);
      if (rgba[p * 4 + 3] > 16) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
  }
  return { rgba, sw: w, sh: h, k, x0, y0, bw: x1 - x0 + 1, bh: y1 - y0 + 1 };
}

const save = (input, opts, key, quality = 80) => sharp(input, opts)
  .webp({ quality, alphaQuality: 90, effort: 6 }).toFile(resolve(ASSETS, `${key}.webp`));

/** Box at scale `s` on a canvas; returns where source-view points land, as fractions of that canvas. */
async function place(fig, s, key, canvas = {}) {
  const w = Math.round(fig.bw * s);
  const h = Math.round(fig.bh * s);
  const cw = canvas.w ?? w;
  const ch = canvas.h ?? h;
  const left = canvas.left ?? Math.round((cw - w) / 2);
  const top = canvas.top ?? ch - h;
  const small = await sharp(fig.rgba, { raw: { width: fig.sw, height: fig.sh, channels: 4 } })
    .extract({ left: fig.x0, top: fig.y0, width: fig.bw, height: fig.bh }).resize(w, h, { fit: 'fill' }).png().toBuffer();
  const whole = await sharp({ create: { width: cw, height: ch, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: small, left, top }]).png().toBuffer();
  await save(whole, undefined, key);
  const px = (vx) => (vx * fig.k - fig.x0) * s + left;
  const py = (vy) => (vy * fig.k - fig.y0) * s + top;
  return { w: cw, h: ch, px, py, x: (vx) => round(px(vx) / cw), y: (vy) => round(py(vy) / ch) };
}
const round = (v) => Math.round(v * 1000) / 1000;

const entry = (key, at, pose, s, k) => ({
  key, w: at.w, h: at.h, footX: at.x(pose.foot), footY: 1,
  faceX: at.x(pose.face[0]), faceY: at.y(pose.face[1]), head: Math.round((pose.chin - pose.crown) * k * s),
});

/** The fist and fingers again, cut out of the finished pose, so a weapon can lie between body and fist. */
async function overlay(key, at, { hand, angle, outline }) {
  const poly = `<polygon points="${outline.map((p) => p.join(',')).join(' ')}"`;
  const svg = (body) => Buffer.from(`<svg width="${at.w}" height="${at.h}">${body}</svg>`);
  const mask = svg(`${poly} fill="#fff"/>`);
  // an ink edge where the shaft comes out below the little finger: the drawing has none there
  const ink = svg(`<clipPath id="butt"><rect x="-13" y="8" width="26" height="70" transform="translate(${hand.join(' ')}) rotate(${angle})"/></clipPath>
    <g clip-path="url(#butt)">${poly} fill="none" stroke="#20120e" stroke-width="4.4" stroke-linejoin="round"/></g>`);
  const inked = await sharp(resolve(ASSETS, `${key}.webp`)).composite([{ input: ink, blend: 'atop' }]).png().toBuffer();
  const cut = await sharp(inked).composite([{ input: mask, blend: 'dest-in' }]).raw().toBuffer();
  let x0 = at.w, y0 = at.h, x1 = 0, y1 = 0;
  for (let y = 0; y < at.h; y++) {
    for (let x = 0; x < at.w; x++) {
      if (cut[(y * at.w + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
  }
  const box = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  const small = await sharp(cut, { raw: { width: at.w, height: at.h, channels: 4 } })
    .extract({ left: box.x, top: box.y, width: box.w, height: box.h }).png().toBuffer();
  await save(small, undefined, `${key}-fist`, 90);
  return { key: `${key}-fist`, ...box };
}

const fist = async (key, at, p) => ({
  handX: round(p.hand[0] / at.w), handY: round(p.hand[1] / at.h), gripAngle: p.angle, fist: await overlay(key, at, p),
});

/** The hero with a weapon raised (scripts/proud-grip.mjs bends his wrist first). */
const HERO_PROUD = grip([54, 137], 53, [[79, 146], [73, 150], [66, 154], [61, 158], [51, 163], [43, 164], [36, 160], [33, 156], [24, 158], [19, 150], [17, 140], [18, 135], [26, 127], [28, 120], [36, 118], [38, 111], [47, 110], [54, 103], [71, 106], [77, 116], [85, 113], [90, 118], [99, 139], [96, 143], [89, 139], [77, 136], [71, 141]]);

/** The fists alone, from the pictures as they are: no source sheets needed. */
async function fists() {
  let ts = readFileSync(POSES_TS, 'utf8');
  for (const [i, poses] of ADV.entries()) {
    for (const pose of ['win', 'ready']) {
      const key = `adv-${i + 1}-${pose}`;
      const { width: w, height: h } = await sharp(resolve(ASSETS, `${key}.webp`)).metadata();
      const line = new RegExp(`(\\{ key: '${key}', .*?)handX: .*? \\}( \\},)`);
      if (!line.test(ts)) throw new Error(`${key} is not in poses.ts`);
      const made = lit(await fist(key, { w, h }, poses[pose]));
      ts = ts.replace(line, (_, head) => `${head}${made.slice(2)},`);
    }
  }
  const size = await sharp(resolve(ASSETS, 'hero-proud.webp')).metadata();
  const made = lit(await fist('hero-proud', { w: size.width, h: size.height }, HERO_PROUD));
  ts = ts.replace(/(key: 'hero-proud', .*?)handX: .*\},/, (_, head) => `${head}${made.slice(2)},`);
  writeFileSync(POSES_TS, ts);
}

/** thumb() shows a square, 0.62 of the width, from the middle of the top: pad the sides until the
 * square reaches the chin (horns and ears push a face down) and the face is near enough its middle. */
function hurtCanvas(fig, p, s) {
  const w = Math.round(fig.bw * s);
  const off = (p.face[0] * fig.k - fig.x0) * s - w / 2;
  const chin = (p.chin * fig.k - fig.y0) * s + 720 - Math.round(fig.bh * s);
  const cw = Math.max(w, Math.round((chin + 8 - 0.02 * 720) / 0.62));
  const shift = Math.max(0, Math.round(2 * (Math.abs(off) - 0.06 * cw)));
  const total = Math.max(cw, w + shift);
  const spare = total - w;
  return { w: total, left: Math.min(spare, Math.max(0, Math.round(spare / 2 - off))) };
}

async function adventurers() {
  const out = [];
  for (const [i, poses] of ADV.entries()) {
    const n = i + 1;
    const sheet = await keySheet(`adv-${n}-poses`, n === 2);
    const cells = { win: [0, 0], ask: [1, 0], ready: [0, 1], hurt: [1, 1] };
    const figs = {};
    for (const [pose, [c, r]] of Object.entries(cells)) figs[pose] = figure(sheet, 2, 2, c, r, poses[pose]);
    // one scale for the person: the tallest pose is 720
    const s = 720 / Math.max(...Object.values(figs).map((g) => g.bh));
    const set = {};
    for (const [pose, fig] of Object.entries(figs)) {
      const p = poses[pose];
      const key = `adv-${n}-${pose}`;
      let canvas;
      if (pose === 'hurt') canvas = hurtCanvas(fig, p, s);
      const at = await place(fig, s, key, canvas);
      set[pose] = entry(key, at, p, s, fig.k);
      if (pose === 'ask') set.ask.cutY = p.cut ? at.y(p.cut) : 1;
      if (p.outline) Object.assign(set[pose], await fist(key, at, p));
    }
    out.push(set);
  }
  return out;
}

/** A sheet whose people are all `h` tall at most, one scale each sheet. */
async function group(name, cols, rows, poses, h, keyOf) {
  const sheet = await keySheet(name);
  const figs = Object.entries(poses).map(([pose, p], i) => [pose, p, figure(sheet, cols, rows, i % cols, Math.floor(i / cols), p)]);
  const s = h / Math.max(...figs.map(([, , g]) => g.bh));
  const out = {};
  for (const [pose, p, fig] of figs) {
    const key = keyOf(pose);
    const at = await place(fig, s, key, name.startsWith('goddess') ? { h } : undefined);
    out[pose] = entry(key, at, p, s, fig.k);
  }
  return out;
}

/** Hero poses: the head HERO_HEAD px, a 720 canvas, the bottom on the same line of the body. */
async function heroes(name, cols, rows, poses, headView) {
  const sheet = await keySheet(name);
  const s = HERO_HEAD / (headView * sheet.k);
  const out = {};
  for (const [i, [pose, p]] of Object.entries(poses).entries()) {
    const fig = figure(sheet, cols, rows, i % cols, Math.floor(i / cols), { bottom: p.crown + HERO_BODY / s / sheet.k });
    const at = await place(fig, s, `hero-${pose}`, { h: HERO_H });
    out[pose] = { ...entry(`hero-${pose}`, at, p, s, sheet.k), ...(p.hand ? { handX: at.x(p.hand[0]), handY: at.y(p.hand[1]) } : {}) };
  }
  return out;
}

async function bellows() {
  const sheet = await keySheet('bellows');
  const figs = [0, 1].map((c) => figure(sheet, 2, 1, c, 0));
  // same scale, same nozzle tip and same base line, so swapping them pumps it
  const s = Math.min(296 / Math.max(...figs.map((g) => g.bw)), 252 / Math.max(...figs.map((g) => g.bh)));
  const out = [];
  for (const [i, fig] of figs.entries()) {
    const key = `fx-bellows-${i + 1}`;
    const at = await place(fig, s, key, { w: 300, h: 260, left: 298 - Math.round(fig.bw * s), top: 256 - Math.round(fig.bh * s) });
    out.push({ key, w: 300, h: 260, gripX: at.x(BELLOWS[i].grip[0]), gripY: at.y(BELLOWS[i].grip[1]) });
  }
  return out;
}

async function cutin() {
  const src = resolve(SRC, 'cutin-goddess.jpeg');
  const { width, height } = await sharp(src).metadata();
  const [ex, ey] = CUTIN_EYES.map((v) => (v * width) / 800);
  const ch = Math.round(2 * Math.min(ey, height - ey));
  const cw = Math.round(ch * 2.4);
  await sharp(src).extract({ left: Math.round(ex - cw / 2), top: Math.round(ey - ch / 2), width: cw, height: ch })
    .resize(720, 300).webp({ quality: 82, effort: 6 }).toFile(resolve(ASSETS, 'cutin-goddess.webp'));
}

async function dragon() {
  const fig = figure(await keySheet('mat-dragon'), 1, 1, 0, 0);
  await place(fig, 192 / Math.max(fig.bw, fig.bh), 'mat-dragon');
}

// ---------- the tables ----------

const lit = (v) => {
  if (Array.isArray(v)) return `[\n${v.map((x) => `  ${lit(x)},`).join('\n')}\n]`;
  if (typeof v === 'object') return `{ ${Object.entries(v).map(([k, x]) => `${k}: ${lit(x)}`).join(', ')} }`;
  return typeof v === 'string' ? `'${v}'` : String(v);
};
const block = (v) => Array.isArray(v)
  ? `[\n${v.map((set) => `  {\n${Object.entries(set).map(([k, x]) => `    ${k}: ${lit(x)},`).join('\n')}\n  },`).join('\n')}\n]`
  : `{\n${Object.entries(v).map(([k, x]) => `  ${k}: ${lit(x)},`).join('\n')}\n}`;

const START = '// ---- generated by scripts/owner-art.mjs: do not edit by hand ----';
const END = '// ---- end of generated ----';

function writeTables({ adv, villagers, goddess, alchemy, forge, bel }) {
  let ts = readFileSync(POSES_TS, 'utf8').replace(/\r\n/g, '\n');
  for (const [pose, p] of Object.entries(forge)) {
    ts = ts.replace(new RegExp(`^  ${pose}: \\{ key: 'hero-${pose}'.*$`, 'm'),
      `  ${pose}: ${lit({ key: p.key, w: p.w, h: p.h, footX: p.footX, footY: 1, handX: p.handX, handY: p.handY })},`);
  }
  ts = ts.replace(/export const BELLOWS = \[[\s\S]*?\] as const;/, `export const BELLOWS = [\n${bel.map((b) => `  ${lit(b)},`).join('\n')}\n] as const;`);
  const generated = `${START}
export const ADVENTURERS: AdventurerPics[] = ${block(adv)};

export const VILLAGERS: VillagerPics[] = ${block(villagers)};

export const ALCHEMY: Record<AlchemyPose, FigurePic & { handX?: number; handY?: number }> = ${block(alchemy)};

export const GODDESS: Record<GoddessPose, FigurePic> = ${block(goddess)};
${END}`;
  const a = ts.indexOf(START);
  ts = `${ts.slice(0, a)}${generated}${ts.slice(ts.indexOf(END) + END.length)}`;
  writeFileSync(POSES_TS, ts);
}

async function cut() {
  const adv = await adventurers();
  const villagers = [];
  for (const [i, poses] of VILLAGERS.entries()) {
    const set = await group(`villager-${i + 1}-poses`, 2, 1, poses, VILLAGER_H, (p) => `villager-${i + 1}-${p}`);
    set.ask.cutY = 1;
    villagers.push(set);
  }
  const goddess = await group('goddess-poses', 2, 2, GODDESS, GODDESS_H, (p) => `goddess-${p}`);
  const alchemy = await heroes('hero-alchemy-poses', 2, 2, ALCHEMY, 215 /* head, view units */);
  const forge = await heroes('hero-forge-poses', 2, 1, FORGE, FORGE_HEAD);
  const bel = await bellows();
  await cutin();
  await dragon();
  writeTables({ adv, villagers, goddess, alchemy, forge, bel });
  console.log(`new files: ${(newBytes() / 1024).toFixed(0)} KB`);
}

const NEW = /^(adv-\d-(win|ask|ready)(-fist)?|villager-\d-(ask|happy)|goddess-(bless|shock|cheer)|hero-(cast|rune|soot|joy))\.webp$/;
const newBytes = () => readdirSync(ASSETS).filter((n) => NEW.test(n)).reduce((sum, n) => sum + statSync(resolve(ASSETS, n)).size, 0);

// ---------- the check sheet ----------

/** Where the hand holds each weapon picture, 0-1; the pictures point up and to the right (45 degrees). */
const WEAPON_GRIP = { sword: [0.2, 0.8], axe: [0.22, 0.78], spear: [0.36, 0.64], dagger: [0.22, 0.78], hammer: [0.24, 0.76], bow: [0.27, 0.73] };
const WEAPONS = ['sword-2', 'bow-2', 'axe-2', 'dagger-2', 'dagger-3', 'spear-2', 'sword-3', 'axe-3'];

/** A weapon turned about its grip, and where its top left goes so the grip is on x,y. */
async function weapon(name, angle, size) {
  const [gx, gy] = WEAPON_GRIP[name.split('-')[0]];
  const src = await sharp(resolve(ASSETS, `wpn-${name}.webp`)).resize({ width: size }).png().toBuffer();
  const m = await sharp(src).metadata();
  const turn = angle - 45;
  const input = await sharp(src).rotate(turn, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const r = await sharp(input).metadata();
  const rad = (turn * Math.PI) / 180;
  const dx = (gx - 0.5) * m.width;
  const dy = (gy - 0.5) * m.height;
  return { input, dx: r.width / 2 + dx * Math.cos(rad) - dy * Math.sin(rad), dy: r.height / 2 + dx * Math.sin(rad) + dy * Math.cos(rad) };
}

async function sheet() {
  const text = readFileSync(POSES_TS, 'utf8');
  const table = (name) => {
    const body = text.slice(text.indexOf(`export const ${name}`));
    const from = body.indexOf('= ') + 2;
    return new Function(`return ${body.slice(from, body.search(/\r?\n[\]}];/) + 3).replace(/;\s*$/, '')}`)();
  };
  const more = text.includes(START10) ? text.slice(text.indexOf(START10), text.indexOf(END10)) : '';
  const pushed = (name) => (more ? new Function(`return [${more.split(`${name}.push(`)[1].split(/\n\);/)[0]}]`)() : []);
  const newer = pushed('ADVENTURERS').map((a, i) => ({ ...a, sad: pushed('SAD')[i], ok: { key: `adv-${i + 9}-ok` } }));
  const adv = [...table('ADVENTURERS'), ...newer];
  const villagers = table('VILLAGERS');
  const alchemy = table('ALCHEMY');
  const goddess = table('GODDESS');
  const hero = table('HERO:');
  const bel = [...text.matchAll(/key: 'fx-bellows-\d'.*?gripX: ([\d.]+), gripY: ([\d.]+)/g)].map((m, i) => ({ key: `fx-bellows-${i + 1}`, w: 300, h: 260, gripX: +m[1], gripY: +m[2] }));

  const CELL = 700;
  const ROW = 780;
  const COLS = 4;
  const rows = [];
  for (const [i, a] of adv.entries()) rows.push([a.win, a.ask, a.ready, a.hurt].map((p) => ({ ...p, weapon: p.fist ? WEAPONS[i % 8] : null })));
  for (let i = 0; i < newer.length; i += 2) rows.push(newer.slice(i, i + 2).flatMap((a) => [a.ok, a.sad]));
  rows.push([hero.idle, hero.strike, hero.windup, hero.quench]);
  rows.push(Object.values(alchemy));
  rows.push(Object.values(goddess));
  rows.push(['smile', 'proud'].map((n) => ({ key: `goddess-${n}` })).concat(villagers[0].ask, villagers[0].happy));
  rows.push([villagers[1].ask, villagers[1].happy, villagers[2].ask, villagers[2].happy]);
  rows.push([...bel, { key: 'cutin-goddess' }, { key: 'mat-dragon' }]);
  // thumbnails as thumb() in art.ts crops the unhurt and hurt portraits
  const thumbs = [];
  for (const [i, a] of adv.entries()) {
    const m = await sharp(resolve(ASSETS, `${a.hurt.key}.webp`)).metadata();
    const side = Math.round(m.width * 0.62);
    const face = await sharp(resolve(ASSETS, `${a.hurt.key}.webp`)).extract({ left: Math.round((m.width - side) / 2), top: Math.round(m.height * 0.02), width: side, height: side }).resize(330, 330).png().toBuffer();
    thumbs.push({ input: face, left: 10 + i * 345, top: rows.length * ROW + 10 });
  }

  const H = rows.length * ROW + 350;
  const layers = [];
  const dot = (x, y, colour) => `<circle cx="${x}" cy="${y}" r="9" fill="${colour}" stroke="#000" stroke-width="3"/>`;
  for (const [r, row] of rows.entries()) {
    for (const [c, p] of row.entries()) {
      const file = resolve(ASSETS, `${p.key}.webp`);
      const m = await sharp(file).metadata();
      const left = c * CELL + Math.round((CELL - m.width) / 2);
      const top = r * ROW + ROW - 30 - m.height;
      layers.push({ input: file, left, top });
      if (p.weapon) {
        const w = await weapon(p.weapon, p.gripAngle, p.weapon.startsWith('dagger') ? 250 : 360);
        const left2 = Math.round(left + p.handX * m.width - w.dx);
        const top2 = Math.round(top + p.handY * m.height - w.dy);
        layers.push({ input: w.input, left: left2, top: top2 });
        layers.push({ input: resolve(ASSETS, `${p.fist.key}.webp`), left: left + p.fist.x, top: top + p.fist.y });
      }
      let marks = '';
      const X = (v) => left - c * CELL + v * m.width;
      const Y = (v) => top - r * ROW + v * m.height;
      if (p.footX !== undefined) marks += dot(X(p.footX), Y(p.footY) - 4, '#3cf');
      if (p.faceX !== undefined) marks += dot(X(p.faceX), Y(p.faceY), '#fe0') + `<path d="M${X(p.faceX) - 110} ${Y(p.faceY) - p.head / 2}v${p.head}" stroke="#fe0" stroke-width="5"/>`;
      if (p.handX !== undefined) marks += dot(X(p.handX), Y(p.handY), '#f3c');
      if (p.gripX !== undefined) marks += dot(X(p.gripX), Y(p.gripY), '#f3c');
      if (p.cutY !== undefined && p.cutY < 1) marks += `<path d="M${X(0)} ${Y(p.cutY)}H${X(1)}" stroke="#f33" stroke-width="4"/>`;
      layers.push({ input: Buffer.from(`<svg width="${CELL}" height="${ROW}">${marks}<text x="8" y="${ROW - 6}" font-size="24" font-family="sans-serif" fill="#fff">${p.key} ${m.width}x${m.height}${p.gripAngle !== undefined ? ` grip ${p.gripAngle}` : ''}</text></svg>`), left: c * CELL, top: r * ROW });
    }
  }
  // left half on mid grey, right half on dark brown: the same sheet twice
  const panel = (background) => sharp({ create: { width: COLS * CELL, height: H, channels: 3, background } })
    .composite([...layers, ...thumbs]).png().toBuffer();
  const [grey, brown] = await Promise.all([panel('#808080'), panel('#2e1c12')]);
  mkdirSync(resolve(ROOT, 'screenshots'), { recursive: true });
  const both = await sharp({ create: { width: COLS * CELL * 2 + 20, height: H, channels: 3, background: '#fff' } })
    .composite([{ input: grey, left: 0, top: 0 }, { input: brown, left: COLS * CELL + 20, top: 0 }]).png().toBuffer();
  await sharp(both).jpeg({ quality: 86 }).toFile(resolve(ROOT, 'screenshots/owner-poses.jpg'));
  console.log('screenshots/owner-poses.jpg');
}

// ---------- round 2: the frames between the poses ----------
// Only new files (and the three bows, which replace the drawn ones), and a generated block of their own in poses.ts,
// so `cut` and this never undo each other.

/** A picture with the band from `from` to `to` (view units, down the sheet) drawn `extra` longer: cut-off legs reach on. */
async function lengthen(fig, from, to, extra) {
  const top = Math.round(from * fig.k);
  const band = Math.round(to * fig.k) - top;
  const more = Math.round(extra * fig.k);
  if (more <= 0) return fig;
  const raw = { width: fig.sw, height: fig.sh, channels: 4 };
  const low = await sharp(fig.rgba, { raw }).extract({ left: 0, top, width: fig.sw, height: band })
    .resize(fig.sw, band + more, { fit: 'fill' }).raw().toBuffer();
  const sh = Math.max(fig.sh, top + band + more);
  const rgba = Buffer.alloc(fig.sw * sh * 4);
  fig.rgba.copy(rgba, 0, 0, top * fig.sw * 4);
  low.copy(rgba, top * fig.sw * 4);
  return { ...fig, rgba, sh, bh: top + band + more - fig.y0 };
}

/** Frames of one move: one scale, one canvas, one foot. `foot` and `hand` in view units, footX, footY of each frame. */
async function frames(list, s, canvas) {
  const rel = list.map(({ fig, foot }) => ({
    l: (fig.x0 - foot[0] * fig.k) * s, r: (fig.x0 + fig.bw - foot[0] * fig.k) * s,
    t: (fig.y0 - foot[1] * fig.k) * s, b: (fig.y0 + fig.bh - foot[1] * fig.k) * s,
  }));
  const l = Math.floor(Math.min(...rel.map((v) => v.l)));
  const t = Math.floor(Math.min(...rel.map((v) => v.t)));
  const w = Math.ceil(Math.max(...rel.map((v) => v.r))) - l;
  const h = canvas?.h ?? Math.ceil(Math.max(...rel.map((v) => v.b))) - t;
  const footTop = canvas?.foot ?? -t;
  const out = [];
  for (const [i, { key, fig, hand, foot }] of list.entries()) {
    const at = await place(fig, s, key, { w, h, left: Math.round(rel[i].l - l), top: Math.round(footTop + rel[i].t) });
    out.push({ key, w, h, footX: round(-l / w), footY: round(footTop / h), handX: at.x(hand[0]), handY: at.y(hand[1]) });
  }
  return out;
}

/** hero-hammer-frames: TL top, TR half way, BL impact, BR rebound. `sash`: the line of his belt in each. */
const SWING = {
  top: { cell: [0, 0], foot: 270, sash: 642, hand: [192, 125] },
  half: { cell: [1, 0], foot: 1054, sash: 522, hand: [1470, 370] },
  impact: { cell: [0, 1], foot: 270, sash: 1298, hand: [672, 1526] },
  rebound: { cell: [1, 1], foot: 1054, sash: 1298, hand: [1432, 1143] },
};
const SWING_HEAD = 172; // view units crown to chin
const SWING_LOW = 262; // view units kept below the belt
const SWING_BELT = 180; // px from the belt down to his foot, as in the standing poses
const HEAD_BOX = [600, 1384, 746, 1546]; // the hammer's head in the impact frame, drawn again over the anvil

async function swing() {
  const sheet = await keySheet('hero-hammer-frames');
  const s = HERO_HEAD / (SWING_HEAD * sheet.k);
  const list = [];
  for (const [name, p] of Object.entries(SWING)) {
    const low = p.sash + SWING_LOW;
    const cellEnd = (p.cell[1] + 1) * 784;
    let fig = figure(sheet, 2, 2, ...p.cell, { bottom: Math.min(low, cellEnd) });
    if (low > cellEnd + 4) fig = await lengthen(fig, p.sash + 4, cellEnd - 2, low - cellEnd);
    list.push({ key: `hero-swing-${name}`, fig, hand: p.hand, foot: [p.foot, p.sash + SWING_BELT / s / sheet.k] });
  }
  const made = await frames(list, s);
  const out = Object.fromEntries(Object.keys(SWING).map((n, i) => [n, made[i]]));
  // the head's box as fractions of the impact picture
  const hit = out.impact;
  const [hx, hy] = SWING.impact.hand;
  const fx = (v) => round(hit.handX + ((v - hx) * sheet.k * s) / hit.w);
  const fy = (v) => round(hit.handY + ((v - hy) * sheet.k * s) / hit.h);
  const box = { x: fx(HEAD_BOX[0]), y: fy(HEAD_BOX[1]), w: round(fx(HEAD_BOX[2]) - fx(HEAD_BOX[0])), h: round(fy(HEAD_BOX[3]) - fy(HEAD_BOX[1])) };
  return { frames: out, box };
}

/** hero-cast-frames: TL gather, TR push, BL release, BR follow. `hand`: between the palms. */
const CAST = {
  gather: { cell: [0, 0], hand: [175, 545] },
  push: { cell: [1, 0], hand: [1410, 345] },
  release: { cell: [0, 1], hand: [615, 1100] },
  follow: { cell: [1, 1], hand: [1150, 1330] },
};
const CAST_HEAD = 212;

async function cast() {
  const sheet = await keySheet('hero-cast-frames');
  const s = HERO_HEAD / (CAST_HEAD * sheet.k);
  const full = HERO_BODY / s / sheet.k;
  const list = [];
  for (const [name, p] of Object.entries(CAST)) {
    const [col, row] = p.cell;
    const crown = 102 + row * 784;
    const cellEnd = (row + 1) * 784 - 1;
    let fig = figure(sheet, 2, 2, col, row, { bottom: cellEnd });
    fig = await lengthen(fig, cellEnd - 62, cellEnd - 2, crown + full - cellEnd);
    list.push({ key: `hero-cast-${name}`, fig, hand: p.hand, foot: [330 + col * 784, crown + full] });
  }
  const made = await frames(list, s, { h: HERO_H, foot: HERO_H });
  return Object.fromEntries(Object.keys(CAST).map((n, i) => [n, made[i]]));
}

/** sad-1 (magenta): 1 2 / 3 5; sad-2: 4 6 / 7 8. foot: the middle of the hips. */
const SAD = [
  { sheet: 1, cell: [0, 0], ...f([385, 172], 60, 245, 400) },
  { sheet: 1, cell: [1, 0], ...f([1168, 240], 98, 327, 1170) },
  { sheet: 1, cell: [0, 1], ...f([395, 990], 893, 1065, 400) },
  { sheet: 2, cell: [0, 0], ...f([350, 255], 118, 340, 385) },
  { sheet: 1, cell: [1, 1], ...f([1150, 995], 865, 1070, 1140) },
  { sheet: 2, cell: [1, 0], ...f([1175, 305], 158, 410, 1180) },
  { sheet: 2, cell: [0, 1], ...f([378, 1060], 875, 1170, 390) },
  { sheet: 2, cell: [1, 1], ...f([1172, 1075], 940, 1165, 1175) },
];

/** The refused face, its head as large as in the adventurer's `ask` picture and level with it over the counter. */
async function sad() {
  const sheets = [await keySheet('sad-1', true), await keySheet('sad-2')];
  const ts = readFileSync(POSES_TS, 'utf8');
  const out = [];
  for (const [i, p] of SAD.entries()) {
    const ask = new Function(`return ${ts.match(new RegExp(`\\{ key: 'adv-${i + 1}-ask'[^}]*\\}`))[0]}`)();
    const sheet = sheets[p.sheet - 1];
    const s = ask.head / ((p.chin - p.crown) * sheet.k);
    const cellEnd = (p.cell[1] + 1) * 784 - 1;
    let fig = figure(sheet, 2, 2, ...p.cell, { bottom: cellEnd });
    // as much of them below the face as `ask` shows above the counter
    const under = ((ask.cutY - ask.faceY) * ask.h) / s / sheet.k;
    fig = await lengthen(fig, cellEnd - 60, cellEnd - 2, p.face[1] + under - cellEnd);
    const at = await place(fig, s, `adv-${i + 1}-sad`);
    out.push({ ...entry(`adv-${i + 1}-sad`, at, p, s, sheet.k), cutY: Math.min(1, at.y(p.face[1] + under)) });
  }
  return out;
}

/** The bows, drawn standing with the string to the left: laid over to 45 degrees like every other weapon picture. */
const BOW_GRIPS = [[397, 443], [834, 443], [1251, 443]]; // the middle of each leather grip

async function bows() {
  const sheet = await keySheet('bows');
  const out = [];
  for (const [i, [gx, gy]] of BOW_GRIPS.entries()) {
    const fig = figure(sheet, 3, 1, i, 0);
    const flat = await sharp(fig.rgba, { raw: { width: fig.sw, height: fig.sh, channels: 4 } })
      .extract({ left: fig.x0, top: fig.y0, width: fig.bw, height: fig.bh }).png().toBuffer();
    const { data, info } = await sharp(flat).rotate(45, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).raw().toBuffer({ resolveWithObject: true });
    let x0 = info.width, y0 = info.height, x1 = 0, y1 = 0;
    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        if (data[(y * info.width + x) * 4 + 3] > 16) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      }
    }
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    const dx = gx * fig.k - fig.x0 - fig.bw / 2;
    const dy = gy * fig.k - fig.y0 - fig.bh / 2;
    const c = Math.SQRT1_2;
    const k = 320 / Math.max(w, h);
    const small = await sharp(data, { raw: info }).extract({ left: x0, top: y0, width: w, height: h })
      .resize(Math.round(w * k), Math.round(h * k)).png().toBuffer();
    await save(small, undefined, `wpn-bow-${i + 1}`, 88);
    out.push({ x: round((info.width / 2 + (dx - dy) * c - x0) / w), y: round((info.height / 2 + (dx + dy) * c - y0) / h) });
  }
  return out;
}

/** fx-sheet: four of smoke above four of bursting light, greys to be tinted. Each a square about the same middle. */
async function effects() {
  const sheet = await keySheet('fx-sheet');
  const { rgba, k } = { rgba: sheet.data, k: sheet.k };
  for (const [r, name] of ['smoke', 'energy'].entries()) {
    for (let c = 0; c < 4; c++) {
      const side = Math.round(390 * k);
      const cx = Math.round([197, 589, 978, 1370][c] * k);
      const cy = Math.round([230, 663][r] * k);
      const left = Math.max(0, Math.min(sheet.w - side, cx - Math.round(side / 2)));
      const top = Math.max(0, Math.min(sheet.h - side, cy - Math.round(side / 2)));
      const small = await sharp(rgba, { raw: { width: sheet.w, height: sheet.h, channels: 4 } })
        .extract({ left, top, width: side, height: side }).resize(256, 256).png().toBuffer();
      await save(small, undefined, `fx-${name}-${c + 1}`, 72);
    }
  }
}

const START2 = '// ---- generated by scripts/owner-art.mjs round2: do not edit by hand ----';
const END2 = '// ---- end of round2 ----';

async function round2() {
  const bow = await bows();
  await effects();
  const move = await swing();
  const spell = await cast();
  const refused = await sad();
  const made = `${START2}
/** The hammer's swing: one canvas and one foot for all four; \`hand\` is the middle of the hammer's striking face. */
export const SWING: Record<'top' | 'half' | 'impact' | 'rebound', HeroPic> = ${block(move.frames)};

/** The hammer's head in the impact picture (0-1), drawn again over the anvil. */
export const HAMMER_BOX = ${lit(move.box)};

/** The spell, pose by pose: \`hand\` is between the palms. */
export const CAST: Record<'gather' | 'push' | 'release' | 'follow', HeroPic> = ${block(spell)};

/** Refused at the counter, by adventurer. */
export const SAD: AskPic[] = [
${refused.map((v) => `  ${lit(v)},`).join('\n')}
];

/** Where each bow's leather grip is in its picture (0-1): wpn-bow-1, -2, -3. */
export const BOW_GRIPS = ${lit(bow)};
${END2}`;
  let ts = readFileSync(POSES_TS, 'utf8').replace(/\r\n/g, '\n');
  const a = ts.indexOf(START2);
  ts = a < 0 ? `${ts.trimEnd()}\n\n${made}\n` : `${ts.slice(0, a)}${made}${ts.slice(ts.indexOf(END2) + END2.length)}`;
  writeFileSync(POSES_TS, ts);
}

// ---------- the dungeon hunt ----------
// art-request/done/hunt-*.jpg: the smith, and for each dungeon a sheet (small A, small B, boss; walking above,
// striking below) and its ground. Writes public/assets/hunt-*.webp and src/view/huntPics.ts.

const HUNT_DONE = resolve(ROOT, 'art-request/done');
const HUNT_TS = resolve(ROOT, 'src/view/huntPics.ts');
const HUNT_PLACES = ['meadow', 'mine', 'fire', 'swamp', 'ruins'];
const HUNT_MOBS = { // heights of the walking picture, in pixels of the file (about 1.5 times what is shown)
  meadow: [172, 172, 400], mine: [165, 178, 430], fire: [170, 178, 400], swamp: [190, 190, 430], ruins: [186, 176, 430],
};
const HUNT_HERO_H = 250;
/** The front fist in the hero sheet, in thousandths of the sheet: x, y and the radius that takes in the fist. */
const HUNT_FISTS = [[343, 251, 27], [859, 260, 27], [364, 756, 27], [907, 756, 30]];

/** The run, six pictures a cycle: every head stands at the same place of its cell, so the cells line them up. */
const HUNT_RUN = {
  head: 302, // px of the head's width in the sheet, 119 in the finished picture: he is drawn a little taller here than standing (125)
  x: 0.5445, ground: [605 / 2000, 1271 / 2000], // the middle of the head across its cell; the line he runs on, both to the sheet's width
  fists: [[222.5, 169, 14], [556, 145, 14], [889, 147.5, 14], [222.5, 501.5, 14], [556, 477.5, 14], [889, 482.5, 14]],
};

/** Green on a green ground: a little brighter, with a pale light along the edges that face up and left. */
function moonlit(data, w, h) {
  const R = 11;
  const clear = (x, y) => x < 0 || y < 0 || data[(y * w + x) * 4 + 3] < 128;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (!data[i + 3]) continue;
      let edge = 0;
      for (let d = 1; d <= R && !edge; d++) if (clear(x - ((d * 0.6) | 0), y - d)) edge = 1 - (d - 1) / R;
      const k = 0.7 * edge;
      [240, 255, 186].forEach((to, c) => {
        const lit = Math.min(255, data[i + c] * 1.17 + 6);
        data[i + c] = Math.round(lit + (to - lit) * k);
      });
    }
  }
}

/** A sheet on flat green, keyed. `fire`: its flames glow onto the green, which leaves a green rim to burn away. */
async function huntSheet(name, fire, from = HUNT_DONE) {
  const { data, info } = await sharp(resolve(from, `${name}.jpg`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const [none, span] = fire ? [58, 62] : [170, 130];
  for (let i = 0; i < data.length; i += 4) {
    const most = Math.max(data[i], data[i + 2]);
    const a = Math.min(1, Math.max(0, (none - (data[i + 1] - most)) / span));
    data[i + 3] = Math.round(a * 255);
    if (a < 1) data[i + 1] = Math.min(data[i + 1], most);
  }
  if (fire) {
    // the rim within a few pixels of the green: from yellow-green to the orange of the flame
    const alpha = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p++) alpha[p] = data[p * 4 + 3];
    const R = 9;
    for (let y = R; y < h - R; y++) {
      for (let x = R; x < w - R; x++) {
        const p = y * w + x;
        if (!alpha[p]) continue;
        let near = 0;
        for (let d = 1; d <= R && !near; d++) if (alpha[p - d] < 128 || alpha[p + d] < 128 || alpha[p - d * w] < 128 || alpha[p + d * w] < 128) near = 1 - (d - 1) / R;
        if (!near) continue;
        const i = p * 4;
        const most = data[i] * 0.62;
        if (data[i + 1] > most) data[i + 1] = Math.round(data[i + 1] + (most - data[i + 1]) * Math.min(1, near * 1.6));
      }
    }
  }
  if (name === 'hunt-swamp-mobs') moonlit(data, w, h);
  return labelled(data, w, h);
}

/** The connected figures of a keyed sheet. */
function labelled(data, w, h) {
  const label = new Int32Array(w * h);
  const comps = [];
  const stack = new Int32Array(w * h);
  for (let p = 0; p < w * h; p++) {
    if (data[p * 4 + 3] < 40 || label[p]) continue;
    const c = { id: comps.length + 1, n: 0, sx: 0, sy: 0, r: 0, b: 0, x0: w, x1: 0, y0: h, y1: 0 };
    let top = 0;
    stack[top++] = p;
    label[p] = c.id;
    while (top) {
      const q = stack[--top];
      const x = q % w;
      const y = (q / w) | 0;
      c.n++; c.sx += x; c.sy += y; c.r += data[q * 4]; c.b += data[q * 4 + 2];
      c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y);
      for (const r of [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w]) {
        if (r >= 0 && r < w * h && data[r * 4 + 3] >= 40 && !label[r]) { label[r] = c.id; stack[top++] = r; }
      }
    }
    comps.push(c);
  }
  return { data, w, h, label, comps };
}

/** Every figure of a sheet, whole: the big connected pieces, each with the loose drops and flames nearest to it. */
function huntFigures(sheet, cols, rows, fire) {
  const { data, w, h, label, comps } = sheet;
  const main = [...comps].sort((a, b) => b.n - a.n).slice(0, cols * rows);
  const owner = new Map(main.map((c) => [c.id, c]));
  for (const c of comps) {
    if (owner.has(c.id) || c.n < 60) continue;
    if (fire && c.b > c.r * 0.6) continue; // a wisp of smoke, green from the sheet: flames are never blue
    const gap = (m) => Math.hypot(Math.max(0, m.x0 - c.x1, c.x0 - m.x1), Math.max(0, m.y0 - c.y1, c.y0 - m.y1));
    const near = [...main].sort((a, b) => gap(a) - gap(b))[0];
    if (gap(near) < w * 0.03) owner.set(c.id, near);
  }
  const cell = (m) => Math.floor((m.sy / m.n / h) * rows) * cols + Math.floor((m.sx / m.n / w) * cols);
  return main.sort((a, b) => cell(a) - cell(b)).map((m) => {
    const rgba = Buffer.alloc(data.length);
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let p = 0; p < w * h; p++) {
      if (owner.get(label[p]) !== m) continue;
      data.copy(rgba, p * 4, p * 4, p * 4 + 4);
      const x = p % w;
      const y = (p / w) | 0;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { rgba, sw: w, sh: h, k: 1, x0, y0, bw: x1 - x0 + 1, bh: y1 - y0 + 1, foot: m.sx / m.n, base: m.y1 };
  });
}

/** The fist alone from a finished hero picture, as a picture of the same size: it is drawn again over the weapon. */
async function huntFist(key, x, y, r) {
  const { width, height } = await sharp(resolve(ASSETS, `${key}.webp`)).metadata();
  const mask = Buffer.from(`<svg width="${width}" height="${height}"><circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/></svg>`);
  const cut = await sharp(resolve(ASSETS, `${key}.webp`)).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
  await save(cut, undefined, `${key}-fist`, 88);
}

// ---------- the turned views: eleventh delivery ----------
// art-request/round-11/done/turn-*.jpeg, 4 columns x 2 rows. The smith: a sheet to a view (stand, lunge, 6 running).
// Monsters: a sheet to a kind, the columns front, slant front, slant back, back; walking above, striking below.
// art-request/round-12/done holds the second tries: a whole sheet of the same name takes the first one's place,
// and TURN_PATCH puts single pictures over cells that came out wrong.

const TURN_DONE = resolve(ROOT, 'art-request/round-11/done');
const TURN_REDONE = resolve(ROOT, 'art-request/round-12/done');
const TURN_VIEWS = ['front', 'sfront', 'sback', 'back']; // the columns of a monster sheet, too
/** Which frames of the sheet (0-7) make the run, in step order. */
const TURN_RUN = {
  front: [2, 3, 4, 6, 6, 6], // frame 6 raises the empty hand's arm, frame 8 steps with frame 3's leg
  sfront: [2, 3, 4, 5, 6, 7],
  sback: [2, 3, 4, 5, 6, 7],
  back: [2, 4, 5, 3, 6, 7], // drawn with the feet out of turn
};
/** Columns that look left on their sheet: the game wants them looking right. */
const TURN_MIRROR = { 'meadow-a': [1], 'mine-a': [1], 'mine-b': [1], 'fire-b': [1], 'ruins-a': [1, 2], 'ruins-b': [1] };
/** Cells drawn again: [picture, its columns, its rows, the figure in it]. */
const TURN_PATCH = {
  'fire-b': { 'sback-2': ['attack-fire-b', 1, 1, 0] },
  'swamp-a': { 'sback-2': ['attack-swamp-a', 1, 1, 0] },
  'ruins-a': { 'sback-2': ['attack-ruins-a', 1, 1, 0] },
  'ruins-boss': { 'back-1': ['turn-ruins-boss-back', 2, 2, 1], 'back-2': ['turn-ruins-boss-back', 2, 2, 3] },
};

/** A sheet on flat green or magenta, keyed, with no rim of the ground left on the figures. */
async function turnSheet(name, { fire = false, moon = false } = {}) {
  const { data, info } = await sharp([TURN_REDONE, TURN_DONE].map((dir) => resolve(dir, `${name}.jpeg`)).find(existsSync)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const ground = [data[0], data[1], data[2]];
  const pink = ground[0] > 128;
  const [none, span] = fire ? [58, 62] : [170, 130];
  for (let i = 0; i < data.length; i += 4) {
    if (pink) {
      if (Math.hypot(data[i] - ground[0], data[i + 1] - ground[1], data[i + 2] - ground[2]) < 70) data[i + 3] = 0;
      continue;
    }
    const most = Math.max(data[i], data[i + 2]);
    const a = Math.min(1, Math.max(0, (none - (data[i + 1] - most)) / span));
    data[i + 3] = Math.round(a * 255);
    if (a < 1) data[i + 1] = Math.min(data[i + 1], most);
  }
  // the few pixels beside the ground still hold some of its colour: take it out
  const alpha = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) alpha[p] = data[p * 4 + 3];
  const R = fire ? 9 : 3;
  for (let y = R; y < h - R; y++) {
    for (let x = R; x < w - R; x++) {
      const p = y * w + x;
      if (!alpha[p]) continue;
      let near = 0;
      for (let d = 1; d <= R && !near; d++) if (alpha[p - d] < 128 || alpha[p + d] < 128 || alpha[p - d * w] < 128 || alpha[p + d * w] < 128) near = 1 - (d - 1) / R;
      if (!near) continue;
      const i = p * 4;
      if (pink) {
        const k = Math.min(1, Math.max(0, Math.min(data[i] - data[i + 1], (data[i + 2] - data[i + 1]) * 1.83) / 254));
        if (!k) continue;
        if (k > 0.85) { data[i + 3] = 0; continue; }
        for (let c = 0; c < 3; c++) data[i + c] = Math.min(255, Math.max(0, Math.round((data[i + c] - k * ground[c]) / (1 - k))));
        data[i + 3] = Math.round((1 - k) * 255);
      } else if (fire) {
        // from yellow-green to the orange of the flame
        const most = data[i] * 0.62;
        if (data[i + 1] > most) data[i + 1] = Math.round(data[i + 1] + (most - data[i + 1]) * Math.min(1, near * 1.6));
      } else data[i + 1] = Math.min(data[i + 1], Math.max(data[i], data[i + 2]));
    }
  }
  if (moon) moonlit(data, w, h);
  return labelled(data, w, h);
}

function mirrored(fig) {
  const rgba = Buffer.alloc(fig.rgba.length);
  for (let y = fig.y0; y < fig.y0 + fig.bh; y++) {
    for (let x = fig.x0; x < fig.x0 + fig.bw; x++) fig.rgba.copy(rgba, (y * fig.sw + fig.sw - 1 - x) * 4, (y * fig.sw + x) * 4, (y * fig.sw + x + 1) * 4);
  }
  return { ...fig, rgba, x0: fig.sw - fig.x0 - fig.bw, foot: fig.sw - 1 - fig.foot };
}

const median = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];

/** The middle of the head across the sheet: the top third of the figure. */
function headX(fig) {
  let sum = 0, n = 0;
  for (let y = fig.y0; y < fig.y0 + fig.bh * 0.3; y++) {
    for (let x = fig.x0; x < fig.x0 + fig.bw; x++) if (fig.rgba[(y * fig.sw + x) * 4 + 3] > 128) { sum += x; n++; }
  }
  return sum / n;
}

/** How much of its sheet a figure covers. */
function area(fig) {
  let n = 0;
  for (let y = fig.y0; y < fig.y0 + fig.bh; y++) {
    for (let x = fig.x0; x < fig.x0 + fig.bw; x++) if (fig.rgba[(y * fig.sw + x) * 4 + 3] > 128) n++;
  }
  return n;
}

/** Width of a fist on the smith's turned sheets, in their pixels. */
const FIST_W = 62;

/** The raised fist: the patch of bare skin that reaches farthest right, below the face. */
function findFist(fig, inward = false) {
  const { rgba, sw, x0, y0, bw, bh } = fig;
  const skin = (x, y) => {
    const i = (y * sw + x) * 4;
    return rgba[i + 3] > 200 && rgba[i] > 200 && rgba[i + 1] > 140 && rgba[i + 2] > 100 && rgba[i] - rgba[i + 2] > 45 && rgba[i] - rgba[i + 1] > 20;
  };
  const seen = new Set();
  let best = null;
  for (let y = y0; y < y0 + bh; y++) {
    for (let x = x0; x < x0 + bw; x++) {
      if (seen.has(y * sw + x) || !skin(x, y)) continue;
      const c = { n: 0, bx: x, ay: y, by: y, pts: [] };
      const stack = [[x, y]];
      seen.add(y * sw + x);
      while (stack.length) {
        const [px, py] = stack.pop();
        c.n++; c.pts.push([px, py]); c.bx = Math.max(c.bx, px); c.ay = Math.min(c.ay, py); c.by = Math.max(c.by, py);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [qx, qy] = [px + dx, py + dy];
          if (seen.has(qy * sw + qx) || !skin(qx, qy)) continue;
          seen.add(qy * sw + qx);
          stack.push([qx, qy]);
        }
      }
      const at = ((c.ay + c.by) / 2 - y0) / bh;
      if (c.n > 700 && at > 0.33 && at < 0.82 && (!best || c.bx > best.bx)) best = c;
    }
  }
  if (!best) throw new Error('no fist found');
  // the forearm runs into the fist: take the end of the arm, which is the fist
  const mean = (pts, k) => pts.reduce((sum, p) => sum + p[k], 0) / pts.length;
  const xs = best.pts.map((p) => p[0]);
  const level = best.bx - Math.min(...xs) > 1.4 * (best.by - best.ay); // punching straight out
  const ax = Math.min(...xs);
  let end = best.pts.filter(([px]) => (inward ? px < ax + FIST_W : px > best.bx - FIST_W));
  if (!level && !inward) {
    const high = best.pts.filter((p) => p[1] < best.ay + FIST_W);
    const low = best.pts.filter((p) => p[1] > best.by - FIST_W);
    end = mean(high, 0) > mean(low, 0) - 25 ? high : low; // raised, or hanging at the side
  }
  return { x: mean(end, 0), y: mean(end, 1) - 6, r: 42 };
}

async function turnHero(out) {
  for (const view of TURN_VIEWS) {
    const figs = huntFigures(await turnSheet(`turn-hero-${view}`), 4, 2, false);
    const scale = HUNT_HERO_H / figs[0].bh;
    const ground = [0, 4].map((a) => Math.max(...figs.slice(a, a + 4).map((f) => f.y0 + f.bh - 1)));
    const lean = figs[0].foot - headX(figs[0]); // standing: the weight's middle against the head's
    const poses = [['stand', 0], ['lunge', 1], ...TURN_RUN[view].map((n, i) => [`run${i + 1}`, n])];
    for (const [pose, n] of poses) {
      const fig = figs[n];
      const key = `hunt-hero-${view}-${pose}`;
      const at = await place(fig, scale, key);
      // running towards us, the arm of frame 3 lies across the chest: the fist is its inner end
      const fist = findFist(fig, view === 'front' && n === 2);
      await huntFist(key, at.px(fist.x), at.py(fist.y), fist.r * scale);
      const running = pose.startsWith('run');
      const footX = running ? headX(fig) + lean : fig.foot;
      out[key] = { w: at.w, h: at.h, footX: at.x(footX), footY: at.y(running ? ground[(n / 4) | 0] : fig.base), handX: at.x(fist.x), handY: at.y(fist.y) };
    }
  }
}

async function turnMobs(out, place_) {
  for (const [c, kind] of ['a', 'b', 'boss'].entries()) {
    const sheetName = `${place_}-${kind}`;
    const fire = place_ === 'fire';
    const look = { fire, moon: place_ === 'swamp' };
    const figs = huntFigures(await turnSheet(`turn-${sheetName}`, look), 4, 2, fire);
    const s = HUNT_MOBS[place_][c] / median(figs.slice(0, 4).map((f) => f.bh));
    for (const [col, view] of TURN_VIEWS.entries()) {
      for (const r of [0, 1]) {
        let fig = figs[r * 4 + col];
        if (TURN_MIRROR[sheetName]?.includes(col)) fig = mirrored(fig);
        let scale = s;
        const patch = TURN_PATCH[sheetName]?.[`${view}-${r + 1}`];
        if (patch) {
          const [name, cols, rows, n] = patch;
          const drawn = huntFigures(await turnSheet(name, look), cols, rows, fire)[n];
          // as much of the screen as the cell it replaces; a single picture of a blow, as the walk beside it
          scale = s * Math.sqrt(area(name.startsWith('attack-') ? figs[col] : fig) / area(drawn));
          fig = drawn;
        }
        const key = `hunt-${sheetName}-${view}-${r + 1}`;
        const at = await place(fig, scale, key);
        out[key] = { w: at.w, h: at.h, footX: at.x(fig.foot), footY: at.y(fig.base) };
      }
    }
  }
}

async function hunt(places) {
  const out = {};
  const hero = huntFigures(await huntSheet('hunt-hero', false), 2, 2, false);
  const scale = HUNT_HERO_H / hero[0].bh;
  for (const [i, fig] of hero.entries()) {
    if (i === 1 || i === 2) continue; // the run has a sheet of its own
    const key = `hunt-hero-${['stand', '', '', 'lunge'][i]}`;
    const at = await place(fig, scale, key);
    const [fx, fy, fr] = HUNT_FISTS[i].map((v) => (v * fig.sw) / 1000);
    await huntFist(key, at.px(fx), at.py(fy), fr * scale);
    out[key] = { w: at.w, h: at.h, footX: at.x(fig.foot), footY: at.y(fig.base), handX: at.x(fx), handY: at.y(fy) };
  }
  for (const [i, fig] of huntFigures(await huntSheet('hunt-hero-run', false), 3, 2, false).entries()) {
    const s = 119 / HUNT_RUN.head;
    const key = `hunt-hero-run${i + 1}`;
    const at = await place(fig, s, key);
    const [fx, fy, fr] = HUNT_RUN.fists[i].map((v) => (v * fig.sw) / 1000);
    await huntFist(key, at.px(fx), at.py(fy), fr * s);
    out[key] = { w: at.w, h: at.h, footX: at.x(((i % 3) + HUNT_RUN.x) * (fig.sw / 3)), footY: at.y(HUNT_RUN.ground[(i / 3) | 0] * fig.sw), handX: at.x(fx), handY: at.y(fy) };
  }
  await turnHero(out);
  for (const name of places) {
    const fire = name === 'fire';
    const figs = huntFigures(await huntSheet(`hunt-${name}-mobs`, fire), 3, 2, fire);
    for (let c = 0; c < 3; c++) {
      const s = HUNT_MOBS[name][c] / figs[c].bh;
      for (const r of [0, 1]) {
        const fig = figs[r * 3 + c];
        const key = `hunt-${name}-${['a', 'b', 'boss'][c]}-${r + 1}`;
        const at = await place(fig, s, key);
        out[key] = { w: at.w, h: at.h, footX: at.x(fig.foot), footY: at.y(fig.base) };
      }
    }
    await sharp(resolve(HUNT_DONE, `hunt-${name}-ground.jpg`)).resize(900, 1600, { fit: 'fill' })
      .webp({ quality: 58, effort: 6 }).toFile(resolve(ASSETS, `hunt-${name}-ground.webp`));
    await turnMobs(out, name);
  }
  writeFileSync(HUNT_TS, `// Generated by scripts/owner-art.mjs hunt: do not edit by hand.
/** Size, where the feet stand (0-1) and, for the smith, the middle of the front fist. Mobs seen from the side face left; turned views and the smith face right. */
export interface HuntPic { w: number; h: number; footX: number; footY: number; handX?: number; handY?: number }

export const HUNT_PICS: Record<string, HuntPic> = {
${Object.entries(out).map(([k, v]) => `  '${k}': ${lit(v)},`).join('\n')}
};
`);
}

// ---------- the fourth delivery ----------

const SHOP_DONE = resolve(ROOT, 'art-request/round-4/done');
const SHOP_TS = resolve(ROOT, 'src/view/shopPics.ts');
const SHOP_VIEW = 2000; // the points below were read off the sheets scaled to this width
const GUEST_SCALE = 0.9; // px of the finished picture per view unit: heads as large as the adventurers'
const GUESTS = { // waiting, bargaining, delighted; `tall`: px kept from the top of the figure
  knight: { tall: 720, poses: [f([315, 250], 118, 345, 340), f([1000, 250], 118, 345, 1010), f([1625, 255], 118, 350, 1640)] },
  noble: { tall: 720, poses: [f([320, 250], 118, 335, 330), f([1010, 250], 118, 338, 1010), f([1665, 250], 118, 338, 1680)] },
  collector: { tall: 720, poses: [f([365, 290], 165, 390, 330), f([990, 295], 165, 393, 1010), f([1650, 295], 165, 393, 1670)] },
  pedlar: { tall: 1000, poses: [f([300, 380], 222, 475, 320), f([915, 420], 258, 525, 1030), f([1620, 385], 225, 490, 1650)] },
};
const GUEST_POSES = ['waiting', 'bargaining', 'delighted'];
/** The window of each stand where the weapon hangs: x0, y0, x1, y1. */
const STANDS = [[222, 296, 442, 948], [671, 300, 883, 930], [1117, 300, 1329, 930], [1565, 303, 1773, 930]];
const STAND_H = 560;
const SUPPLY_KEYS = ['potion', 'salve', 'whetstone', 'charm'];

/** The figure cut off `tall` source pixels below its top, with its box drawn in again. */
function shorten(fig, tall) {
  if (fig.bh <= tall) return fig;
  const bh = Math.round(tall);
  let x0 = fig.sw, x1 = 0;
  for (let y = fig.y0; y < fig.y0 + bh; y++) {
    for (let x = fig.x0; x < fig.x0 + fig.bw; x++) if (fig.rgba[(y * fig.sw + x) * 4 + 3] > 16) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  }
  return { ...fig, x0, bw: x1 - x0 + 1, bh };
}

async function shop() {
  for (const n of [2, 3, 4, 5]) {
    await sharp(resolve(SHOP_DONE, `shop-${n}.jpg`)).resize(720, 1280, { fit: 'fill' })
      .webp({ quality: 74, effort: 6 }).toFile(resolve(ASSETS, `bg-shop-${n}.webp`));
  }
  const cells = async (name, cols, rows) => {
    const sheet = await huntSheet(name, false, SHOP_DONE);
    return huntFigures(sheet, cols, rows, false).map((fig) => ({ ...fig, k: sheet.w / SHOP_VIEW }));
  };
  const guests = {};
  for (const [name, { tall, poses }] of Object.entries(GUESTS)) {
    guests[name] = {};
    for (const [i, whole] of (await cells(`guest-${name}`, 3, 1)).entries()) {
      const s = GUEST_SCALE / whole.k;
      const key = `guest-${name}-${GUEST_POSES[i]}`;
      const at = await place(shorten(whole, tall / s), s, key);
      guests[name][GUEST_POSES[i]] = entry(key, at, poses[i], s, whole.k);
    }
  }
  const stands = [];
  for (const [i, fig] of (await cells('showcase', 4, 1)).entries()) {
    const key = `stand-${i + 1}`;
    const at = await place(fig, STAND_H / fig.bh, key);
    const [x0, y0, x1, y1] = STANDS[i];
    stands.push({ key, w: at.w, h: at.h, x0: at.x(x0), y0: at.y(y0), x1: at.x(x1), y1: at.y(y1) });
  }
  for (const [i, fig] of (await cells('supplies', 2, 2)).entries()) {
    const s = 184 / Math.max(fig.bw, fig.bh);
    await place(fig, s, `supply-${SUPPLY_KEYS[i]}`, { w: 192, h: 192, top: Math.round((192 - fig.bh * s) / 2) });
  }
  const rows = (o) => Object.entries(o).map(([k, v]) => `    ${k}: ${lit(v)},`).join('\n');
  writeFileSync(SHOP_TS, `// Generated by scripts/owner-art.mjs shop: do not edit by hand.
import type { FigurePic } from './poses';

export type GuestPose = 'waiting' | 'bargaining' | 'delighted';
export const GUEST_PICS: Record<'knight' | 'noble' | 'collector' | 'pedlar', Record<GuestPose, FigurePic>> = {
${Object.entries(guests).map(([k, v]) => `  ${k}: {\n${rows(v)}\n  },`).join('\n')}
};

/** The showcase stands. x0, y0, x1, y1: the window (0-1) in which the weapon hangs. */
export interface StandPic { key: string; w: number; h: number; x0: number; y0: number; x1: number; y1: number }
export const STAND_PICS: StandPic[] = [
${stands.map((v) => `  ${lit(v)},`).join('\n')}
];
`);
}

// ---------- round 10: adventurers 9-12 ----------
// One sheet a person, 3 x 2: ok ask sad / ready win hurt. `head` in ok and hurt is the portrait's head for
// src/view/heads.ts: left, top, right (horns, ears, hat), chin, eyes; in view units, printed in the file's pixels.
const NEW_DONE = resolve(ROOT, 'art-request/round-10/done');
const NEW_CELLS = { ok: [0, 0], ask: [1, 0], sad: [2, 0], ready: [0, 1], win: [1, 1], hurt: [2, 1] };
// The foxkin's bare fists; the bearkin and the mage make the same ones, larger or elsewhere.
const FOX_READY = [28, [123, 238], [[86, 248], [87, 236], [95, 225], [102, 215], [109, 207], [116, 207], [125, 201], [135, 206], [151, 216], [152, 230], [158, 232], [162, 242], [156, 251], [146, 254], [140, 249], [136, 254], [129, 259], [121, 261], [119, 265], [113, 268], [104, 265], [96, 258]]];
const FOX_WIN = [50, [114, 108], [[73, 96], [75, 91], [81, 86], [87, 80], [94, 79], [102, 71], [109, 74], [115, 72], [130, 79], [145, 88], [145, 99], [142, 107], [147, 111], [149, 117], [146, 122], [136, 124], [128, 120], [124, 124], [116, 126], [108, 128], [105, 131], [96, 132], [89, 126], [84, 119], [82, 111]]];
/** The same fist with its top at `to` instead of `from`, `sx` x `sy` as large. */
const likeFist = ([angle, hand, outline], from = [0, 0], to = from, sx = 1, sy = sx) => {
  const move = ([x, y]) => [Math.round(to[0] + (x - from[0]) * sx), Math.round(to[1] + (y - from[1]) * sy)];
  return grip(move(hand), angle, outline.map(move));
};
const NEWCOMERS = [
  { // 9 foxkin
    ok: f([205, 135], 42, 185, 225, { head: [148, 10, 305, 185, 120] }),
    ask: f([825, 155], 52, 213, 760, { cut: 515 }),
    sad: f([1235, 130], 32, 190, 1250),
    ready: f([255, 735], 630, 780, 275, likeFist(FOX_READY)),
    win: f([790, 715], 620, 782, 790, likeFist(FOX_WIN)),
    hurt: f([1335, 745], 628, 790, 1235, { head: [1237, 620, 1433, 793, 735] }),
  },
  { // 10 lady knight
    ok: f([215, 115], 20, 165, 215, { head: [150, 20, 303, 165, 104] }),
    ask: f([830, 145], 25, 200, 750, { cut: 506 }),
    sad: f([1240, 120], 18, 165, 1260),
    ready: f([255, 730], 622, 778, 290, grip([146, 219], 28, [[107, 219], [115, 201], [121, 197], [126, 187], [137, 186], [146, 179], [154, 182], [176, 195], [177, 211], [184, 213], [187, 221], [184, 230], [172, 235], [165, 231], [162, 238], [155, 242], [148, 244], [146, 248], [140, 250], [131, 247], [122, 240], [109, 230]])),
    win: f([790, 715], 612, 772, 790, grip([128, 75], 50, [[84, 60], [87, 54], [99, 51], [102, 44], [109, 45], [114, 36], [129, 37], [142, 42], [161, 56], [160, 67], [158, 74], [164, 78], [165, 86], [160, 93], [152, 94], [143, 91], [139, 88], [138, 92], [131, 93], [121, 96], [118, 99], [111, 99], [105, 95], [97, 88], [94, 79]])),
    hurt: f([1325, 730], 615, 783, 1250, { head: [1243, 610, 1418, 785, 730] }),
  },
  { // 11 bearkin: in `head`, the chin inside the beard
    ok: f([245, 110], 25, 182, 250, { head: [188, 22, 322, 160, 97] }),
    ask: f([825, 145], 42, 225, 745, { cut: 511 }),
    sad: f([1265, 115], 30, 190, 1290),
    ready: f([245, 730], 632, 795, 275, likeFist(FOX_READY, [125, 201], [77, 161], 1.24, 1.2)),
    win: f([785, 710], 618, 795, 790, likeFist(FOX_WIN, [102, 71], [119, 22], 1.21, 1.18)),
    hurt: f([1335, 735], 630, 800, 1245, { head: [1255, 625, 1407, 776, 715] }),
  },
  { // 12 old mage, on magenta: the crown is under the hat, the chin under the beard
    ok: f([220, 150], 65, 195, 235, { head: [104, 15, 361, 195, 133] }),
    ask: f([830, 165], 80, 218, 740, { cut: 517 }),
    sad: f([1240, 150], 65, 198, 1270),
    ready: f([255, 745], 665, 795, 290, likeFist(FOX_READY, [125, 201], [73, 201])),
    win: f([790, 730], 655, 790, 785, likeFist(FOX_WIN, [102, 71], [113, 59])),
    hurt: f([1330, 745], 660, 795, 1240, { head: [1196, 603, 1459, 795, 745] }),
  },
];
const START10 = '// ---- generated by scripts/owner-art.mjs newcomers: do not edit by hand ----';
const END10 = '// ---- end of newcomers ----';

async function newcomers() {
  const sets = [];
  for (const [i, poses] of NEWCOMERS.entries()) {
    const n = i + 9;
    const sheet = await keySheet(`adv-${n}-poses`, n === 12, NEW_DONE);
    const figs = Object.fromEntries(Object.entries(NEW_CELLS).map(([pose, [c, r]]) => [pose, figure(sheet, 3, 2, c, r, poses[pose])]));
    // one scale for the person: the tallest pose is 720; the portrait is 640 tall like the others
    const s = 720 / Math.max(...Object.values(figs).map((g) => g.bh));
    const set = {};
    for (const [pose, fig] of Object.entries(figs)) {
      const p = poses[pose];
      const key = `adv-${n}-${pose}`;
      const size = pose === 'ok' ? 640 / fig.bh : s;
      const at = await place(fig, size, key, pose === 'hurt' ? hurtCanvas(fig, p, s) : undefined);
      set[pose] = entry(key, at, p, size, fig.k);
      if (pose === 'ask') set.ask.cutY = at.y(p.cut);
      // as much of them below the face as `ask` shows above the counter
      if (pose === 'sad') set.sad.cutY = Math.min(1, at.y(p.face[1] + poses.ask.cut - poses.ask.face[1]));
      if (p.outline) Object.assign(set[pose], await fist(key, at, p));
      if (p.head) console.log(`  '${key}': [${[at.px(p.head[0]), at.py(p.head[1]), at.px(p.head[2]), at.py(p.head[3]), at.py(p.head[4])].map(Math.round).join(', ')}],`);
    }
    sets.push(set);
  }
  if (!sets.every((v) => v.win.fist && v.ready.fist)) return console.log('no fists yet: poses.ts left alone');
  const made = `${START10}
ADVENTURERS.push(
${sets.map(({ win, ask, ready, hurt }) => `  {
${Object.entries({ win, ask, ready, hurt }).map(([k, v]) => `    ${k}: ${lit(v)},`).join('\n')}
  },`).join('\n')}
);
SAD.push(
${sets.map((v) => `  ${lit(v.sad)},`).join('\n')}
);
${END10}`;
  const ts = readFileSync(POSES_TS, 'utf8').replace(/\r\n/g, '\n');
  const a = ts.indexOf(START10);
  writeFileSync(POSES_TS, a < 0 ? `${ts.trimEnd()}\n\n${made}\n` : `${ts.slice(0, a)}${made}${ts.slice(ts.indexOf(END10) + END10.length)}`);
}

const cmd = process.argv[2];
if (cmd === 'cut') await cut();
else if (cmd === 'round2') await round2();
else if (cmd === 'fists') await fists();
else if (cmd === 'sheet') await sheet();
else if (cmd === 'shop') await shop();
else if (cmd === 'newcomers') await newcomers();
else if (cmd === 'hunt') await hunt(process.argv[3] ? process.argv[3].split(',') : HUNT_PLACES);
else console.log('usage: node scripts/owner-art.mjs cut|round2|fists|sheet|newcomers|shop|hunt [places]');
