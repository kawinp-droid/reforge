import Phaser from 'phaser';
import { CRAFT } from '../../core/config';
import { basePrice } from '../../core/craft';
import { material } from '../../core/data';
import type { Recipe, Slot, Stats, WeaponType } from '../../core/types';
import { t } from '../../i18n';
import { previewStats } from '../../view/preview';
import { INK, plate, txt } from '../../view/ui';

export type Choice = { type: WeaponType } & Record<Slot, string | null>;
export const SLOTS: Slot[] = ['metal', 'core', 'grip'];

export function toRecipe(c: Choice): Recipe | null {
  const { type, metal, core, grip } = c;
  return metal && core && grip ? { type, metal, core, grip } : null;
}

/** What the pot would give now: the true preview once it is full, before that what is in it so far. */
export function mixStats(c: Choice, blessing: number, found: string[]): Stats {
  const recipe = toRecipe(c);
  if (recipe) return previewStats(recipe, blessing, found).stats;
  const sum: Stats = { power: 0, durability: 0, beauty: 0 };
  const grow = CRAFT.blessingGrowth ** (blessing - 1);
  for (const slot of SLOTS) {
    const id = c[slot];
    if (!id) continue;
    const m = material(id);
    for (const k of Object.keys(sum) as (keyof Stats)[]) sum[k] += CRAFT.slotWeight[slot] * CRAFT.tierBase[m.tier] * m.share[k] * grow;
  }
  return sum;
}

const ROWS = ['power', 'durability', 'beauty', 'price'] as const;
type Row = (typeof ROWS)[number];
const COLOR: Record<Row, number> = { power: 0xff7a3a, durability: 0x6fb6ff, beauty: 0xf08ad0, price: 0xf6c84e };

interface Gauge { from: number; to: number; at: number; left: number; value: Phaser.GameObjects.Text; diff: Phaser.GameObjects.Text; glow: number; y: number }

/** Four gauges that run to their new marks, overshoot and settle, with the difference beside them. */
export class Gauges {
  private g: Phaser.GameObjects.Graphics;
  private rows = {} as Record<Row, Gauge>;

  constructor(scene: Phaser.Scene, private x: number, top: number, private w: number, private rowH: number, depth: number, private half: number) {
    const board = plate(scene, x + w / 2, top + rowH * 2, w + 44, rowH * 4 + 24, 'dark').setDepth(depth);
    board.setAlpha(0.94);
    this.g = scene.add.graphics().setDepth(depth + 0.1);
    ROWS.forEach((key, i) => {
      const y = top + rowH * i + rowH / 2;
      const gold = key === 'price';
      const text = (tx: number, size: number, color: string, ox: number) =>
        txt(scene, tx, y - 9, '', size, color, { weight: 700, origin: [ox, 0.5], stroke: true }).setDepth(depth + 0.2);
      text(x, 24, gold ? INK.gold : INK.cream, 0).setText(t(`stat.${key}`));
      this.rows[key] = { from: 0, to: 0, at: 0, left: 0, glow: 0, y, value: text(x + w, 28, gold ? INK.gold : INK.white, 1), diff: text(x + w - 62, 22, INK.green, 1) };
    });
  }

  set(stats: Stats, quiet = false): void {
    const values = { ...stats, price: basePrice(stats) };
    for (const key of ROWS) {
      const r = this.rows[key];
      const to = values[key];
      const diff = Math.round(to) - Math.round(r.to);
      if (quiet) {
        r.at = r.from = r.to = to;
        r.left = 0;
      } else if (diff) {
        r.from = r.at;
        r.to = to;
        r.left = 1;
        r.glow = 1;
        r.diff.setText(`${diff > 0 ? '+' : '−'}${Math.abs(diff)}`).setColor(diff > 0 ? INK.green : INK.red);
      }
    }
    this.update(0);
  }

  update(dt: number): void {
    const g = this.g.clear();
    for (const key of ROWS) {
      const r = this.rows[key];
      if (r.left > 0) {
        r.left = Math.max(0, r.left - dt / 460);
        r.at = r.from + (r.to - r.from) * Phaser.Math.Easing.Back.Out(1 - r.left, 2.2);
      }
      r.glow = Math.max(0, r.glow - dt / 1500);
      r.value.setText(String(Math.max(0, Math.round(r.at)))).setScale(1 + 0.22 * Math.max(0, r.left - 0.3));
      r.diff.setAlpha(Math.min(1, r.glow * 3)).setX(this.x + this.w - r.value.width - 10);
      // half full at a usual value for this level, never quite full
      const half = key === 'price' ? this.half * 3 : this.half;
      const fill = Math.max(0, r.at) / (Math.max(0, r.at) + half);
      const y = r.y + this.rowH / 2 - 17;
      g.fillStyle(0x0d0706, 0.95).fillRoundedRect(this.x, y, this.w, 11, 5);
      const len = this.w * fill;
      if (len > 6) {
        g.fillStyle(COLOR[key], 1).fillRoundedRect(this.x, y, len, 11, 5);
        g.fillStyle(0xffffff, 0.35 + 0.5 * Math.max(0, r.glow - 0.6)).fillRoundedRect(this.x + 3, y + 2, len - 6, 3, 1.5);
      }
    }
  }
}

/** A plain weapon's strength at this level: the middle of the gauges. */
export const usualStat = (blessing: number): number => 26 * CRAFT.blessingGrowth ** (blessing - 1);
