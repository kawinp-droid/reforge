import Phaser from 'phaser';
import type { Recipe } from '../../core/types';
import { weaponElement } from '../../core/craft';
import { art, metalTint, weaponKey } from '../../view/art';
import { Actor } from '../../view/fx/Actor';
import { Fire } from '../../view/fx/Fire';
import { Fx } from '../../view/fx/Fx';
import { forgePalette, hammerBox, setBackdrop, wearing, withHammer } from '../../view/forgeSet';
import { mix, paletteOf, type Palette } from '../../view/fx/palette';
import { cutOut, liftFlame, paint } from '../../view/fx/textures';
import { BELLOWS, HAMMER_BOX, HERO, SWING, type HeroPose } from '../../view/poses';
import { Metal } from './metal';

/** The metal lies this far right of the middle of the anvil, clear of the smith. */
export const METAL_DX = 30;

/** What lies behind what. */
export const LAYER = { fire: 1, paper: 1.5, hero: 2, ledge: 2.3, bellows: 2.5, anvil: 3, metal: 4, hammer: 4.5, ring: 6, fx: 10, words: 20, hud: 30, cutin: 40 } as const;

// ---- places in the painted forge (public/assets/bg-forge.webp, 720x1280) ----
export const ANVIL: [number, number][] = [
  [145, 632], [150, 626], [505, 626], [584, 632], [590, 638], [589, 656], [513, 697], [478, 716], [452, 742], [441, 768], [446, 787], [452, 799], [478, 800],
  [505, 806], [521, 818], [520, 850], [524, 960], [531, 1010], [541, 1034], [540, 1046], [520, 1062], [480, 1088], [440, 1090], [400, 1106], [360, 1108], [330, 1098],
  [262, 1092], [250, 1074], [215, 1056], [192, 1046], [184, 1032], [196, 1000], [206, 920], [205, 822], [222, 806], [262, 797], [280, 790], [290, 776], [290, 762],
  [268, 732], [230, 706], [152, 662], [146, 654],
];
export const ANVIL_X = 367;
export const ANVIL_TOP = 634;
const FLAME = { x: 225, y: 205, w: 275, h: 425 };
/** His poses in the forge: `strike` is the hammer on the metal, with three more moments of the swing around it. */
export type ForgerPose = HeroPose | 'top' | 'half' | 'rebound';
export const FORGER = { ...HERO, strike: SWING.impact, top: SWING.top, half: SWING.half, rebound: SWING.rebound };

/** The flame of an element, lifted off the painted forge. */
export function flameTexture(scene: Phaser.Scene, element: ReturnType<typeof weaponElement>): string {
  const key = `fx-flame-${element ?? 'none'}`;
  return liftFlame(scene, key, 'bg-forge', FLAME, paletteOf(element)) ? key : 'fx-dot';
}

/** The painted forge, bigger than the screen so it can shake, with its anvil where we want it. Its fire is put out. */
export function forgeBackdrop(scene: Phaser.Scene, anvilX: number, anvilY: number, scale: number): { x: (px: number) => number; y: (py: number) => number } {
  const x0 = anvilX - ANVIL_X * scale;
  const y0 = anvilY - ANVIL_TOP * scale;
  const key = art(setBackdrop(wearing()));
  const bg = scene.add.image(x0, y0, key).setOrigin(0);
  bg.setDisplaySize(720 * scale, 1280 * scale);
  // the wall goes on above, as in a mirror
  if (y0 > -30) scene.add.image(x0, y0 + 2, key).setOrigin(0, 1).setDisplaySize(720 * scale, 1280 * scale).setFlipY(true);
  const x = (px: number) => x0 + px * scale;
  const y = (py: number) => y0 + py * scale;
  const hole = paint(scene, 'fx-hole', 128, 128, ctx => {
    const fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, 'rgba(34,17,14,1)');
    fade.addColorStop(0.7, 'rgba(34,17,14,0.97)');
    fade.addColorStop(1, 'rgba(34,17,14,0)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 128, 128);
  });
  scene.add.image(x(362), y(470), hole).setDisplaySize(330 * scale, 640 * scale);
  return { x, y };
}

/** A hearth of stone blocks, from beyond the left edge to `right`, its slab at `top`. `color`: all of it in one. */
export function drawHearth(g: Phaser.GameObjects.Graphics, right: number, top: number, color?: number): void {
  const left = -90;
  const INK_LINE = 0x140a0c;
  const v = (x: number, y: number) => new Phaser.Math.Vector2(x, y);
  const foot = top + 262;
  if (color !== undefined) {
    g.fillStyle(color).fillRect(left, top, right - left, foot - top);
    return;
  }
  g.fillStyle(INK_LINE).fillRect(left, top - 5, right - left + 5, foot - top + 12);
  // rows of blocks, warmer and lighter towards the fire
  const rows = [[top + 64, 62], [top + 130, 64], [top + 198, 62]];
  rows.forEach(([y, h], r) => {
    let x = left - r * 57;
    for (let i = 0; x < right; i++) {
      const w = 104 + ((i * 47 + r * 31) % 58);
      const a = Math.max(left, x) + 3;
      const b = Math.min(right, x + w) - 3;
      x += w;
      if (b - a < 10) continue;
      const warm = Phaser.Math.Clamp((a + b) / 2 / 420, 0, 1) * (1 - r * 0.22);
      const base = mix(0x37343f, 0x7d4a34, warm);
      const chip = 4 + ((i * 13 + r * 7) % 7);
      g.fillStyle(mix(base, 0x000000, 0.28)).fillPoints([v(a, y + chip), v(a + chip, y), v(b - 4, y + 1), v(b, y + 6), v(b - 1, y + h - chip), v(b - chip, y + h - 3), v(a + 5, y + h - 2), v(a + 1, y + h - 8)], true);
      g.fillStyle(base).fillPoints([v(a + 3, y + chip), v(a + chip + 2, y + 3), v(b - 6, y + 4), v(b - 9, y + h - 15), v(a + 8, y + h - 12)], true);
      g.lineStyle(3, mix(base, 0xffd9a0, 0.35), 0.8).lineBetween(a + chip + 4, y + 4, b - 12, y + 5);
      if ((i + r) % 3 === 0) g.lineStyle(3, INK_LINE, 0.7).strokePoints([v(a + 34, y + 8), v(a + 44, y + 20), v(a + 39, y + 33)]);
    }
  });
  // the slab: its worn top, then its front edge
  g.fillStyle(0x57505a).fillRect(left, top, right - left, 26);
  g.fillStyle(0x8a6250, 0.75).fillPoints([v(right - 210, top), v(right, top), v(right, top + 26), v(right - 150, top + 26)], true);
  g.fillStyle(0xb98a66, 0.55).fillPoints([v(right - 90, top), v(right, top), v(right, top + 26), v(right - 50, top + 26)], true);
  g.fillStyle(INK_LINE).fillRect(left, top + 26, right - left + 5, 36);
  for (let i = 0, x = left; x < right; i++) {
    const w = 168 + (i % 2) * 40;
    const b = Math.min(right, x + w) - 3;
    const base = mix(0x474350, 0x8c5238, Phaser.Math.Clamp((x + w / 2) / 420, 0, 1));
    g.fillStyle(base).fillRect(x + 2, top + 30, b - x - 2, 25).fillStyle(mix(base, 0xffd9a0, 0.35)).fillRect(x + 6, top + 30, b - x - 12, 4);
    g.lineStyle(3, INK_LINE, 0.6).lineBetween(b, top + 3, b - 8, top + 26);
    x += w;
  }
}

/** The forge as the minigame sees it: fire, hero, bellows, anvil and metal, and the clock their picture runs on. */
export class Stage {
  readonly fx: Fx;
  readonly fire: Fire;
  readonly hero: Actor<ForgerPose>;
  readonly metal: Metal;
  readonly palette: Palette;
  readonly element: ReturnType<typeof weaponElement>;
  /** The middle of the anvil's top. */
  readonly anvilX: number;
  readonly anvilY: number;
  readonly scale: number;
  readonly bellows: Phaser.GameObjects.Image;
  readonly anvil: Phaser.GameObjects.Image | null = null;
  private ledge: Phaser.GameObjects.Graphics;
  private dark: Phaser.GameObjects.Image;
  private emberIn = 0;

  constructor(readonly scene: Phaser.Scene, recipe: Recipe) {
    const { width, height } = scene.scale;
    this.element = weaponElement(recipe);
    this.palette = forgePalette(this.element);
    const tall = Phaser.Math.Clamp((height - 1280) / 320, 0, 1);
    this.anvilX = width / 2 + 66;
    this.anvilY = Math.round(height * 0.55 + 92);
    this.scale = 1.2 + tall * 0.06;
    this.fx = new Fx(scene, LAYER.fx, LAYER.paper);
    const at = forgeBackdrop(scene, this.anvilX, this.anvilY, this.scale);
    this.fire = new Fire(scene, at.x(362), at.y(640), 300 * this.scale, 440 * this.scale, flameTexture(scene, this.element), this.palette, LAYER.fire, 0.5);
    const poses = withHammer(scene, FORGER);
    this.hero = new Actor<ForgerPose>(scene, poses, 'idle', 1, LAYER.hero, 190, this.anvilY + 62);
    this.hero.over('strike', hammerBox(poses.strike, HAMMER_BOX), LAYER.hammer);
    this.hero.legsOn(210, { quench: 0.6 });
    this.ledge = scene.add.graphics();
    this.wall(this.anvilX - 130, LAYER.ledge);
    this.hero.lightColor = 0xffe6c4;
    const open = BELLOWS[1];
    this.bellows = scene.add.image(-78, this.anvilY + 292, art(open.key)).setOrigin(0, 1).setDepth(LAYER.bellows);
    this.squeeze(true);
    const anvil = `fx-anvil${wearing() && `@${wearing()}`}`;
    if (cutOut(scene, anvil, setBackdrop(wearing()), ANVIL)) {
      this.anvil = scene.add.image(at.x(0), at.y(0), anvil).setOrigin(0).setScale(this.scale).setDepth(LAYER.anvil);
    }
    this.metal = new Metal(scene, art(weaponKey(recipe)), metalTint(recipe.metal), this.anvilX + METAL_DX, this.anvilY - 14, 440, LAYER.metal, this.palette.mid);
    this.dark = scene.add.image(width / 2, height / 2, 'fx-vignette').setDisplaySize(width * 1.12, height * 1.12).setDepth(LAYER.ring - 0.5).setAlpha(0.9);
  }

  /** The stone hearth he works behind, from beyond the left edge to `right`. The bellows stand before it. */
  wall(right: number, depth: number, color?: number): void {
    drawHearth(this.ledge.clear().setDepth(depth), right, this.anvilY + 22, color);
    this.right = right;
  }
  private right = 0;

  squeeze(down: boolean): void {
    const b = BELLOWS[down ? 1 : 0];
    this.bellows.setTexture(art(b.key)).setDisplaySize(b.w * 1.36, b.h * 1.36);
  }

  /** Black figures on white paper. */
  readonly ink = (on: boolean): void => {
    this.hero.ink(on);
    this.wall(this.right, this.ledge.depth, on ? 0x000000 : undefined);
    this.metal.ink(on);
    for (const it of [this.bellows, this.anvil]) if (on) it?.setTintFill(0x000000); else it?.clearTint();
    this.dark.setVisible(!on);
  };

  /** Moves the picture; `dt` is the time that really passed. */
  update(dt: number): void {
    const seen = this.fx.update(dt);
    this.fire.update(seen);
    this.hero.light = 0.6 + this.fire.light * 0.45;
    this.hero.update(seen);
    this.metal.update(seen);
    this.emberIn -= seen;
    if (this.emberIn <= 0) {
      this.emberIn = 260 - Math.min(200, this.fire.light * 150);
      this.fx.embers(this.anvilX, this.anvilY - 60, 1, this.palette, 150, 280);
    }
  }
}
