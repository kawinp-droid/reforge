import Phaser from 'phaser';
import { paint } from './textures';

/** Rays of light around a point, bright in the middle and gone at the rim. Turn it slowly. */
export function rays(scene: Phaser.Scene, x: number, y: number, size: number, color: number, depth: number): Phaser.GameObjects.Image {
  const key = paint(scene, 'fx-rays', 512, 512, ctx => {
    ctx.translate(256, 256);
    const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 256);
    fade.addColorStop(0, 'rgba(255,255,255,0.95)');
    fade.addColorStop(0.35, 'rgba(255,255,255,0.5)');
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = fade;
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      // wide and narrow in turn, so it does not look like a wheel
      const w = (i % 2 ? 0.07 : 0.15) + ((i * 37) % 5) * 0.012;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 256, a - w, a + w);
      ctx.fill();
    }
  });
  return scene.add.image(x, y, key).setDisplaySize(size, size).setTint(color).setBlendMode('ADD').setDepth(depth);
}
