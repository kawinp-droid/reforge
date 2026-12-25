import Phaser from 'phaser';
import { BASE_MATERIALS, DUNGEONS, WEAPON_TYPES } from '../core/data';
import type { Quality, Recipe } from '../core/types';
import { fileUrl } from './fileUrl';
import { headSquare } from './heads';
import { ADVENTURERS, ALCHEMY, BELLOWS, CUTIN, CAST, GODDESS, HERO, SAD, SWING, VILLAGERS } from './poses';

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

export const ART_KEYS: string[] = [
  ...range(8).map(i => `intro-${i}`),
  'goddess-smile', 'goddess-proud', 'goddess-tease', 'hero', 'bg-shop', 'bg-forge',
  ...ADVENTURERS.flatMap((_, look) => [`adv-${look + 1}-ok`, `adv-${look + 1}-hurt`]),
  ...range(3).map(i => `villager-${i}`),
  // reagents and mixed materials come with the screens that show them (`lazyArt`)
  ...BASE_MATERIALS.map(m => `mat-${m.id}`),
  ...WEAPON_TYPES.flatMap(type => range(3).map(i => `wpn-${type}-${i}`)),
  ...DUNGEONS.map(d => `dgn-${d.id}`),
];

/** The smoke and bursts of light of the forge and the table, white and grey so that they take a tint. */
export const SMOKE_FX = range(4).map(i => `fx-smoke-${i}`);
export const ENERGY_FX = range(4).map(i => `fx-energy-${i}`);

/** The hero's forging poses and the cut-ins: not loaded at boot, the forge screens ask with `lazyArt`. */
export const POSE_KEYS: string[] = [...Object.values(HERO).flatMap(p => (p.fist ? [p.key, p.fist.key] : [p.key])), ...Object.values(CUTIN), ...BELLOWS.map((b) => b.key), ...Object.values(SWING).map(p => p.key), ...ENERGY_FX];

// The owner's figures, by who needs them; none is loaded at boot (the hurt portraits and goddess-tease are, above).
/** One adventurer's poses with their fist overlays; `look` is 0-based. */
export const advPoseKeys = (look: number): string[] => {
  const a = ADVENTURERS[look]!;
  return [a.win.key, a.win.fist.key, a.ask.key, a.ready.key, a.ready.fist.key, SAD[look]!.key];
};
export const VILLAGER_POSE_KEYS: string[] = VILLAGERS.flatMap((v) => [v.ask.key, v.happy.key]);
export const ALCHEMY_POSE_KEYS: string[] = [...Object.values(ALCHEMY).map((p) => p.key), ...Object.values(CAST).map((p) => p.key), ...SMOKE_FX, ...ENERGY_FX];
export const GODDESS_POSE_KEYS: string[] = Object.values(GODDESS).map((p) => p.key).filter((k) => !ART_KEYS.includes(k));

/** The one place a picture's address is built. */
export const artUrl = (key: string): string => fileUrl(`assets/${key}.webp`);

const MISSING = 'art-missing';
const missing = new Set<string>();
export const artFailed = (key: string): void => void missing.add(key);

/** The texture to draw for a picture: a plain drawn shape when it did not load. */
export const art = (key: string): string => (missing.has(key) ? MISSING : key);

/** Fetches pictures a screen needs and boot did not; call from `preload`. */
export function lazyArt(scene: Phaser.Scene, keys: string[]): void {
  const wanted = keys.filter(key => !scene.textures.exists(key) && !missing.has(key));
  if (!wanted.length) return;
  const failed = (file: Phaser.Loader.File) => artFailed(file.key);
  scene.load.on('loaderror', failed);
  scene.load.once('complete', () => scene.load.off('loaderror', failed));
  for (const key of wanted) scene.load.image(key, artUrl(key));
}

export const matKeys = (ids: string[]): string[] => ids.map(id => `mat-${id}`);

/** Material tiers 1-5: plain, green, blue, violet, gold. */
export const TIER_COLOR = [0xd8d2c4, 0x86e06a, 0x58c4ff, 0xc98bff, 0xffc93a];

/** Textures drawn in code. */
export function makeShapes(scene: Phaser.Scene): void {
  if (scene.textures.exists(MISSING)) return;
  const g = scene.make.graphics({}, false);
  g.fillStyle(0x4a3426).fillRoundedRect(4, 4, 120, 120, 24);
  g.lineStyle(6, 0xc9974a).strokeRoundedRect(4, 4, 120, 120, 24);
  g.lineBetween(36, 36, 92, 92).lineBetween(92, 36, 36, 92);
  g.generateTexture(MISSING, 128, 128);
  g.destroy();

  // soft round light, for sparks, steam and glows
  const dot = scene.textures.createCanvas('fx-dot', 64, 64)!;
  const ctx = dot.getContext();
  const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(0.45, 'rgba(255,255,255,0.65)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  dot.refresh();
}

/** Scales a picture to fit inside a box, keeping its shape. */
export function fit<T extends Phaser.GameObjects.Image>(img: T, w: number, h: number = w): T {
  img.setScale(Math.min(w / img.width, h / img.height));
  return img;
}

/** A full-screen backdrop, cropped to fill. */
export function cover(scene: Phaser.Scene, key: string, dim = 0): Phaser.GameObjects.Image {
  const { width, height } = scene.scale;
  const img = scene.add.image(width / 2, height / 2, art(key));
  img.setScale(Math.max(width / img.width, height / img.height));
  if (dim > 0) scene.add.rectangle(width / 2, height / 2, width, height, 0x140c09, dim);
  return img;
}

export const portraitKey = (look: number, hurt = false): string => `adv-${look + 1}-${hurt ? 'hurt' : 'ok'}`;

const METAL_TINT: Record<string, number> = {
  copper: 0xf0a070, iron: 0xd4d8dc, blacksteel: 0x8d93a6, ember: 0xff9472, frost: 0xa8e4ff,
  silver: 0xffffff, mithril: 0xb4f5e4, dragon: 0xe0707a,
};
export const ELEMENT_COLOR = { fire: 0xff6a2a, ice: 0x6fd8ff, holy: 0xffe27a, poison: 0x8dea4a } as const;

const SHAPE: Record<Quality, 1 | 2 | 3> = { rough: 1, normal: 1, good: 2, superb: 2, masterpiece: 3 };

/** Better forging gives a finer shape; the metal gives the colour. */
export const weaponKey = (r: Pick<Recipe, 'type'>, quality: Quality = 'normal'): string => `wpn-${r.type}-${SHAPE[quality]}`;
export const metalTint = (metal: string): number => METAL_TINT[metal] ?? 0xffffff;

/** A weapon picture in its metal's colour, with a glow behind it when it has an element. */
export function weaponPic(
  scene: Phaser.Scene, x: number, y: number, size: number, r: Recipe, quality: Quality = 'normal', element: keyof typeof ELEMENT_COLOR | null = null,
): Phaser.GameObjects.Container {
  const parts: Phaser.GameObjects.GameObject[] = [];
  if (element) parts.push(scene.add.image(0, 0, 'fx-dot').setDisplaySize(size * 1.35, size * 1.35).setTint(ELEMENT_COLOR[element]).setAlpha(0.6));
  parts.push(fit(scene.add.image(0, 0, art(weaponKey(r, quality))), size).setTint(metalTint(r.metal)));
  return scene.add.container(x, y, parts);
}

/**
 * Head and shoulders of a standing portrait, `size` square (or a disc of that width). Each is cut once
 * into a picture of its own, by where its head is (`heads.ts`).
 */
export function thumb(scene: Phaser.Scene, x: number, y: number, size: number, key: string, round = false): Phaser.GameObjects.Image {
  const source = art(key);
  const square = headSquare(key);
  if (source !== key || !square) return scene.add.image(x, y, source).setDisplaySize(size, size);
  const made = `head:${key}:${size}${round ? ':round' : ''}`;
  if (!scene.textures.exists(made)) {
    const canvas = scene.textures.createCanvas(made, size, size)!;
    const ctx = canvas.getContext();
    ctx.beginPath();
    if (round) ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    else ctx.roundRect(0, 0, size, size, Math.min(8, size / 8));
    ctx.clip();
    // a disc cuts its corners: draw the head a little smaller inside it
    const scale = size / (square.side * (round ? 1.12 : 1));
    const img = scene.textures.get(key).getSourceImage() as HTMLImageElement;
    const left = size / 2 - (square.x + square.side / 2) * scale;
    const top = (size - square.side * scale) * 0.35 - square.y * scale;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, left, top, img.width * scale, img.height * scale);
    canvas.refresh();
  }
  return scene.add.image(x, y, made);
}
