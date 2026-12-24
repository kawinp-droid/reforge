import Phaser from 'phaser';
import { EASE } from './Timeline';
import { paint } from './textures';

const KEY = 'fx-feather';
const GOLD = 'fx-feather-gold';
const W = 72;
const H = 256;

/** One feather, quill down: a narrow leading side, a broad trailing one with two splits, a shaft, a dark edge. */
export function featherTexture(scene: Phaser.Scene, gold = false): string {
  return paint(scene, gold ? GOLD : KEY, W, H, ctx => {
    const x = 30;
    const shape = () => {
      ctx.beginPath();
      ctx.moveTo(x, H - 2);
      ctx.bezierCurveTo(x - 16, H - 40, x - 24, H * 0.45, x - 14, H * 0.2);
      ctx.quadraticCurveTo(x - 6, 6, x + 8, 3);
      ctx.bezierCurveTo(x + 30, 14, x + 40, H * 0.3, x + 37, H * 0.44);
      ctx.lineTo(x + 24, H * 0.49);
      ctx.lineTo(x + 36, H * 0.53);
      ctx.bezierCurveTo(x + 34, H * 0.66, x + 27, H * 0.7, x + 24, H * 0.72);
      ctx.lineTo(x + 14, H * 0.73);
      ctx.bezierCurveTo(x + 22, H * 0.78, x + 12, H - 34, x, H - 2);
      ctx.closePath();
    };
    shape();
    const body = ctx.createLinearGradient(x - 24, 0, x + 38, 0);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.42, '#fbfaf6');
    body.addColorStop(0.5, '#cfc9c0');
    body.addColorStop(1, '#eeeae2');
    ctx.fillStyle = body;
    ctx.fill();
    ctx.save();
    ctx.clip();
    // barbs run from the shaft outward and toward the tip
    ctx.strokeStyle = 'rgba(120,104,92,.22)';
    ctx.lineWidth = 1.5;
    for (let y = H * 0.86; y > 24; y -= 11) {
      for (const [dx, up] of [[-30, 30], [42, 34]]) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + dx * 0.6, y - up * 0.35, x + dx, y - up);
        ctx.stroke();
      }
    }
    // the root lies in the shade of the feathers over it
    const root = ctx.createLinearGradient(0, H, 0, H * 0.45);
    root.addColorStop(0, 'rgba(70,52,60,.55)');
    root.addColorStop(1, 'rgba(70,52,60,0)');
    ctx.fillStyle = root;
    ctx.fillRect(0, 0, W, H);
    if (gold) {
      // the long ones: white at the root's end going to pale gold, with the light along one side
      const tip = ctx.createLinearGradient(0, 0, 0, H * 0.8);
      tip.addColorStop(0, 'rgba(244,204,120,.9)');
      tip.addColorStop(0.45, 'rgba(255,228,170,.45)');
      tip.addColorStop(1, 'rgba(255,240,210,0)');
      ctx.fillStyle = tip;
      ctx.fillRect(0, 0, W, H);
      const lit = ctx.createLinearGradient(x - 24, 0, x + 6, 0);
      lit.addColorStop(0, 'rgba(255,255,248,.95)');
      lit.addColorStop(1, 'rgba(255,255,248,0)');
      ctx.fillStyle = lit;
      ctx.fillRect(0, 0, x + 6, H);
    }
    ctx.restore();
    shape();
    ctx.strokeStyle = gold ? 'rgba(160,116,66,.7)' : 'rgba(74,54,50,.75)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(128,100,70,.8)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, H - 4);
    ctx.quadraticCurveTo(x - 2, H * 0.45, x + 6, 16);
    ctx.stroke();
  });
}

interface Feather {
  img: Phaser.GameObjects.Image;
  /** Where its root is along the arm, 0 at the shoulder, 1 at the wrist. */
  along: number;
  /** Degrees from straight up, outward. */
  angle: number;
  long: number;
  wide: number;
  delay: number;
}

/** The arm of the wing, shoulder, elbow, wrist, going outward and up. */
const ARM = [[0, 0], [78, -82], [132, -160]] as const;
const FOLDED = 178;
const OPEN_MS = 520;

const armAt = (u: number): [number, number] => {
  const i = u < 0.5 ? 0 : 1;
  const k = u * 2 - i;
  return [ARM[i][0] + (ARM[i + 1][0] - ARM[i][0]) * k, ARM[i][1] + (ARM[i + 1][1] - ARM[i][1]) * k];
};

/**
 * One wing of real feathers in four rows, the long flight feathers behind, the small ones over their roots.
 * The shoulder is at the container's 0,0; `side` is 1 for the right wing, -1 for the left.
 */
export class Wing {
  readonly root: Phaser.GameObjects.Container;
  private feathers: Feather[] = [];

  constructor(scene: Phaser.Scene, private side: 1 | -1) {
    const plain = featherTexture(scene);
    const golden = featherTexture(scene, true);
    this.root = scene.add.container(0, 0);
    const row = (key: string, n: number, tint: number, of: (k: number) => Omit<Feather, 'img'>) => {
      for (let i = 0; i < n; i++) {
        const f = of(i / (n - 1));
        const img = scene.add.image(0, 0, key).setOrigin(30 / W, 1).setTint(tint).setFlipX(side < 0);
        if (side < 0) img.setOrigin(1 - 30 / W, 1);
        this.root.add(img);
        this.feathers.push({ ...f, img });
      }
    };
    // flight feathers, from the highest down to where they meet the next row
    row(golden, 11, 0xfff4e2, k => ({ along: 1 - k * 0.1, angle: 24 + k * 108, long: 205 + Math.sin(k * Math.PI * 0.9 + 0.5) * 55 - k * 30, wide: 0.82, delay: 130 + (1 - k) * 330 }));
    row(golden, 10, 0xfffaf0, k => ({ along: 0.92 - k * 0.86, angle: 134 + k * 36, long: 190 - k * 55, wide: 0.9, delay: 90 + (1 - k) * 200 }));
    row(plain, 12, 0xfcf3e0, k => ({ along: 1 - k * 0.96, angle: 48 + k * 116, long: 118 - k * 26 + Math.sin(k * Math.PI) * 12, wide: 0.86, delay: 40 + (1 - k) * 180 }));
    row(plain, 11, 0xffffff, k => ({ along: 0.98 - k * 0.94, angle: 36 + k * 112, long: 66 - k * 14, wide: 0.9, delay: (1 - k) * 160 }));
    this.open(0);
  }

  /** How long the whole wing takes. */
  static readonly ms = 130 + 330 + OPEN_MS;

  /** `t`: milliseconds since it began to open. `lift`: degrees of the wing beat. */
  open(t: number, lift = 0): void {
    for (const f of this.feathers) {
      const raw = Math.min(1, Math.max(0, (t - f.delay) / OPEN_MS));
      const k = EASE.back(raw);
      const arm = 0.3 + 0.7 * EASE.out(Math.min(1, t / OPEN_MS));
      const [x, y] = armAt(f.along);
      const angle = FOLDED + (f.angle - FOLDED) * k + lift * (1 - f.angle / 200) * (1 + f.along);
      const long = f.long * (0.5 + 0.5 * k);
      f.img.setPosition(this.side * x * arm, y * arm).setAngle(this.side * angle).setScale((long / H) * 1.25 * f.wide, long / H).setAlpha(Math.min(1, raw * 4));
    }
  }
}
