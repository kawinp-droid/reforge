/**
 * A stage passed: its gem lights up, the next one wakes, and the reward flies in. It only shows what has happened
 * already; the reward was given before it started.
 */
import Phaser from 'phaser';
import { t } from '../i18n';
import { cover, lazyArt, matKeys } from '../view/art';
import { guildFlag } from '../view/campArt';
import { Fx } from '../view/fx/Fx';
import { PALETTE } from '../view/fx/palette';
import { rays } from '../view/fx/rays';
import { type RewardItem, rewardItems } from '../view/pathLogic';
import { sfx } from '../view/sound';
import { gemKey, rewardPiece, stageTrack } from '../view/stageArt';
import { C, INK, button, calm, fitText, panel, plate, txt } from '../view/ui';
import type { stageReward } from '../core/stages';

/** When the gem lights, the pieces start to fly, and the scene may be closed, ms. */
const LIGHT_AT = 450;
const PIECES_AT = 800;
const CLOSE_AFTER_MS = 500;

export interface StagePassData { n: 1 | 2; dungeon: string; reward: ReturnType<typeof stageReward>; onDone?: () => void }

export class StagePassScene extends Phaser.Scene {
  private info!: StagePassData;
  private items: RewardItem[] = [];
  private fx!: Fx;
  private parts: Phaser.GameObjects.GameObject[] = [];
  private shownAt = 0;
  private settled = false;
  private closing = false;

  constructor() {
    super('StagePass');
  }

  init(data: StagePassData): void {
    this.info = data;
    this.items = rewardItems(data.reward);
  }

  preload(): void {
    lazyArt(this, [`dgn-${this.info.dungeon}`, ...matKeys(Object.keys(this.info.reward.materials))]);
  }

  create(): void {
    this.scene.bringToTop();
    this.parts = [];
    this.settled = false;
    this.closing = false;
    this.shownAt = this.time.now;
    this.tweens.timeScale = 1;
    this.cameras.main.resetFX();
    const { width: w, height: h } = this.scale;
    // takes every touch, so that none reaches the town underneath
    this.add.rectangle(w / 2, h / 2, w, h, C.ink).setInteractive().setDepth(-3);
    cover(this, `dgn-${this.info.dungeon}`).setDepth(-2);
    this.add.rectangle(w / 2, h / 2, w, h, 0x140c09, 0.74).setDepth(-1);
    this.fx = new Fx(this, 30, 5);
    this.input.on('pointerdown', () => this.tapped());
    this.build(calm());
  }

  update(_time: number, delta: number): void {
    this.fx?.update(delta);
  }

  private tapped(): void {
    if (!this.settled) return this.settle();
    if (this.time.now - this.shownAt > CLOSE_AFTER_MS) this.close();
  }

  private close(): void {
    if (this.closing) return;
    this.closing = true;
    sfx('tap');
    const done = this.info.onDone;
    this.scene.stop();
    done?.();
  }

  /** Skips the show: everything stands in its place. */
  private settle(): void {
    if (this.settled) return;
    this.time.removeAllEvents();
    this.tweens.killAll();
    this.cameras.main.resetFX();
    for (const o of this.parts) o.destroy();
    this.parts = [];
    this.shownAt = this.time.now;
    this.build(true);
  }

  private build(still: boolean): void {
    const { width: w, height: h } = this.scale;
    const { n } = this.info;
    this.settled = still;
    const keep = <T extends Phaser.GameObjects.GameObject>(o: T): T => (this.parts.push(o), o);
    const top = (h - 1180) / 2;

    const light = keep(rays(this, w / 2, top + 330, 1300, 0x3fa8ff, 0)).setAlpha(0.45);
    keep(guildFlag(this, 68, top + 116));
    keep(guildFlag(this, w - 68, top + 116));

    const title = keep(this.add.container(w / 2, top + 130, [
      plate(this, 0, 0, 500, 120, 'gold'),
      fitText(txt(this, 0, -3, t('path.passed', { stage: t(`path.stage.${n}`) }), 46, INK.gold, { weight: 700, stroke: true }), 460),
    ])).setDepth(10);

    // the marks: the one passed is still dark gold until its light comes
    keep(plate(this, w / 2, top + 372, 660, 260, 'dark'));
    const track = stageTrack(this, w / 2, top + 350, still ? n + 1 : n, 214, 1.25);
    keep(track.box).setDepth(8);

    keep(panel(this, w / 2, top + 690, 660, 320, 'wood'));
    keep(plate(this, w / 2, top + 532, 240, 70, 'gold')).setDepth(2);
    keep(txt(this, w / 2, top + 531, t('path.reward'), 32, INK.gold, { weight: 700, stroke: true })).setDepth(3);
    const spots = this.spots(top + 690);
    const pieces = this.items.map((item, i) => keep(rewardPiece(this, spots[i].x, spots[i].y, spots[i].size, item)).setDepth(12));

    const next = keep(this.add.container(w / 2, top + 920, [
      plate(this, 0, 0, 520, 92, 'slot-on'),
      this.add.image(-206, 0, gemKey(this, 'now')).setDisplaySize(64, 64),
      fitText(txt(this, 28, -1, t('path.passed.next', { stage: t(`path.stage.${n + 1}`) }), 34, INK.cream, { weight: 700, stroke: true }), 400),
    ])).setDepth(10);
    const ok = keep(button(this, w / 2, top + 1070, 480, t('path.passed.ok'), () => this.tapped(), { h: 108, size: 42, shine: true })).setDepth(12);

    if (still) {
      if (!calm()) this.tweens.add({ targets: light, angle: 360, duration: 26000, repeat: -1 });
      return;
    }
    sfx('charge');
    this.tweens.add({ targets: light, angle: 360, duration: 26000, repeat: -1 });
    title.setScale(0);
    this.tweens.add({ targets: title, scale: 1, duration: 280, ease: 'Back.easeOut' });
    for (const o of [next, ok, ...pieces]) o.setVisible(false);
    const at = (i: number) => ({ x: w / 2 + (i - 1) * 214, y: top + 350 });
    this.time.delayedCall(LIGHT_AT, () => {
      sfx('levelup');
      const lit = stageTrack(this, w / 2, top + 350, n + 1, 214, 1.25);
      keep(lit.box).setDepth(8);
      track.box.setVisible(false);
      const { x, y } = at(n - 1);
      this.fx.impact(x, y, { power: 1.3, palette: PALETTE.ice });
      this.fx.shockRing(x, y, 360, 0x9be8ff);
      this.fx.shake(14);
      this.tweens.add({ targets: lit.gems[n - 1], scale: { from: lit.gems[n - 1].scale * 1.9, to: lit.gems[n - 1].scale }, angle: { from: -90, to: 0 }, duration: 320, ease: 'Back.easeOut' });
    });
    pieces.forEach((piece, i) => {
      const spot = spots[i];
      const scale = piece.scale;
      this.time.delayedCall(PIECES_AT + i * 110, () => {
        piece.setVisible(true).setPosition(at(n - 1).x, at(n - 1).y).setScale(0.2);
        this.tweens.add({ targets: piece, x: spot.x, y: spot.y, scale, duration: 340, ease: 'Back.easeOut', onComplete: () => {
          sfx('coin');
          this.fx.sparks(spot.x, spot.y, 16, PALETTE.none, { spread: 360, speed: 340, size: 0.8, gravity: 500, life: 600 });
        } });
      });
    });
    const after = PIECES_AT + pieces.length * 110 + 340;
    this.time.delayedCall(after, () => {
      this.settled = true;
      this.shownAt = this.time.now;
      for (const o of [next, ok]) {
        o.setVisible(true).setScale(0);
        this.tweens.add({ targets: o, scale: 1, duration: 260, ease: 'Back.easeOut' });
      }
    });
  }

  /** Where each piece lands, in rows of at most four around `y`; coins and a riddle are wider and take a row. */
  private spots(y: number): { x: number; y: number; size: number }[] {
    const { width: w } = this.scale;
    const wide = this.items.some(i => i.kind !== 'mat');
    const across = wide ? 1 : Math.min(3, this.items.length);
    const size = wide ? 110 : 124;
    const rows = Math.ceil(this.items.length / across);
    return this.items.map((_, i) => ({
      x: w / 2 + ((i % across) - (Math.min(across, this.items.length - Math.floor(i / across) * across) - 1) / 2) * (size + 18),
      y: y + (Math.floor(i / across) - (rows - 1) / 2) * (size + 12),
      size,
    }));
  }
}
