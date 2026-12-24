import type Phaser from 'phaser';
import { ownedSets, type ForgeSet } from '../core/stories';
import type { Element } from '../core/types';
import { getState } from '../store';
import { paletteOf, type Palette } from './fx/palette';
import { paint } from './fx/textures';
import type { HeroPic } from './poses';
import { KITS, type Kit } from './storyPics';
import { INK, dressUi, onShutdown } from './ui';

/** A set's own fire (for a weapon without an element) and the ink that reads on its button. */
const LOOK: Record<ForgeSet, { palette: Palette; ink: string }> = {
  village: { palette: { core: 0xfff6d0, hot: 0xffd257, mid: 0xf0982a, deep: 0x6a3208 }, ink: INK.dark },
  ice: { palette: { core: 0xf4ffff, hot: 0xa8f0ff, mid: 0x48b4ff, deep: 0x12306e }, ink: INK.cream },
  dragon: { palette: { core: 0xfff0b8, hot: 0xff9a30, mid: 0xf0401c, deep: 0x5c0c10 }, ink: INK.cream },
  moon: { palette: { core: 0xffffff, hot: 0xd8d4ff, mid: 0x8f86f0, deep: 0x2a2258 }, ink: INK.dark },
  dwarf: { palette: { core: 0xfffbe0, hot: 0xffd24a, mid: 0xff7a1a, deep: 0x5e1a08 }, ink: INK.dark },
};

const PARTS = ['hammer', 'ring', 'target', 'gauge', 'panel', 'button'] as const;
export type SetPart = (typeof PARTS)[number];

export const setPart = (set: ForgeSet, part: SetPart): string => `set-${set}-${part}`;
/** The painted forge of a set; '' is the first one, which came with the game. */
export const setBackdrop = (set: '' | ForgeSet): string => (set ? `bg-forge-${set}` : 'bg-forge');
/** What a screen that wears a set asks for in its `preload`. */
export const setArt = (set: '' | ForgeSet): string[] => (set ? [setBackdrop(set), ...PARTS.map(p => setPart(set, p))] : []);
export const setKit = (set: ForgeSet): Kit => KITS[set];

/** The set the player uses. */
export const chosenSet = (): '' | ForgeSet => ownedSets(getState()).find(x => x === getState().forgeSet) ?? '';

let worn: '' | ForgeSet = '';
let turn = 0;

/** The set this screen wears; '' while a picture of it is missing, so that it is never half worn. */
export const wearing = (): '' | ForgeSet => worn;

/** A forging screen puts the set on, first thing in its `create`, and takes it off when it closes. */
export function wearSet(scene: Phaser.Scene, set = chosenSet()): void {
  worn = set && KITS[set] && setArt(set).every(key => scene.textures.exists(key)) ? set : '';
  // the smith's pictures with another set's hammer are not needed any more
  for (const key of scene.textures.getTextureKeys()) if (/^hero-.*@/.test(key) && !key.endsWith(`@${worn}`)) scene.textures.remove(key);
  dressUi(worn ? { name: worn, ink: LOOK[worn].ink, panel: setPart(worn, 'panel'), button: setPart(worn, 'button') } : null);
  const mine = ++turn;
  onShutdown(scene, () => {
    if (mine !== turn) return;
    worn = '';
    dressUi(null);
  });
}

/** The colour of the sparks: an element shows its own, everything else the set's. */
export const forgePalette = (element: Element | null): Palette => (element || !worn ? paletteOf(element) : LOOK[worn].palette);
export const setPalette = (set: '' | ForgeSet): Palette => (set ? LOOK[set].palette : paletteOf(null));

/**
 * The hammer that is painted into the smith's pictures: the outline of its head, its middle, which way the handle
 * leaves it (degrees clockwise from right), and how tall another head must be to cover it. Pixels of the picture.
 */
const HEADS: Record<string, { old: [number, number][]; x: number; y: number; angle: number; tall: number; /** The low edge of the new head. */ face?: number }> = {
  'hero-idle': { old: [[297, 218], [342, 203], [393, 290], [381, 320], [338, 335], [323, 331], [286, 247]], x: 340, y: 268, angle: 162, tall: 140 },
  'hero-windup': { old: [[168, 106], [198, 77], [228, 76], [252, 104], [278, 160], [254, 190], [220, 196], [168, 122]], x: 224, y: 136, angle: 143, tall: 128 },
  'hero-charge': { old: [[0, 386], [18, 369], [54, 365], [72, 440], [54, 464], [18, 467]], x: 34, y: 416, angle: -9, tall: 106 },
  'hero-swing-top': { old: [[114, 0], [174, 4], [198, 34], [164, 140], [98, 132], [76, 100]], x: 138, y: 68, angle: 15, tall: 152 },
  'hero-swing-half': { old: [[519, 380], [560, 337], [594, 342], [632, 390], [652, 436], [614, 476], [582, 476]], x: 588, y: 408, angle: 140, tall: 162 },
  'hero-swing-impact': { old: [[552, 641], [580, 632], [638, 649], [632, 692], [617, 762], [594, 778], [532, 759]], x: 586, y: 705, angle: 194, tall: 150, face: 778 },
  'hero-swing-rebound': { old: [[482, 380], [527, 336], [557, 340], [596, 390], [622, 434], [582, 476], [550, 476]], x: 552, y: 408, angle: 140, tall: 162 },
};
/** Room around the picture for the larger head; none below, where the figure is drawn on downwards. */
const PAD = 40;

/** The smith's pictures with the hammer of the set he works with. The table keeps its measure on the screen. */
export function withHammer<K extends string>(scene: Phaser.Scene, poses: Record<K, HeroPic>): Record<K, HeroPic> {
  if (!worn) return poses;
  const kit = KITS[worn].hammer;
  const ham = scene.textures.get(setPart(worn, 'hammer')).getSourceImage() as HTMLImageElement;
  const out = { ...poses };
  for (const name in poses) {
    const p = poses[name];
    const head = HEADS[p.key];
    if (!head || !scene.textures.exists(p.key)) continue;
    const key = `${p.key}@${worn}`;
    const [w, h] = [p.w + PAD * 2, p.h + PAD];
    paint(scene, key, w, h, ctx => {
      ctx.translate(PAD, PAD);
      ctx.drawImage(scene.textures.get(p.key).getSourceImage() as HTMLImageElement, 0, 0, p.w, p.h);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      head.old.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      const k = head.tall / kit.h;
      ctx.translate(head.x, head.y);
      ctx.rotate((head.angle * Math.PI) / 180);
      // turned right round it would be lit from below
      ctx.scale(k, Math.abs(head.angle) > 90 ? -k : k);
      // the head, its collar and the first of its handle, which meets the painted one
      const cut = kit.head * 1.5;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(ham, 0, 0, cut, kit.h, -kit.head / 2, -kit.y, cut, kit.h);
    });
    const at = (v: number | undefined, size: number, all: number) => (v === undefined ? undefined : (v * size + PAD) / all);
    out[name] = { ...p, key, w, h, footX: at(p.footX, p.w, w)!, footY: at(p.footY, p.h, h)!, handX: at(p.handX, p.w, w), handY: at(head.face ? head.face / p.h : p.handY, p.h, h) };
  }
  return out;
}

/** Where the head is in the impact picture made above (0-1). */
export function hammerBox(p: HeroPic, first: { x: number; y: number; w: number; h: number }): typeof first {
  const head = HEADS['hero-swing-impact'];
  if (!p.key.includes('@')) return first;
  const half = head.tall * 0.6;
  // up to where the handle leaves it
  return { x: (head.x - 52 + PAD) / p.w, y: (head.y - half + PAD) / p.h, w: (52 + PAD * 1.6) / p.w, h: (half * 2) / p.h };
}
