/**
 * The shop growing: the old room, hammers and dust, a burst of light, and the new room with its name.
 * It only shows what has happened already; the state was changed before it opened.
 */
import Phaser from 'phaser';
import { t } from '../i18n';
import { badge } from '../view/haggleArt';
import { Fx } from '../view/fx/Fx';
import { PALETTE } from '../view/fx/palette';
import { rays } from '../view/fx/rays';
import { showCase } from '../view/showcaseStand';
import { gainChips } from '../view/shopGains';
import { lookOf } from '../view/shopLooks';
import { loadRoom, shopRoom } from '../view/shopRoom';
import { hammer } from '../view/smithHammer';
import { sfx } from '../view/sound';
import { C, INK, button, calm, fitText, plate, txt } from '../view/ui';

/** When each blow lands, ms, and where on the room, as shares of the screen. */
const BLOWS: [number, number, number][] = [[420, 0.3, 0.5], [860, 0.72, 0.4], [1250, 0.34, 0.3], [1580, 0.68, 0.62], [1840, 0.5, 0.46]];
const BURST_AT = 2250;
const CLOSE_AFTER_MS = 500;

export class ShopGrowScene extends Phaser.Scene {
  private size = 2;
  private done: () => void = () => undefined;
  private fx!: Fx;
  private old: Phaser.GameObjects.GameObject[] = [];
  private revealedAt = 0;
  private closing = false;

  constructor() {
    super('ShopGrow');
  }

  init(data: { size: number; onDone?: () => void }): void {
    this.size = data.size;
    this.done = data.onDone ?? (() => undefined);
  }

  preload(): void {
    loadRoom(this, this.size - 1);
    loadRoom(this, this.size);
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
    this.add.rectangle(w / 2, h / 2, w, h, C.ink).setInteractive().setDepth(-1);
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

  private build(): void {
    const { width: w, height: h } = this.scale;
    const room = shopRoom(this, 0.1, this.size - 1, 1.08);
    const title = this.add.container(w / 2, 190, [
      plate(this, 0, 0, 520, 100, 'wood'),
      txt(this, 0, -1, t('grow.working'), 40, INK.gold, { weight: 700, stroke: true }),
    ]).setDepth(40).setScale(0);
    const skip = txt(this, w / 2, h - 60, t('grow.tap'), 28, INK.cream, { weight: 600, stroke: true }).setDepth(40).setAlpha(0.8);
    this.old = [room.back, ...room.parts, title, skip];
    this.tweens.add({ targets: title, scale: 1, duration: 280, ease: 'Back.easeOut' });
    sfx('whoosh');

    // the scaffold goes up as the work goes on
    const beams: [number, number, number, number][] = [[w * 0.14, h * 0.55, 0, h * 0.8], [w * 0.86, h * 0.55, 0, h * 0.8], [w * 0.5, h * 0.27, w * 0.9, 0], [w * 0.5, h * 0.68, w * 0.9, -14], [w * 0.36, h * 0.48, 30, h * 0.5]];
    BLOWS.forEach(([at, bx, by], i) => {
      const x = w * bx;
      const y = h * by;
      const side = bx < 0.5 ? -1 : 1;
      this.time.delayedCall(at - 240, () => {
        const tool = hammer(this).setPosition(x + side * 190, y + 40).setDepth(20).setScale(1.5).setAngle(side * 25);
        tool.setScale(side * 1.5, 1.5);
        this.old.push(tool);
        this.tweens.chain({
          targets: tool,
          tweens: [
            { angle: side * 48, duration: 150, ease: 'Quad.easeOut' },
            { angle: side * -86, duration: 90, ease: 'Quad.easeIn' },
            { angle: side * -30, alpha: 0, duration: 200, ease: 'Quad.easeOut' },
          ],
        });
      });
      this.time.delayedCall(at, () => this.blow(x, y, i, beams[i]!));
    });
    // dust thickens over the old room, and the new light grows behind it
    for (let i = 0; i < 9; i++) {
      const puff = this.add.image((w * ((i * 37) % 100)) / 100, h * (0.45 + ((i * 53) % 45) / 100), 'fx-dot')
        .setDisplaySize(420, 320).setTint(0xcdb491).setAlpha(0).setDepth(18);
      this.old.push(puff);
      this.tweens.add({ targets: puff, alpha: 0.55, scale: puff.scale * 1.7, y: puff.y - 60, delay: 500 + i * 160, duration: 900 });
    }
    const core = this.add.image(w / 2, h * 0.46, 'fx-dot').setDisplaySize(100, 100).setTint(0xffd27a).setBlendMode('ADD').setDepth(19).setAlpha(0);
    this.old.push(core);
    this.tweens.add({ targets: core, alpha: 0.95, scale: core.scale * 14, delay: 1400, duration: BURST_AT - 1400, ease: 'Cubic.easeIn' });
    this.time.delayedCall(1900, () => sfx('whoosh'));
    const flash = this.add.rectangle(w / 2, h / 2, w, h, 0xfff3cf).setDepth(45).setAlpha(0);
    this.old.push(flash);
    this.tweens.add({ targets: flash, alpha: 1, delay: BURST_AT - 160, duration: 160, ease: 'Quad.easeIn' });
    this.time.delayedCall(BURST_AT, () => this.reveal());
  }

  private blow(x: number, y: number, i: number, [bx, by, bw, bh]: [number, number, number, number]): void {
    sfx('hammer', i);
    this.fx.impact(x, y, { power: 0.8 + i * 0.12, palette: PALETTE.none, debris: true });
    this.fx.puffs(x, y + 30, 7, 0xd8c4a0, { width: 200, up: 120, out: 320, size: 1.1, life: 700, alpha: 0.8 });
    this.fx.shake(10 + i * 4);
    // a new timber slams into place
    const g = this.add.graphics({ x: bx, y: by }).setDepth(8 + i);
    const long = Math.max(bw || 34, 34);
    const tall = bh > 40 ? bh : 34;
    g.fillStyle(C.ink).fillRoundedRect(-long / 2 - 5, -tall / 2 - 5, long + 10, tall + 10, 9);
    g.fillStyle(0x9a6636).fillRoundedRect(-long / 2, -tall / 2, long, tall, 6);
    g.fillStyle(0xd09a5c).fillRoundedRect(-long / 2 + 4, -tall / 2 + 4, long > tall ? long - 8 : 9, long > tall ? 9 : tall - 8, 4);
    g.fillStyle(0x3a2416);
    for (const k of [-0.42, 0.42]) g.fillCircle(long > tall ? long * k : 0, long > tall ? 0 : tall * k, 7);
    g.setAngle(bh < 0 ? -5 : bw === 30 ? 24 : 0).setScale(1.5).setAlpha(0);
    this.old.push(g);
    this.tweens.add({ targets: g, scale: 1, alpha: 1, duration: 120, ease: 'Quad.easeIn' });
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
    const room = shopRoom(this, 0, this.size, 1.04);
    const flash = this.add.rectangle(w / 2, h / 2, w, h, still ? C.ink : 0xfff3cf).setDepth(60);
    this.tweens.add({ targets: flash, alpha: 0, duration: still ? 250 : 450, ease: 'Quad.easeOut', onComplete: () => flash.destroy() });
    if (!still) {
      room.back.setScale(room.back.scaleX * 1.14, room.back.scaleY * 1.14);
      this.tweens.add({ targets: room.back, scaleX: room.back.scaleX / 1.14, scaleY: room.back.scaleY / 1.14, duration: 900, ease: 'Cubic.easeOut' });
    }
    // the words stand on a shade, the new room shines above them
    const shade = this.add.graphics().setDepth(2);
    shade.fillGradientStyle(C.ink, C.ink, C.ink, C.ink, 0, 0, 0.92, 0.92).fillRect(0, h * 0.34, w, h * 0.18);
    shade.fillStyle(C.ink, 0.92).fillRect(0, h * 0.52 - 1, w, h * 0.48 + 1);

    const py = Math.round(h * 0.51);
    const turn = rays(this, w / 2, py, 1100, 0xffd27a, 3).setAlpha(0.4);
    if (!still) this.tweens.add({ targets: turn, angle: 360, duration: 26000, repeat: -1 });
    const name = fitText(txt(this, 0, 18, t(lookOf(this.size).name), 58, INK.gold, { weight: 700, stroke: true }), 560);
    const crown = badge(this, 0, -118, 116, 'crown');
    const plaque = this.add.container(w / 2, py, [
      plate(this, 0, 0, 640, 156, 'gold'),
      txt(this, 0, -36, t('grow.done'), 30, INK.cream, { weight: 700, stroke: true }),
      name,
      crown,
    ]).setDepth(10);

    const gy = py + Math.round((h - py) * 0.34);
    const prize = showCase(this, w / 2, gy - 20, 100, 236, null, this.size - 2).setDepth(10);
    const chips = gainChips(this, w / 2, gy + 168).map(c => c.setDepth(10));
    const ok = button(this, w / 2, h - 90, 440, t('grow.ok'), () => this.tapped(), { h: 104, size: 38, shine: true }).setDepth(12);

    sfx('levelup');
    sfx('success');
    if (still) return;
    const pop = (o: Phaser.GameObjects.Container, delay: number, then?: () => void) => {
      o.setScale(0);
      this.tweens.add({ targets: o, scale: 1, delay, duration: 300, ease: 'Back.easeOut', onStart: then });
    };
    pop(plaque, 120, () => {
      this.fx.shockRing(w / 2, py, 420, 0xffe6a3, { squash: 0.5 });
      this.fx.sparks(w / 2, py - 40, 60, PALETTE.none, { spread: 300, speed: 700, size: 1.2, gravity: 900, life: 900 });
      this.fx.shake(12);
    });
    pop(prize, 450, () => sfx('coin'));
    chips.forEach((c, i) => pop(c, 620 + i * 130, () => sfx('tap')));
    pop(ok, 1000);
    for (let i = 0; i < 6; i++) {
      this.time.delayedCall(250 + i * 180, () => this.fx.sparks(w * (0.12 + ((i * 41) % 76) / 100), h * (0.1 + ((i * 29) % 30) / 100), 26, PALETTE.none, { spread: 360, speed: 420, size: 0.9, gravity: 500, life: 800 }));
    }
  }
}
