import type Phaser from 'phaser';
import { FORGE } from '../../core/config';
import { quenchTrack, quenchWindow } from '../../core/minigame';
import { art, fit } from '../../view/art';
import { paint } from '../../view/fx/textures';
import { plate } from '../../view/ui';
import { lit, piece } from './forgeArt';
import { LAYER } from './stage';

/** The channel inside the trough's gold frame. */
const W = 606;
const H = 34;

/** Where a moment stands along the channel, from its middle. */
const at = (ms: number): number => (quenchTrack(ms, FORGE.quenchRunMs) - 0.5) * W;

/**
 * What lies in the channel, to the needle's own scale: dark water where a pull is worth nothing, blue that
 * brightens as the score does, and gold where it is perfect.
 */
function bed(scene: Phaser.Scene, tub: number): string {
  const { perfect, zero } = quenchWindow(tub);
  return paint(scene, `quench-bed-${tub}`, W, H, ctx => {
    const x = (ms: number) => at(ms) + W / 2;
    const fill = (from: number, to: number, stops: string[]) => {
      const g = ctx.createLinearGradient(from, 0, to, 0);
      stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
      ctx.fillStyle = g;
      ctx.fillRect(Math.min(from, to), 0, Math.abs(to - from), H);
    };
    ctx.fillStyle = '#140c14';
    ctx.fillRect(0, 0, W, H);
    for (const side of [-1, 1]) {
      const [near, far] = [x(side * perfect), x(side * zero)];
      fill(far, near, ['#123458', '#1a6aa6', '#2cbcf0', '#a6f6ff']);
      // arrows cut in the water, all pointing at the gold
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      for (let px = near + side * 24; side * (far - px) > 14; px += side * 34) {
        ctx.strokeStyle = 'rgba(225,253,255,0.4)';
        ctx.beginPath();
        ctx.moveTo(px + side * 5, 8);
        ctx.lineTo(px - side * 5, H / 2);
        ctx.lineTo(px + side * 5, H - 8);
        ctx.stroke();
      }
      ctx.fillStyle = '#d8fbff';
      ctx.fillRect(far - 1.5, 0, 3, H);
    }
    const [a, b] = [x(-perfect), x(perfect)];
    fill(a, b, ['#e8901a', '#ffd24a', '#fff6c8', '#ffd24a', '#e8901a']);
    ctx.fillStyle = '#2a1406';
    for (const px of [a, b]) ctx.fillRect(px - 2, 0, 4, H);
    // glass over it all: light above, shade below
    const gloss = ctx.createLinearGradient(0, 0, 0, H);
    gloss.addColorStop(0, 'rgba(255,255,255,0.45)');
    gloss.addColorStop(0.35, 'rgba(255,255,255,0.08)');
    gloss.addColorStop(0.7, 'rgba(0,0,0,0)');
    gloss.addColorStop(1, 'rgba(10,0,0,0.55)');
    ctx.fillStyle = gloss;
    ctx.fillRect(0, 0, W, H);
  });
}

/** The gold's own stone, standing proud of the frame: its sides are exactly where perfect begins and ends. */
function crown(scene: Phaser.Scene, tub: number): string {
  const { perfect } = quenchWindow(tub);
  const w = at(perfect) - at(-perfect);
  const [cw, ch] = [Math.ceil(w) + 12, 80];
  return paint(scene, `quench-gold-${tub}`, cw, ch, ctx => {
    ctx.translate(cw / 2, ch / 2);
    const half = w / 2;
    const stone = (inset: number) => {
      const [x, y] = [half - inset, 27 - inset];
      ctx.beginPath();
      for (const [px, py] of [[-x, -y], [0, -y - 10], [x, -y], [x, y], [0, y + 10], [-x, y]]) ctx.lineTo(px, py);
      ctx.closePath();
    };
    ctx.lineJoin = 'round';
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#2a1406';
    stone(0);
    ctx.stroke();
    const rim = ctx.createLinearGradient(-half, -30, half, 30);
    rim.addColorStop(0, '#fff2b8');
    rim.addColorStop(0.5, '#f2b32e');
    rim.addColorStop(1, '#9a5a12');
    ctx.fillStyle = rim;
    ctx.fill();
    const face = ctx.createLinearGradient(0, -24, 0, 24);
    face.addColorStop(0, '#fffbe0');
    face.addColorStop(0.45, '#ffd445');
    face.addColorStop(0.55, '#ffbe28');
    face.addColorStop(1, '#e07c0c');
    ctx.fillStyle = face;
    stone(6);
    ctx.fill();
    // one hard glint across the cut
    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    for (const [px, py] of [[-half, -6], [half, -34], [half, -20], [-half, 8]]) ctx.lineTo(px, py);
    ctx.fill();
    ctx.restore();
  });
}

/** The needle's blade: a sliver of white light in an ink edge. */
function blade(scene: Phaser.Scene): string {
  return paint(scene, 'quench-blade', 24, 82, ctx => {
    const shape = (grow: number) => {
      ctx.beginPath();
      ctx.moveTo(12, 2 - grow);
      ctx.lineTo(18 + grow, 16);
      ctx.lineTo(16 + grow, 80 + grow / 2);
      ctx.lineTo(8 - grow, 80 + grow / 2);
      ctx.lineTo(6 - grow, 16);
      ctx.closePath();
    };
    ctx.fillStyle = '#1a0c08';
    shape(3);
    ctx.fill();
    const g = ctx.createLinearGradient(6, 0, 18, 0);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.5, '#f4ffff');
    g.addColorStop(1, '#8fd8ee');
    ctx.fillStyle = g;
    shape(0);
    ctx.fill();
  });
}

/**
 * The gauge on the barrel: the needle runs in from the left at one speed, and the gold in the middle is the
 * moment to pull.
 */
export class QuenchGauge {
  private box: Phaser.GameObjects.Container;
  private zone: Phaser.GameObjects.Image;
  private needle: Phaser.GameObjects.Container;
  private arrow: Phaser.GameObjects.Image;
  private glow: Phaser.GameObjects.Image;
  private marks: Phaser.GameObjects.Image[];
  private star: Phaser.GameObjects.Image;
  private flare: Phaser.GameObjects.Image;
  private passed = false;

  constructor(private scene: Phaser.Scene, x: number, y: number, tub: number, private calm: boolean) {
    const zone = (this.zone = scene.add.image(0, 0, bed(scene, tub)));
    const frame = piece(scene, 'trough');

    // the gold: a light behind, the stone over the frame's middle and a star above it
    const light = lit(scene, 'halo').setTint(0xffc040).setDisplaySize(150, 150);
    const gold = scene.add.image(0, 0, crown(scene, tub));
    this.flare = lit(scene, 'flare', 0, -4).setTint(0xffd060).setScale(0.36).setAlpha(0.35);
    this.star = piece(scene, 'glyph-tap', 0, -66).setScale(0.7);
    this.marks = [light, gold, this.star];

    this.glow = lit(scene, 'halo').setTint(0x9ff4ff).setDisplaySize(70, 100);
    const sliver = scene.add.image(0, -2, blade(scene));
    this.arrow = piece(scene, 'pointer', 0, 66).setAngle(-90);
    this.needle = scene.add.container(at(-FORGE.quenchRunMs), 0, [this.glow, sliver, this.arrow]);

    const badge = plate(scene, -266, -72, 76, 76, 'round');
    const icon = fit(scene.add.image(-266, -75, art('up-tub')), 58);
    this.box = scene.add.container(x, y, [zone, frame, light, gold, this.flare, this.star, this.needle, badge, icon]).setScale(1.05).setDepth(LAYER.words - 2).setAlpha(0);
    scene.tweens.add({ targets: this.box, alpha: 1, y: { from: y + 40, to: y }, duration: 260, ease: 'Back.easeOut' });
    this.show(null);
  }

  /** The needle's place, `ms` from the moment (null: it has not set out). */
  show(ms: number | null): void {
    const idle = ms === null;
    this.zone.setTint(idle ? 0x6a6470 : 0xffffff);
    for (const it of this.marks) it.setAlpha(idle ? 0.7 : 1);
    this.glow.setAlpha(idle ? 0 : 1);
    this.arrow.setTint(idle ? 0x8a8078 : 0xffffff);
    this.needle.setAlpha(idle ? 0.8 : 1).x = at(ms ?? -FORGE.quenchRunMs);
    const there = ms !== null && ms >= 0;
    if (there && !this.passed) {
      // the moment itself: the mark bursts
      this.flare.setAlpha(1).setScale(this.calm ? 0.6 : 0.9);
      this.scene.tweens.add({ targets: this.flare, alpha: 0.35, scale: 0.36, duration: 420, ease: 'Quad.easeOut' });
      if (!this.calm) this.scene.tweens.add({ targets: this.star, scale: { from: 1.2, to: 0.7 }, duration: 300, ease: 'Back.easeOut' });
    }
    this.passed = there;
  }

  destroy(): void {
    this.box.destroy();
  }
}
