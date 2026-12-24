import Phaser from 'phaser';
import { paint } from '../../view/fx/textures';

/** Wider than the screen, so that a shake never shows its end. */
const OVER = 60;

/** The same numbers every time: the boards must not change from visit to visit. */
const roll = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/**
 * The shop's counter as the smith sees it, from behind: `y` is its far edge, where customers stand and lay their
 * hands. Planks in the backdrop's own colours and ink. `dark` 0-1 sinks the near part, for words on it.
 */
export function counter(scene: Phaser.Scene, y: number, h: number, depth: number, dark = 0): Phaser.GameObjects.Image {
  const w = 720 + OVER * 2;
  const tall = Math.round(h);
  const key = paint(scene, `fx-counter-${tall}-${dark}`, w, tall, ctx => {
    const r = roll(4211);
    const rows = Math.max(3, Math.round(tall / 62));
    const at = (i: number) => 9 + (tall - 9) * (i / rows) ** 1.3;
    for (let i = 0; i < rows; i++) {
      const [top, foot] = [at(i), at(i + 1)];
      const room = foot - top;
      const shade = 0.88 + r() * 0.24;
      const tone = (a: number, b: number, c: number) => `rgb(${a * shade}, ${b * shade}, ${c * shade})`;
      const g = ctx.createLinearGradient(0, top, 0, foot);
      g.addColorStop(0, tone(142, 92, 58));
      g.addColorStop(0.16, tone(122, 77, 48));
      g.addColorStop(1, tone(98, 61, 40));
      ctx.fillStyle = g;
      ctx.fillRect(0, top, w, room + 1);
      // grain: long, nearly level strokes that part around a knot
      const knot = { x: r() * w, y: top + room * (0.35 + r() * 0.3), s: room * 0.13 };
      for (let n = 0; n < 9; n++) {
        const gy = top + room * ((n + 0.5) / 9);
        const x0 = r() * w * 0.7;
        const x1 = x0 + 120 + r() * 420;
        ctx.strokeStyle = n % 3 ? 'rgba(52,28,18,.32)' : 'rgba(214,160,108,.2)';
        ctx.lineWidth = 1 + r() * 1.8;
        ctx.beginPath();
        ctx.moveTo(x0, gy);
        const push = Math.abs(knot.x - (x0 + x1) / 2) < 160 ? Math.sign(gy - knot.y) * knot.s * 1.6 : 0;
        ctx.quadraticCurveTo((x0 + x1) / 2, gy + push + (r() - 0.5) * 6, x1, gy + (r() - 0.5) * 4);
        ctx.stroke();
      }
      if (i % 2) {
        ctx.fillStyle = 'rgba(48,25,16,.75)';
        ctx.beginPath();
        ctx.ellipse(knot.x, knot.y, knot.s * 1.9, knot.s, 0.1, 0, 7);
        ctx.fill();
      }
      // where two boards meet end to end, with their nails
      const joint = 90 + r() * (w - 180);
      ctx.fillStyle = 'rgba(30,15,10,.9)';
      ctx.fillRect(joint, top, 3, room);
      for (const side of [-15, 18]) {
        ctx.beginPath();
        ctx.arc(joint + side, top + room * 0.5, 3.4, 0, 7);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(28,14,9,.95)';
      ctx.fillRect(0, foot - 2.5, w, 3.5);
      ctx.fillStyle = 'rgba(226,172,116,.28)';
      ctx.fillRect(0, foot + 1, w, 2);
    }
    // years of blades laid down here
    ctx.lineCap = 'round';
    for (let n = 0; n < tall / 12; n++) {
      const [x, sy] = [r() * w, 14 + r() * (tall - 20)];
      ctx.strokeStyle = n % 2 ? 'rgba(38,20,13,.5)' : 'rgba(232,184,130,.3)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, sy);
      ctx.lineTo(x + 12 + r() * 34, sy + (r() - 0.5) * 12);
      ctx.stroke();
    }
    // day from the door on the left, the fire on the right
    for (const [x, color] of [[0, '150,176,214'], [w, '255,150,60']] as const) {
      const g = ctx.createRadialGradient(x, 0, 10, x, 0, 420);
      g.addColorStop(0, `rgba(${color},.3)`);
      g.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, tall);
    }
    if (dark) {
      const g = ctx.createLinearGradient(0, 0, 0, tall);
      g.addColorStop(0, `rgba(16,8,6,${dark * 0.45})`);
      g.addColorStop(0.25, `rgba(16,8,6,${dark * 0.8})`);
      g.addColorStop(1, `rgba(12,6,5,${dark})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, tall);
    }
    // the far edge catches the light
    ctx.fillStyle = '#1b0f0a';
    ctx.fillRect(0, 0, w, 9);
    ctx.fillStyle = '#d9a06a';
    ctx.fillRect(0, 4, w, 4);
  });
  return scene.add.image(360, y, key).setOrigin(0.5, 0).setDepth(depth);
}
