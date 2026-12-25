import Phaser from 'phaser';
import { t } from '../../i18n';
import type { Fx } from '../fx/Fx';
import { sfx } from '../sound';
import { INK, calm, fitText, txt } from '../ui';
import type { MobFig } from './MobFig';
import { piece } from './pieces';

const { min, max } = Math;
/** Seconds: the camera arrives, the roar, the camera goes back, the end. */
const THERE = 0.75;
const ROAR = 0.95;
const BACK = 2.45;
const END = 3;
const ease = (k: number): number => {
  const x = min(1, max(0, k));
  return x * x * (3 - 2 * x);
};

/** The master of the lair shows itself: bars, the camera goes to it, it roars, its name. With less motion only the name. */
export class Meeting {
  private t = 0;
  private roared = false;
  private bars: Phaser.GameObjects.Rectangle[];
  private box: Phaser.GameObjects.Container;
  private skip: Phaser.GameObjects.Text;
  private still = calm();
  private high: number;
  over = false;

  constructor(private scene: Phaser.Scene, private fx: Fx, private fig: MobFig | undefined, name: string, under: string, private great: boolean) {
    const { width, height } = scene.scale;
    this.high = height * 0.115;
    this.bars = [-1, 1].map(s => scene.add.rectangle(width / 2, s < 0 ? -this.high : height + this.high, width * 1.2, this.high * 2, 0x050307).setScrollFactor(0).setDepth(49).setVisible(!this.still));
    const parts: Phaser.GameObjects.GameObject[] = [
      piece(scene, 0, 0, 'rays', 1.7).setBlendMode('ADD').setTint(great ? 0xff2a18 : 0xffb040).setAlpha(0.6),
      piece(scene, 0, 0, great ? 'plaque-red' : 'plaque', 0.84),
      fitText(txt(scene, 0, 0, name, 54, great ? INK.white : INK.gold, { weight: 700, stroke: true }), 540),
    ];
    if (great) parts.push(piece(scene, 0, -108, 'skull-big', 0.74));
    if (under) parts.push(txt(scene, 0, 84, under, 36, great ? '#ffb0a0' : INK.cream, { weight: 700, stroke: true }));
    this.box = scene.add.container(width / 2, height * 0.72, parts).setScrollFactor(0, 0, true).setDepth(49.5).setVisible(this.still);
    this.skip = txt(scene, width / 2, height - this.high * 0.5, t('hunt.skip'), 28, INK.cream, { weight: 600 }).setScrollFactor(0).setDepth(49.5).setAlpha(this.still ? 0.8 : 0);
    sfx('cutin');
  }

  /** How far the camera is on the monster, 0 to 1. */
  get look(): number {
    return this.still || this.over ? 0 : ease(this.t / THERE) * (1 - ease((this.t - BACK) / (END - BACK)));
  }

  update(dt: number): void {
    if (this.over) return;
    this.t += dt;
    const { t: time, high } = this;
    if (this.still) {
      if (time > 1.6) this.end();
      return;
    }
    const k = ease(time / 0.35) * (1 - ease((time - BACK) / 0.45));
    this.bars[0]!.y = -high + high * k;
    this.bars[1]!.y = this.scene.scale.height + high - high * k;
    this.skip.setAlpha(0.8 * k);
    if (!this.roared && time > ROAR) this.roar();
    if (this.roared) {
      const on = ease((time - ROAR - 0.12) / 0.18);
      this.box.setAlpha(on * (1 - ease((time - BACK) / 0.3))).setScale(1.9 - 0.9 * on);
      if (time < ROAR + 0.8) this.fx.shake(6);
    }
    if (time >= END) this.end();
  }

  private roar(): void {
    const { fx, fig, great } = this;
    this.roared = true;
    this.box.setVisible(true);
    fx.shake(great ? 24 : 14);
    sfx('explode');
    if (!fig) return;
    fig.roar(1.2);
    const p = fig.middle();
    const y = p.y - fig.h * 0.25;
    fx.shockRing(p.x, y, 420, great ? 0xff5030 : 0xffc060, { life: 520 });
    fx.shockRing(p.x, y, 260, 0xffffff, { life: 380 });
    fx.speedLines(p.x, y, great ? 0xff7050 : 0xffd080, 420);
  }

  /** A tap ends it, but not the one that was meant for the walk. */
  tap(): void {
    if (this.t > 0.25) this.end();
  }

  end(): void {
    if (this.over) return;
    this.over = true;
    for (const o of [...this.bars, this.box, this.skip]) o.destroy();
  }
}
