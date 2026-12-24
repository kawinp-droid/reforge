import Phaser from 'phaser';
import { C, calm } from '../ui';

/** A doorway of rock with steps going down into the light of the floor below; `shut` leaves it dark. */
export function stairsDown(scene: Phaser.Scene, x: number, y: number, w: number, h: number, glow: number, shut = false): Phaser.GameObjects.Container {
  const g = scene.add.graphics();
  const [hw, hh] = [w / 2, h / 2];
  g.fillStyle(C.ink).fillRoundedRect(-hw, -hh, w, h, { tl: 120, tr: 120, bl: 18, br: 18 });
  // the steps: wide and lit at the near edge, narrow and dark further down
  const n = 6;
  let top = hh - 8;
  for (let i = 0; i < n; i++) {
    const tall = 30 - i * 3;
    const wide = w * (0.9 - i * 0.1);
    const shade = (v: number) => Phaser.Display.Color.GetColor(v, v * 0.86, v * 0.82);
    g.fillStyle(shade(126 - i * 17)).fillRect(-wide / 2, top - tall, wide, tall * 0.45);
    g.fillStyle(shade(78 - i * 11)).fillRect(-wide / 2 + 6, top - tall * 0.55, wide - 12, tall * 0.55);
    g.fillStyle(glow, shut ? 0 : 0.14 + i * 0.1).fillRect(-wide / 2, top - tall, wide, 3);
    top -= tall;
  }
  // the rock about it
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const at = -hh + 70 + i * 40;
      g.fillStyle(i % 2 ? 0x4a3a34 : 0x382c28).fillPoints([
        { x: side * hw, y: at - 30 }, { x: side * (hw - 46 + (i % 3) * 12), y: at - 4 }, { x: side * (hw - 24), y: at + 26 }, { x: side * hw, y: at + 34 },
      ], true);
    }
  }
  g.lineStyle(8, 0x6a5040).strokeRoundedRect(-hw, -hh, w, h, { tl: 120, tr: 120, bl: 18, br: 18 });
  g.lineStyle(3, glow, shut ? 0.15 : 0.7).strokeRoundedRect(-hw + 7, -hh + 7, w - 14, h - 14, { tl: 112, tr: 112, bl: 12, br: 12 });
  const box = scene.add.container(x, y, [g]);
  if (shut) return box;
  const light = scene.add.image(0, top + 4, 'fx-dot').setDisplaySize(w * 0.75, h * 0.75).setTint(glow).setBlendMode('ADD').setAlpha(0.9);
  const core = scene.add.image(0, top + 6, 'fx-dot').setDisplaySize(w * 0.34, h * 0.3).setTint(0xffffff).setBlendMode('ADD').setAlpha(0.6);
  box.add([light, core]);
  if (!calm()) {
    scene.tweens.add({ targets: light, alpha: 0.55, scale: light.scaleX * 1.12, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    for (let i = 0; i < 14; i++) {
      const at = () => ((i * 53) % 260) - 130;
      const mote = scene.add.image(at(), top + 30, 'fx-dot').setDisplaySize(12, 12).setTint(glow).setBlendMode('ADD').setAlpha(0);
      box.add(mote);
      scene.tweens.add({ targets: mote, y: -hh + 40, x: at() * 1.4, alpha: { from: 0.95, to: 0 }, duration: 1500 + (i % 5) * 260, delay: i * 170, repeat: -1 });
    }
  }
  return box;
}
