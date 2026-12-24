import type Phaser from 'phaser';
import { t } from '../../i18n';
import type { Point } from '../fx/cinema';
import { paint } from '../fx/textures';
import { INK, fitText, plate, txt } from '../ui';

/** After this long without a finger the hand shows again what to do. */
const SHOW_AGAIN_MS = 1100;

/**
 * A moment of a story that is in the player's hands. The story's clock stands still until it is over. It cannot be
 * failed, and must go on by itself when nobody touches the glass: `idle` tells it for how long nobody has.
 */
export interface Touch {
  /** The few words of the hint. */
  words: string;
  /** Where the hand of the hint is, and how far it presses (0-1). `clock`: ms since it began to show. */
  hand(clock: number): Point & { down: number };
  open?(): void;
  down?(p: Point): void;
  move?(p: Point): void;
  up?(): void;
  /** True when it is over. */
  update(dt: number, idle: number): boolean;
}

/** A smith's glove, its finger at the picture's top left. */
function glove(scene: Phaser.Scene): string {
  return paint(scene, 'fx-glove', 150, 176, ctx => {
    ctx.lineJoin = ctx.lineCap = 'round';
    const hand = new Path2D('M20 14 C28 4 42 8 46 20 L64 70 C70 62 82 62 87 70 C94 64 105 67 109 76 C117 72 127 78 129 88 L138 118 C142 134 136 146 126 152 L78 166 C62 162 40 134 22 112 C14 100 24 88 38 94 L47 100 L18 30 C16 24 16 18 20 14 Z');
    const cuff = new Path2D('M72 158 L132 138 L142 160 L82 174 Z');
    ctx.strokeStyle = '#1c0f10';
    ctx.lineWidth = 12;
    ctx.stroke(cuff);
    ctx.stroke(hand);
    ctx.fillStyle = '#b5482e';
    ctx.fill(cuff);
    const skin = ctx.createLinearGradient(20, 10, 120, 160);
    skin.addColorStop(0, '#fff3d6');
    skin.addColorStop(1, '#e2a765');
    ctx.fillStyle = skin;
    ctx.fill(hand);
    ctx.strokeStyle = 'rgba(94,46,24,0.75)';
    ctx.lineWidth = 4;
    ctx.stroke(new Path2D('M64 70 L72 96 M87 72 L93 94 M109 78 L113 95'));
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.stroke(new Path2D('M29 20 L43 58'));
  });
}

/** Says at a glance what the finger is asked to do: a moving hand where it is done, and a few words below. */
export class Hint {
  readonly sign: Phaser.GameObjects.Container;
  private hand: Phaser.GameObjects.Image;
  private rings: Phaser.GameObjects.Image[];
  private clock = 0;
  private seen = 0;

  constructor(scene: Phaser.Scene, private touch: Touch, private calm: boolean, depth: number) {
    const { width, height } = scene.scale;
    this.rings = [0, 1].map(() => scene.add.image(0, 0, 'fx-ring').setDepth(depth).setAlpha(0));
    this.hand = scene.add.image(0, 0, glove(scene)).setOrigin(0.16, 0.07).setDepth(depth).setAlpha(0);
    const words = fitText(txt(scene, 0, 0, t(touch.words), 50, INK.gold, { weight: 700, stroke: true }), 560);
    this.sign = scene.add.container(width / 2, height - 118, [plate(scene, 0, 0, Math.max(420, words.width + 110), 116, 'dark'), words]).setDepth(depth);
  }

  update(dt: number, idle: number): void {
    this.clock += dt;
    const on = idle > SHOW_AGAIN_MS || this.clock < 500;
    this.seen = Math.max(0, Math.min(1, this.seen + (on ? dt : -dt) / 160));
    const { x, y, down } = this.touch.hand(this.clock);
    this.hand.setPosition(x + (1 - down) * 26, y + (1 - down) * 30).setScale(1.12 - 0.14 * down).setAngle(-14 + 5 * down).setAlpha(this.seen);
    this.rings.forEach((r, i) => {
      const k = this.calm ? 0.5 : (this.clock / 900 + i / 2) % 1;
      r.setPosition(x, y).setDisplaySize(60 + 190 * k, 60 + 190 * k).setAlpha(this.seen * (1 - k) * (0.35 + 0.65 * down));
    });
    this.sign.setAlpha(Math.min(1, this.clock / 160));
    // the words swell a little, so the eye finds them
    if (!this.calm) (this.sign.list[1] as Phaser.GameObjects.Text).setY(Math.sin(this.clock / 210) * 2.5);
  }

  destroy(): void {
    for (const it of [this.hand, ...this.rings, this.sign]) it.destroy();
  }
}
