import Phaser from 'phaser';
import type { HuntRun } from '../../core/hunt';
import { t } from '../../i18n';
import { C, INK, plate, txt } from '../ui';
import { piece } from './pieces';

const SIDE = 148;

/** The rooms he has been in and the ways out of them, small in the corner. */
export class MiniMap {
  readonly parts: Phaser.GameObjects.GameObject[];
  private lines: Phaser.GameObjects.Graphics;
  private him: Phaser.GameObjects.Graphics;
  private lair: Phaser.GameObjects.Image;
  private count: Phaser.GameObjects.Text;
  private drawn = '';
  private k = 1;
  private ox = 0;
  private oy = 0;
  private time = 0;

  constructor(scene: Phaser.Scene, private x: number, private y: number) {
    this.lines = scene.add.graphics();
    this.him = scene.add.graphics();
    this.him.fillStyle(0x1a0c04).fillCircle(0, 0, 8).fillStyle(0xffffff).fillCircle(0, 0, 5.5);
    this.lair = piece(scene, 0, 0, 'skull', 0.24);
    this.count = txt(scene, x, y + SIDE / 2 + 24, '', 26, INK.gold, { weight: 700, stroke: true });
    this.parts = [plate(scene, x, y, SIDE + 12, SIDE + 12, 'dark').setAlpha(0.82), this.lines, this.lair, this.him, this.count];
  }

  update(run: HuntRun, dt: number): void {
    this.time += dt;
    const key = [run.floor, run.seen.map(Number).join(''), run.packs.map(p => Number(p.cleared)).join(''), run.sealed].join();
    if (key !== this.drawn) {
      this.drawn = key;
      this.draw(run);
    }
    this.him.setPosition(this.ox + run.hero.x * this.k, this.oy + run.hero.y * this.k).setScale(1 + 0.14 * Math.sin(this.time * 6));
    if (!run.sealed) this.lair.setScale(0.33 + 0.04 * Math.sin(this.time * 7));
  }

  private draw(run: HuntRun): void {
    const { map, seen } = run;
    const xs = map.rooms.flatMap(r => [r.x - r.r, r.x + r.r]);
    const ys = map.rooms.flatMap(r => [r.y - r.r, r.y + r.r]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    this.k = (SIDE - 14) / Math.max(x1 - x0, y1 - y0);
    this.ox = this.x - ((x0 + x1) / 2) * this.k;
    this.oy = this.y - ((y0 + y1) / 2) * this.k;
    const at = (id: number): [number, number, number] => {
      const r = map.rooms[id]!;
      return [this.ox + r.x * this.k, this.oy + r.y * this.k, Math.max(7, r.r * this.k * 0.8)];
    };
    const g = this.lines.clear();
    for (const h of map.halls) {
      if (!seen[h.a] && !seen[h.b]) continue;
      const [[ax, ay], [bx, by]] = [at(h.a), at(h.b)];
      g.lineStyle(6, seen[h.a] && seen[h.b] ? 0xc9a878 : 0x6d5a48, 1).lineBetween(ax, ay, bx, by);
    }
    for (const r of map.rooms) {
      if (!seen[r.id] && !r.links.some(l => seen[l])) continue;
      const [x, y, size] = at(r.id);
      const pack = run.packs.find(p => p.room === r.id);
      const color = !seen[r.id] ? 0x54463c : pack && !pack.cleared ? 0xb84a34 : 0xdcc08c;
      g.fillStyle(C.ink).fillCircle(x, y, size + 2.5).fillStyle(color).fillCircle(x, y, size);
      if (pack?.champion && !pack.cleared && !pack.lair) g.fillStyle(0xffd23c).fillCircle(x, y, 4);
    }
    // the lair is known from the start: he always sees which way leads down
    const [lx, ly] = at(map.lair);
    this.lair.setPosition(lx, ly).setScale(0.3).setTint(run.sealed ? 0xd0c0b4 : 0xffffff);
    this.count.setText(t('hunt.packs', { n: Math.min(run.cleared, run.need), need: run.need })).setVisible(run.sealed);
  }
}
