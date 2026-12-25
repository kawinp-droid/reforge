/**
 * The end of the climb: the whole guild at its camp before the ruins, and the smith given its highest title. It only
 * shows what has happened already; the game was marked finished before it started.
 */
import Phaser from 'phaser';
import { DEFAULT_HERO, t } from '../i18n';
import { getState } from '../store';
import { lazyArt, portraitKey } from '../view/art';
import { GH, archGate, guildCamp } from '../view/campArt';
import { Fx } from '../view/fx/Fx';
import { PALETTE } from '../view/fx/palette';
import { rays } from '../view/fx/rays';
import { sfx } from '../view/sound';
import { gemKey } from '../view/stageArt';
import { C, INK, button, calm, fitText, plate, txt } from '../view/ui';

const DUNGEON = 'ruins';
/** When the light takes over, ms. */
const BURST_AT = 1700;
const CLOSE_AFTER_MS = 900;

export class FinishScene extends Phaser.Scene {
  private done: () => void = () => undefined;
  private looks: number[] = [];
  private fx!: Fx;
  private old: Phaser.GameObjects.GameObject[] = [];
  private revealedAt = 0;
  private closing = false;

  constructor() {
    super('Finish');
  }

  init(data: { onDone?: () => void }): void {
    this.done = data.onDone ?? (() => undefined);
    // the three most seasoned stand with him
    this.looks = [...getState().town].sort((a, b) => b.level - a.level || b.bond - a.bond).slice(0, 3).map(a => a.look);
  }

  preload(): void {
    lazyArt(this, [`dgn-${DUNGEON}`, ...this.looks.map(look => portraitKey(look))]);
  }

  create(): void {
    this.scene.bringToTop();
    this.old = [];
    this.revealedAt = 0;
    this.closing = false;
    this.tweens.timeScale = 1;
    this.cameras.main.resetFX();
    const { width: w, height: h } = this.scale;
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

  /** The middle of the arch. */
  private get gy(): number {
    return Math.round(this.scale.height * 0.36);
  }

  private build(): void {
    const { width: w, height: h } = this.scale;
    const title = this.add.container(w / 2, this.gy - GH / 2 - 60, [
      plate(this, 0, 0, 540, 96, 'wood'),
      fitText(txt(this, 0, -1, t('finish.camp'), 40, INK.gold, { weight: 700, stroke: true }), 500),
    ]).setDepth(10).setScale(0);
    this.tweens.add({ targets: title, scale: 1, duration: 300, ease: 'Back.easeOut' });
    const gate = archGate(this, w / 2, this.gy, DUNGEON, true).setDepth(2).setScale(0.94);
    this.tweens.add({ targets: gate, scale: 1, duration: BURST_AT, ease: 'Sine.easeIn' });
    const skip = txt(this, w / 2, h - 56, t('path.scene.tap'), 28, INK.cream, { weight: 600, stroke: true }).setDepth(10).setAlpha(0.8);
    this.old = [title, gate, skip, ...guildCamp(this, this.gy + GH / 2 + 80, this.looks)];
    sfx('charge');
    const flash = this.add.rectangle(w / 2, h / 2, w, h, 0xfff3cf).setDepth(45).setAlpha(0);
    this.old.push(flash);
    this.tweens.add({ targets: flash, alpha: 1, delay: BURST_AT - 200, duration: 200, ease: 'Quad.easeIn' });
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

    const turn = rays(this, w / 2, gy, 1700, 0xffd27a, 0).setAlpha(0.6);
    const place = archGate(this, w / 2, gy, DUNGEON, false).setDepth(2);
    const flash = this.add.rectangle(w / 2, h / 2, w, h, still ? C.ink : 0xfff3cf).setDepth(60);
    this.tweens.add({ targets: flash, alpha: 0, duration: still ? 250 : 500, ease: 'Quad.easeOut', onComplete: () => flash.destroy() });

    const ribbon = this.add.container(w / 2, gy - GH / 2 - 60, [
      plate(this, 0, 0, 600, 100, 'gold'),
      fitText(txt(this, 0, -2, t('finish.title'), 46, INK.gold, { weight: 700, stroke: true }), 556),
    ]).setDepth(10);

    // the title, on the gem of the guild
    const gem = this.add.image(0, -96, gemKey(this, 'now')).setDisplaySize(150, 150);
    const glow = this.add.image(0, -96, 'fx-dot').setDisplaySize(330, 330).setTint(0xffd060).setBlendMode('ADD').setAlpha(0.8);
    const hero = getState().heroName || DEFAULT_HERO;
    const rank = this.add.container(w / 2, gy + 190, [
      plate(this, 0, 36, 620, 176, 'gold'),
      glow,
      gem,
      fitText(txt(this, 0, 12, t('finish.rank'), 58, INK.gold, { weight: 700, stroke: true }), 570),
      fitText(txt(this, 0, 82, t('finish.given', { name: hero }), 30, INK.cream, { weight: 700, stroke: true }), 580),
    ]).setDepth(12);

    const party = guildCamp(this, gy + GH / 2 + 150, this.looks);
    for (const o of party) (o as Phaser.GameObjects.Container).setDepth(11);
    const words = this.add.container(w / 2, gy + GH / 2 + 296, [
      plate(this, 0, 0, 660, 130, 'parch'),
      txt(this, 0, 0, t('finish.text'), 28, INK.dark, { weight: 600, wrap: 630 }),
    ]).setDepth(10);
    const ok = button(this, w / 2, h - 84, 480, t('finish.ok'), () => this.tapped(), { h: 108, size: 40, shine: true }).setDepth(12);

    sfx('levelup');
    sfx('success');
    if (still) return;
    this.tweens.add({ targets: turn, angle: 360, duration: 26000, repeat: -1 });
    this.tweens.add({ targets: glow, alpha: 0.35, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    place.setScale(1.18);
    this.tweens.add({ targets: place, scale: 1, duration: 800, ease: 'Cubic.easeOut' });
    const pop = (o: Phaser.GameObjects.Container, delay: number, then?: () => void) => {
      o.setScale(0);
      this.tweens.add({ targets: o, scale: 1, delay, duration: 320, ease: 'Back.easeOut', onStart: then });
    };
    pop(ribbon, 100, () => this.fx.shake(12));
    pop(rank, 450, () => {
      sfx('clang');
      this.fx.impact(w / 2, gy + 94, { power: 1.4, palette: PALETTE.none });
      this.fx.shockRing(w / 2, gy + 190, 500, 0xffe6a3, { squash: 0.5 });
    });
    pop(words, 800);
    pop(ok, 1000);
    for (let i = 0; i < 16; i++) {
      this.time.delayedCall(200 + i * 260, () => this.fx.sparks(w * (0.1 + ((i * 41) % 80) / 100), h * (0.1 + ((i * 29) % 40) / 100), 26, PALETTE.none, { spread: 360, speed: 440, size: 0.9, gravity: 500, life: 850 }));
    }
  }
}
