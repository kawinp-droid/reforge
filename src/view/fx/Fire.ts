import Phaser from 'phaser';
import { type Palette } from './palette';

const POINTS = 9;

/**
 * A painted flame made to live: two copies on ropes that sway from the foot up, each with its own time.
 * `power` 0-1.4 is how high it burns; it follows softly, and `surge` makes it leap.
 */
export class Fire {
  private layers: { rope: Phaser.GameObjects.Rope | Phaser.GameObjects.Image; speed: number; wide: number; tall: number; phase: number }[];
  private glow: Phaser.GameObjects.Image;
  private at: number;
  private jump = 0;
  private clock = Math.random() * 1000;

  constructor(scene: Phaser.Scene, x: number, y: number, private w: number, private h: number, key: string, private palette: Palette, depth: number, public power = 0.7) {
    this.at = power;
    const webgl = scene.sys.renderer.type === Phaser.WEBGL;
    this.glow = scene.add.image(x, y - h * 0.25, 'fx-dot').setDisplaySize(w * 2.6, h * 1.9).setTint(palette.mid).setBlendMode('ADD').setDepth(depth).setAlpha(0.4);
    const frame = scene.textures.get(key).get();
    this.layers = [
      { speed: 0.9, wide: 1.22, tall: 1.14, phase: 1.7, alpha: 0.5, add: false },
      { speed: 1.25, wide: -1, tall: 1, phase: 0, alpha: 1, add: false },
      { speed: 1.9, wide: 0.62, tall: 0.72, phase: 4.1, alpha: 0.65, add: true },
    ].map((l, i) => {
      const points = Array.from({ length: POINTS }, (_, n) => new Phaser.Math.Vector2(0, frame.height * (n / (POINTS - 1) - 1)));
      const rope = webgl ? scene.add.rope(x, y, key, undefined, points, false) : scene.add.image(x, y, key).setOrigin(0.5, 1);
      rope.setDepth(depth + 0.01 * (i + 1)).setAlpha(l.alpha);
      if (l.add) rope.setBlendMode('ADD');
      return { rope, speed: l.speed, wide: l.wide, tall: l.tall, phase: l.phase };
    });
    this.tall = frame.height;
    this.broad = frame.width;
    this.update(0);
  }

  private tall: number;
  private broad: number;

  /** The flame leaps and settles. */
  surge(by = 0.5): void {
    this.jump = Math.max(this.jump, by);
  }

  update(dt: number): void {
    this.clock += dt;
    this.at += (this.power - this.at) * Math.min(1, dt / 140);
    this.jump *= Math.exp(-dt / 190);
    const now = this.at + this.jump;
    const t = this.clock / 1000;
    for (const l of this.layers) {
      const beat = 1 + 0.06 * Math.sin(t * 9 * l.speed + l.phase) + 0.04 * Math.sin(t * 17.3 * l.speed + l.phase * 2);
      const sx = (this.w / this.broad) * l.wide * (0.62 + 0.38 * now) * (2 - beat);
      l.rope.setScale(sx, (this.h / this.tall) * l.tall * (0.2 + 0.8 * now) * beat);
      if (l.rope instanceof Phaser.GameObjects.Rope) {
        l.rope.points.forEach((p, n) => {
          const up = 1 - n / (POINTS - 1);
          p.x = Math.sin(t * 7.2 * l.speed + l.phase - up * 4.2) * 17 * up * up + Math.sin(t * 12.1 * l.speed - up * 7.5) * 7 * up;
        });
        l.rope.setDirty();
      }
    }
    this.glow.setAlpha(Math.min(0.75, 0.22 + 0.3 * now + 0.04 * Math.sin(t * 23)));
  }

  setVisible(on: boolean): void {
    this.glow.setVisible(on);
    for (const l of this.layers) l.rope.setVisible(on);
  }

  get light(): number {
    return this.at + this.jump;
  }

  get colors(): Palette {
    return this.palette;
  }

  moveTo(x: number, y: number): void {
    this.glow.setPosition(x, y - this.h * 0.25);
    for (const l of this.layers) l.rope.setPosition(x, y);
  }

  destroy(): void {
    this.glow.destroy();
    for (const l of this.layers) l.rope.destroy();
  }
}
