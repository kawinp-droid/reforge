/**
 * A path opening: the guild's camp before the chained way, the chains breaking, light through, and the place behind.
 * It only shows what has happened already; the path was paid for and opened before it started.
 */
import Phaser from 'phaser';
import { dungeon } from '../core/data';
import { t } from '../i18n';
import { art, lazyArt, portraitKey, thumb } from '../view/art';
import { chain, padlock } from '../view/chains';
import { Fx } from '../view/fx/Fx';
import { PALETTE } from '../view/fx/palette';
import { rays } from '../view/fx/rays';
import { paint } from '../view/fx/textures';
import { sfx } from '../view/sound';
import { C, INK, button, calm, fitText, plate, txt } from '../view/ui';

/** When the chains give way, one after the other, and when the light takes over, ms. */
const BREAKS = [1000, 1450];
const LOCK_AT = 1900;
const BURST_AT = 2350;
const CLOSE_AFTER_MS = 600;
/** The way in: an arched opening this big. */
const GW = 600;
const GH = 560;

export class PathOpenScene extends Phaser.Scene {
  private id = 'mine';
  private riddle = false;
  private done: () => void = () => undefined;
  private fx!: Fx;
  private old: Phaser.GameObjects.GameObject[] = [];
  private revealedAt = 0;
  private closing = false;

  constructor() {
    super('PathOpen');
  }

  init(data: { id: string; riddle?: boolean; onDone?: () => void }): void {
    this.id = data.id;
    this.riddle = !!data.riddle;
    this.done = data.onDone ?? (() => undefined);
  }

  preload(): void {
    lazyArt(this, [`dgn-${this.id}`, ...[1, 2, 3].map(i => portraitKey(i - 1))]);
  }

  create(): void {
    this.scene.bringToTop();
    this.old = [];
    this.revealedAt = 0;
    this.closing = false;
    this.tweens.timeScale = 1;
    this.cameras.main.resetFX();
    const { width: w, height: h } = this.scale;
    // takes every touch, so that none reaches the town underneath
    this.add.rectangle(w / 2, h / 2, w, h, C.ink).setInteractive().setDepth(-2);
    this.fx = new Fx(this, 30, 5);
    this.input.on('pointerdown', () => this.tapped());
    if (calm()) return this.reveal();
    this.build();
  }

  update(_time: number, delta: number): void {
    this.fx?.update(delta);
  }

  private tapped(): void {
    if (!this.revealedAt) return this.reveal();
    if (this.time.now - this.revealedAt > CLOSE_AFTER_MS) this.close();
  }

  private close(): void {
    if (this.closing) return;
    this.closing = true;
    sfx('tap');
    const done = this.done;
    this.scene.stop();
    done();
  }

  /** Where the middle of the way in stands. */
  private get gy(): number {
    return Math.round(this.scale.height * 0.44);
  }

  /** The place itself, filling the arch; dark while it is shut. */
  private gate(shut: boolean): Phaser.GameObjects.Image {
    const name = art(`dgn-${this.id}`);
    const source = this.textures.get(name).getSourceImage() as HTMLImageElement;
    const arch = (ctx: CanvasRenderingContext2D, inset: number) => {
      ctx.beginPath();
      ctx.roundRect(inset, inset, GW - inset * 2, GH - inset * 2, [260 - inset, 260 - inset, 24, 24]);
    };
    const key = paint(this, `path-gate-${name}-${shut ? 'shut' : 'open'}`, GW, GH, ctx => {
      arch(ctx, 0);
      ctx.fillStyle = '#1a0d07';
      ctx.fill();
      arch(ctx, 8);
      ctx.fillStyle = '#d9a640';
      ctx.fill();
      arch(ctx, 22);
      ctx.save();
      ctx.clip();
      const back = ctx.createRadialGradient(GW / 2, GH / 2, 40, GW / 2, GH / 2, GW * 0.6);
      back.addColorStop(0, shut ? '#3a3050' : '#fff3cf');
      back.addColorStop(1, shut ? '#140f1e' : '#e0a95c');
      ctx.fillStyle = back;
      ctx.fillRect(0, 0, GW, GH);
      const k = Math.max(GW / source.width, GH / source.height);
      ctx.drawImage(source, (GW - source.width * k) / 2, (GH - source.height * k) / 2, source.width * k, source.height * k);
      if (shut) {
        ctx.fillStyle = 'rgba(14,8,26,0.68)';
        ctx.fillRect(0, 0, GW, GH);
      }
      ctx.restore();
    });
    return this.add.image(this.scale.width / 2, this.gy, key);
  }

  /** The guild's banner: a red cloth on a pole with a gold crest. */
  private flag(x: number, y: number): Phaser.GameObjects.Container {
    const g = this.add.graphics();
    g.fillStyle(C.ink).fillRect(-7, -96, 14, 250);
    g.fillStyle(0x9a6636).fillRect(-3, -92, 6, 242);
    const cloth = [[-52, -78], [52, -78], [52, 62], [0, 30], [-52, 62]].map(([px, py]) => new Phaser.Math.Vector2(px, py));
    g.fillStyle(0xa82a22).fillPoints(cloth, true);
    g.lineStyle(7, C.ink).strokePoints(cloth, true, true);
    g.lineStyle(4, C.goldLight).lineBetween(-45, -66, 45, -66);
    g.fillStyle(C.goldLight).fillPoints([[0, -46], [20, -22], [0, 8], [-20, -22]].map(([px, py]) => new Phaser.Math.Vector2(px, py)), true);
    g.fillStyle(0xa82a22).fillCircle(0, -20, 7);
    g.fillStyle(C.goldLight).fillCircle(0, -100, 12);
    return this.add.container(x, y, [g]);
  }

  /** The camp before the way: banners, the party and their fire. */
  private camp(): Phaser.GameObjects.GameObject[] {
    const { width: w } = this.scale;
    const y = this.gy + GH / 2 + 80;
    const flags = [this.flag(68, y - 70), this.flag(w - 68, y - 70)];
    const party = [0, 1, 2].map(i => {
      const pic = this.add.container(w / 2 + (i - 1) * 150, y, [plate(this, 0, 0, 132, 132, 'slot-on'), thumb(this, 0, 0, 112, portraitKey(i))]);
      if (!calm()) this.tweens.add({ targets: pic, y: y - 12, delay: 200 + i * 130, duration: 300, yoyo: true, repeat: -1, repeatDelay: 500, ease: 'Quad.easeOut' });
      return pic;
    });
    return [...flags, ...party];
  }

  private build(): void {
    const { width: w, height: h } = this.scale;
    const gy = this.gy;
    const title = this.add.container(w / 2, gy - GH / 2 - 80, [
      plate(this, 0, 0, 520, 96, 'wood'),
      txt(this, 0, -1, t('path.scene.camp'), 38, INK.gold, { weight: 700, stroke: true }),
    ]).setDepth(40).setScale(0);
    this.tweens.add({ targets: title, scale: 1, duration: 280, ease: 'Back.easeOut' });
    const skip = txt(this, w / 2, h - 56, t('path.scene.tap'), 28, INK.cream, { weight: 600, stroke: true }).setDepth(40).setAlpha(0.8);
    const gate = this.gate(true).setDepth(2);
    const chains = [chain(this, w / 2 - 290, gy - 170, w / 2 + 290, gy + 210, 1.35), chain(this, w / 2 - 290, gy + 210, w / 2 + 290, gy - 170, 1.35)];
    for (const link of chains.flat()) link.setDepth(8);
    const lock = padlock(this, w / 2, gy + 22, 2.1);
    lock.forEach(part => part.setDepth(12));
    const camp = this.camp();
    this.old = [title, skip, gate, ...chains.flat(), ...lock, ...camp];
    sfx('knock');

    // the way strains harder and harder
    this.time.delayedCall(500, () => {
      sfx('charge');
      this.tweens.add({ targets: [...chains.flat(), ...lock], x: '+=8', duration: 45, yoyo: true, repeat: -1 });
    });
    BREAKS.forEach((at, i) => this.time.delayedCall(at, () => {
      const links = chains[i];
      sfx('clang');
      sfx('impact');
      this.fx.impact(w / 2, gy + 20, { power: 1 + i * 0.2, palette: PALETTE.none, debris: true });
      this.fx.shake(14 + i * 6);
      links.forEach((link, k) => {
        const side = k < links.length / 2 ? -1 : 1;
        const far = Math.abs(k - (links.length - 1) / 2);
        this.tweens.killTweensOf(link);
        this.tweens.add({
          targets: link, x: link.x + side * (90 + far * 16), y: link.y + 420 + ((k * 61) % 200), angle: side * (90 + ((k * 47) % 180)), alpha: 0,
          delay: (links.length / 2 - far) * 14, duration: 620, ease: 'Back.easeIn',
        });
      });
    }));
    this.time.delayedCall(LOCK_AT, () => {
      const [loop, body] = lock;
      sfx('ignite');
      this.fx.impact(w / 2, gy + 20, { power: 1.6, palette: PALETTE.none, debris: true });
      this.fx.shockRing(w / 2, gy + 20, 420, 0xffe6a3);
      this.fx.shake(26);
      this.tweens.killTweensOf([loop, body]);
      this.tweens.add({ targets: loop, x: loop.x - 220, y: loop.y - 190, angle: -240, alpha: 0, duration: 500, ease: 'Cubic.easeOut' });
      this.tweens.add({ targets: body, x: body.x + 120, y: body.y + 420, angle: 160, alpha: 0, duration: 560, ease: 'Back.easeIn' });
      const core = this.add.image(w / 2, gy, 'fx-dot').setDisplaySize(120, 120).setTint(0xffd27a).setBlendMode('ADD').setDepth(14);
      this.old.push(core);
      this.tweens.add({ targets: core, scale: core.scale * 12, duration: BURST_AT - LOCK_AT, ease: 'Cubic.easeIn' });
      sfx('whoosh');
    });
    const flash = this.add.rectangle(w / 2, h / 2, w, h, 0xfff3cf).setDepth(45).setAlpha(0);
    this.old.push(flash);
    this.tweens.add({ targets: flash, alpha: 1, delay: BURST_AT - 180, duration: 180, ease: 'Quad.easeIn' });
    this.time.delayedCall(BURST_AT, () => this.reveal());
  }

  private reveal(): void {
    if (this.revealedAt) return;
    this.revealedAt = this.time.now;
    const { width: w, height: h } = this.scale;
    this.time.removeAllEvents();
    this.tweens.killAll();
    this.cameras.main.resetFX();
    for (const o of this.old) o.destroy();
    this.old = [];
    const still = calm();
    const gy = this.gy;
    const d = dungeon(this.id);

    const turn = rays(this, w / 2, gy, 1500, 0xffd27a, 0).setAlpha(0.5);
    const place = this.gate(false).setDepth(2);
    const flash = this.add.rectangle(w / 2, h / 2, w, h, still ? C.ink : 0xfff3cf).setDepth(60);
    this.tweens.add({ targets: flash, alpha: 0, duration: still ? 250 : 450, ease: 'Quad.easeOut', onComplete: () => flash.destroy() });
    this.camp();

    const ribbon = this.add.container(w / 2, gy - GH / 2 - 80, [
      plate(this, 0, 0, 520, 96, 'gold'),
      txt(this, 0, -2, t('path.scene.new'), 44, INK.gold, { weight: 700, stroke: true }),
    ]).setDepth(10);
    const name = this.add.container(w / 2, gy + GH / 2 - 60, [
      plate(this, 0, 0, 560, 150, 'wood'),
      fitText(txt(this, 0, -26, t(`dungeon.${this.id}`), 58, INK.gold, { weight: 700, stroke: true }), 520),
      txt(this, 0, 38, t('town.power', { n: d.power, element: t(`trait.${d.element}`) }), 27, INK.cream, { weight: 600 }),
    ]).setDepth(10);
    const riddle = this.riddle
      ? this.add.container(w / 2, gy + GH / 2 + 190, [plate(this, 0, 0, 440, 64, 'slot-on'), txt(this, 0, -1, t('path.scene.riddle'), 27, INK.green, { weight: 700 })]).setDepth(10)
      : null;
    const ok = button(this, w / 2, h - 84, 480, t('path.scene.ok'), () => this.tapped(), { h: 104, size: 40, shine: true }).setDepth(12);

    sfx('levelup');
    sfx('success');
    if (still) return;
    this.tweens.add({ targets: turn, angle: 360, duration: 26000, repeat: -1 });
    place.setScale(1.18);
    this.tweens.add({ targets: place, scale: 1, duration: 700, ease: 'Cubic.easeOut' });
    const pop = (o: Phaser.GameObjects.Container, delay: number, then?: () => void) => {
      o.setScale(0);
      this.tweens.add({ targets: o, scale: 1, delay, duration: 300, ease: 'Back.easeOut', onStart: then });
    };
    pop(ribbon, 100, () => this.fx.shake(10));
    pop(name, 300, () => {
      this.fx.shockRing(w / 2, name.y, 420, 0xffe6a3, { squash: 0.5 });
      this.fx.sparks(w / 2, name.y - 40, 60, PALETTE.none, { spread: 300, speed: 700, size: 1.2, gravity: 900, life: 900 });
    });
    if (riddle) pop(riddle, 650, () => sfx('coin'));
    pop(ok, 800);
    for (let i = 0; i < 6; i++) {
      this.time.delayedCall(200 + i * 180, () => this.fx.sparks(w * (0.12 + ((i * 41) % 76) / 100), h * (0.14 + ((i * 29) % 30) / 100), 24, PALETTE.none, { spread: 360, speed: 420, size: 0.9, gravity: 500, life: 800 }));
    }
  }
}
