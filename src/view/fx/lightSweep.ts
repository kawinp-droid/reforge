import Phaser from 'phaser';
import { css } from './palette';
import { paint } from './textures';

/** A point in a picture, in its own pixels. */
export interface Spot { x: number; y: number }

const source = (scene: Phaser.Scene, key: string) => scene.textures.get(key).getSourceImage() as HTMLImageElement;

/**
 * The two ends of a weapon picture, which is always drawn from the grip (lower left) to the point (upper right):
 * the middle of what reaches furthest each way, so the spot is on the metal whatever its shape.
 */
export function ends(scene: Phaser.Scene, from: string): { tip: Spot; tail: Spot } {
  const img = source(scene, from);
  const canvas = document.createElement('canvas');
  const [w, h] = [img.width, img.height];
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const px = ctx.getImageData(0, 0, w, h).data;
  const far = (dir: number): Spot => {
    let best = -Infinity;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 128) best = Math.max(best, dir * (x - y));
    let [sx, sy, n] = [0, 0, 0];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (px[(y * w + x) * 4 + 3] <= 128 || dir * (x - y) < best - 6) continue;
        sx += x;
        sy += y;
        n++;
      }
    }
    return n ? { x: sx / n, y: sy / n } : { x: w / 2, y: h / 2 };
  };
  return { tip: far(1), tail: far(-1) };
}

/** A thin line of light just inside the outline of a picture, strongest at the grip end: light from below. */
export function rim(scene: Phaser.Scene, key: string, from: string, color: number, thick = 3): string {
  const img = source(scene, from);
  const [w, h] = [img.width, img.height];
  return paint(scene, key, w, h, ctx => {
    // what is left of the shape after it has been moved each way and only the overlap kept
    const inner = document.createElement('canvas');
    inner.width = w;
    inner.height = h;
    const i = inner.getContext('2d')!;
    i.drawImage(img, 0, 0);
    i.globalCompositeOperation = 'destination-in';
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) i.drawImage(img, dx * thick, dy * thick);
    ctx.drawImage(img, 0, 0);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(inner, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    const g = ctx.createLinearGradient(0, h, w, 0);
    g.addColorStop(0, css(color, 1));
    g.addColorStop(0.45, css(color, 0.75));
    g.addColorStop(1, css(color, 0.22));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/** The picture as a light from the grip end shows it: warm near the grip, gone into the dark halfway up. */
export function underLit(scene: Phaser.Scene, key: string, from: string, color: number): string {
  const img = source(scene, from);
  const [w, h] = [img.width, img.height];
  return paint(scene, key, w, h, ctx => {
    ctx.drawImage(img, 0, 0);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = css(color);
    ctx.fillRect(0, 0, w, h);
    // multiply fills the clear part too: cut back to the shape, and fade it upwards
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(img, 0, 0);
    const g = ctx.createLinearGradient(0, h, w, 0);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.82, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/**
 * A band of light travelling over a picture, cut to the picture's own shape: under it the picture shows in its
 * full colour with a white heart. Lay `img` exactly over the picture (same origin, angle, scale, flip and tint).
 * One small canvas, drawn anew only when the band moves.
 */
export class LightSweep {
  readonly img: Phaser.GameObjects.Image;
  private tex: Phaser.Textures.CanvasTexture;
  private pic: HTMLImageElement;
  private drawn = '';

  constructor(private scene: Phaser.Scene, private key: string, from: string) {
    this.pic = source(scene, from);
    if (scene.textures.exists(key)) scene.textures.remove(key);
    this.tex = scene.textures.createCanvas(key, this.pic.width, this.pic.height)!;
    this.img = scene.add.image(0, 0, key);
  }

  /** `at`: 0 the grip end, 1 the point; outside 0-1 is off the picture. `width`: half the band, same measure. */
  set(at: number, width = 0.2, shine = 0.8): void {
    const now = `${at.toFixed(3)} ${width.toFixed(3)} ${shine.toFixed(2)}`;
    if (now === this.drawn) return;
    this.drawn = now;
    const ctx = this.tex.getContext();
    const [w, h] = [this.pic.width, this.pic.height];
    const band = (half: number, alpha: number) => {
      const p = (t: number): [number, number] => [w * t, h * (1 - t)];
      const g = ctx.createLinearGradient(...p(at - half), ...p(at + half));
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, `rgba(255,252,238,${alpha})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      return g;
    };
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(this.pic, 0, 0);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = band(width * 0.34, shine);
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = band(width, 1);
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
    this.tex.refresh();
  }

  destroy(): void {
    this.img.destroy();
    if (this.scene.textures.exists(this.key)) this.scene.textures.remove(this.key);
  }
}
