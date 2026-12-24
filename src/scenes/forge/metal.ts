import Phaser from 'phaser';
import { ramp } from '../../view/fx/palette';
import { calmMotion } from '../../view/fx/Fx';
import { paint } from '../../view/fx/textures';
import { BAR, FORGE_FX, lit, type Piece } from './forgeArt';

const COLS = 40;
/** Grey cold iron to white hot. */
export const HEAT_COLORS = [0x8d929c, 0x9a4a3a, 0xe05a1e, 0xffa22c, 0xfff0b4];
export const heatColor = (temp: number): number => ramp(HEAT_COLORS, temp);

interface Outline { top: number[]; bottom: number[]; from: number; to: number }

/** The weapon's picture lies corner to corner; this is it laid flat, and its edge column by column. */
function flat(scene: Phaser.Scene, from: string, size: number): { key: string; line: Outline } {
  const key = `flat-${from}`;
  const img = scene.textures.get(from).getSourceImage() as HTMLImageElement;
  paint(scene, key, size, size, ctx => {
    ctx.translate(size / 2, size / 2);
    ctx.rotate(Math.PI / 4);
    // corner to corner is 1.41 sides: the length then fills the picture
    const s = (size / Math.max(img.width, img.height)) * 0.74;
    ctx.drawImage(img, (-img.width * s) / 2, (-img.height * s) / 2, img.width * s, img.height * s);
  });
  const data = (scene.textures.get(key).getSourceImage() as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, size, size).data;
  const seen = (x: number, y: number) => data[(y * size + x) * 4 + 3] > 110;
  const has = (x: number) => { for (let y = 0; y < size; y++) if (seen(x, y)) return true; return false; };
  let a = 0;
  let b = size - 1;
  while (a < size / 2 && !has(a)) a++;
  while (b > size / 2 && !has(b)) b--;
  const top: number[] = [];
  const bottom: number[] = [];
  for (let i = 0; i <= COLS; i++) {
    const x = Math.round(a + ((b - a) * i) / COLS);
    let up = 0;
    let down = size - 1;
    while (up < size && !seen(x, up)) up++;
    while (down > 0 && !seen(x, down)) down--;
    if (up > down) up = down = size / 2;
    top.push(up - size / 2);
    bottom.push(down - size / 2);
  }
  return { key, line: { top, bottom, from: a - size / 2, to: b - size / 2 } };
}

/** The laid-flat weapon as glowing steel: its own light and shade, in the colours of heat. */
const GLOW = [0x6a1206, 0xb52a08, 0xf0610f, 0xffa52c, 0xffd873, 0xfffbe2];
function glowing(scene: Phaser.Scene, flatKey: string, size: number): string {
  return paint(scene, `${flatKey}-hot`, size, size, ctx => {
    ctx.drawImage(scene.textures.get(flatKey).getSourceImage() as HTMLCanvasElement, 0, 0);
    const img = ctx.getImageData(0, 0, size, size);
    const d = img.data;
    const table = Array.from({ length: 256 }, (_, i) => ramp(GLOW, Math.min(1, 0.12 + (i / 255) * 1.05)));
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const c = table[(d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8];
      d[i] = c >> 16;
      d[i + 1] = (c >> 8) & 255;
      d[i + 2] = c & 255;
    }
    ctx.putImageData(img, 0, 0);
  });
}

/** The bar in four states of heat, and between which temperatures each of the hot ones comes in. */
const COATS: { name: Piece; from: number; to: number }[] = [
  { name: 'bar-cold', from: -1, to: -1 },
  { name: 'bar-hot-1', from: 0.1, to: 0.36 },
  { name: 'bar-hot-2', from: 0.36, to: 0.64 },
  { name: 'bar-hot-3', from: 0.68, to: 0.98 },
];
/** One more line of corners at each end, for the inked rim of the picture. */
const LINES = COLS + 3;

/** Where the blows fall: this far right of the middle, plus this much of the picture for each step of `at`. */
const SHIFT = 95;
const SPREAD = 0.11;

/**
 * The hot metal: a bar that is beaten into the weapon, more where the blows land. It moves like something soft
 * and heavy: each blow drives it past its shape and it settles.
 */
export class Metal {
  /** Its outline in one colour, for the ink picture. */
  private g: Phaser.GameObjects.Graphics;
  private coats: Phaser.GameObjects.Rope[];
  /** The finished shape, still glowing. */
  private hot: Phaser.GameObjects.Image;
  private bloom: Phaser.GameObjects.Image;
  private wisps: Phaser.GameObjects.Image[];
  private time = 0;
  private pic: Phaser.GameObjects.Image;
  private shine: Phaser.GameObjects.Image;
  private glow: Phaser.GameObjects.Image;
  private line: Outline;
  private done = new Array<number>(COLS + 1).fill(0);
  private goal = new Array<number>(COLS + 1).fill(0);
  /** How hot each part is on top of the whole, below 0 for a dull spot a failed blow left. */
  private local = new Array<number>(COLS + 1).fill(0);
  private dent = 0;
  private inked = false;
  temp = 0;
  x: number;
  y: number;
  angle = 0;
  alpha = 1;
  /** Everything finished: only the picture is left. */
  private ready = 0;
  private readyGoal = 0;

  constructor(private scene: Phaser.Scene, from: string, private tint: number, x: number, y: number, private size: number, depth: number, glow: number) {
    this.x = x;
    this.y = y;
    const { key, line } = flat(scene, from, size);
    this.line = line;
    this.glow = scene.add.image(x, y, 'fx-dot').setBlendMode('ADD').setTint(glow).setDepth(depth - 0.05);
    this.g = scene.add.graphics();
    const spots = Array.from({ length: LINES }, (_, i) => ({ x: i, y: 0 }));
    this.coats = COATS.map(({ name }) => {
      const rope = scene.add.rope(x, y, FORGE_FX, name, spots);
      rope.dirty = false;
      const { u0, u1 } = rope.frame;
      const edge = BAR.pad / BAR.w;
      for (let i = 0; i < LINES; i++) {
        const k = i === 0 ? 0 : i === LINES - 1 ? 1 : edge + (1 - 2 * edge) * ((i - 1) / COLS);
        rope.uv[i * 4] = rope.uv[i * 4 + 2] = u0 + (u1 - u0) * k;
      }
      return rope;
    });
    this.coats[0].colors.fill(tint);
    this.pic = scene.add.image(x, y, key);
    this.hot = scene.add.image(x, y, glowing(scene, key, size));
    this.shine = scene.add.image(x, y, key).setBlendMode('ADD');
    this.bloom = lit(scene, 'bar-bloom', x, y);
    this.wisps = calmMotion() ? [] : [0, 1, 2, 3].map(() => lit(scene, 'wisp', x, y));
    this.setDepth(depth);
    this.update(0);
  }

  /** Where a spot of the tune (-1 to 1) is on the screen. */
  spot(at: number): { x: number; y: number } {
    // all to the far side of the middle: his arm is long, and he stays on the screen
    return { x: this.x + SHIFT + at * this.size * SPREAD, y: this.y };
  }

  /** A blow at a spot. `amount` 0-1 is how much of the shape it brings out. */
  hit(at: number, amount: number, good: boolean): void {
    const mid = (0.5 + (SHIFT + at * SPREAD * this.size) / (this.line.to - this.line.from)) * COLS;
    for (let i = 0; i <= COLS; i++) {
      const near = Math.exp(-(((i - mid) / (COLS * 0.17)) ** 2));
      this.goal[i] = Math.min(0.94, this.goal[i] + amount * (0.3 + near));
      this.local[i] += near * (good ? 0.42 : -0.5);
    }
    this.dent = good ? 1 : 0.4;
  }

  finish(): void {
    this.goal.fill(1);
    this.local.fill(0.5);
    this.dent = 1;
    this.readyGoal = 1;
  }

  setDepth(depth: number): void {
    this.glow.setDepth(depth - 0.05);
    this.wisps.forEach(w => w.setDepth(depth - 0.04));
    this.g.setDepth(depth);
    this.coats.forEach((c, i) => c.setDepth(depth + 0.001 * i));
    this.pic.setDepth(depth + 0.01);
    this.hot.setDepth(depth + 0.012);
    this.shine.setDepth(depth + 0.02);
    this.bloom.setDepth(depth + 0.03);
  }

  ink(on: boolean, color = 0x000000): void {
    this.inked = on;
    for (const it of [this.shine, this.glow, this.bloom, this.hot, ...this.coats, ...this.wisps]) it.setVisible(!on);
    if (on) this.pic.setTintFill(color);
    this.draw(on ? color : undefined);
  }

  update(dt: number): void {
    const ease = 1 - Math.exp(-dt / 55);
    const cool = Math.exp(-dt / 420);
    for (let i = 0; i <= COLS; i++) {
      this.done[i] += (this.goal[i] - this.done[i]) * ease;
      this.local[i] *= this.local[i] < 0 ? Math.exp(-dt / 2600) : cool;
    }
    this.time += dt;
    this.dent *= Math.exp(-dt / 70);
    this.ready += (this.readyGoal - this.ready) * (1 - Math.exp(-dt / 60));
    if (!this.inked) this.draw();
  }

  private draw(flatColor?: number): void {
    const g = this.g.clear().setPosition(this.x, this.y).setAngle(this.angle).setAlpha(this.alpha);
    const mean = this.done.reduce((a, b) => a + b, 0) / this.done.length;
    const squash = 1 - this.dent * 0.16;
    const { top, bottom, from, to } = this.line;
    // the bar: short and thick
    const barHalf = this.size * 0.27;
    const thick = this.size * 0.068;
    const xs: number[] = [];
    const up: number[] = [];
    const down: number[] = [];
    for (let i = 0; i <= COLS; i++) {
      const k = i / COLS;
      const p = this.done[i];
      const bar = -barHalf + 2 * barHalf * k;
      xs.push((bar + (from + (to - from) * k - bar) * mean) * (1 + this.dent * 0.03));
      const corner = Math.min(1, 0.95 + Math.min(k, 1 - k));
      up.push((-thick * corner + (top[i] + thick * corner) * p) * squash);
      down.push(thick * corner + (bottom[i] - thick * corner) * p);
    }
    const all = (grow: number) => {
      const pts: Phaser.Math.Vector2[] = [];
      for (let i = 0; i <= COLS; i++) pts.push(new Phaser.Math.Vector2(xs[i] + (i === 0 ? -grow : i === COLS ? grow : 0), up[i] - grow));
      for (let i = COLS; i >= 0; i--) pts.push(new Phaser.Math.Vector2(xs[i] + (i === 0 ? -grow : i === COLS ? grow : 0), down[i] + grow));
      return pts;
    };
    const body = 1 - this.ready;
    this.pic.setPosition(this.x, this.y).setAngle(this.angle).setScale((1 + this.dent * 0.03), squash);
    this.shine.setPosition(this.x, this.y).setAngle(this.angle).setScale(this.pic.scaleX, squash);
    const heat = heatColor(this.temp);
    if (flatColor !== undefined) {
      if (body > 0.05) g.fillStyle(flatColor).fillPoints(all(4), true);
      return;
    }
    this.g.clear();
    this.coat(xs, up, down, body);
    const warm = Phaser.Math.Clamp(this.temp * 1.5, 0, 1);
    const show = Math.max(this.ready, Math.max(0, mean - 0.3) * 0.85) * this.alpha;
    this.pic.setAlpha(show).setTint(this.tint);
    this.hot.setPosition(this.x, this.y).setAngle(this.angle).setScale(this.pic.scaleX, squash).setVisible(warm > 0.01).setAlpha(show * warm);
    this.shine.setAlpha(this.ready * Math.max(0, this.temp - 0.2) * 0.5 * this.alpha).setTint(heat);
    this.glow.setPosition(this.x, this.y).setDisplaySize(this.size * 1.7, this.size * 0.75).setAlpha(Math.min(0.85, this.temp * 0.6 + this.dent * 0.3) * this.alpha);
    const flicker = 1 + 0.07 * Math.sin(this.time / 47) * Math.sin(this.time / 131);
    const long = xs[COLS] - xs[0];
    this.bloom.setPosition(this.x, this.y).setAngle(this.angle).setDisplaySize(long * 1.28, thick * 5.4 * flicker).setTint(heat)
      .setAlpha((0.4 * Phaser.Math.Clamp((this.temp - 0.15) / 0.8, 0, 1) + this.dent * 0.25) * this.alpha);
    // the air above it wavers
    this.wisps.forEach((w, i) => {
      const life = (this.time / (900 + i * 130) + i * 0.27) % 1;
      w.setPosition(this.x + long * (i * 0.21 - 0.32) + Math.sin(this.time / 260 + i * 2) * 7, this.y - thick - 22 - life * 58)
        .setScale(0.9 + life * 0.5, 0.75 + life * 0.6).setTint(heat)
        .setAlpha(Math.sin(life * Math.PI) * 0.34 * Phaser.Math.Clamp((this.temp - 0.3) * 2, 0, 1) * (1 - this.ready) * this.alpha);
    });
  }

  /** The bar's skins, each part of it as hot as it is: the ends give their heat away first. */
  private coat(xs: number[], up: number[], down: number[], body: number): void {
    const heats: number[] = [];
    for (let i = 0; i <= COLS; i++) {
      const out = Math.abs((2 * i) / COLS - 1);
      heats.push(Phaser.Math.Clamp(this.temp * (1.04 - 0.3 * out ** 3) + this.local[i], 0, 1));
    }
    const strong = COATS.map(({ from, to }) => heats.map(t => (to < 0 ? 1 : Phaser.Math.Easing.Sine.InOut(Phaser.Math.Clamp((t - from) / (to - from), 0, 1)))));
    this.coats.forEach((rope, n) => {
      const mine = strong[n];
      // not drawn when there is nothing of it, or a hotter one covers it all
      const seen = body > 0.02 && mine.some(a => a > 0.01) && !strong[n + 1]?.every(a => a > 0.99);
      rope.setVisible(seen);
      if (!seen) return;
      rope.setPosition(this.x, this.y).setAngle(this.angle).setAlpha(this.alpha * body);
      const { vertices, alphas } = rope;
      for (let i = 0; i < LINES; i++) {
        const c = Phaser.Math.Clamp(i - 1, 0, COLS);
        const end = i === 0 ? -1 : i === LINES - 1 ? 1 : 0;
        // the rim of the picture stays a rim where the shape is thin
        const rim = BAR.pad * Phaser.Math.Clamp((down[c] - up[c]) / (BAR.h - 2 * BAR.pad), 0.32, 1);
        vertices[i * 4] = vertices[i * 4 + 2] = xs[c] + end * 7;
        vertices[i * 4 + 1] = up[c] - rim;
        vertices[i * 4 + 3] = down[c] + rim;
        alphas[i * 2] = alphas[i * 2 + 1] = mine[c];
      }
    });
  }

  /** A band of light runs along the finished blade. */
  sweep(): void {
    const { scene } = this;
    const light = scene.add.image(this.x - this.size * 0.5, this.y, 'fx-streak').setBlendMode('ADD').setDepth(this.pic.depth + 0.1).setScale(1.5, 1.4).setAngle(this.angle - 70);
    scene.tweens.add({ targets: light, x: this.x + this.size * 0.5, duration: 260, ease: 'Sine.easeInOut', onComplete: () => light.destroy() });
  }

  destroy(): void {
    for (const it of [this.g, this.pic, this.hot, this.shine, this.glow, this.bloom, ...this.coats, ...this.wisps]) it.destroy();
  }
}
