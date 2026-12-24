import Phaser from 'phaser';
import type { Element, WeaponType } from '../../core/types';
import { art, metalTint, weaponKey } from '../../view/art';
import { Fire } from '../../view/fx/Fire';
import type { Fx } from '../../view/fx/Fx';
import { forgePalette } from '../../view/forgeSet';
import { type Palette, mix } from '../../view/fx/palette';
import { paint } from '../../view/fx/textures';
import { flameTexture } from './stage';

/** What the pot shows: how many materials are in, and what they make. */
export interface Brew { type: WeaponType; metal: string | null; count: number; element: Element | null }

const POT = { w: 280, h: 190, rim: 40, rx: 116, ry: 28 };
const DEPTH = { fire: 1, back: 2, melt: 2.1, flame: 2.2, weapon: 2.4, falling: 2.6, front: 3 } as const;
const HOP_MS = 120;
const FLY_MS = 320;

/** The side of the pot, from the middle of its rim down: wide belly, narrow foot. */
function belly(ctx: CanvasRenderingContext2D): void {
  const { w, h, rim, rx, ry } = POT;
  const m = w / 2;
  ctx.beginPath();
  ctx.moveTo(m - rx - 12, rim);
  ctx.bezierCurveTo(m - rx - 18, rim + 74, m - rx + 26, h - 12, m - 62, h - 6);
  ctx.lineTo(m + 62, h - 6);
  ctx.bezierCurveTo(m + rx - 26, h - 12, m + rx + 18, rim + 74, m + rx + 12, rim);
  ctx.ellipse(m, rim, rx + 12, ry + 8, 0, 0, Math.PI);
  ctx.closePath();
}

function potTextures(scene: Phaser.Scene): void {
  const { w, h, rim, rx, ry } = POT;
  const m = w / 2;
  paint(scene, 'pot-back', w, h, ctx => {
    ctx.fillStyle = '#1b1210';
    ctx.beginPath();
    ctx.ellipse(m, rim, rx + 14, ry + 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#6d625c';
    ctx.stroke();
  });
  paint(scene, 'pot-front', w, h, ctx => {
    belly(ctx);
    const side = ctx.createLinearGradient(0, 0, w, 0);
    side.addColorStop(0, '#2a211f');
    side.addColorStop(0.28, '#6b5d56');
    side.addColorStop(0.45, '#4a3e3a');
    side.addColorStop(1, '#17100f');
    ctx.fillStyle = side;
    ctx.fill();
    ctx.save();
    ctx.clip();
    // heat from the fire below
    const heat = ctx.createRadialGradient(m, h + 10, 10, m, h + 10, 130);
    heat.addColorStop(0, 'rgba(255,120,40,0.85)');
    heat.addColorStop(1, 'rgba(255,90,20,0)');
    ctx.fillStyle = heat;
    ctx.fillRect(0, 0, w, h);
    // an iron band with rivets, and hammer marks
    ctx.lineWidth = 20;
    ctx.strokeStyle = '#241a18';
    ctx.beginPath();
    ctx.ellipse(m, rim + 42, rx + 10, ry + 12, 0, 0, Math.PI);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(214,190,160,0.5)';
    ctx.beginPath();
    ctx.ellipse(m, rim + 33, rx + 10, ry + 12, 0, 0, Math.PI);
    ctx.stroke();
    for (const a of [0.18, 0.34, 0.5, 0.66, 0.82]) {
      const x = m + Math.cos(Math.PI * a) * (rx + 4);
      const y = rim + 42 + Math.sin(Math.PI * a) * (ry + 12);
      ctx.fillStyle = '#c99a4c';
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, 7);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,240,200,0.8)';
      ctx.beginPath();
      ctx.arc(x - 1.5, y - 2, 2.2, 0, 7);
      ctx.fill();
    }
    ctx.restore();
    belly(ctx);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#120b09';
    ctx.stroke();
    // the near lip, thick and lit from above
    ctx.lineWidth = 13;
    ctx.strokeStyle = '#8b7b70';
    ctx.beginPath();
    ctx.ellipse(m, rim, rx + 8, ry + 5, 0, 0, Math.PI);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#e4cfae';
    ctx.beginPath();
    ctx.ellipse(m, rim - 4, rx + 9, ry + 5, 0, 0.1, Math.PI - 0.1);
    ctx.stroke();
  });
  paint(scene, 'pot-melt', 256, 72, (ctx, cw, ch) => {
    const glow = ctx.createRadialGradient(cw / 2, cw / 2, 0, cw / 2, cw / 2, cw / 2);
    glow.addColorStop(0, '#ffffff');
    glow.addColorStop(0.65, '#e8e8e8');
    glow.addColorStop(1, '#8a8a8a');
    ctx.scale(1, ch / cw);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cw / 2, cw / 2, cw / 2, 0, 7);
    ctx.fill();
  });
}

/** The pot on the bench: fire under it, the mix in it, and the weapon-to-be hanging in the flames over it. */
export class Crucible {
  readonly rimY: number;
  private pot: Phaser.GameObjects.Image[];
  private melt: Phaser.GameObjects.Image;
  private under!: Fire;
  private over!: Fire;
  private halo: Phaser.GameObjects.Image;
  private shape: Phaser.GameObjects.Image;
  private shine: Phaser.GameObjects.Image;
  private element: Element | null | undefined;
  private squash = 0;
  private squashAt = 0;
  private slosh = 0;
  private clock = 0;
  private emberIn = 0;
  private brew: Brew;
  private readonly weaponY: number;
  private readonly weaponSize: number;

  /** `floorY`: where the pot stands. `room`: the height free above that. */
  constructor(private scene: Phaser.Scene, private fx: Fx, readonly x: number, private floorY: number, private room: number, brew: Brew) {
    potTextures(scene);
    this.brew = brew;
    this.rimY = floorY - POT.h + POT.rim;
    const top = floorY - room;
    this.weaponSize = Math.min(330, (this.rimY - top) * 0.98);
    this.weaponY = this.rimY - 14 - this.weaponSize * 0.48;
    const part = (key: string, depth: number) => scene.add.image(x, floorY, key).setOrigin(0.5, 1).setDepth(depth);
    this.pot = [part('pot-back', DEPTH.back), part('pot-front', DEPTH.front)];
    this.melt = scene.add.image(x, this.rimY + 5, 'pot-melt').setDepth(DEPTH.melt);
    this.halo = scene.add.image(x, this.weaponY, 'fx-dot').setBlendMode('ADD').setDepth(DEPTH.weapon - 0.05);
    this.shape = scene.add.image(x, this.weaponY, art(weaponKey(brew))).setDepth(DEPTH.weapon);
    this.shine = scene.add.image(x, this.weaponY, art(weaponKey(brew))).setDepth(DEPTH.weapon + 0.01).setBlendMode('ADD');
    this.show(brew);
  }

  get palette(): Palette {
    return forgePalette(this.brew.element);
  }

  /** The middle of the weapon-to-be. */
  get heart(): { x: number; y: number } {
    return { x: this.x, y: this.weaponY };
  }

  show(brew: Brew): void {
    this.brew = brew;
    if (this.element !== brew.element) {
      this.element = brew.element;
      this.under?.destroy();
      this.over?.destroy();
      const key = flameTexture(this.scene, brew.element);
      this.under = new Fire(this.scene, this.x, this.floorY + 8, 330, 230, key, this.palette, DEPTH.fire, 0.7);
      this.over = new Fire(this.scene, this.x, this.rimY + 12, 200, (this.rimY - this.floorY + this.room) * 1.08, key, this.palette, DEPTH.flame, 0.3);
    }
    this.over.power = [0.12, 0.42, 0.66, 0.92][brew.count];
    this.melt.setTint(brew.count ? mix(this.palette.mid, this.palette.core, 0.18 + brew.count * 0.16) : 0x4a2a1e);
    const key = art(weaponKey(brew));
    const size = this.weaponSize / Math.max(this.shape.setTexture(key).width, this.shape.height);
    this.shape.setScale(size);
    this.shine.setTexture(key).setScale(size);
    if (brew.count === 3) this.shape.clearTint().setTint(metalTint(brew.metal!)).setAlpha(1);
    // a shadow in the fire first, then glowing lines, then the thing itself
    else this.shape.setTintFill(brew.count ? mix(this.palette.deep, this.palette.hot, brew.count * 0.42) : 0x120a08).setAlpha([0.5, 0.62, 0.85][brew.count]);
    this.shine.setTintFill(this.palette.hot);
    this.halo.setTint(this.palette.mid).setDisplaySize(this.weaponSize * 1.35, this.weaponSize * 1.35);
  }

  /** Throws a picture from the shelf into the pot; `landed` when it goes under. */
  drop(key: string, x: number, y: number, size: number, landed: () => void): void {
    const img = this.scene.add.image(x, y, key).setDepth(30);
    const base = size / Math.max(img.width, img.height);
    img.setScale(base);
    const from = { x, y: y - 46 };
    const peak = Math.min(this.rimY - 190, y - 260);
    const side = Math.sign(x - this.x) || 1;
    this.scene.tweens.chain({
      targets: img,
      tweens: [
        // gathers itself, then leaps
        { scaleX: base * 1.25, scaleY: base * 0.72, duration: 50, ease: 'Quad.easeOut' },
        { scaleX: base * 0.86, scaleY: base * 1.24, y: from.y, duration: HOP_MS - 50, ease: 'Quad.easeOut' },
      ],
      onComplete: () => {
        const p = { k: 0 };
        this.scene.tweens.add({
          targets: p, k: 1, duration: FLY_MS, ease: 'Sine.easeIn',
          onUpdate: () => {
            const k = p.k;
            const ry = (1 - k) * (1 - k) * from.y + 2 * k * (1 - k) * (2 * peak - (from.y + this.rimY) / 2) + k * k * (this.rimY + 46);
            img.setPosition(Phaser.Math.Linear(from.x, this.x, 1 - (1 - k) ** 1.6), ry).setRotation(-side * k * 5.2).setScale(base * (1 - 0.18 * k));
            if (k > 0.7) img.setDepth(DEPTH.falling);
            this.fx.embers(img.x, img.y, 1, this.palette, 26, 40);
          },
          onComplete: () => {
            img.destroy();
            landed();
            this.splash();
          },
        });
      },
    });
  }

  private splash(): void {
    const p = this.palette;
    const y = this.rimY;
    this.squash = 1;
    this.squashAt = 0;
    this.slosh = 1;
    this.over.surge(0.75);
    this.under.surge(0.5);
    this.fx.hitStop(34);
    this.fx.punch(this.x, y, 0.022);
    this.fx.shake(5);
    this.fx.shockRing(this.x, y, 190, p.hot, { squash: 0.3, life: 320 });
    this.fx.sparks(this.x, y, 26, p, { spread: 74, speed: 860, size: 0.7 });
    this.fx.embers(this.x, y - 10, 10, p, 170, 420);
    this.fx.puffs(this.x, y - 6, 3, mix(p.core, 0xffffff, 0.4), { width: 120, up: 120, out: 90, size: 0.55, life: 420, alpha: 0.14 });
    this.jolt();
  }

  /** The shape in the fire leaps up and settles. */
  jolt(): void {
    this.scene.tweens.killTweensOf([this.shape, this.shine]);
    const base = this.weaponSize / Math.max(this.shape.width, this.shape.height);
    for (const it of [this.shape, this.shine]) {
      this.scene.tweens.add({ targets: it, scale: { from: base * 1.22, to: base }, duration: 380, ease: 'Back.easeOut' });
    }
  }

  /** Everything bursts out; the scene dives in after it. */
  burst(): void {
    const p = this.palette;
    this.squash = 1.8;
    this.squashAt = 0;
    this.over.power = 1.4;
    this.over.surge(1.2);
    this.under.surge(1);
    this.fx.impact(this.x, this.rimY, { power: 1.1, palette: p });
    this.fx.sparks(this.x, this.rimY, 40, p, { spread: 110, speed: 1500, size: 0.9 });
  }

  update(dt: number): void {
    this.clock += dt;
    const t = this.clock / 1000;
    this.under.update(dt);
    this.over.update(dt);
    // the pot is heavy: it gives, bounces twice and stands
    this.squashAt += dt;
    const give = this.squash * Math.exp(-this.squashAt / 110) * Math.cos(this.squashAt / 34);
    for (const it of this.pot) it.setScale(1 + give * 0.05, 1 - give * 0.075);
    this.slosh *= Math.exp(-dt / 260);
    const wave = Math.sin(t * 19) * this.slosh;
    this.melt.setDisplaySize(POT.rx * 2 - 4 + Math.sin(t * 2.6) * 3, POT.ry * 2 - 8 + wave * 12).setRotation(wave * 0.07);
    this.melt.y = this.rimY + 6 + give * 10;
    const sway = Math.sin(t * 1.7) * 0.035;
    const y = this.weaponY + Math.sin(t * 2.3) * 5;
    this.shape.setPosition(this.x, y).setRotation(sway);
    this.shine.setPosition(this.x, y).setRotation(sway);
    const n = this.brew.count;
    this.shine.setAlpha(n ? (n === 3 ? 0.12 : 0.22) + 0.1 * Math.sin(t * 5.1) + Math.min(0.5, this.over.light - this.over.power) * 0.8 : 0);
    this.halo.setAlpha(0.1 + n * 0.12 + 0.04 * Math.sin(t * 6.3));
    this.emberIn -= dt;
    if (this.emberIn <= 0) {
      this.emberIn = 420 - n * 90;
      this.fx.embers(this.x, this.rimY, 1, this.palette, 190, 300);
    }
  }
}
