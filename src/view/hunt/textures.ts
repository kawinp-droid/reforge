import Phaser from 'phaser';
import { paint } from '../fx/textures';

export const DIGIT = { w: 48, h: 64, step: 29 };
const GLYPHS = '0123456789!+';

/** A crescent of light, thick where the blade is now and thin where it came from, on the ground around 256,256. */
function crescent(ctx: CanvasRenderingContext2D, from: number, to: number): void {
  const n = 48;
  for (const [reach, deep, alpha] of [[250, 118, 0.28], [250, 84, 0.45], [246, 44, 0.95]] as const) {
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = from + ((to - from) * i) / n;
      ctx.lineTo(256 + Math.cos(a) * reach, 256 + Math.sin(a) * reach);
    }
    for (let i = n; i >= 0; i--) {
      const a = from + ((to - from) * i) / n;
      const r = reach - deep * Math.sin(Math.PI * Math.min(1, (i / n) * 0.62 + 0.02)) ** 1.1;
      ctx.lineTo(256 + Math.cos(a) * r, 256 + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fillStyle = `rgba(255,255,255,${alpha})`;
    ctx.fill();
  }
  // torn along its way, as a brush leaves it, and sparks where the edge is
  ctx.globalCompositeOperation = 'destination-out';
  ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const r = 148 + ((i * 37) % 88);
    const a = from + (to - from) * ((i * 0.23) % 0.5);
    ctx.lineWidth = 2 + (i % 3) * 2.2;
    ctx.beginPath();
    ctx.arc(256, 256, r, a, a + (to - from) * (0.22 + (i % 4) * 0.07));
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
  const [x, y] = [256 + Math.cos(to) * 238, 256 + Math.sin(to) * 238];
  const g = ctx.createRadialGradient(x, y, 0, x, y, 46);
  g.addColorStop(0, '#fff');
  g.addColorStop(0.3, 'rgba(255,255,255,0.8)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - 46, y - 46, 92, 92);
}

/** Drawn once, white, so that everything takes its colour from the element. */
export function makeHuntTextures(scene: Phaser.Scene): void {
  paint(scene, 'hunt-slash', 512, 512, ctx => crescent(ctx, -1.2, 1.2));
  paint(scene, 'hunt-slash-wide', 512, 512, ctx => crescent(ctx, -2.1, 2.1));
  // a long point of light, its tip at the right
  paint(scene, 'hunt-thrust', 512, 96, (ctx, w, h) => {
    for (const [wide, alpha] of [[1, 0.3], [0.62, 0.5], [0.26, 1]] as const) {
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.quadraticCurveTo(w * 0.62, h / 2 - h * 0.62 * wide, w, h / 2);
      ctx.quadraticCurveTo(w * 0.62, h / 2 + h * 0.62 * wide, 0, h / 2);
      ctx.fillStyle = `rgba(255,255,255,${alpha})`;
      ctx.fill();
    }
  });
  // cracks round a blow on the ground
  paint(scene, 'hunt-crack', 512, 512, ctx => {
    ctx.lineCap = 'round';
    let seed = 7;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 11; i++) {
      let a = (i / 11) * Math.PI * 2 + next() * 0.3;
      let [x, y] = [256 + Math.cos(a) * 22, 256 + Math.sin(a) * 22];
      const long = 4 + Math.floor(next() * 4);
      for (let k = 0; k < long; k++) {
        a += (next() - 0.5) * 0.9;
        const far = 22 + next() * 16;
        const [nx, ny] = [x + Math.cos(a) * far, y + Math.sin(a) * far];
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 11 * (1 - k / long) + 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        [x, y] = [nx, ny];
      }
    }
  });
  // an arrow flying to the right
  paint(scene, 'hunt-arrow', 128, 28, ctx => {
    ctx.strokeStyle = '#20120a';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(8, 14);
    ctx.lineTo(108, 14);
    ctx.stroke();
    ctx.strokeStyle = '#d8a868';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = '#f4f7ff';
    ctx.strokeStyle = '#20120a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(98, 3);
    ctx.lineTo(126, 14);
    ctx.lineTo(98, 25);
    ctx.lineTo(104, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#c8553a';
    ctx.lineWidth = 2;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(3, 14 + s * 8);
      ctx.lineTo(14, 14 + s * 8);
      ctx.lineTo(24, 14);
      ctx.lineTo(11, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  });
  const key = 'hunt-digits';
  if (!scene.textures.exists(key)) {
    const canvas = scene.textures.createCanvas(key, DIGIT.w * GLYPHS.length, DIGIT.h)!;
    const ctx = canvas.getContext();
    ctx.font = '700 48px Kanit, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    [...GLYPHS].forEach((c, i) => {
      ctx.strokeStyle = '#1a0d07';
      ctx.lineWidth = 11;
      ctx.strokeText(c, DIGIT.w * (i + 0.5), DIGIT.h / 2 + 3);
      ctx.fillStyle = '#fff';
      ctx.fillText(c, DIGIT.w * (i + 0.5), DIGIT.h / 2 + 3);
      canvas.add(i, 0, DIGIT.w * i, 0, DIGIT.w, DIGIT.h);
    });
    canvas.refresh();
  }
}
