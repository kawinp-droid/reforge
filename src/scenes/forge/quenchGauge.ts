import type Phaser from 'phaser';
import { SHOP } from '../../core/config';
import { quenchWindow } from '../../core/minigame';
import { art, fit } from '../../view/art';
import { drawPanel } from '../../view/ui';
import { LAYER } from './stage';

const W = 500;
const H = 34;
const LEFT = -W / 2;
/** The longest window there is: the whole channel. A better tub marks more of it. */
const SPAN = quenchWindow(SHOP.upgradeMax.tub).zero;

/** A brass-bound gauge on the barrel: how long the pull is good for, and where the moment has got to. */
export class QuenchGauge {
  private box: Phaser.GameObjects.Container;
  private zone: Phaser.GameObjects.Graphics;
  private needle: Phaser.GameObjects.Container;

  constructor(scene: Phaser.Scene, x: number, y: number, tub: number) {
    const frame = scene.add.graphics();
    drawPanel(frame, W + 76, 84, 'wood', 30);
    const bed = scene.add.graphics();
    bed.fillStyle(0x0a0406, 0.92).fillRoundedRect(LEFT - 4, -H / 2 - 4, W + 8, H + 8, 12);

    const { perfect, zero } = quenchWindow(tub);
    const at = (ms: number) => (ms / SPAN) * W;
    const zone = (this.zone = scene.add.graphics());
    // the good stretch cools from bright to nothing, the perfect one is gold
    zone.fillGradientStyle(0x38ecff, 0x1b5e78, 0x38ecff, 0x1b5e78, 1).fillRect(LEFT + at(perfect), -H / 2, at(zero - perfect), H);
    zone.fillStyle(0xffc640).fillRect(LEFT, -H / 2, at(perfect), H);
    zone.fillStyle(0xfff3c0).fillRect(LEFT, -H / 2 + 4, at(perfect), 7);
    zone.fillStyle(0xfff3c0).fillRect(LEFT + at(zero) - 4, -H / 2 - 6, 4, H + 12);
    zone.setAlpha(0.5);

    const needle = scene.add.graphics();
    needle.fillStyle(0x140805).fillRoundedRect(-8, -34, 16, 68, 8).fillStyle(0xffffff).fillRoundedRect(-4, -30, 8, 60, 4);
    const glow = scene.add.image(0, 0, 'fx-dot').setDisplaySize(64, 96).setTint(0xbff6ff).setBlendMode('ADD');
    this.needle = scene.add.container(LEFT, 0, [glow, needle]).setVisible(false);

    const icon = fit(scene.add.image(LEFT - 44, -6, art('up-tub')), 92);
    this.box = scene.add.container(x, y, [frame, bed, zone, this.needle, icon]).setDepth(LAYER.words - 2).setAlpha(0);
    scene.tweens.add({ targets: this.box, alpha: 1, y: { from: y + 40, to: y }, duration: 260, ease: 'Back.easeOut' });
  }

  /** The steam has turned `ms` ago (null: not yet). */
  show(ms: number | null): void {
    this.zone.setAlpha(ms === null ? 0.5 : 1);
    this.needle.setVisible(ms !== null);
    if (ms !== null) this.needle.x = LEFT + (Math.min(SPAN, Math.max(0, ms)) / SPAN) * W;
  }

  destroy(): void {
    this.box.destroy();
  }
}
