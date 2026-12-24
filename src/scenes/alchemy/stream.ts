import Phaser from 'phaser';
import { MATERIALS } from '../../core/data';
import type { Element } from '../../core/types';
import { PALETTE, type Palette, mix, paletteOf } from '../../view/fx/palette';

type Point = { x: number; y: number };

const SEGMENTS = 30;
const GLOWS = 16;
const BEADS = 7;
const MOTES = 26;
/** The thickest the body gets, before it swells and pinches. */
const BODY = 104;

/** One colour of light for each ingredient; two alike are told apart by making the second paler. */
export function strandColors(ids: string[]): number[] {
  const colors = ids.map(id => {
    const trait = MATERIALS.find(m => m.id === id)?.traits.find(it => it in PALETTE);
    return trait ? paletteOf(trait as Element).hot : PALETTE.none.hot;
  });
  const others = [0x6fe8ff, 0xff7ad0];
  return colors.map((c, i) => (colors.indexOf(c) < i ? others[(i - 1) % others.length] : c));
}

/**
 * The spell as a body of energy from the palm to the table: a soft glow, a flowing body with a dark edge, a bright
 * core, and one strand for each ingredient winding round it. Drawn anew each frame into one Graphics; the images are
 * made once.
 */
export class Stream {
  /** How far the front and the back of it have come, 0-1 from the palm to the table. */
  head = 0;
  tail = 0;
  /** 0 holds together, 1 whips about in wrong colours. */
  wild = 0;
  /** No motion within it, for a player who asked for less. */
  still = false;
  private g: Phaser.GameObjects.Graphics;
  private glows: Phaser.GameObjects.Image[] = [];
  /** The light it pours into, which swallows its far end. */
  private mouth: Phaser.GameObjects.Image[] = [];
  private beads: Phaser.GameObjects.Image[] = [];
  private clock = 0;
  private from: Point = { x: 0, y: 0 };
  private to: Point = { x: 0, y: 0 };
  private cx: number[] = [0, 0, 0, 0];
  private cy: number[] = [0, 0, 0, 0];
  /** Where the middle of it runs this frame, the way across it, and how wide it is there. */
  private line = Array.from({ length: SEGMENTS + 1 }, () => ({ x: 0, y: 0, nx: 0, ny: 0, w: 0, s: 0, k: 1 }));

  constructor(scene: Phaser.Scene, private colors: number[], private p: Palette, private element: keyof typeof PALETTE, depth: number) {
    for (let i = 0; i < GLOWS; i++) this.glows.push(scene.add.image(0, 0, 'fx-dot').setBlendMode('ADD').setDepth(depth - 0.01).setVisible(false));
    this.g = scene.add.graphics().setDepth(depth);
    for (let i = 0; i < 3; i++) this.mouth.push(scene.add.image(0, 0, 'fx-dot').setBlendMode('ADD').setDepth(depth + 0.02).setVisible(false));
    for (let i = 0; i < BEADS; i++) this.beads.push(scene.add.image(0, 0, 'fx-dot').setBlendMode('ADD').setDepth(depth + 0.01).setVisible(false));
  }

  destroy(): void {
    this.g.destroy();
    for (const img of [...this.glows, ...this.beads, ...this.mouth]) img.destroy();
  }

  /** A place on the middle of the stream, for sparks. */
  at(s: number): Point {
    const a = 1 - s;
    const [x0, x1, x2, x3] = this.cx;
    const [y0, y1, y2, y3] = this.cy;
    return {
      x: a * a * a * x0 + 3 * a * a * s * x1 + 3 * a * s * s * x2 + s * s * s * x3,
      y: a * a * a * y0 + 3 * a * a * s * y1 + 3 * a * s * s * y2 + s * s * s * y3,
    };
  }

  update(dt: number, from: Point, to: Point): void {
    this.clock += dt;
    this.from = from;
    this.to = to;
    const g = this.g.clear();
    const on = this.head - this.tail > 0.02;
    for (const img of [...this.glows, ...this.beads]) img.setVisible(on);
    const landed = on && this.head > 0.9;
    for (const img of this.mouth) img.setVisible(landed);
    if (!on) return;
    this.shape();
    const t = this.still ? 0 : this.clock / 1000;
    const wild = this.wild;
    // it stutters when it is coming apart
    const gap = wild > 0.35 && !this.still && Math.floor(this.clock / 55) % 4 === 0;
    const wrong = [0x5d4a70, 0xff3b30, 0x76d13a, 0x2b2430];
    const flip = wrong[Math.floor(this.clock / 90) % wrong.length];
    const tint = (c: number) => (wild > 0.25 ? mix(c, flip, Math.min(1, wild * 1.1)) : c);
    const fade = gap ? 0.45 : 1;

    this.glows.forEach((img, i) => {
      const q = this.line[Math.round((i / (GLOWS - 1)) * SEGMENTS)];
      img.setPosition(q.x, q.y).setTint(tint(i % 2 ? this.p.hot : this.colors[(i >> 1) % this.colors.length]))
        .setDisplaySize(q.w * 2.7, q.w * 2.7).setAlpha(0.3 * fade);
    });

    this.ribbon(g, q => q.w + 16 * q.k, () => 0, this.p.deep, 0.9 * fade);
    this.ribbon(g, q => q.w, () => 0, tint(this.p.mid), 0.96 * fade);
    this.ribbon(g, q => q.w * 0.66, q => Math.sin(q.s * 15 - t * 17) * q.w * 0.09, tint(this.p.hot), fade);
    this.licks(g, t, tint(this.p.mid), tint(this.p.hot));
    // the strands: each winds about the body, a dark edge under it so it shows against the glow
    this.colors.forEach((color, i) => {
      const phase = (i / this.colors.length) * Math.PI * 2;
      const offset = (q: { s: number; w: number; k: number }) => Math.sin(q.s * 13 - t * 12 + phase) * q.w * 0.6;
      const thick = (q: { s: number; w: number; k: number }) => q.w * (0.15 + 0.1 * Math.max(0, Math.cos(q.s * 13 - t * 12 + phase)));
      this.ribbon(g, q => thick(q) + 8 * q.k, offset, this.p.deep, 0.75 * fade);
      this.ribbon(g, thick, offset, tint(mix(color, 0xffffff, 0.12)), fade);
      this.ribbon(g, q => thick(q) * 0.35, offset, 0xffffff, 0.85 * fade);
    });
    this.ribbon(g, q => q.w * 0.26 * (1 - wild * 0.6), q => Math.sin(q.s * 21 - t * 23) * q.w * 0.11, wild > 0.5 ? flip : this.p.core, fade);

    // knots of light carried along it
    this.beads.forEach((img, i) => {
      const s = this.tail + (((t * 1.5 + i / BEADS) % 1) * (this.head - this.tail));
      const q = this.line[Math.round(((s - this.tail) / Math.max(0.01, this.head - this.tail)) * SEGMENTS)];
      img.setPosition(q.x, q.y).setTint(i % 2 ? 0xffffff : this.p.core).setDisplaySize(q.w * 0.85, q.w * 0.85).setAlpha(0.7 * fade);
    });
    if (landed) {
      const beat = this.still ? 1 : 1 + Math.sin(t * 19) * 0.1;
      const size = [250, 150, 80];
      const color = [this.p.mid, this.p.hot, this.p.core];
      this.mouth.forEach((img, i) => img.setPosition(to.x, to.y).setTint(tint(color[i]))
        .setDisplaySize(size[i] * beat, size[i] * beat * 0.7).setAlpha([0.55, 0.85, 1][i] * fade));
    }
    // the rounded front, where it has not yet arrived
    if (this.head < 0.98) {
      const q = this.line[SEGMENTS];
      g.fillStyle(this.p.hot).fillCircle(q.x, q.y, q.w * 0.62);
      g.fillStyle(this.p.core).fillCircle(q.x, q.y, q.w * 0.34);
    }
  }

  private shape(): void {
    const { from, to } = this;
    // it leaves the palm the way the hand points, and comes down on the circle from its near side
    this.cx = [from.x, Math.min(690, from.x + 230), to.x + 190, to.x];
    this.cy = [from.y, from.y - 20, to.y + (from.y - to.y) * 0.5, to.y];
    const t = this.still ? 0 : this.clock / 1000;
    for (let i = 0; i <= SEGMENTS; i++) {
      const s = this.tail + (this.head - this.tail) * (i / SEGMENTS);
      const here = this.at(s);
      const back = this.at(Math.max(0, s - 0.02));
      const next = this.at(Math.min(1, s + 0.02));
      const len = Math.hypot(next.x - back.x, next.y - back.y) || 1;
      const q = this.line[i];
      q.s = s;
      q.nx = -(next.y - back.y) / len;
      q.ny = (next.x - back.x) / len;
      // swells and pinches that run toward the table
      const lumps = 1 + Math.sin(s * 17 - t * 19) * 0.14 + Math.sin(s * 31 - t * 33 + 2) * 0.08;
      const body = s < 0.3 ? 0.32 + 0.68 * Math.sin((s / 0.3) * (Math.PI / 2)) : 1 - (s - 0.3) * 0.4;
      // and it draws to a point where it enters the circle
      const end = Math.max(0, (s - 0.8) / 0.2);
      q.k = 1 - end * end;
      q.w = BODY * body * lumps * q.k;
      // the ends stay where they are while the middle moves
      const hold = Math.sin(Math.PI * s);
      const whip = Math.sin(s * 8 - t * 26) * 105 * this.wild + Math.sin(s * 9 - t * 8) * (this.element === 'ice' ? 22 : 11);
      q.x = here.x + q.nx * whip * hold;
      q.y = here.y + q.ny * whip * hold;
    }
  }

  private ribbon(
    g: Phaser.GameObjects.Graphics, width: (q: { s: number; w: number; k: number }) => number,
    offset: (q: { s: number; w: number; k: number }) => number, color: number, alpha: number,
  ): void {
    g.fillStyle(color, alpha);
    let lx = 0, ly = 0, rx = 0, ry = 0;
    for (let i = 0; i <= SEGMENTS; i++) {
      const q = this.line[i];
      const o = offset(q);
      const half = width(q) / 2;
      const ax = q.x + q.nx * (o + half), ay = q.y + q.ny * (o + half);
      const bx = q.x + q.nx * (o - half), by = q.y + q.ny * (o - half);
      if (i) g.fillTriangle(lx, ly, ax, ay, rx, ry).fillTriangle(rx, ry, ax, ay, bx, by);
      lx = ax, ly = ay, rx = bx, ry = by;
    }
  }

  /** What the element adds to the edge: tongues of flame, drops, bubbles or points of light. */
  private licks(g: Phaser.GameObjects.Graphics, t: number, mid: number, hot: number): void {
    for (let i = 1; i < SEGMENTS - 1; i += 2) {
      const q = this.line[i];
      const side = (i >> 1) % 2 ? 1 : -1;
      const beat = (Math.sin(i * 7.3 + t * 21) + 1) / 2;
      if (q.k < 0.75) continue;
      const ex = q.x + q.nx * side * q.w * 0.46, ey = q.y + q.ny * side * q.w * 0.46;
      if (this.element === 'fire' || this.element === 'none') {
        // swept back toward the palm, as flame does in a jet
        const reach = 18 + beat * 34;
        const tx = ex + q.nx * side * reach - q.ny * 30;
        const ty = ey + q.ny * side * reach + q.nx * 30;
        const ax = q.ny * 15, ay = -q.nx * 15;
        g.fillStyle(mid).fillTriangle(ex - ax, ey - ay, ex + ax, ey + ay, tx, ty);
        g.fillStyle(hot).fillTriangle(ex - ax * 0.5, ey - ay * 0.5, ex + ax * 0.5, ey + ay * 0.5, (ex + tx) / 2, (ey + ty) / 2);
      } else {
        const out = 10 + beat * (this.element === 'ice' ? 16 : 28);
        const dx = ex + q.nx * side * out, dy = ey + q.ny * side * out;
        const r = 4 + (1 - beat) * 8;
        g.fillStyle(mid).fillCircle(dx, dy, r + 2);
        g.fillStyle(this.element === 'poison' ? hot : 0xffffff).fillCircle(dx - 2, dy - 2, r * 0.6);
      }
    }
  }
}

/** The small circle that opens at the palm, and the motes drawn in to it. */
export class PalmSeal {
  /** 0 shut, 1 fully open. */
  open = 0;
  /** How much is drawn in, 0-1. */
  draw = 0;
  private g: Phaser.GameObjects.Graphics;
  private light: Phaser.GameObjects.Image;
  private heart: Phaser.GameObjects.Image;
  private motes: Phaser.GameObjects.Image[] = [];
  private clock = 0;

  constructor(scene: Phaser.Scene, colors: number[], private p: Palette, depth: number) {
    // the light it throws on his sleeve, face and hair
    this.light = scene.add.image(0, 0, 'fx-dot').setTint(p.hot).setBlendMode('ADD').setDepth(depth - 0.9).setVisible(false);
    this.g = scene.add.graphics().setDepth(depth);
    this.heart = scene.add.image(0, 0, 'fx-dot').setBlendMode('ADD').setDepth(depth + 0.02).setVisible(false);
    for (let i = 0; i < MOTES; i++) {
      this.motes.push(scene.add.image(0, 0, 'fx-dot').setBlendMode('ADD').setTint(colors[i % colors.length]).setDepth(depth + 0.03).setVisible(false));
    }
  }

  destroy(): void {
    for (const it of [this.g, this.light, this.heart, ...this.motes]) it.destroy();
  }

  /** `angle`: the way the stream leaves, in radians. */
  update(dt: number, at: Point, angle: number): void {
    this.clock += dt;
    const k = this.open;
    const g = this.g.clear().setPosition(at.x, at.y).setRotation(angle);
    const beat = 1 + Math.sin(this.clock / 45) * 0.08;
    this.light.setVisible(k > 0).setPosition(at.x - 30, at.y - 20).setDisplaySize(520 * k, 520 * k).setAlpha(0.34 * k);
    this.heart.setVisible(k > 0).setPosition(at.x, at.y).setTint(this.p.core).setDisplaySize(120 * k * beat, 120 * k * beat).setAlpha(0.95);

    // seen at a slant, facing the way of the spell
    const rx = 36 * k, ry = 104 * k;
    const turn = this.clock / 260;
    const on = (a: number, r = 1) => ({ x: Math.cos(a) * rx * r, y: Math.sin(a) * ry * r });
    if (k > 0.02) {
      g.lineStyle(22, this.p.mid, 0.35).strokeEllipse(0, 0, rx * 2, ry * 2, 48);
      g.lineStyle(9, this.p.deep, 0.9).strokeEllipse(0, 0, rx * 2, ry * 2, 48);
      g.lineStyle(5, this.p.hot).strokeEllipse(0, 0, rx * 2, ry * 2, 48);
      g.lineStyle(3, this.p.core, 0.9).strokeEllipse(0, 0, rx * 1.46, ry * 1.46, 40);
      g.lineStyle(3, this.p.hot, 0.85);
      for (const half of [0, Math.PI / 3]) {
        const star = [0, 1, 2].map(i => on(turn + half + (i * Math.PI * 2) / 3, 0.72));
        g.strokeTriangle(star[0].x, star[0].y, star[1].x, star[1].y, star[2].x, star[2].y);
      }
      // the glyphs on the outer ring, turning the other way
      for (let i = 0; i < 10; i++) {
        const a = -turn * 0.8 + (i / 10) * Math.PI * 2;
        const v = on(a, 1.24);
        const s = 7 * k;
        g.lineStyle(3, this.p.core, 0.95);
        if (i % 3 === 0) g.strokeTriangle(v.x, v.y - s, v.x - s * 0.6, v.y + s * 0.6, v.x + s * 0.6, v.y + s * 0.6);
        else if (i % 3 === 1) g.lineBetween(v.x - s * 0.6, v.y, v.x + s * 0.6, v.y).lineBetween(v.x, v.y - s, v.x, v.y + s);
        else g.strokeRect(v.x - s * 0.4, v.y - s * 0.7, s * 0.8, s * 1.4);
      }
    }

    this.motes.forEach((m, i) => {
      const age = ((this.clock + (i * 520) / MOTES) % 520) / 520;
      const shown = this.draw > 0 && i < MOTES * this.draw;
      m.setVisible(shown);
      if (!shown) return;
      const a = i * 2.4 + age * 2.6;
      const r = (1 - age * age) * (190 + (i % 5) * 26);
      m.setPosition(at.x + Math.cos(a) * r, at.y + Math.sin(a) * r).setDisplaySize(20 + age * 30, 20 + age * 30).setAlpha(Math.min(1, age * 3));
    });
  }
}
