import Phaser from 'phaser';
import type { HuntMap } from '../../core/huntMap';
import { rngFrom } from '../../core/rng';
import { paint } from '../fx/textures';
import { type Layout, type Stand, TILT, layOut } from './layout';
import { type Props, css } from './props';

/** Side of a piece of the ground, and a pixel more all round so that no seam shows between two. */
const SIZE = 512;
const TEX = SIZE + 2;
/** One value of the light on the ground for so many pixels. */
const COARSE = 4;
const { floor, ceil, min, max, hypot, abs, PI } = Math;
const TAU = PI * 2;

interface Chunk { cx: number; cy: number; img: Phaser.GameObjects.Image; tex: Phaser.Textures.CanvasTexture; work: Generator<void> | null; used: number }
interface Live { img: Phaser.GameObjects.Image; at: Stand; alpha: number }
interface Near { img: Phaser.GameObjects.Image; x: number; y: number }
interface Lamp { x: number; y: number; r: number }
interface View { x: number; y: number; w: number; h: number }

const smooth = (a: number, b: number, v: number): number => {
  const t = min(1, max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** The same number for the same place, 0 to 1. */
const hash = (x: number, y: number, n = 0): number => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(n + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/**
 * The ground of one floor: painted piece by piece round the camera from the place's picture, with rock and trees along
 * its edges, tall things he walks behind, haze under and dark shapes before it. Positions are the picture's: y times the
 * tilt. Nothing here knows the rules.
 */
export class GroundMap {
  private map!: HuntMap;
  private plan!: Layout;
  private seed = 1;
  private chunks = new Map<string, Chunk>();
  private spare: Chunk[] = [];
  private live: Live[] = [];
  private near: Near[] = [];
  private lamps: Lamp[] = [];
  private flames: Phaser.GameObjects.Image[] = [];
  private haze: Phaser.GameObjects.Image[] = [];
  private warm: Phaser.GameObjects.Image;
  private patches: HTMLCanvasElement[] = [];
  private coarse = document.createElement('canvas');
  private tick = 0;
  private time = 0;
  private made = 0;
  private tint = 0xffffff;
  /** Tells how long the last painting took, for checks. */
  spent = 0;

  constructor(private scene: Phaser.Scene, readonly props: Props, private calm: boolean) {
    this.coarse.width = this.coarse.height = TEX / COARSE + 2;
    this.warm = scene.add.image(0, 0, 'fx-dot').setBlendMode('ADD').setTint(0xff9a48).setAlpha(0.2).setDepth(4);
    const { width, height } = scene.scale;
    paint(scene, 'hunt-dusk', 180, 360, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h * 0.5, w * 0.3, w / 2, h * 0.5, h * 0.62);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.55, 'rgba(0,0,0,0.2)');
      g.addColorStop(1, 'rgba(0,0,0,0.78)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });
    scene.add.image(width / 2, height / 2, 'hunt-dusk').setDisplaySize(width * 1.12, height * 1.12).setScrollFactor(0).setDepth(27.5);
    for (let i = 0; i < 6; i++) this.haze.push(scene.add.image(0, 0, 'fx-dot').setTint(props.art.haze).setAlpha(0.09).setScrollFactor(0).setDepth(26).setScale(5 + i * 0.6, 1.5 + (i % 3) * 0.4));
    for (let i = 0; i < 10; i++) this.flames.push(scene.add.image(0, 0, 'fx-dot').setBlendMode('ADD').setTint(props.art.glow).setDepth(4.5).setVisible(false));
    this.cutPatches();
  }

  /** Pieces of clean floor with soft edges, laid over the floor so that it does not repeat. */
  private cutPatches(): void {
    const { floor: [x, y, w, h], floorSize, paved } = this.props.art;
    const from = this.props.source();
    const side = 230;
    for (let i = 0; i < 7; i++) {
      const c = document.createElement('canvas');
      c.width = c.height = side;
      const ctx = c.getContext('2d')!;
      const cut = side / floorSize;
      ctx.drawImage(from, x + hash(i, 3) * (w - cut), y + ((i + 0.5) / 7) * (h - cut), cut, cut, 0, 0, side, side);
      ctx.globalCompositeOperation = 'destination-in';
      const g = ctx.createRadialGradient(side / 2, side / 2, side * (paved ? 0.34 : 0.12), side / 2, side / 2, side * 0.5);
      g.addColorStop(0, '#000');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, side, side);
      this.patches.push(c);
    }
  }

  /** A new floor. `shade`: the light of this depth, over all of it. */
  load(map: HuntMap, seed: number, shade: number): void {
    this.map = map;
    this.seed = seed;
    this.tint = shade;
    this.plan = layOut(map, this.props.kinds, seed);
    for (const c of this.chunks.values()) this.free(c);
    this.chunks.clear();
    for (const l of this.live) l.img.destroy();
    for (const n of this.near) n.img.destroy();
    const { key, farKey } = this.props;
    this.live = this.plan.live.map(at => ({
      at, alpha: 1,
      img: this.scene.add.image(at.x, at.y, key, at.name).setOrigin(0.5, 1).setFlipX(at.flip).setScale(at.k).setDepth(10 + (at.y - 10) / 1000).setTint(shade).setVisible(false),
    }));
    this.lamps = [...this.plan.live, ...this.plan.baked, ...this.plan.litter].flatMap(s =>
      s.shade ? [] : this.props.cells[s.name]!.glow.map(([u, v, r]) => ({ x: s.x + (s.flip ? 0.5 - u : u - 0.5) * s.w, y: s.y + (v - 1) * s.h, r: r * s.k })));
    // dark shapes between him and the camera, over the rock on the near side of the ground
    const rng = rngFrom(seed ^ 0x5bd1);
    const names = this.props.kinds.wall;
    this.near = [];
    for (const run of this.plan.edges) for (const e of run) {
      if (e.ny < 0.6 || rng.next() > 0.035) continue;
      const kind = names[floor(rng.next() * names.length)]!;
      const [x, y] = [e.x + e.nx * 210, (e.y + e.ny * 330) * TILT];
      if (this.near.some(n => hypot(n.x - x, n.y - y) < 260)) continue;
      this.near.push({ x, y, img: this.scene.add.image(0, 0, farKey, kind.name).setOrigin(0.5, 0.5).setScale(8 * 1.7).setFlipX(rng.next() < 0.5).setScrollFactor(0).setDepth(27).setVisible(false) });
    }
  }

  private free(c: Chunk): void {
    c.work = null;
    c.img.setVisible(false);
    this.spare.push(c);
  }

  private take(cx: number, cy: number): Chunk {
    let c = this.spare.pop();
    if (!c) {
      const key = `hunt-ground-${this.made++}`;
      this.scene.textures.remove(key);
      const tex = this.scene.textures.createCanvas(key, TEX, TEX)!;
      tex.getContext().imageSmoothingEnabled = true; // Phaser hands its canvases out with this off
      c = { cx, cy, tex, img: this.scene.add.image(0, 0, key).setOrigin(0).setDepth(0), work: null, used: 0 };
    }
    c.cx = cx;
    c.cy = cy;
    c.img.setPosition(cx * SIZE - 1, cy * SIZE - 1).setVisible(false).setTint(this.tint);
    c.work = this.bake(c);
    this.chunks.set(`${cx},${cy}`, c);
    return c;
  }

  /** The pieces a view needs. */
  private *under(v: View, margin: number): Generator<[number, number]> {
    const last = ceil((this.map.h * TILT) / SIZE);
    for (let cy = max(-2, floor((v.y - margin) / SIZE)); cy <= min(last, floor((v.y + v.h + margin) / SIZE)); cy++) {
      for (let cx = floor((v.x - margin) / SIZE); cx <= floor((v.x + v.w + margin) / SIZE); cx++) yield [cx, cy];
    }
  }

  /** Paints what this view needs, for at most `ms`. True when nothing of it is missing. */
  prepare(v: View, ms: number, margin = 0): boolean {
    const t0 = performance.now();
    this.tick++;
    let whole = true;
    for (const [cx, cy] of this.under(v, margin)) {
      const c = this.chunks.get(`${cx},${cy}`) ?? this.take(cx, cy);
      c.used = this.tick;
      while (c.work && performance.now() - t0 < ms) if (c.work.next().done) this.done(c);
      if (c.work) whole = false;
    }
    this.spent = performance.now() - t0;
    return whole;
  }

  private done(c: Chunk): void {
    c.work = null;
    c.img.setVisible(true);
  }

  private *bake(c: Chunk): Generator<void> {
    const { props, map } = this;
    const { art } = props;
    const ctx = c.tex.getContext();
    const [X, Y] = [c.cx * SIZE - 1, c.cy * SIZE - 1];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    // the clean floor, each piece the mirror image of its neighbour, so they join
    const [fx, fy, fw, fh] = art.floor;
    const [w, h] = [fw * art.floorSize, fh * art.floorSize];
    const from = props.source();
    for (let i = floor(X / w); i * w < X + TEX; i++) for (let j = floor(Y / h); j * h < Y + TEX; j++) {
      ctx.setTransform(i & 1 ? -1 : 1, 0, 0, j & 1 ? -1 : 1, (i + (i & 1)) * w - X, (j + (j & 1)) * h - Y);
      ctx.drawImage(from, fx, fy, fw, fh, 0, 0, w + 0.6, h + 0.6);
    }
    yield;
    const cell = 170;
    for (let i = floor((X - cell) / cell); i * cell < X + TEX + cell; i++) for (let j = floor((Y - cell) / cell); j * cell < Y + TEX + cell; j++) {
      const at = (n: number) => hash(i, j, n + this.seed);
      if (at(0) < 0.18) continue;
      const [x, y] = [(i + at(1)) * cell, (j + at(2)) * cell];
      const k = 0.9 + at(3) * 0.45;
      const turn = art.paved ? 0 : at(4) * TAU;
      const [cos, sin] = [Math.cos(turn) * k, Math.sin(turn) * k];
      const f = at(5) < 0.5 ? -1 : 1;
      ctx.setTransform(cos * f, sin * f, -sin, cos, x - X, y - Y);
      ctx.globalAlpha = 0.9;
      const p = this.patches[floor(at(6) * this.patches.length)]!;
      ctx.drawImage(p, -p.width / 2, -p.height / 2);
      // large stains, lighter and darker, over several of them
      if (at(7) < 0.4) {
        ctx.setTransform(1.5, 0, 0, 1, x - X, y - Y);
        ctx.globalAlpha = 1;
        this.pool(ctx, 0, 0, 130 + at(8) * 120, at(9) < 0.6 ? art.dark : art.warm, at(9) < 0.6 ? 0.26 : 0.1);
      }
    }
    yield;
    // each room has its own light
    ctx.setTransform(1, 0, 0, 1, -X, -Y);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'soft-light';
    for (const r of map.rooms) {
      if (r.x + r.r < X || r.x - r.r > X + TEX || (r.y + r.r) * TILT < Y || (r.y - r.r) * TILT > Y + TEX) continue;
      ctx.save();
      ctx.translate(r.x, r.y * TILT);
      ctx.scale(1, TILT);
      this.pool(ctx, 0, 0, r.r * 1.02, r.kind === 'lair' ? art.glow : art.warm, 0.75);
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';
    yield;
    this.dusk(ctx, X, Y);
    yield;
    let n = 0;
    for (const list of [this.plan.litter, this.plan.baked]) for (const s of list) {
      const half = s.w / 2 + 30;
      if (s.x + half < X || s.x - half > X + TEX || s.y + 40 < Y || s.y - s.h - 10 > Y + TEX) continue;
      this.putDown(ctx, s, X, Y);
      if (++n % 7 === 0) yield;
    }
    ctx.setTransform(1, 0, 0, 1, -X, -Y);
    for (const s of this.plan.live) this.shadow(ctx, s, X, Y, 0.55);
    ctx.globalCompositeOperation = 'lighter';
    for (const l of this.lamps) if (l.x + l.r > X && l.x - l.r < X + TEX && l.y + l.r > Y && l.y - l.r < Y + TEX) this.pool(ctx, l.x, l.y, l.r, art.glow, 0.2);
    ctx.globalCompositeOperation = 'source-over';
    yield;
    c.tex.refresh();
  }

  private pool(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: number, a: number): void {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, css(color, a));
    g.addColorStop(0.5, css(color, a * 0.45));
    g.addColorStop(1, css(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  /** Night over the rock, and the shadow the walls throw on the ground at their feet. */
  private dusk(ctx: CanvasRenderingContext2D, X: number, Y: number): void {
    const n = this.coarse.width;
    const up = 12;
    const { map } = this;
    const reach = 260;
    const rooms = map.rooms.filter(r => r.x + r.r + reach > X && r.x - r.r - reach < X + TEX && (r.y + r.r + reach) * TILT > Y - 60 && (r.y - r.r - reach) * TILT < Y + TEX);
    const halls = map.halls.map(h => {
      const [a, b] = [map.rooms[h.a]!, map.rooms[h.b]!];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      return { ax: a.x, ay: a.y, dx, dy, d2: dx * dx + dy * dy, half: h.half, x0: min(a.x, b.x), x1: max(a.x, b.x), y0: min(a.y, b.y), y1: max(a.y, b.y) };
    }).filter(h => h.x1 + reach > X && h.x0 - reach < X + TEX && (h.y1 + reach) * TILT > Y - 60 && (h.y0 - reach) * TILT < Y + TEX);
    const deep = new Float32Array(n * (n + up));
    for (let j = 0; j < n + up; j++) for (let i = 0; i < n; i++) {
      const [x, y] = [X + (i - 0.5) * COARSE, (Y + (j - up - 0.5) * COARSE) / TILT];
      let best = -400;
      for (const r of rooms) best = max(best, r.r - hypot(x - r.x, y - r.y));
      for (const h of halls) {
        const t = min(1, max(0, ((x - h.ax) * h.dx + (y - h.ay) * h.dy) / h.d2));
        best = max(best, h.half - hypot(x - h.ax - h.dx * t, y - h.ay - h.dy * t));
      }
      // no line as if drawn with a compass
      deep[j * n + i] = best + Math.sin(x * 0.045 + Math.sin(y * 0.03) * 2) * 5 + Math.sin(y * 0.071 + x * 0.02) * 4;
    }
    const c = this.coarse.getContext('2d')!;
    const data = c.createImageData(n, n);
    const { dark } = this.props.art;
    const [r, g, b] = [dark >> 16, (dark >> 8) & 255, dark & 255];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const d = deep[(j + up) * n + i]!;
      const above = deep[j * n + i]!;
      const rock = 0.62 * smooth(6, -34, d) + 0.34 * smooth(-30, -230, d);
      const foot = d > -10 ? 0.6 * smooth(34, -26, above) : 0;
      const rim = 0.28 * smooth(80, 0, d);
      const o = (j * n + i) * 4;
      data.data[o] = r;
      data.data[o + 1] = g;
      data.data[o + 2] = b;
      data.data[o + 3] = 255 * min(0.97, max(rock, 1 - (1 - foot) * (1 - rim)));
    }
    c.putImageData(data, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.coarse, -COARSE, -COARSE, n * COARSE, n * COARSE);
  }

  private shadow(ctx: CanvasRenderingContext2D, s: Stand, X: number, Y: number, a: number): void {
    if (s.x + s.w < X || s.x - s.w > X + TEX || s.y + 60 < Y || s.y - 60 > Y + TEX) return;
    ctx.save();
    ctx.translate(s.x + s.w * 0.05, s.y - 8 * s.k);
    ctx.scale(1, 0.3);
    this.pool(ctx, 0, 0, s.w * 0.62, 0x000000, a);
    ctx.restore();
  }

  private putDown(ctx: CanvasRenderingContext2D, s: Stand, X: number, Y: number): void {
    const cell = this.props.cells[s.name]!;
    ctx.setTransform(1, 0, 0, 1, -X, -Y);
    if (s.shade < 2) this.shadow(ctx, s, X, Y, 0.6);
    const pic = this.props.shades[s.shade]!;
    const q = s.shade === 2 ? 0.5 : 1;
    ctx.setTransform(s.flip ? -1 : 1, 0, 0, 1, s.x - X, s.y - Y);
    ctx.drawImage(pic, cell.x * q, cell.y * q, cell.w * q, cell.h * q, -s.w / 2, -s.h, s.w, s.h);
  }

  /** `him`: his feet. `v`: what the camera shows. `ms`: how long the painting may take in this frame. */
  update(dt: number, him: { x: number; y: number }, v: View, ms: number): void {
    this.time += dt;
    if (this.prepare(v, ms) && this.spent < ms * 0.5) {
      const keep = this.tick;
      this.prepare(v, ms - this.spent, 260);
      this.tick = keep + 1;
    }
    for (const [key, c] of this.chunks) {
      if (c.used >= this.tick - 1) continue;
      this.chunks.delete(key);
      this.free(c);
    }
    for (const l of this.live) {
      const { at, img } = l;
      const seen = at.x + at.w / 2 > v.x - 20 && at.x - at.w / 2 < v.x + v.w + 20 && at.y > v.y - 20 && at.y - at.h < v.y + v.h + 20;
      if (img.visible !== seen) img.setVisible(seen);
      if (!seen) continue;
      const over = at.y > him.y + 4 && him.y > at.y - at.h - 10 && abs(him.x - at.x) < at.w * 0.42 + 40 && at.y - at.h < him.y - 60;
      const to = over ? 0.36 : 1;
      if (abs(l.alpha - to) > 0.01) img.setAlpha((l.alpha += (to - l.alpha) * min(1, dt / 110)));
    }
    this.warm.setPosition(him.x, him.y - 20).setScale(6.6, 4.4).setAlpha(0.2 + (this.calm ? 0 : Math.sin(this.time / 160) * 0.012));
    this.lightUp(v);
    // before him: nearer to the camera, so it goes by faster
    const [mx, my] = [v.x + v.w / 2, v.y + v.h / 2];
    for (const n of this.near) {
      const [x, y] = [v.w / 2 + (n.x - mx) * 1.45, v.h / 2 + (n.y - my) * 1.45];
      const seen = x > -330 && x < v.w + 330 && y > v.h * 0.62 && y < v.h + 380;
      if (n.img.visible !== seen) n.img.setVisible(seen);
      if (seen) n.img.setPosition(x, y).setAlpha(0.9 * smooth(v.h * 0.66, v.h * 0.84, y));
    }
    this.haze.forEach((h, i) => {
      const wide = v.w + 900;
      const tall = v.h + 300;
      const wrap = (a: number, n: number) => ((a % n) + n) % n;
      h.setPosition(wrap(i * 397 - v.x * 0.55 + (this.calm ? 0 : this.time * 0.008 * (1 + (i % 3))), wide) - 450, wrap(i * 283 - v.y * 0.55, tall) - 150);
    });
  }

  private lightUp(v: View): void {
    let i = 0;
    for (const l of this.lamps) {
      if (i === this.flames.length) break;
      if (l.x < v.x - 100 || l.x > v.x + v.w + 100 || l.y < v.y - 100 || l.y > v.y + v.h + 100) continue;
      const beat = this.calm ? 0.5 : 0.5 + 0.5 * Math.sin(this.time / 420 + l.x);
      this.flames[i++]!.setPosition(l.x, l.y).setScale((l.r / 64) * (0.8 + beat * 0.15)).setAlpha(0.1 + beat * 0.12).setVisible(true);
    }
    for (; i < this.flames.length; i++) this.flames[i]!.setVisible(false);
  }

  /** The colour of a flash over the stage; the ink picture blackens the tall ones too. */
  ink(on: boolean): void {
    for (const l of this.live) if (on) l.img.setTintFill(0x000000);
      else l.img.setTint(this.tint);
  }

  /** How much is alive, for checks. */
  count(): { chunks: number; live: number; near: number } {
    return { chunks: this.chunks.size + this.spare.length, live: this.live.length, near: this.near.length };
  }

  /** Gives the memory back. */
  destroy(): void {
    for (const c of [...this.chunks.values(), ...this.spare]) this.scene.textures.remove(c.tex.key);
    this.chunks.clear();
    this.spare = [];
    this.props.destroy();
  }
}
