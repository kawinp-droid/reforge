#!/usr/bin/env node
// Art pipeline. The table below is the record of every picture: prompt, seed, reference, key colour.
//
//   node scripts/cut-art.mjs gen [filter ...]   make raw pictures in art-src/raw/ (via cf-image.mjs)
//   node scripts/cut-art.mjs cut [filter ...]   raw -> public/assets/<key>.webp and public/icons/*.png
//   node scripts/cut-art.mjs sheet [filter ...] contact sheets in art-src/raw/sheet-*.jpg
//   node scripts/cut-art.mjs overview           screenshots/art-layer-1.jpg
//   node scripts/cut-art.mjs list               rewrite docs/art-list.md from the table
//   node scripts/cut-art.mjs round9 [folder]    the owner's upgrade icons and helper poses (green sheets)
//
// A filter is a key, or a pattern with * (mat-*, adv-*-ok). No filter means everything.
// To remake one picture: change its seed or prompt here, then gen, cut and list.

import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = resolve(ROOT, 'art-src/raw');
const ASSETS = resolve(ROOT, 'public/assets');
const ICONS = resolve(ROOT, 'public/icons');

const STYLE = 'isekai fantasy anime, clean sharp ink lines, vivid cel shading, original character design, no text, no watermark';
const KEY = {
  g: 'isolated on a solid flat pure chroma green (#00FF00) background, one flat even colour, no scenery, no floor, no cast shadow',
  m: 'isolated on a solid flat pure magenta (#FF00FF) background, one flat even colour, no scenery, no floor, no cast shadow',
};
const SHOP = 'sample-shop-12-klein4b.jpg';
const GODDESS = 'sample-goddess-12-klein4b.jpg';
const ADV = 'sample-adventurer-12-klein4b.jpg';

/** @type {Record<string, {kind:string, prompt:string, seed:number, ref?:string[], key?:'g'|'m', raw?:string}>} */
const T = {};

// ---------- full screens ----------
const scene = (key, seed, prompt, ref = []) => { T[key] = { kind: 'screen', seed, prompt: `${STYLE}. ${prompt}`, ref }; };
const HERO = 'a young adult man with short tousled black hair and dark eyes';

// ---------- characters ----------
const person = (key, seed, k, who, ref = []) => {
  T[key] = {
    kind: 'char', seed, key: k, ref,
    prompt: `${STYLE}. Waist-up portrait of ${who}. Single character, centered, facing the viewer, adult, modest clothing, ` +
      `the whole head visible with empty space above it, the body reaching the bottom edge of the picture. ${KEY[k]}`,
  };
};
const OTHER = 'same art style as the reference, but a different character';

person('hero', 31, 'g',
  `${HERO}, a blacksmith: brown leather work apron over a simple off-white shirt with rolled sleeves, no armour, no cloak, no sword, holding a smithing hammer in one hand, friendly determined smile`,
  []);

const SAME_G = 'the same goddess as in the reference picture: very long straight pale blonde hair, golden eyes, golden halo ring above the head, white robe with gold trim and gold sash';
person('goddess-smile', 41, 'g', `${SAME_G}; warm gentle smile, hands softly clasped in front`, [GODDESS]);
person('goddess-proud', 42, 'g', `${SAME_G}; proud pose, both fists on her hips, chest out, eyes closed, big satisfied grin`, [GODDESS]);
person('goddess-tease', 43, 'g', `${SAME_G}; teasing expression, one eye winking, tongue slightly out, index finger raised beside her cheek`, [GODDESS]);

const ADVS = [
  ['adv-1', 101, 'g', 'the same man as in the reference picture: human adventurer with brown hair, brown eyes, blue tunic, brown leather armour and brown cloak, confident grin, arms relaxed', [ADV]],
  ['adv-2', 102, 'm', `an elf woman archer with very long pointed elf ears, warm pale golden blonde hair with a silvery sheen in a long braid over one shoulder, green hooded tunic and leather bracers, holding an elegant wooden longbow upright in one hand, a quiver of arrows on her back, no sword, calm smile`, []],
  ['adv-3', 103, 'g', `a dwarf man, very broad and stocky with a short thick neck, a huge braided fiery red beard, bald head, bulky heavy steel plate armour with wide round pauldrons, hearty laugh; ${OTHER}`, [ADV]],
  ['adv-4', 114, 'g', `a wolfkin man with grey wolf ears on top of his head, shaggy grey hair, a bushy grey wolf tail visible at his side, a scar across one eye, thick fur collar over dark leather, stern smirk, half-body view from a little distance showing his whole torso, belt and both arms, small head in the frame; ${OTHER}`, [ADV]],
  ['adv-5', 105, 'g', `a catkin woman with orange cat ears on top of her head, short orange hair, a long orange cat tail curling up at her side, light scout gear: cream shirt, tan leather vest, red scarf, belt pouches, cheeky grin; ${OTHER}`, [ADV]],
  ['adv-6', 912, 'g', 'a dragonkin man, a lizard-blooded lance knight: two large curved ivory horns, slicked back dark crimson hair, golden slit-pupil eyes, the outer cheeks and both sides of the neck covered in glossy ruby red reptile scales arranged like fish scales, like natural armour plating on the skin, polished silver and navy knight armour, holding a long steel lance upright in one hand, calm proud face', []],
  ['adv-7', 107, 'g', `a dark elf woman with deep brown skin, very long pointed elf ears, long straight white hair, violet eyes, a purple hooded cloak with the hood down over a black high-collared tunic, cool mysterious smile; ${OTHER}`, [ADV]],
  ['adv-8', 108, 'g', `a demonkin woman with two large curved black horns, long violet hair, red eyes, a dark red mage knight long coat with high collar and black breastplate, confident elegant smile; ${OTHER}`, [ADV]],
];
for (const [id, seed, k, who, ref] of ADVS) {
  person(`${id}-ok`, seed, k, who, ref);
  person(`${id}-hurt`, seed + 100, k,
    'exactly the same character as in the reference picture, same face, same hair, same ears, horns and tail, same clothes and colours, same framing, ' +
    'now back from a rough expedition: a white cloth bandage around the forehead or arm, smudges of dirt on face and clothes, torn frayed edges on the cloak and sleeves, tired rueful smile, no blood, no wounds',
    [`${id}-ok`]);
}

person('villager-1', 201, 'g', `an elderly human village woman with grey hair in a bun, kind wrinkled face, brown dress and cream shawl, holding a wicker basket with bread and vegetables`, []);
person('villager-2', 222, 'g', `a middle-aged dwarf woman baker: very short, stout and barrel-shaped, extremely wide shoulders, a large round head sitting low on a thick neck, big strong hands, short thick arms, rosy round cheeks, auburn hair in two very thick braids, white baker cap and flour-dusted apron over a blue dress, holding a round loaf of bread, hearty grin`, []);
person('villager-3', 203, 'g', `a rabbitkin man farmer with two long upright rabbit ears on top of his head, light brown hair, straw-coloured shirt with brown overalls, a neckerchief, holding a carrot, easygoing smile, no armour, no cloak, no weapons`, []);

scene('intro-5', 301, `${HERO}, wearing a modern grey hoodie, jeans and sneakers, just waking up and pushing himself up from the floor of an endless pure white empty room, confused face, soft white light, vast empty space, portrait composition`, ['hero']);
scene('intro-6', 322, 'The goddess from the reference picture, very long pale blonde hair, golden halo, white and gold robe, standing in a white heavenly room, holding a large open plain white-and-gold wooden lottery prize box, smooth blank sides with no labels and no writing, with both hands and tipping its opening toward the viewer so the completely empty inside is clearly visible, laughing sheepishly with one eye winked, golden light rays, waist-up, portrait composition, modest clothing', [GODDESS]);

scene('bg-shop', 12, 'approved sample shop interior', []);
T['bg-shop'].raw = SHOP;
scene('bg-forge', 411, 'Close-up of a medieval blacksmith work station seen from the front, empty of people: in the upper half a big black iron anvil standing on a wooden stump directly in front of a huge arched stone furnace full of bright orange fire, a few tongs and hammers hanging at the sides; the lower half of the picture is only a plain dark stone floor in soft shadow with nothing on it, portrait composition, warm firelight', []);

// ---------- materials ----------
const ITEM = 'game inventory icon, single object, centered, large and filling most of the frame, fantasy anime cel shading, bold thick dark outline, bright clear highlights, no text, no watermark';
const mat = (id, seed, k, what) => { T[`mat-${id}`] = { kind: 'mat', seed, key: k, prompt: `${ITEM}. ${what}. ${KEY[k]}` }; };
mat('copper', 501, 'g', 'one rough raw copper ore nugget: a brown rock with big shiny orange copper patches');
mat('iron', 502, 'g', 'one simple trapezoid iron ingot bar, medium grey dull metal');
mat('blacksteel', 503, 'g', 'a stack of three black steel ingot bars, very dark charcoal metal with a cold blue edge shine');
mat('ember', 504, 'g', 'one jagged chunk of black rock ore with glowing red-orange molten cracks and small flames');
mat('frost', 505, 'm', 'one cluster of pale icy cyan blue metal ore spikes covered with white frost');
mat('silver', 506, 'g', 'one shiny polished silver ingot bar, very bright white metal with a sparkle');
mat('mithril', 507, 'g', 'one elegant mithril ingot, luminous pale turquoise-silver metal with an engraved star mark and soft glow');
mat('dragon', 538, 'g', 'one single huge dragon scale, a pointed teardrop plate of dark crimson metallic armour with a raised centre ridge and golden sheen on the edge');
mat('charcoal', 509, 'g', 'a small pile of three black charcoal lumps, matte, with a few orange embers');
mat('bone', 510, 'g', 'one white ivory-coloured animal bone with two knobbed ends, placed diagonally');
mat('slime', 511, 'm', 'one round green translucent slime jelly core, wobbly blob drop shape with a bright nucleus inside, no face');
mat('venom', 512, 'm', 'one round glass flask with a cork, filled with bubbling toxic lime green venom liquid, a snake fang beside it');
mat('crystal', 513, 'g', 'one cluster of tall pointed violet-blue magic crystals');
mat('wyrmheart', 514, 'g', 'one faceted heart-shaped ruby red gem core, glowing, wrapped by a small golden dragon claw');
mat('oak', 515, 'g', 'one short oak log with rough brown bark and visible light tree rings on the cut end');
mat('leather', 526, 'g', 'one rolled hide of plain smooth tan brown leather tied with a simple cord, no writing, no symbols');
mat('ivory', 517, 'g', 'one large curved cream ivory tusk with a gold band at its base');
mat('spiritwood', 518, 'm', 'one twisted pale white wooden branch with glowing teal green leaves and small floating light motes');

// ---------- alchemy: 4 reagents, 24 new products, the table ----------
const before = Object.keys(T).length;
mat('salt', 1101, 'g', 'a small neat stack of three large white salt crystal cubes, sharp cubic edges, pale blue shading');
mat('sulfur', 1102, 'm', 'one cluster of bright lemon-yellow sulfur crystals, short blocky faceted points on a small brown rock base');
mat('saltpeter', 1103, 'g', 'a small open brown cloth pouch filled with long thin white needle-shaped crystals sticking out of the top');
mat('mercury', 1104, 'g', 'a shallow round dark clay dish holding several shiny liquid silver mercury beads');
mat('steel', 1105, 'g', 'one clean long blue-grey steel square bar with crisp bevelled edges, polished, lying diagonally');
mat('vitriol', 1106, 'g', 'one chunky deep royal blue crystal made of slanted rhombic blocks, glassy');
mat('boneash', 1107, 'g', 'a small round brown clay bowl heaped with pale beige-grey ash powder with a little skull-shaped bone fragment on top');
mat('jelly', 1108, 'g', 'one cube of firm opaque pale sky-blue jelly with rounded corners, glossy, with a white round core inside, no face');
mat('smokewood', 1109, 'g', 'a tied bundle of three charred dark wooden sticks with glowing orange ends and curls of grey smoke');
mat('tanned', 1110, 'g', 'one flat spread-out animal hide shape of rich reddish-brown tanned leather with four leg flaps and a stitched border, no writing');
mat('venomhide', 1111, 'm', 'a folded square of dark olive-green scaly leather with toxic lime green drips running off it');
mat('rosegold', 1112, 'g', 'two thick interlocked rings of rose gold metal, warm pink-copper shine');
mat('blacksilver', 1213, 'g', 'a small pyramid stack of three short octagonal bars of tarnished black silver metal, nearly black with bright silver edges and a violet glint, plain faces');
mat('blastpowder', 1114, 'g', 'one small round wooden powder keg with iron bands, red-orange powder heaped on top and a lit fuse with a spark');
mat('livingsilver', 1115, 'g', 'a flowing swirl of liquid bright silver metal twisting upward like a living spiral wave, mirror shine, soft white glow');
mat('snowiron', 1116, 'g', 'one thick hexagonal slab of grey iron metal with a large white snowflake shape raised on its face, frost on the edges');
mat('pearlbone', 1117, 'g', 'one large lustrous pink-white pearl resting in the curve of a white bone claw');
mat('icecrystal', 1118, 'g', 'one single tall six-sided pale blue ice gem, pointed at both ends, floating, with a bright white snow sparkle');
mat('moonivory', 1119, 'g', 'one cream ivory carved into a large crescent moon shape with a small dangling blue gem');
mat('glacier', 1120, 'g', 'one jagged broad block of dark blue steel encased in thick angular layers of pale blue glacier ice');
mat('miststeel', 1221, 'g', 'one solid pale steel-blue metal billet shaped like a smooth thick curved blade blank, lying diagonally, with two ribbons of white swirling vapour wrapping around it in spirals');
mat('flamehide', 1122, 'g', 'a rolled-up banner of red scaly hide standing upright with orange flames licking from its edges');
mat('lightcore', 1123, 'g', 'one glowing golden-white sphere of light held inside two crossed thin golden rings, like a small armillary orb');
mat('venomheart', 1124, 'm', 'one anatomical dark green gem heart with black thorny vines around it and dripping lime venom');
mat('everfrost', 1225, 'm', 'one short thick gnarled knotted tree branch of deep blue frozen wood, chunky and wide, wrapped in white frost, with large icicles hanging and two snowy blue leaves');
mat('starmetal', 1126, 'g', 'a magnificent five-pointed star-shaped meteor metal of deep indigo with glittering star specks, golden edges and a bright radiant glow, legendary treasure');
mat('phoenix', 1127, 'g', 'a magnificent glowing golden-red flaming heart gem with two spread phoenix feather wings of fire on its sides, legendary treasure');
mat('divine', 1128, 'g', 'a magnificent golden-white holy metal ingot with ornate gold filigree, a glowing golden halo ring floating above it and small white sparkles, legendary treasure');
scene('bg-alchemy', 1201, 'A quiet stone corner of a medieval blacksmith workshop at night, empty of people: wooden shelves with glass jars and flasks along the left and right sides, stone wall and a small night window at the back; in the lower middle one large round stone table seen slightly from above, its flat top completely empty and bare, clearly visible as a wide ellipse; cool violet and teal magical light, portrait composition', []);
const ALCHEMY = Object.keys(T).slice(before);

// ---------- weapons ----------
const WPN = 'game item art, one single weapon only, the whole weapon visible with margin around it, laid diagonally from bottom-left (grip) to top-right (head or tip), ' +
  'fantasy anime cel shading, bold dark outline, all metal parts plain neutral light grey steel with no colour tint, neutral white lighting, no hands, no text, no watermark';
const wpn = (type, i, seed, what) => { T[`wpn-${type}-${i}`] = { kind: 'wpn', seed, key: 'g', prompt: `${WPN}. ${what}. ${KEY.g}` }; };
wpn('dagger', 1, 647, 'A very simple short dagger: plain straight double-edged blade, plain crossguard, brown wrapped grip');
wpn('dagger', 2, 648, 'A finer dagger: leaf-shaped blade with a central ridge, curved crossguard, dark grip, round pommel');
wpn('dagger', 3, 649, 'An ornate dagger: wavy engraved blade, wing-shaped silver crossguard, jewelled pommel');
wpn('sword', 1, 650, 'A very simple long sword: plain straight blade, straight bar crossguard, brown grip');
wpn('sword', 2, 651, 'A finer knight sword: blade with a fuller groove, curved crossguard, wrapped dark grip, wheel pommel');
wpn('sword', 3, 652, 'An ornate hero sword: broad engraved blade with flared shoulders, large wing-shaped crossguard, gem in the centre');
wpn('axe', 1, 1653, 'A very simple woodcutter style battle axe: a short broad wedge-shaped steel head fixed on one side of the top of a straight wooden handle, sharp curved cutting edge facing sideways, not an arrow');
wpn('axe', 2, 654, 'A finer bearded battle axe: large curved single blade with a back spike, leather wrapped haft');
wpn('axe', 3, 655, 'An ornate great axe: two large crescent blades with engravings, metal-capped haft with a gem');
wpn('spear', 1, 656, 'A very simple spear: long plain wooden shaft and a small leaf-shaped metal tip');
wpn('spear', 2, 657, 'A finer spear: long shaft, long broad tip with two side wings, red cloth tassel');
wpn('spear', 3, 658, 'An ornate halberd-like lance: long decorated shaft, large engraved blade with curved side crescents and a gem');
wpn('hammer', 1, 659, 'A very simple war hammer: one plain rectangular metal block head on a wooden handle');
wpn('hammer', 2, 660, 'A finer war hammer: banded metal head with a flat face and a back spike, leather wrapped handle');
wpn('hammer', 3, 661, 'An ornate great hammer: huge engraved head with trim and a round gem, long decorated handle');
wpn('bow', 1, 901, 'A simple wooden hunting bow drawn as a symmetrical crescent: a curved brown wooden limb bent like the letter C, and a straight thin string stretched tight between its two tips, leather grip in the exact middle of the wooden curve, no arrow');
wpn('bow', 2, 663, 'A finer recurve bow with metal tips and a leather grip, one bowstring, no arrow');
wpn('bow', 3, 664, 'An ornate great bow with wing-shaped metal limbs and a gem at the grip, one bowstring, no arrow');

// The plain bow is only drawn right standing upright, so it gets its own prompt and is turned in cut
// (mirror, then 45 degrees) to sit like the other bows.
T['wpn-bow-1'] = {
  kind: 'wpn', seed: 955, key: 'g', turn: 45,
  prompt: 'game item art, fantasy anime cel shading, bold dark outline, no text. One simple wooden longbow standing upright and vertical, side view, shaped like a capital letter D: ' +
    'the curved brown wooden limb bulges to the right, a brown leather wrap around the wood at the exact middle of the curve, and one thin straight vertical string on the left ' +
    `joining the top tip to the bottom tip, nothing on the string, no arrow, no hands. ${KEY.g}`,
};

// ---------- dungeons ----------
const dgn = (id, seed, what) => {
  T[`dgn-${id}`] = { kind: 'dgn', seed, prompt: `${STYLE}. Wide landscape fantasy adventure location, no people, no characters, no creatures. ${what}`, ref: [] };
};
dgn('meadow', 701, 'A sunny green meadow with wildflowers, rolling hills, a dirt path and blue sky');
dgn('mine', 702, 'An old mine tunnel with wooden support beams, rails, a mine cart full of ore and hanging lanterns');
dgn('firecave', 703, 'A volcanic cave with rivers of glowing lava, black rock pillars and drifting sparks');
dgn('swamp', 704, 'A misty poisonous swamp with twisted dead trees, murky water, glowing mushrooms, dim teal light');
dgn('ruins', 705, 'Ancient overgrown stone ruins with broken columns and a great sealed gate under a purple evening sky');

// ---------- app icon ----------
T['icon'] = {
  kind: 'icon', seed: 801,
  prompt: 'Mobile game app icon, square full-bleed artwork: a black iron anvil with a blacksmith hammer resting on it, a glowing golden halo ring floating above, ' +
    'deep warm dark red-brown background with soft orange forge glow, very simple bold shapes, thick outlines, high contrast, everything centered with wide margin, fantasy anime cel shading, no text, no letters, no watermark',
};

const SIZE = { screen: [720, 1280], char: [768, 1024], mat: [512, 512], wpn: [768, 768], dgn: [720, 400], icon: [1024, 1024] };

const pick = (filters) => Object.keys(T).filter((k) => !filters.length ||
  filters.some((f) => new RegExp(`^${f.replace(/\*/g, '.*')}$`).test(k)));
const rawPath = (k) => resolve(RAW, T[k].raw ?? `${k}-klein4b.jpg`);
const loadSharp = async () => (await import('sharp')).default;

// ---------- gen ----------
/** Reference pictures must be small: make a <=512 px copy of a raw file or of another key's raw. */
async function smallRef(ref) {
  const src = T[ref] ? rawPath(ref) : resolve(RAW, ref);
  const out = resolve(RAW, `ref-${ref.replace(/\.jpg$/, '')}.jpg`);
  if (existsSync(out) && statSync(out).mtimeMs >= statSync(src).mtimeMs) return out;
  try {
    const sharp = await loadSharp();
    await sharp(src).resize(512, 512, { fit: 'inside' }).jpeg({ quality: 92 }).toFile(out);
  } catch {
    execFileSync('python', ['-c', 'import sys\nfrom PIL import Image\ni=Image.open(sys.argv[1]).convert("RGB")\ni.thumbnail((512,512))\ni.save(sys.argv[2],quality=92)', src, out]);
  }
  return out;
}

async function gen(keys) {
  const run = promisify(execFile);
  const queue = keys.filter((k) => !T[k].raw);
  const failed = [];
  const worker = async () => {
    for (let k; (k = queue.shift());) {
      const t = T[k];
      const [w, h] = SIZE[t.kind];
      try {
        const args = [resolve(ROOT, 'scripts/cf-image.mjs'), '--name', k, '--seed', String(t.seed),
          '--width', String(w), '--height', String(h), '--prompt', t.prompt];
        for (const r of t.ref ?? []) args.push('--ref', await smallRef(r));
        await run('node', args);
        console.log('ok', k);
      } catch (e) {
        failed.push(k);
        console.log('FAIL', k, String(e.stderr || e.message).slice(0, 300));
      }
    }
  };
  await Promise.all([1, 2, 3, 4, 5].map(worker));
  if (failed.length) { console.log('failed:', failed.join(' ')); process.exitCode = 1; }
}

// ---------- cut ----------
/** Key out the flat background, remove colour spill, drop specks. Returns a trimmed RGBA sharp image. */
async function keyOut(sharp, file, key, { flood, erase = [], trim = true } = {}) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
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
  if (strength < 60) throw new Error(`${file}: background is not the key colour (strength ${strength})`);
  const alpha = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    const m = chroma(p * 4) / strength;
    alpha[p] = Math.round(255 * Math.min(1, Math.max(0, (0.62 - m) / 0.42)));
  }
  // smoke, steam and glow painted over the background: cleared from the outside in, up to the dark outlines
  if (flood !== undefined) {
    const seen = new Uint8Array(w * h);
    const todo = [];
    const visit = (p) => { if (!seen[p] && chroma(p * 4) > flood) { seen[p] = 1; alpha[p] = 0; todo.push(p); } };
    for (let x = 0; x < w; x++) visit(x);
    for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1); }
    while (todo.length) {
      const p = todo.pop();
      const x = p % w;
      if (x > 0) visit(p - 1);
      if (x < w - 1) visit(p + 1);
      if (p >= w) visit(p - w);
      if (p < w * (h - 1)) visit(p + w);
    }
  }
  for (const points of erase) {
    for (let y = 0; y < h; y++) {
      // the polygon's crossings of this row
      const xs = points.flatMap(([ax, ay], i) => {
        const [bx, by] = points[(i + 1) % points.length];
        return (ay <= y) === (by <= y) ? [] : [ax + ((y - ay) / (by - ay)) * (bx - ax)];
      }).sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) alpha.fill(0, y * w + Math.max(0, Math.round(xs[i])), y * w + Math.min(w, Math.round(xs[i + 1])));
    }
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
  if (!trim) return { data, width: w, height: h };
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (out[y * w + x] > 16) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
  }
  return sharp(data, { raw: info }).extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 });
}

async function cut(keys) {
  const sharp = await loadSharp();
  mkdirSync(ASSETS, { recursive: true });
  mkdirSync(ICONS, { recursive: true });
  for (const k of keys) {
    const t = T[k];
    const src = rawPath(k);
    if (!existsSync(src)) { console.log('missing raw', k); process.exitCode = 1; continue; }
    const out = resolve(ASSETS, `${k}.webp`);
    if (t.kind === 'icon') {
      for (const [name, s] of [['icon-192', 192], ['icon-512', 512], ['apple-touch-icon', 180]]) {
        await sharp(src).resize(s, s).png({ palette: true, quality: 95 }).toFile(resolve(ICONS, `${name}.png`));
      }
    } else if (t.kind === 'screen') {
      await sharp(src).resize(720, 1280, { fit: 'cover' }).webp({ quality: 82 }).toFile(out);
    } else if (t.kind === 'dgn') {
      await sharp(src).resize(720, 400, { fit: 'cover' }).webp({ quality: 82 }).toFile(out);
    } else {
      let img = await keyOut(sharp, src, t.key);
      if (t.turn) {
        const flipped = await sharp(await img.png().toBuffer()).flop().png().toBuffer();
        const turned = await sharp(flipped).rotate(t.turn, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
        img = sharp(await sharp(turned).trim().png().toBuffer());
      }
      const box = t.kind === 'char' ? { height: 640, width: 640 } : t.kind === 'wpn' ? { height: 320, width: 320 } : { height: 192, width: 192 };
      await img.resize({ ...box, fit: 'inside', withoutEnlargement: true }).webp({ quality: 86, alphaQuality: 95 }).toFile(out);
    }
  }
  const total = readdirSync(ASSETS).reduce((s, f) => s + statSync(resolve(ASSETS, f)).size, 0);
  console.log(`public/assets: ${readdirSync(ASSETS).length} files, ${(total / 1048576).toFixed(2)} MB`);
}

// ---------- the owner's ninth delivery: upgrade icons and the shop's helpers ----------
// Sheets on green, not in git (asked for in art-request/round-9/HELPERS-REQUEST.md). Points are in sheet pixels.
const R9_ICONS = [
  // `box` is the icon's part of the sheet
  { key: 'up-furnace', box: [0, 0, 832, 832], flood: 18, erase: [[[557, 100], [760, 100], [760, 467], [690, 467], [658, 366], [622, 322], [584, 283], [557, 258]]] },
  { key: 'up-anvil', box: [832, 0, 832, 832] },
  { key: 'up-shelf', box: [1664, 0, 832, 832] },
  { key: 'up-tub', box: [0, 832, 832, 832], flood: 18 },
  { key: 'up-cauldron', box: [832, 832, 832, 832], flood: 30 },
  { key: 'up-bag', box: [1664, 832, 832, 832] },
];
// Poses from left to right; `body` is the x of the middle of the body in each, the same spot of the person.
// The cat is cut off by the bottom of the sheet, so all of her poses end there; the others stand on their own feet.
const R9_HELPERS = [
  { sheet: 'helper-cat', poses: ['cat-idle', 'cat-sell', 'cat-happy', 'cat-doze'], body: [305, 978, 1607, 2243], cut: true, flood: 40 },
  { sheet: 'helper-dwarf', poses: ['dwarf-idle', 'dwarf-up', 'dwarf-down', 'dwarf-happy'], flood: 40 },
  { sheet: 'helper-rabbit', poses: ['rabbit-idle', 'rabbit-run', 'rabbit-back', 'rabbit-give'], flood: 40 },
];
const HELPER_HEIGHT = 640;

async function round9([from = resolve(ROOT, 'art-request/round-9/done')]) {
  const sharp = await loadSharp();
  for (const { key, box: [left, top, width, height], flood, erase = [] } of R9_ICONS) {
    const part = await sharp(resolve(from, 'upgrade-icons.jpg')).extract({ left, top, width, height }).png().toBuffer();
    const img = await keyOut(sharp, part, 'g', { flood, erase: erase.map(points => points.map(([x, y]) => [x - left, y - top])) });
    await sharp(await img.png().toBuffer()).resize({ width: 192, height: 192, fit: 'inside' }).webp({ quality: 88, alphaQuality: 95 }).toFile(resolve(ASSETS, `${key}.webp`));
  }
  for (const { sheet, poses, body, cut: cutOff, flood } of R9_HELPERS) {
    const { data, width: w, height: h } = await keyOut(sharp, resolve(from, `${sheet}.jpg`), 'g', { flood, trim: false });
    // one person is one connected shape, however close their tails and swords come in x
    const label = new Int32Array(w * h);
    const shapes = [];
    for (let p = 0; p < w * h; p++) {
      if (data[p * 4 + 3] < 24 || label[p]) continue;
      const s = { id: shapes.length + 1, n: 0, x0: w, x1: 0, y0: h, y1: 0 };
      shapes.push(s);
      label[p] = s.id;
      const todo = [p];
      while (todo.length) {
        const q = todo.pop();
        const x = q % w, y = (q - x) / w;
        s.n++;
        s.x0 = Math.min(s.x0, x); s.x1 = Math.max(s.x1, x); s.y0 = Math.min(s.y0, y); s.y1 = Math.max(s.y1, y);
        for (const r of [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w]) {
          if (r >= 0 && r < w * h && !label[r] && data[r * 4 + 3] >= 24) { label[r] = s.id; todo.push(r); }
        }
      }
    }
    const people = [...shapes].sort((a, b) => b.n - a.n).slice(0, poses.length).sort((a, b) => a.x0 - b.x0);
    if (people.length < poses.length || people.some(p => p.n < w * h * 0.02)) throw new Error(`${sheet}: the poses touch each other`);
    // a loose piece (a sparkle) goes with the nearest person
    const gap = (a, b) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1));
    const owner = [0, ...shapes.map(s => people.indexOf(people.includes(s) ? s : [...people].sort((a, b) => gap(s, a) - gap(s, b))[0]) + 1)];
    for (const s of shapes) {
      const p = people[owner[s.id] - 1];
      p.box ??= { x0: w, x1: 0, y0: h, y1: 0 };
      p.box = { x0: Math.min(p.box.x0, s.x0), x1: Math.max(p.box.x1, s.x1), y0: Math.min(p.box.y0, s.y0), y1: Math.max(p.box.y1, s.y1) };
    }
    const feet = (i) => {
      const { id, y0, y1 } = people[i];
      let a = w, b = 0;
      for (let y = Math.round(y1 - (y1 - y0) * 0.1); y <= y1; y++) for (let x = 0; x < w; x++) if (label[y * w + x] === id) { a = Math.min(a, x); b = Math.max(b, x); }
      return Math.round((a + b) / 2);
    };
    const middle = body ?? poses.map((_, i) => feet(i));
    const bottom = people.map(p => (cutOff ? h - 1 : p.box.y1));
    // one canvas for all poses, the body in its middle and the feet on its lower edge: they swap with nothing to adjust
    const half = Math.max(...people.map((p, i) => Math.max(middle[i] - p.box.x0, p.box.x1 - middle[i]))) + 4;
    const tall = Math.max(...people.map((p, i) => bottom[i] - p.box.y0)) + 5;
    for (const [i, key] of poses.entries()) {
      const canvas = Buffer.alloc(half * 2 * tall * 4);
      for (let y = people[i].box.y0; y <= bottom[i]; y++) {
        for (let x = people[i].box.x0; x <= people[i].box.x1; x++) {
          const p = y * w + x;
          if (label[p] && owner[label[p]] === i + 1) data.copy(canvas, ((tall - 1 - (bottom[i] - y)) * half * 2 + x - middle[i] + half) * 4, p * 4, p * 4 + 4);
        }
      }
      await sharp(canvas, { raw: { width: half * 2, height: tall, channels: 4 } }).resize({ width: Math.round((half * 2 * HELPER_HEIGHT) / tall), height: HELPER_HEIGHT, fit: 'fill' })
        .webp({ quality: 86, alphaQuality: 95 }).toFile(resolve(ASSETS, `${key}.webp`));
    }
  }
  // both grounds, to see the edges
  const all = [...R9_ICONS.map(x => x.key), ...R9_HELPERS.flatMap(x => x.poses)];
  const rows = [R9_ICONS.map(x => x.key), ...R9_HELPERS.map(x => x.poses)];
  const layers = [];
  let top = 0;
  for (const row of rows) {
    const icons = row[0].startsWith('up-');
    const cw = icons ? 220 : 520, ch = icons ? 220 : 660;
    for (const [ground, colour] of ['#2a1a12', '#e8e2d8'].entries()) {
      for (const [i, key] of row.entries()) {
        const img = await sharp(resolve(ASSETS, `${key}.webp`)).resize({ width: cw - 12, height: ch - 12, fit: 'inside', withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true });
        const left = ground * cw * row.length + i * cw;
        layers.push({ input: { create: { width: cw, height: ch, channels: 3, background: colour } }, left, top });
        layers.push({ input: img.data, left: left + Math.round((cw - img.info.width) / 2), top: top + ch - img.info.height - 6 });
      }
    }
    top += ch;
  }
  const width = Math.max(...rows.map(r => r.length * (r[0].startsWith('up-') ? 440 : 1040)));
  mkdirSync(resolve(ROOT, 'screenshots'), { recursive: true });
  await sharp({ create: { width, height: top, channels: 3, background: '#808080' } }).composite(layers).jpeg({ quality: 90 }).toFile(resolve(ROOT, 'screenshots/round-9.jpg'));
  console.log(`${all.length} pictures; screenshots/round-9.jpg`);
}

// ---------- sheets ----------
async function tiles(sharp, keys, cw, ch, cols, bgs) {
  const rows = Math.ceil(keys.length / cols);
  const comps = [];
  for (const [b, bg] of bgs.entries()) {
    for (const [n, k] of keys.entries()) {
      const file = k === 'icon' ? resolve(ICONS, 'icon-192.png') : resolve(ASSETS, `${k}.webp`);
      if (!existsSync(file)) continue;
      const x = (n % cols) * cw;
      const y = (b * rows + Math.floor(n / cols)) * ch;
      const cell = await sharp({ create: { width: cw, height: ch, channels: 4, background: bg } })
        .composite([
          { input: await sharp(file).resize(cw - 6, ch - 22, { fit: 'inside' }).toBuffer(), gravity: 'north' },
          { input: Buffer.from(`<svg width="${cw}" height="18"><text x="4" y="13" font-size="12" font-family="Arial" fill="#fff">${k}</text></svg>`), gravity: 'south' },
        ]).png().toBuffer();
      comps.push({ input: cell, left: x, top: y });
    }
  }
  return sharp({ create: { width: cw * cols, height: ch * rows * bgs.length, channels: 4, background: '#000' } }).composite(comps);
}

const GREY = '#808080';
const BROWN = '#2e1d14';

async function sheet(keys) {
  const sharp = await loadSharp();
  const groups = {
    screen: [200, 376, 7], char: [200, 256, 8], mat: [110, 128, 9], wpn: [150, 168, 6], dgn: [300, 188, 3], icon: [200, 222, 1],
  };
  for (const [kind, [cw, ch, cols]] of Object.entries(groups)) {
    const ks = keys.filter((k) => T[k].kind === kind);
    if (!ks.length) continue;
    const bgs = ['char', 'mat', 'wpn'].includes(kind) ? [GREY, BROWN] : [GREY];
    const out = resolve(RAW, `sheet-${kind}.jpg`);
    await (await tiles(sharp, ks, cw, ch, Math.min(cols, ks.length), bgs)).flatten().jpeg({ quality: 85 }).toFile(out);
    console.log(out);
  }
}

async function overview(keys) {
  const sharp = await loadSharp();
  if (keys.length < Object.keys(T).length) return batchOverview(sharp, keys);
  const parts = [];
  for (const [kinds, cw, ch, cols] of [[['screen'], 228, 420, 7], [['char'], 160, 220, 10], [['mat'], 100, 116, 16], [['wpn'], 177, 190, 9], [['dgn', 'icon'], 266, 175, 6]]) {
    const ks = Object.keys(T).filter((k) => kinds.includes(T[k].kind));
    parts.push(await (await tiles(sharp, ks, cw, ch, cols, [BROWN])).png().toBuffer({ resolveWithObject: true }));
  }
  let top = 0;
  const comps = parts.map((p) => { const c = { input: p.data, left: 0, top }; top += p.info.height + 8; return c; });
  mkdirSync(resolve(ROOT, 'screenshots'), { recursive: true });
  await sharp({ create: { width: 1600, height: top, channels: 3, background: '#000' } })
    .composite(comps).jpeg({ quality: 85 }).toFile(resolve(ROOT, 'screenshots/art-layer-1.jpg'));
  console.log('screenshots/art-layer-1.jpg', top);
}

/** Overview of a filtered batch: `overview mat-salt ... bg-alchemy`, or `overview alchemy`. */
async function batchOverview(sharp, keys) {
  const items = await (await tiles(sharp, keys.filter((k) => T[k].kind === 'mat'), 160, 180, 7, [BROWN])).png().toBuffer({ resolveWithObject: true });
  const screens = await (await tiles(sharp, keys.filter((k) => T[k].kind === 'screen'), 400, 730, 1, [BROWN])).png().toBuffer({ resolveWithObject: true });
  await sharp({ create: { width: items.info.width + screens.info.width + 8, height: Math.max(items.info.height, screens.info.height), channels: 3, background: '#2e1d14' } })
    .composite([{ input: items.data, left: 0, top: 0 }, { input: screens.data, left: items.info.width + 8, top: 0 }])
    .jpeg({ quality: 88 }).toFile(resolve(ROOT, 'screenshots/art-alchemy.jpg'));
  console.log('screenshots/art-alchemy.jpg');
}

// ---------- list ----------
function list() {
  const lines = [
    '# Art list',
    '',
    'Generated from the table in `scripts/cut-art.mjs` (`node scripts/cut-art.mjs list`). Model: FLUX.2 klein 4B on Cloudflare Workers AI.',
    'Remake one picture: edit its seed or prompt in the table, then `node scripts/cut-art.mjs gen <key>`, `cut <key>`, `list`.',
    'Key: g = green background, m = magenta. A reference that is an asset key means that key\'s raw picture.',
    '',
    '| key | size | seed | key colour | reference | prompt |',
    '|---|---|---|---|---|---|',
    ...Object.entries(T).map(([k, t]) => `| ${k === 'icon' ? 'icon (public/icons)' : k} | ${SIZE[t.kind].join('x')} | ${t.seed} | ${t.key ?? ''} | ` +
      `${t.raw ?? (t.ref ?? []).join(', ')} | ${t.raw ? 'the owner-approved sample, resized' : t.prompt.replace(/\|/g, '/')} |`),
    '',
    `Cut from the owner's sheets (not in this table) by \`node scripts/cut-art.mjs round9\`: `
      + `${[...R9_ICONS.map(x => x.key), ...R9_HELPERS.flatMap(x => x.poses)].join(', ')}.`,
    '',
  ];
  mkdirSync(resolve(ROOT, 'docs'), { recursive: true });
  writeFileSync(resolve(ROOT, 'docs/art-list.md'), lines.join('\n'));
  console.log(`${Object.keys(T).length} rows`);
}

const [cmd, ...filters] = process.argv.slice(2);
const commands = { gen, cut, sheet, overview, list };
if (cmd === 'round9') await round9(filters);
else if (!commands[cmd]) { console.error('usage: cut-art.mjs gen|cut|sheet|overview|list [key|prefix* ...] | round9 [folder]'); process.exit(1); }
else await commands[cmd](filters.join() === 'alchemy' ? ALCHEMY : pick(filters));
