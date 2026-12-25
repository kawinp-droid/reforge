import Phaser from 'phaser';
import { HUNT } from '../../core/config';
import type { HuntMap } from '../../core/huntMap';
import type { Fx } from '../fx/Fx';
import { piece } from './pieces';

const { cos, sin, atan2, min, max } = Math;
const TILT = HUNT.tilt;

interface Bar { x: number; y: number; light: Phaser.GameObjects.Image; core: Phaser.GameObjects.Image; foot: Phaser.GameObjects.Image; at: number }

/** The wall of light across the mouth of the lair: closed until enough packs have fallen, and again while he fights inside. */
export class Barrier {
  private bars: Bar[] = [];
  private lock: Phaser.GameObjects.Image;
  private shown = 0;
  private time = 0;
  /** Where it stands, on the ground. */
  readonly at: { x: number; y: number };

  constructor(scene: Phaser.Scene, map: HuntMap, private color: number) {
    const lair = map.rooms[map.lair]!;
    const hall = map.halls.find(h => h.a === lair.id || h.b === lair.id)!;
    const from = map.rooms[hall.a === lair.id ? hall.b : hall.a]!;
    const a = atan2(from.y - lair.y, from.x - lair.x);
    this.at = { x: lair.x + cos(a) * (lair.r + 6), y: lair.y + sin(a) * (lair.r + 6) };
    const n = 9;
    for (let i = 0; i < n; i++) {
      const far = ((i / (n - 1)) * 2 - 1) * hall.half;
      const [x, y] = [this.at.x - sin(a) * far, (this.at.y + cos(a) * far) * TILT];
      const depth = 10 + y / 1000;
      this.bars.push({
        x, y, at: i,
        foot: scene.add.image(x, y, 'fx-dot').setBlendMode('ADD').setTint(color).setScale(1.5, 0.6).setDepth(4),
        light: piece(scene, x, y + 8, 'beam', 1).setOrigin(0.5, 0.86).setBlendMode('ADD').setTint(color).setDepth(depth),
        core: piece(scene, x, y + 8, 'beam', 0.5).setOrigin(0.5, 0.86).setBlendMode('ADD').setDepth(depth),
      });
    }
    const y = this.at.y * TILT;
    this.lock = piece(scene, this.at.x, y - 78, 'lock', 0.8).setDepth(10.08 + y / 1000);
  }

  update(dt: number, closed: boolean, locked: boolean): void {
    this.time += dt;
    this.shown = closed ? min(1, this.shown + dt * 4) : max(0, this.shown - dt * 3);
    const on = this.shown > 0;
    for (const b of this.bars) {
      const beat = 0.5 + 0.5 * sin(this.time * 5 + b.at * 1.9);
      b.light.setVisible(on).setScale(1.1, (1.05 + beat * 0.2) * this.shown).setAlpha(0.7);
      b.core.setVisible(on).setScale(0.22, (0.95 + beat * 0.25) * this.shown).setAlpha(0.4);
      b.foot.setVisible(on).setAlpha(0.5 * this.shown);
    }
    this.lock.setVisible(closed && !locked && this.shown > 0.5).setY(this.at.y * TILT - 78 + 5 * sin(this.time * 2.4));
  }

  /** It breaks. */
  burst(fx: Fx): void {
    for (const b of this.bars) {
      fx.shards(b.x, b.y - 50, 3, this.color, 560);
      fx.puffs(b.x, b.y, 1, this.color, { width: 20, up: 90, out: 60, size: 0.5, life: 500, alpha: 0.5 });
    }
    fx.shockRing(this.at.x, this.at.y * TILT, 260, this.color, { squash: TILT, life: 460 });
  }

  destroy(): void {
    for (const b of this.bars) [b.light, b.core, b.foot].forEach(o => o.destroy());
    this.lock.destroy();
  }
}
