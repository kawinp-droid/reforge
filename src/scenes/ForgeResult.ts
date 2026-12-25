import Phaser from 'phaser';
import { celebrate } from '../view/levelUp';
import { CRAFT, SHOP, TUTORIAL } from '../core/config';
import { basePrice } from '../core/craft';
import { nameMasterpiece } from '../core/game';
import type { Quality, Weapon } from '../core/types';
import { t } from '../i18n';
import { act, getState } from '../store';
import { ELEMENT_COLOR, POSE_KEYS, art, cover, lazyArt, metalTint, weaponKey } from '../view/art';
import { Actor } from '../view/fx/Actor';
import { Fx } from '../view/fx/Fx';
import { letterbox } from '../view/fx/cinema';
import { LightSweep } from '../view/fx/lightSweep';
import { chosenSet, forgePalette, setArt, setBackdrop, wearSet, wearing, withHammer } from '../view/forgeSet';
import { DULL, PALETTE, mix, paletteOf, type Palette } from '../view/fx/palette';
import { rays } from '../view/fx/rays';
import { ACT_MS, MasterpieceAct } from '../view/masterpieceAct';
import { askNames, prepareNames } from '../view/nameEntry';
import { BOW_GRIPS, HERO, type HeroPose } from '../view/poses';
import { BOW_TILT } from '../view/fx/Person';
import { duck, music, sfx } from '../view/sound';
import { waitingFor } from '../view/shopLogic';
import { INK, button, coinBar, fitText, onShutdown, panel, txt } from '../view/ui';

const QUALITY: Record<Quality, { ink: string; ray: number; size: number }> = {
  rough: { ink: '#b7aca0', ray: 0x8a7c6c, size: 84 },
  normal: { ink: INK.cream, ray: 0xe0a860, size: 104 },
  good: { ink: INK.green, ray: 0x7fd060, size: 116 },
  superb: { ink: '#8fd8ff', ray: 0x56bfff, size: 132 },
  masterpiece: { ink: INK.gold, ray: 0xffd35a, size: 140 },
};
const LAYER = { paper: 0.5, rays: 1, hero: 2, weapon: 3, fist: 3.2, low: 4, fx: 10, words: 20, cutin: 40, act: 30, ask: 60 } as const;
/** Where the fist holds each weapon, 0-1 in its picture, and how its handle is drawn there, in degrees from straight up. */
const GRIP: Record<string, [number, number, number]> = {
  dagger: [0.15, 0.85, 45], sword: [0.13, 0.87, 45], axe: [0.2, 0.8, 45], hammer: [0.2, 0.8, 45], spear: [0.3, 0.7, 45],
  great: [0.16, 0.84, 45], halberd: [0.3, 0.7, 45],
};
/** The long ones are held up larger than the rest. */
const BIGGER: Record<string, number> = { great: 1.1, halberd: 1.1 };
/** Twin blades are two swords fanned in the one fist: their own picture is a crossed pair, which would lie over his face. */
const FAN = -38;
const FALL_MS = 250;

export interface ForgeOutcome { weapon: Weapon; levelsGained: number; newPair: string | null }

/** Dark, a breath of silence, and the weapon comes down into his fist. Any tap goes straight to the end. */
export class ForgeResultScene extends Phaser.Scene {
  private out!: ForgeOutcome;
  private nameLine!: Phaser.GameObjects.Text;
  private fx!: Fx;
  private hero!: Actor<HeroPose>;
  private weapon!: Phaser.GameObjects.Container;
  private night!: Phaser.GameObjects.Rectangle;
  private rays!: Phaser.GameObjects.Image;
  private glow!: Phaser.GameObjects.Image;
  private halo: Phaser.GameObjects.Image | null = null;
  private palette!: Palette;
  private beats: { at: number; run: () => void }[] = [];
  private clock = 0;
  private last = 0;
  private held = false;
  /** The player tapped: everything goes to where it ends, without the noise. */
  private skipped = false;
  private finished = false;
  private bar!: Phaser.GameObjects.Container;
  private hurry = 0;
  private charging = false;
  private glintIn = 0;
  // the masterpiece's own show
  private prelude: MasterpieceAct | null = null;
  private low!: Phaser.GameObjects.Graphics;
  private bars: ReturnType<typeof letterbox> | null = null;
  private heroY = 0;
  /** How far below its place the figure still is, while he raises it. */
  private lift = 0;

  constructor() {
    super('ForgeResult');
  }

  init(data: ForgeOutcome): void {
    this.out = data;
  }

  preload(): void {
    lazyArt(this, [...POSE_KEYS, ...setArt(chosenSet())]);
  }

  create(): void {
    wearSet(this);
    const { width, height } = this.scale;
    const { weapon } = this.out;
    const look = QUALITY[weapon.quality];
    const spare = height - 1280;
    const rough = weapon.quality === 'rough';
    this.clock = this.glintIn = this.hurry = 0;
    this.last = performance.now();
    this.prelude = this.bars = null;
    this.lift = 0;
    this.held = this.skipped = this.finished = this.charging = false;
    this.palette = weapon.quality === 'masterpiece' ? PALETTE.holy : rough ? DULL : forgePalette(weapon.element);
    music('forge');
    cover(this, setBackdrop(wearing()), 0.3);
    // built now, behind the dark, and shown at the end: building it there stalls a frame
    coinBar(this, t(weapon.quality === 'masterpiece' ? 'result.masterpiece' : 'result.title'));
    this.bar = (this.children.list[this.children.list.length - 1] as Phaser.GameObjects.Container).setVisible(false);
    this.night = this.add.rectangle(width / 2, height / 2, width * 1.2, height * 1.2, 0x0a0508).setAlpha(0.93);

    const fist = { x: 196, y: 432 + spare * 0.42 };
    const size = 1.06 + spare * 0.0004;
    this.rays = rays(this, fist.x + 120, fist.y - 90, 1500, look.ray, LAYER.rays).setAlpha(0);
    this.glow = this.add.image(fist.x + 120, fist.y - 90, 'fx-dot').setDisplaySize(720, 720).setTint(look.ray).setBlendMode('ADD').setDepth(LAYER.rays).setAlpha(0);
    this.hero = new Actor<HeroPose>(this, withHammer(this, HERO), 'proud', size, LAYER.hero, 0, 0);
    this.hero.over('proud', null, LAYER.fist);
    this.hero.handTo(rough ? 'idle' : 'proud', fist.x, fist.y);
    if (rough) {
      this.hero.x = 452;
      this.hero.y = fist.y + 484 * size;
    }
    this.hero.light = 0;
    this.heroY = this.hero.y;
    this.weapon = this.makeWeapon(356 + spare * 0.4).setPosition(fist.x, -500);
    // the lower part of him goes into the dark, where the words are
    const low = (this.low = this.add.graphics().setDepth(LAYER.low));
    const edge = 610 + spare * 0.55;
    low.fillGradientStyle(0x0d0709, 0x0d0709, 0x0d0709, 0x0d0709, 0, 0, 0.94, 0.94).fillRect(-60, edge, width + 120, 190);
    low.fillStyle(0x0d0709, 0.94).fillRect(-60, edge + 190, width + 120, height);
    this.fx = new Fx(this, LAYER.fx, LAYER.paper);

    this.script(fist, edge);
    this.input.on('pointerdown', () => this.skip());
    onShutdown(this, () => {
      this.input.removeAllListeners();
      this.tweens.timeScale = 1;
      this.prelude?.destroy();
      duck(1);
    });
    const master = weapon.quality === 'masterpiece';
    if (this.fx.calm) {
      this.skip();
      // the one soft fade
      if (master) this.cameras.main.fadeIn(700, 3, 2, 3);
    } else if (master) {
      prepareNames();
      this.prelude = new MasterpieceAct(this, weaponKey(weapon.recipe, weapon.quality), metalTint(weapon.recipe.metal), LAYER.act);
      duck(0, 0.1);
    }
  }

  update(): void {
    const now = performance.now();
    const dt = Math.min(50, now - this.last);
    this.last = now;
    this.clock += dt;
    while (this.beats.length && this.beats[0].at <= this.clock) this.beats.shift()!.run();
    const seen = this.fx.update(dt);
    this.prelude?.update(dt);
    // what was moving is where it was going within a few frames
    if (this.hurry > 0) {
      this.hurry--;
      this.tweens.timeScale = 60;
    }
    this.hero.y = this.heroY + this.lift;
    this.hero.update(seen);
    this.rays.angle += seen * 0.012;
    this.halo?.setPosition(this.middle().x, this.middle().y);
    if (this.held) {
      const h = this.hero.hand();
      this.weapon.setPosition(h.x, h.y).setAngle(this.hero.img.angle);
      this.glintIn -= seen;
      if (this.glintIn <= 0 && this.out.weapon.quality !== 'rough') {
        this.glintIn = 1500 + Math.random() * 900;
        const c = this.middle();
        this.fx.embers(c.x, c.y + 60, 7, this.palette, 220, 260);
        this.fx.sparks(c.x + (Math.random() - 0.5) * 120, c.y + (Math.random() - 0.5) * 120, 7, this.palette, { spread: 360, speed: 260, size: 0.4, gravity: 0 });
      }
      if (this.charging) this.fx.gather(this.middle().x, this.middle().y, 2, this.palette, 330);
    }
  }

  private makeWeapon(size: number): Phaser.GameObjects.Container {
    const { recipe, quality, element } = this.out.weapon;
    const twin = recipe.type === 'twin';
    const key = weaponKey(twin ? { type: 'sword' } : recipe, quality);
    const bow = recipe.type === 'bow' ? BOW_GRIPS[Number(key.slice(-1)) - 1] : null;
    const [gx, gy, drawn] = GRIP[twin ? 'sword' : recipe.type] ?? GRIP.sword;
    size *= BIGGER[recipe.type] ?? 1;
    // a bow is held at its middle, nearly upright; turned over, so that its belly faces away from him
    const pic = this.add.image(0, 0, art(key)).setTint(metalTint(recipe.metal));
    if (bow) pic.setFlipX(true).setOrigin(1 - bow.x, bow.y).setAngle(45 - BOW_TILT);
    else pic.setOrigin(gx, gy).setAngle((HERO.proud.gripAngle ?? 45) - drawn);
    pic.setScale(size / Math.max(pic.width, pic.height));
    // its element shines behind him, not over his face
    this.halo = element && this.add.image(0, -900, 'fx-dot').setDisplaySize(size * 1.6, size * 1.6).setTint(ELEMENT_COLOR[element]).setAlpha(0.6).setBlendMode('ADD').setDepth(LAYER.rays);
    // over his palm and wrist, under his fingers
    const held = this.add.container(0, 0, [pic]).setDepth(LAYER.weapon);
    if (twin) held.addAt(this.add.image(0, 0, art(key)).setTint(metalTint(recipe.metal)).setOrigin(gx, gy).setAngle(pic.angle + FAN).setScale(pic.scale * 0.86), 0);
    return held;
  }

  private middle(): { x: number; y: number } {
    if (this.out.weapon.recipe.type === 'bow') return { x: this.weapon.x, y: this.weapon.y };
    return { x: this.weapon.x + 125, y: this.weapon.y - 145 };
  }

  // ---- the show ----

  private at(ms: number, run: () => void): void {
    this.beats.push({ at: ms, run });
  }

  /** Something that is only seen and heard when nobody skips. */
  private show(ms: number, run: () => void): void {
    this.at(ms, () => this.skipped || run());
  }

  private script(fist: { x: number; y: number }, edge: number): void {
    const { quality } = this.out.weapon;
    this.beats = [];
    if (quality === 'masterpiece') return this.masterScript(fist, edge);
    const high = quality === 'superb';
    const land = 330 + FALL_MS;
    this.show(330, () => {
      sfx('whoosh');
      this.weapon.setAngle(-560);
      this.tweens.add({ targets: this.weapon, y: fist.y, angle: 0, duration: FALL_MS, ease: 'Quad.easeIn' });
    });
    this.at(land, () => (quality === 'rough' ? this.clunk(fist) : this.catch(high)));
    let stamp = land + 330;
    if (high) {
      this.show(land + 330, () => {
        sfx('charge');
        this.charging = true;
        this.fx.hold = 0.05;
        this.hero.tremble = 2.5;
      });
      for (const [i, ms] of [430, 600].entries()) this.show(land + ms, () => this.strikeBolt(i));
      stamp = land + 760;
    }
    this.finale(edge, stamp, high);
  }

  /** The word, then the rest. */
  private finale(edge: number, stamp: number, high: boolean): void {
    this.at(stamp, () => this.stamp(edge, high));
    const rest = this.details(edge, stamp + 260);
    this.at(rest, () => this.end());
    // the parts were written down in groups
    this.beats.sort((a, b) => a.at - b.at);
  }

  // ---- the masterpiece ----

  /** After the dark (`MasterpieceAct`): he holds it up against the light, then the colour comes, then the word. */
  private masterScript(fist: { x: number; y: number }, edge: number): void {
    const glow = paletteOf(this.out.weapon.element);
    this.at(ACT_MS, () => this.breakLight(fist, glow));
    for (const ms of [240, 360, 520]) this.show(ACT_MS + ms, () => this.riseEmbers(fist.y + 280, 9, glow));
    this.at(ACT_MS + 420, () => this.colourFloods());
    this.at(ACT_MS + 640, () => this.openUp());
    this.finale(edge, ACT_MS + 820, true);
  }

  /** The hit: the dark is gone at once, a black figure raises it in front of a white-gold light. */
  private breakLight(fist: { x: number; y: number }, glow: Palette): void {
    this.prelude?.destroy();
    this.prelude = null;
    duck(1, 0.2);
    this.held = true;
    this.lightsUp();
    if (this.skipped) return;
    const x = fist.x + 130;
    const y = fist.y - 30;
    this.hero.lit = 0;
    this.tintWeapon(0);
    this.lift = 90;
    this.tweens.add({ targets: this, lift: 0, duration: 520, ease: 'Cubic.easeOut' });
    this.bars = letterbox(this, LAYER.cutin);
    this.bars.set(1);
    // the dark at his feet waits lower until there are words for it
    this.low.y = 300;
    const sun = this.add.image(x, y, 'fx-dot').setDisplaySize(1250, 1450).setTint(0xffc24a).setDepth(LAYER.rays + 0.1);
    const heart = this.add.image(x, y, 'fx-dot').setDisplaySize(760, 900).setTint(0xfff6da).setDepth(LAYER.rays + 0.2);
    for (const it of [sun, heart]) this.tweens.add({ targets: it, alpha: 0, delay: 460, duration: 520, ease: 'Sine.easeIn', onComplete: () => it.destroy() });
    this.fx.flash(0xfff0c8, 0.75, 130);
    this.fx.hitStop(90);
    this.fx.shake(16);
    this.fx.punch(x, y, 0.07);
    this.fx.shockRing(x, y, 620, PALETTE.holy.hot, { life: 460 });
    this.riseEmbers(fist.y + 200, 26, glow);
    sfx('impact');
    sfx('cutin');
  }

  /** One at a time, each from its own height, so that they never rise as a row. */
  private riseEmbers(top: number, n: number, p: Palette): void {
    for (let i = 0; i < n; i++) this.fx.embers(this.scale.width / 2, top + Math.random() * 320, 1, p, 320, 560);
  }

  private tintWeapon(k: number): void {
    const tint = mix(0, metalTint(this.out.weapon.recipe.metal), k);
    for (const it of this.weapon.list as Phaser.GameObjects.Image[]) it.setTint(tint);
  }

  private colourFloods(): void {
    if (this.skipped) {
      this.hero.lit = 1;
      this.tintWeapon(1);
      return;
    }
    const flood = { k: 0, at: -0.2 };
    const pic = this.weapon.list[0] as Phaser.GameObjects.Image;
    const sweep = new LightSweep(this, 'held-sweep', pic.texture.key);
    sweep.img.setOrigin(pic.originX, pic.originY).setAngle(pic.angle).setScale(pic.scaleX, pic.scaleY).setFlipX(pic.flipX).setTint(metalTint(this.out.weapon.recipe.metal));
    sweep.set(flood.at);
    this.weapon.add(sweep.img);
    this.tweens.add({ targets: flood, k: 1, duration: 300, ease: 'Sine.easeInOut', onUpdate: () => {
      this.hero.lit = flood.k;
      pic.setTint(mix(0, metalTint(this.out.weapon.recipe.metal), flood.k));
    }, onComplete: () => {
      this.hero.lit = 1;
      this.tintWeapon(1);
    } });
    this.tweens.add({ targets: flood, at: 1.2, delay: 120, duration: 430, ease: 'Sine.easeInOut', onUpdate: () => sweep.set(flood.at, 0.25, 0.9), onComplete: () => sweep.destroy() });
  }

  /** The bars leave and the dark for the words rises. */
  private openUp(): void {
    const { bars } = this;
    if (this.skipped) {
      bars?.destroy();
      this.bars = null;
      this.low.y = 0;
      return;
    }
    const shut = { k: 1 };
    this.tweens.add({ targets: shut, k: 0, duration: 220, ease: 'Quad.easeIn', onUpdate: () => bars?.set(shut.k) });
    this.tweens.add({ targets: this.low, y: 0, duration: 190, ease: 'Quad.easeOut' });
  }

  /** Into the fist. */
  private catch(high: boolean): void {
    this.held = true;
    this.lightsUp();
    if (this.skipped) return;
    const { weapon } = this.out;
    const h = this.hero.hand();
    this.hero.kick(0.11, -5);
    this.fx.impact(h.x + 10, h.y - 10, {
      power: high ? 1.35 : weapon.quality === 'good' ? 1.1 : 0.9,
      palette: this.palette,
      ink: on => {
        this.hero.ink(on);
        for (const it of this.weapon.list as Phaser.GameObjects.Image[]) on ? it.setTintFill(0) : it.setTint(metalTint(weapon.recipe.metal));
        for (const it of [this.rays, this.glow, this.night]) it.setVisible(!on);
      },
    });
    sfx('impact');
    sfx('hammer', 3);
  }

  private lightsUp(): void {
    const { quality } = this.out.weapon;
    const k = { rough: 0, normal: 0.3, good: 0.42, superb: 0.5, masterpiece: 0.6 }[quality];
    const big = this.rays.scale;
    this.rays.setScale(big * 0.2);
    this.tweens.add({ targets: this.rays, alpha: k, scale: big, duration: 300, ease: 'Back.easeOut' });
    this.tweens.add({ targets: this.glow, alpha: k + 0.1, duration: 200 });
    this.tweens.add({ targets: this.night, alpha: 0.5, duration: 220 });
    this.hero.light = 1;
  }

  /** Nobody catches a rough one: it bounces off his hand and drops flat on the workbench. */
  private clunk(fist: { x: number; y: number }): void {
    const y = fist.y + 186;
    const bench = this.workbench(y);
    // turned until it lies level, with its middle in the middle of the bench
    const pic = this.weapon.list[0] as Phaser.GameObjects.Image;
    const mid = new Phaser.Math.Vector2((0.5 - pic.originX) * pic.displayWidth, (0.5 - pic.originY) * pic.displayHeight);
    // the picture lies at 45 degrees (the other way when turned over): this much more lays it level
    const level = 98 - (pic.flipX ? -45 : 45) - pic.angle;
    mid.rotate(pic.rotation + Phaser.Math.DegToRad(level));
    const flat = { x: this.scale.width / 2 - 20 - mid.x, y: y - 4 - mid.y, angle: level };
    this.weapon.setDepth(LAYER.weapon);
    this.tweens.killTweensOf(this.weapon);
    this.hero.set('fail', false).kick(-0.05, 4);
    this.hero.light = 0.55;
    this.tweens.add({ targets: this.night, alpha: 0.55, duration: 260 });
    if (this.skipped) {
      this.weapon.setPosition(flat.x, flat.y).setAngle(flat.angle);
      return;
    }
    bench.setAlpha(0);
    this.tweens.add({ targets: bench, alpha: 1, duration: 200 });
    sfx('clang');
    this.fx.shake(9);
    this.fx.hitStop(50);
    this.fx.sparks(fist.x, fist.y + 60, 12, DULL, { spread: 120, speed: 900 });
    this.weapon.setPosition(fist.x, fist.y + 60).setAngle(30);
    this.tweens.chain({
      targets: this.weapon,
      tweens: [
        { x: fist.x + 26, y: fist.y - 30, angle: -70, duration: 150, ease: 'Quad.easeOut' },
        { ...flat, duration: 190, ease: 'Quad.easeIn', onComplete: () => {
          if (this.skipped) return;
          sfx('hammer', 0);
          this.fx.shake(6);
          this.fx.puffs(this.scale.width / 2, y + 16, 9, 0x6a5f5a, { width: 200, out: 260, up: 90 });
        } },
        { angle: flat.angle - 5, y: flat.y - 9, duration: 70, ease: 'Quad.easeOut' },
        { angle: flat.angle, y: flat.y, duration: 80, ease: 'Quad.easeIn' },
      ],
    });
  }

  /** The bench he stands behind, seen a little from above; the dark below takes its front. */
  private workbench(y: number): Phaser.GameObjects.Graphics {
    const { width } = this.scale;
    const g = this.add.graphics().setDepth(LAYER.hero + 0.5);
    g.fillStyle(0x6e4526).fillRect(-60, y - 44, width + 120, 92);
    g.fillStyle(0x86572f).fillRect(-60, y - 44, width + 120, 12);
    g.lineStyle(3, 0x4a2c18).lineBetween(-60, y - 8, width + 60, y - 10).lineBetween(-60, y + 24, width + 60, y + 22);
    g.fillStyle(0x3b2214).fillRect(-60, y + 48, width + 120, 300);
    g.lineStyle(5, 0x160c08).lineBetween(-60, y - 45, width + 60, y - 45).lineBetween(-60, y + 48, width + 60, y + 48);
    g.fillStyle(0x160c08, 0.4).fillEllipse(width / 2 - 10, y + 16, 520, 30);
    return g;
  }

  private strikeBolt(i: number): void {
    const m = this.middle();
    const { width } = this.scale;
    const x = [width - 60, 40, width * 0.6, 120][i % 4];
    this.fx.lightning(x, -30, m.x, m.y, this.palette, { life: 230, width: 11 });
    this.fx.sparks(m.x, m.y, 16, this.palette, { spread: 360, speed: 1300 });
    this.fx.shake(6 + i * 2);
    this.fx.punch(m.x, m.y, 0.03 + i * 0.012);
    if (i % 2 === 0) this.fx.flash(this.palette.hot, 0.35, 120);
    sfx('hammer', 3 + i);
  }

  private stamp(edge: number, high: boolean): void {
    const { weapon } = this.out;
    const look = QUALITY[weapon.quality];
    const { width } = this.scale;
    this.charging = false;
    this.fx.hold = 0;
    this.hero.tremble = 0;
    const y = edge + 92;
    const word = txt(this, width / 2, y, t(`quality.${weapon.quality}`), look.size, look.ink, { weight: 700, stroke: true }).setDepth(LAYER.words);
    if (weapon.quality === 'rough') word.setAngle(5);
    else word.setAngle(-5);
    if (this.skipped) return;
    word.setScale(3.4).setAlpha(0);
    this.tweens.chain({ targets: word, tweens: [
      { scale: 0.88, alpha: 1, duration: 95, ease: 'Quad.easeIn', onComplete: () => {
        if (this.skipped) return;
        sfx('impact');
        this.fx.shake(high ? 18 : 10);
        this.fx.hitStop(high ? 60 : 35);
        this.fx.punch(width / 2, y, high ? 0.07 : 0.035);
        this.fx.puffs(width / 2, y + 40, 8, weapon.quality === 'rough' ? 0x6a5f5a : 0xd8c8b0, { width: 380, out: 520, up: 80, life: 420 });
        if (weapon.quality !== 'rough') {
          sfx('success');
          this.fx.shockRing(width / 2, y, high ? 620 : 420, look.ray, { squash: 0.45, life: 420 });
          this.fx.sparks(width / 2, y, high ? 46 : 20, this.palette, { spread: 360, speed: high ? 1700 : 1100, gravity: 900 });
        }
        if (high) this.fx.embers(width / 2, y, 30, this.palette, 620, 700);
      } },
      { scale: 1.07, duration: 70 },
      { scale: 1, duration: 90 },
    ] });
  }

  /** Name, numbers and the new pair, one after the other. Returns when the last of them is in. */
  private details(edge: number, from: number): number {
    const { width, height } = this.scale;
    const { weapon, newPair } = this.out;
    const spare = height - 1280;
    const { type, metal, core, grip } = weapon.recipe;
    const nameY = edge + 186 + spare * 0.04;
    this.nameLine = txt(this, width / 2, nameY, t(`type.${type}`), 38, INK.cream, { weight: 600, stroke: true }).setDepth(LAYER.words).setAlpha(0);
    const mats = txt(this, width / 2, nameY + 42, [metal, core, grip].map(id => t(`mat.${id}`)).join(' · '), 26, INK.dim, { stroke: true }).setDepth(LAYER.words).setAlpha(0);
    this.slideIn(from, [this.nameLine, mats], -60);

    const statsY = nameY + 138 + spare * 0.05;
    const plate = panel(this, width / 2, statsY, 660, 134, 'wood').setDepth(LAYER.words).setAlpha(0);
    this.slideIn(from + 90, [plate], 60);
    const stats: [string, number][] = [
      ['stat.power', weapon.stats.power], ['stat.durability', weapon.stats.durability], ['stat.beauty', weapon.stats.beauty], ['stat.price', basePrice(weapon.stats)],
    ];
    stats.forEach(([key, value], i) => {
      const x = width / 2 - 243 + i * 162;
      const price = key === 'stat.price';
      const label = txt(this, x, statsY - 25, t(key), 25, INK.dim).setDepth(LAYER.words).setAlpha(0);
      const number = txt(this, x, statsY + 21, String(Math.round(value)), 44, price ? INK.gold : INK.white, { weight: 700 }).setDepth(LAYER.words).setAlpha(0);
      this.at(from + 170 + i * 80, () => {
        label.setAlpha(1);
        number.setAlpha(1);
        if (this.skipped) return;
        sfx('hammer', i);
        const counter = { n: 0 };
        this.tweens.add({ targets: counter, n: value, duration: 260, ease: 'Quad.easeOut', onUpdate: () => number.setText(String(Math.round(counter.n))) });
        number.setScale(1.6);
        this.tweens.add({ targets: number, scale: 1, duration: 200, ease: 'Back.easeOut' });
      });
    });
    let end = from + 170 + 4 * 80 + 180;

    const pairY = statsY + 138 + spare * 0.05;
    const words = weapon.pair || newPair ? t('forge.pair', { name: t(`pair.${newPair ?? weapon.pair}`), mult: CRAFT.pairMult }).replace('\n', ' ') : '';
    if (newPair) {
      const card = this.add.container(width / 2, pairY, [
        panel(this, 0, 0, 660, 118, 'gold'),
        txt(this, 0, -23, `✦ ${t('result.newpair')} ✦`, 28, INK.cream, { weight: 600 }),
        txt(this, 0, 20, words, 32, INK.gold, { weight: 700 }),
      ]).setDepth(LAYER.words).setAlpha(0);
      this.at(end, () => {
        card.setAlpha(1);
        if (this.skipped) return;
        sfx('ignite');
        card.setScale(1.6, 0.1);
        this.tweens.add({ targets: card, scaleX: 1, scaleY: 1, duration: 200, ease: 'Back.easeOut' });
        this.fx.sparks(width / 2, pairY, 24, PALETTE.holy, { spread: 360, speed: 1200 });
        this.fx.shake(6);
      });
      end += 300;
    } else if (words) {
      const line = txt(this, width / 2, pairY - 18, `✦ ${words}`, 30, INK.gold, { weight: 600, stroke: true }).setDepth(LAYER.words).setAlpha(0);
      this.slideIn(end - 120, [line], -40);
    }
    return end;
  }

  private slideIn(at: number, them: (Phaser.GameObjects.Text | Phaser.GameObjects.Graphics)[], dx: number): void {
    this.at(at, () => {
      for (const it of them) {
        it.setAlpha(1);
        if (this.skipped) continue;
        const { x } = it;
        it.setAlpha(0).setX(x + dx);
        this.tweens.add({ targets: it, x, alpha: 1, duration: 160, ease: 'Cubic.easeOut' });
      }
    });
  }

  private skip(): void {
    if (this.skipped || this.finished) return;
    this.skipped = true;
    this.hurry = 5;
    // sorted, because the parts were written down in groups
    for (const b of this.beats.splice(0)) b.run();
  }

  // ---- after it ----

  private end(): void {
    if (this.finished) return;
    this.finished = true;
    const { width, height } = this.scale;
    const { weapon } = this.out;
    this.bar.setVisible(true);
    const y = height - 90;
    // on the way through the tutorial the only way on is to the shop
    const tutorial = getState().tutorial <= TUTORIAL.sell;
    const next = () => this.askName(() => this.levelUp(() => {
      this.ribbon();
      const buttons = [
        button(this, tutorial ? width / 2 : 526, y, tutorial ? 440 : 340, t('result.shop'), () => this.scene.start('Shop'), { h: 104 }),
        ...(tutorial ? [] : [button(this, 190, y, 300, t('result.again'), () => this.scene.start('Forge'), { h: 104, style: 'wood' })]),
      ];
      buttons.forEach((b, i) => {
        b.setDepth(LAYER.words).setAlpha(0).setY(y + 70);
        this.tweens.add({ targets: b, y, alpha: 1, delay: i * 60, duration: 180, ease: 'Back.easeOut' });
      });
    }));
    // the second tap of a double tap must not land on the form that the first one brought
    if (weapon.quality === 'masterpiece' && this.skipped) this.time.delayedCall(this.fx.calm ? 700 : 400, next);
    else next();
  }

  /** A gold ribbon when what was just made is what someone asked for. */
  private ribbon(): void {
    const order = waitingFor(getState(), this.out.weapon);
    if (!order) return;
    const x = this.scale.width / 2;
    const y = 150;
    const g = this.add.graphics();
    for (const side of [-1, 1]) {
      // the swallow-tailed ends, tucked behind the middle
      const tail = [[220, -22], [330, -22], [302, 6], [330, 34], [220, 34]].map(([tx, ty]) => new Phaser.Math.Vector2(side * tx, ty));
      g.fillStyle(0x8a5c1c).fillPoints(tail, true).lineStyle(4, 0x3a2208).strokePoints(tail, true);
    }
    g.fillStyle(0xe9b54c).fillRoundedRect(-270, -36, 540, 62, 10).lineStyle(5, 0x5a3608).strokeRoundedRect(-270, -36, 540, 62, 10);
    const words = fitText(txt(this, 0, -5, t('order.ribbon', { name: order.name }), 32, INK.dark, { weight: 700 }), 510);
    const box = this.add.container(x, y, [g, words]).setDepth(LAYER.words);
    if (this.fx.calm) return;
    box.setScale(0.1, 1).setAlpha(0.02);
    this.tweens.add({ targets: box, scaleX: 1, alpha: 1, duration: 260, ease: 'Back.easeOut' });
  }

  private askName(then: () => void): void {
    const { weapon } = this.out;
    if (weapon.quality !== 'masterpiece') return then();
    const hero = getState().heroName;
    const suggestion = [...t('result.name.default', { type: t(`type.${weapon.recipe.type}`), hero })].slice(0, SHOP.nameMax).join('');
    askNames(this, {
      title: t('result.name.title'),
      ok: t('result.name.ok'),
      error: t('names.bad', { max: SHOP.nameMax }),
      fields: [{
        label: t('result.name.label'),
        value: suggestion,
        // the same count as `nameMasterpiece`, so what passes here is kept
        check: raw => (raw.trim() && [...raw.trim()].length <= SHOP.nameMax ? raw.trim() : null),
      }],
    }, ([name]) => {
      act(s => nameMasterpiece(s, weapon.id, name));
      this.stampName(name, then);
    });
  }

  /** The name he chose, struck under the word in gold. */
  private stampName(name: string, then: () => void): void {
    const line = this.nameLine.setText(`“${name}”`).setColor(INK.gold).setFontSize(46);
    fitText(line, 660);
    if (this.fx.calm) return then();
    const { scale, x, y } = line;
    line.setScale(scale * 2.8).setAlpha(0);
    this.tweens.add({ targets: line, scale, alpha: 1, duration: 110, ease: 'Quad.easeIn', onComplete: () => {
      sfx('hammer', 6);
      sfx('success');
      this.fx.shake(8);
      this.fx.sparks(x, y, 18, PALETTE.holy, { spread: 360, speed: 900 });
      this.fx.shockRing(x, y, 360, PALETTE.holy.hot, { squash: 0.3, life: 360 });
    } });
    this.time.delayedCall(750, then);
  }

  private levelUp(then: () => void): void {
    celebrate(this, this.out.levelsGained, then);
  }
}
