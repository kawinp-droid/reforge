import Phaser from 'phaser';
import { type Palette, css } from './palette';

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

/** Draws a texture once; the next scene finds it ready. */
export function paint(scene: Phaser.Scene, key: string, w: number, h: number, draw: Draw): string {
  if (!scene.textures.exists(key)) {
    const canvas = scene.textures.createCanvas(key, w, h)!;
    draw(canvas.getContext(), w, h);
    canvas.refresh();
  }
  return key;
}

const source = (scene: Phaser.Scene, key: string) => scene.textures.get(key).getSourceImage() as HTMLImageElement;

/** Cuts a shape (in the picture's own pixels) out of a picture, as a picture of the same size. False if it is not there. */
export function cutOut(scene: Phaser.Scene, key: string, from: string, shape: [number, number][]): boolean {
  if (!scene.textures.exists(from)) return false;
  const img = source(scene, from);
  paint(scene, key, img.width, img.height, ctx => {
    ctx.beginPath();
    shape.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(img, 0, 0);
  });
  return true;
}

/**
 * The flames of a picture, lifted off it and recoloured. `box` is where they are. Keeps how bright each part is,
 * so a painted fire stays painted.
 */
export function liftFlame(scene: Phaser.Scene, key: string, from: string, box: { x: number; y: number; w: number; h: number }, p: Palette): boolean {
  if (!scene.textures.exists(from)) return false;
  const img = source(scene, from);
  if (img.width < box.x + box.w || img.height < box.y + box.h) return false;
  paint(scene, key, box.w, box.h, ctx => {
    ctx.drawImage(img, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
    const data = ctx.getImageData(0, 0, box.w, box.h);
    const px = data.data;
    const stops = [p.deep, p.mid, p.hot, p.core];
    for (let i = 0; i < px.length; i += 4) {
      const [r, g, b] = [px[i], px[i + 1], px[i + 2]];
      const x = (i / 4) % box.w;
      const y = Math.floor(i / 4 / box.w);
      const edge = Math.min(1, x / 24, (box.w - x) / 24, y / 10);
      const alpha = Math.min(1, Math.max(0, (r - 178) / 45)) * Math.min(1, Math.max(0, (r - b - 70 + Math.max(0, g - 200) * 3) / 50));
      const heat = Math.min(1, Math.max(0, (g - 70) / 180)) * 0.72 + (b / 255) * 0.28;
      const at = Math.min(2.999, heat * 3);
      const n = Math.floor(at);
      const k = at - n;
      for (const [c, shift] of [[0, 16], [1, 8], [2, 0]] as const) px[i + c] = ((stops[n] >> shift) & 255) * (1 - k) + ((stops[n + 1] >> shift) & 255) * k;
      px[i + 3] = 255 * alpha * edge;
    }
    ctx.putImageData(data, 0, 0);
  });
  return true;
}

/** The shapes the effects are made of. All white, coloured by tint. */
export function makeFxTextures(scene: Phaser.Scene): void {
  // a hot needle: round at the head (right), long tail
  paint(scene, 'fx-streak', 128, 16, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.7, 'rgba(255,255,255,.9)');
    g.addColorStop(1, '#fff');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.quadraticCurveTo(w * 0.7, 0, w - 6, 2);
    ctx.quadraticCurveTo(w, h / 2, w - 6, h - 2);
    ctx.quadraticCurveTo(w * 0.7, h, 0, h / 2);
    ctx.fill();
  });
  // a shock ring: hard outside, soft inside
  paint(scene, 'fx-ring', 256, 256, ctx => {
    const g = ctx.createRadialGradient(128, 128, 84, 128, 128, 126);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.72, 'rgba(255,255,255,.35)');
    g.addColorStop(0.8, 'rgba(255,255,255,1)');
    g.addColorStop(0.95, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  });
  // a jagged star of light at the point of impact
  paint(scene, 'fx-burst', 256, 256, ctx => {
    ctx.translate(128, 128);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    const n = 22;
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2;
      const r = i % 2 ? 34 + (i % 3) * 5 : 72 + ((i * 37) % 54);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
  });
  // lines rushing at one point, empty in the middle
  paint(scene, 'fx-lines', 1024, 1024, ctx => {
    ctx.translate(512, 512);
    ctx.fillStyle = '#fff';
    const n = 74;
    for (let i = 0; i < n; i++) {
      const a = ((i + ((i * 7919) % 13) / 16) / n) * Math.PI * 2;
      const near = 150 + ((i * 97) % 170);
      const half = 0.006 + ((i * 53) % 10) * 0.0021;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * near, Math.sin(a) * near);
      ctx.lineTo(Math.cos(a - half) * 740, Math.sin(a - half) * 740);
      ctx.lineTo(Math.cos(a + half) * 740, Math.sin(a + half) * 740);
      ctx.fill();
    }
  });
  // a cartoon puff: flat light, one flat shade below
  paint(scene, 'fx-puff', 128, 128, ctx => {
    const blobs = [[64, 66, 40], [36, 74, 24], [92, 76, 25], [50, 42, 25], [82, 44, 24]];
    const all = (dy: number, grow: number) => {
      ctx.beginPath();
      for (const [x, y, r] of blobs) {
        ctx.moveTo(x + r + grow, y + dy);
        ctx.arc(x, y + dy, r + grow, 0, Math.PI * 2);
      }
      ctx.fill();
    };
    ctx.fillStyle = '#b9bccb';
    all(0, 0);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = '#fff';
    all(-13, -1);
  });
  // a chip of stone or slag
  paint(scene, 'fx-shard', 32, 32, ctx => {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    for (const [x, y] of [[3, 12], [14, 2], [29, 9], [25, 25], [10, 29]]) ctx.lineTo(x, y);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath();
    for (const [x, y] of [[3, 12], [16, 15], [25, 25], [10, 29]]) ctx.lineTo(x, y);
    ctx.fill();
  });
  // a beam that fades to its far end, for rays
  paint(scene, 'fx-ray', 64, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, h, 0, 0);
    g.addColorStop(0, 'rgba(255,255,255,.95)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w / 2, h);
    ctx.lineTo(0, 0);
    ctx.lineTo(w, 0);
    ctx.fill();
  });
  // a glint off a point of metal: four thin spikes, long up and down
  paint(scene, 'fx-glint', 256, 256, ctx => {
    ctx.translate(128, 128);
    for (const [turn, len, half] of [[0, 126, 7], [1, 96, 6], [2, 126, 7], [3, 96, 6]]) {
      ctx.save();
      ctx.rotate((turn * Math.PI) / 2);
      const g = ctx.createLinearGradient(0, 0, 0, -len);
      g.addColorStop(0, '#fff');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-half, 0);
      ctx.lineTo(0, -len);
      ctx.lineTo(half, 0);
      ctx.fill();
      ctx.restore();
    }
    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, 30);
    core.addColorStop(0, '#fff');
    core.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = core;
    ctx.fillRect(-30, -30, 60, 60);
  });
  // darkness at the edges
  paint(scene, 'fx-vignette', 180, 320, (ctx, w, h) => {
    ctx.scale(w / 320, h / 320);
    const g = ctx.createRadialGradient(160, 170, 70, 160, 170, 225);
    g.addColorStop(0, css(0x0a0506, 0));
    g.addColorStop(1, css(0x0a0506, 1));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 320, 320);
  });
}
