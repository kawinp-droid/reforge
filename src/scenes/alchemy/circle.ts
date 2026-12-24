import Phaser from 'phaser';
import { mix } from '../../view/fx/palette';

export const RUNE = 0x9fe8ff;
const MOTES = 22;

/**
 * The magic circle on the table, alive: its star and runes turn, and every ingredient makes it turn faster and
 * burn brighter. Drawn anew each frame by `update`.
 */
export class LivingCircle {
  readonly root: Phaser.GameObjects.Container;
  /** 0-3, how many ingredients feed it. */
  power = 0;
  /** The colour of what lies in it. */
  color = RUNE;
  private shown = 0;
  private boost = 0;
  private turn = 0;
  private clock = 0;
  private g: Phaser.GameObjects.Graphics;
  private glow: Phaser.GameObjects.Image;
  private motes: { img: Phaser.GameObjects.Image; age: number; life: number; x: number; y: number }[] = [];

  constructor(scene: Phaser.Scene, x: number, y: number) {
    const base = scene.add.graphics().fillStyle(0x130d26, 0.46).fillEllipse(0, 0, 600, 290);
    this.glow = scene.add.image(0, 0, 'fx-dot').setDisplaySize(700, 360).setBlendMode('ADD').setAlpha(0);
    this.g = scene.add.graphics();
    this.root = scene.add.container(x, y, [base, this.glow, this.g]);
    for (let i = 0; i < MOTES; i++) {
      const img = scene.add.image(0, 0, 'fx-dot').setBlendMode('ADD').setVisible(false);
      this.motes.push({ img, age: (i / MOTES) * 1400, life: 1400, x: 0, y: 0 });
      this.root.add(img);
    }
    this.update(0);
  }

  /** A burst of light, as something lands or breaks. */
  flare(k = 1): void {
    this.boost = Math.max(this.boost, k);
  }

  update(dt: number): void {
    this.clock += dt;
    this.shown += (this.power - this.shown) * Math.min(1, dt / 130);
    this.boost *= Math.exp(-dt / 260);
    const p = this.shown / 3;
    const b = this.boost;
    this.turn += (dt / 1000) * (0.12 + p * 0.55 + b * 2.4);
    const color = mix(RUNE, this.color, Math.min(1, p * 1.2));
    const beat = 0.5 + 0.5 * Math.sin(this.clock / (520 - p * 260));
    this.glow.setTint(color).setAlpha(Math.min(0.85, p * (0.26 + beat * 0.14) + b * 0.6));

    const g = this.g.clear();
    const at = (k: number, rx: number, ry: number) => new Phaser.Math.Vector2(Math.cos(k) * rx, Math.sin(k) * ry);
    const a = Math.min(1, 0.5 + p * 0.38 + b * 0.4);
    // the light under the lines
    if (p + b > 0.05) g.lineStyle(14 + p * 8 + b * 26, color, Math.min(0.5, p * 0.16 + b * 0.35)).strokeEllipse(0, 0, 600, 290, 64);
    g.lineStyle(5 + p * 2, color, a).strokeEllipse(0, 0, 600, 290, 72);
    g.lineStyle(2 + p, color, a * 0.75).strokeEllipse(0, 0, 540, 258, 72).strokeEllipse(0, 0, 300, 144, 48);
    // the star turns one way, the ticks the other
    g.lineStyle(2 + p * 2, color, a * 0.65);
    g.strokePoints([0, 2, 4, 1, 3].map(i => at(this.turn + (i * Math.PI * 2) / 5, 270, 129)), true, true);
    g.fillStyle(0xffffff, a * (0.35 + p * 0.5));
    for (let i = 0; i < 5; i++) {
      const v = at(this.turn + (i * Math.PI * 2) / 5, 270, 129);
      g.fillEllipse(v.x, v.y, 10 + p * 6, 6 + p * 4);
    }
    g.lineStyle(3, color, a * 0.85);
    for (let i = 0; i < 24; i++) {
      const k = (i / 24) * Math.PI * 2 - this.turn * 0.6;
      const from = at(k, 272, 130);
      const to = at(k + (i % 3 === 0 ? 0.05 : 0), 297, 143);
      g.lineBetween(from.x, from.y, to.x, to.y);
    }
    // small runes on the inner ring
    g.lineStyle(3, color, a * 0.8);
    for (let i = 0; i < 9; i++) {
      const c = at((i / 9) * Math.PI * 2 + this.turn * 1.7, 176, 84);
      const s = 8 + p * 3;
      if (i % 3 === 0) g.strokeTriangle(c.x, c.y - s * 0.7, c.x - s, c.y + s * 0.5, c.x + s, c.y + s * 0.5);
      else if (i % 3 === 1) g.lineBetween(c.x - s, c.y, c.x + s, c.y).lineBetween(c.x, c.y - s * 0.6, c.x, c.y + s * 0.6);
      else g.strokeEllipse(c.x, c.y, s * 1.6, s, 10);
    }
    // bright arcs running round the rim, one for each ingredient
    const arcs = Math.ceil(this.shown - 0.2);
    for (let i = 0; i < arcs; i++) {
      const start = this.turn * 2.6 + (i * Math.PI * 2) / Math.max(1, arcs);
      for (let s = 0; s < 8; s++) {
        const from = at(start + s * 0.075, 286, 137);
        const to = at(start + (s + 1) * 0.075, 286, 137);
        g.lineStyle(3 + s, s > 5 ? 0xffffff : color, (s + 1) / 8).lineBetween(from.x, from.y, to.x, to.y);
      }
    }

    const live = Math.round(Math.min(1, p + b) * MOTES);
    this.motes.forEach((m, i) => {
      m.age += dt;
      if (m.age >= m.life) {
        m.age %= m.life;
        const k = Math.random() * Math.PI * 2;
        const r = 0.35 + Math.random() * 0.65;
        m.x = Math.cos(k) * 280 * r;
        m.y = Math.sin(k) * 130 * r;
      }
      const t = m.age / m.life;
      m.img.setVisible(i < live && dt >= 0).setPosition(m.x, m.y - t * 150).setTint(i % 3 ? color : 0xffffff)
        .setScale(0.26 * (1 - t)).setAlpha(Math.sin(t * Math.PI));
    });
  }
}
