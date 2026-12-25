import Phaser from 'phaser';
import { type Palette, mix } from './palette';
import { makeFxTextures } from './textures';

const POOL = 220;
/** Bright full-screen flashes come at most three a second. */
const FLASH_GAP_MS = 340;

type Kind = 'streak' | 'shard' | 'puff' | 'dot';
interface Bit {
  img: Phaser.GameObjects.Image; kind: Kind; live: boolean;
  vx: number; vy: number; g: number; drag: number; spin: number;
  age: number; life: number; from: number; to: number; alpha: number;
}
interface Ring { img: Phaser.GameObjects.Image; live: boolean; age: number; life: number; from: number; to: number; squash: number; alpha: number }
interface Arc { live: boolean; age: number; life: number; pts: [number, number][]; width: number; color: number; core: number }
interface Bolt { live: boolean; age: number; life: number; pts: [number, number, number, number]; color: number; core: number; width: number; next: number }

export interface SparkOpts { angle?: number; spread?: number; speed?: number; size?: number; gravity?: number; life?: number }
export interface ImpactOpts {
  /** 1 is a good hit; about 0.4 a light one, 1.6 the biggest. */
  power: number;
  palette: Palette;
  /** The one-frame picture in ink and white; `ink(true)` is where the scene blackens its own figures. */
  ink?: (on: boolean) => void;
  debris?: boolean;
}

/** A drawn burst: pictures shown one after the other while they grow by `grow`. */
export interface FrameOpts { size: number; life: number; color: number; grow?: number; alpha?: number; add?: boolean; depth?: number; rise?: number }
interface Strip { img: Phaser.GameObjects.Image; keys: string[]; age: number; o: FrameOpts; y: number }

type Pinned = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform;

/** The player asked the device for less motion: no flashes, shake or zoom. */
export const calmMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Impact, light and camera for any scene. Everything is pooled and moved by `update`, which returns how much
 * time the picture should move on: nothing while a hit stop holds it, less in slow motion. The rules of the
 * game never follow that number, only the picture does.
 */
export class Fx {
  readonly calm = calmMotion();
  private bits: Bit[] = [];
  private cursor = 0;
  private rings: Ring[] = [];
  private arcs: Arc[] = [];
  private bolts: Bolt[] = [];
  private lines: Phaser.GameObjects.Image;
  private linesLeft = 0;
  private linesLife = 1;
  private white: Phaser.GameObjects.Rectangle;
  private whiteLeft = 0;
  private whiteLife = 1;
  private whiteAlpha = 0;
  private flashedAt = -FLASH_GAP_MS;
  private paper: Phaser.GameObjects.Rectangle;
  private paperLines: Phaser.GameObjects.Image;
  private paperLeft = 0;
  private paperOff: (() => void) | null = null;
  private drawn: Phaser.GameObjects.Graphics;
  private stop = 0;
  private slowLeft = 0;
  private slowRate = 1;
  private shakePx = 0;
  private shakeAt = 0;
  private zoom = 0;
  private pinned: { it: Pinned; x: number; y: number }[] = [];
  private strips: Strip[] = [];
  private lean = 0;
  /** A slow push-in the scene sets while something builds up, 0 for none. */
  hold = 0;
  private held = 0;
  private time = 0;
  /** What the camera looks at: the upper left corner of the picture, for a scene larger than the screen. Shake comes on top. */
  readonly follow = { x: 0, y: 0 };

  /** `depth`: above the figures and below the words. `back`: just behind the figures, for the ink picture. */
  constructor(private scene: Phaser.Scene, depth: number, back: number) {
    makeFxTextures(scene);
    const { width, height } = scene.scale;
    for (let i = 0; i < POOL; i++) {
      const img = scene.add.image(0, 0, 'fx-streak').setVisible(false);
      this.bits.push({ img, kind: 'dot', live: false, vx: 0, vy: 0, g: 0, drag: 0, spin: 0, age: 0, life: 1, from: 1, to: 0, alpha: 1 });
    }
    for (let i = 0; i < 8; i++) {
      this.rings.push({ img: scene.add.image(0, 0, 'fx-ring').setVisible(false).setBlendMode('ADD').setDepth(depth + 0.2), live: false, age: 0, life: 1, from: 0, to: 1, squash: 1, alpha: 1 });
    }
    for (let i = 0; i < 4; i++) this.arcs.push({ live: false, age: 0, life: 1, pts: [], width: 0, color: 0, core: 0 });
    for (let i = 0; i < 6; i++) this.bolts.push({ live: false, age: 0, life: 1, pts: [0, 0, 0, 0], color: 0, core: 0, width: 0, next: 0 });
    this.drawn = scene.add.graphics().setDepth(depth);
    this.lines = scene.add.image(0, 0, 'fx-lines').setVisible(false).setDepth(depth + 0.4).setBlendMode('ADD');
    this.white = scene.add.rectangle(width / 2, height / 2, width * 1.2, height * 1.2, 0xffffff).setScrollFactor(0).setVisible(false).setDepth(depth + 0.5);
    this.paper = scene.add.rectangle(width / 2, height / 2, width * 1.3, height * 1.3, 0xffffff).setScrollFactor(0).setVisible(false).setDepth(back);
    this.paperLines = scene.add.image(0, 0, 'fx-lines').setVisible(false).setDepth(back + 0.01).setTint(0x000000);
    this.depth = depth;
  }

  private depth: number;

  /** Buttons and gauges keep still while the picture zooms and shakes. */
  pin(it: Pinned): void {
    this.pinned = this.pinned.filter(p => p.it.active);
    this.pinned.push({ it, x: it.x, y: it.y });
    this.holdPins();
  }

  /** `dt`: real time since the last frame. Returns the time the picture moves on. */
  update(dt: number): number {
    this.time += dt;
    // the ink picture stands through the hit stop
    if (this.paperLeft > 0 && (this.paperLeft -= dt) <= 0) this.endPaper();
    this.moveCamera(dt);
    let left = dt;
    if (this.stop > 0) {
      const used = Math.min(this.stop, left);
      this.stop -= used;
      left -= used;
    }
    if (this.slowLeft > 0) {
      this.slowLeft -= dt;
      left *= this.slowRate;
    }
    this.scene.tweens.timeScale = dt > 0 ? Math.max(0.0001, left / dt) : 1;
    if (this.whiteLeft > 0) {
      this.whiteLeft -= dt;
      this.white.setAlpha(this.whiteAlpha * Math.max(0, this.whiteLeft / this.whiteLife) ** 1.5).setVisible(this.whiteLeft > 0);
    }
    if (left > 0) this.move(left);
    return left;
  }

  private move(dt: number): void {
    const s = dt / 1000;
    for (const b of this.bits) {
      if (!b.live) continue;
      b.age += dt;
      const k = b.age / b.life;
      if (k >= 1) {
        b.live = false;
        b.img.setVisible(false);
        continue;
      }
      const slow = Math.exp(-b.drag * s);
      b.vx *= slow;
      b.vy = b.vy * slow + b.g * s;
      b.img.x += b.vx * s;
      b.img.y += b.vy * s;
      const size = b.from + (b.to - b.from) * k;
      if (b.kind === 'streak') {
        const speed = Math.hypot(b.vx, b.vy);
        b.img.setRotation(Math.atan2(b.vy, b.vx)).setScale(Math.max(0.1, (speed / 900) * (1 - k * 0.6)) * (0.5 + b.from), size * (1 - k * k));
        b.img.setAlpha(k > 0.7 ? (1 - k) / 0.3 : 1);
      } else {
        b.img.rotation += b.spin * s;
        b.img.setScale(size).setAlpha(b.alpha * (b.kind === 'shard' ? Math.min(1, (1 - k) * 4) : k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88));
      }
    }
    for (const r of this.rings) {
      if (!r.live) continue;
      r.age += dt;
      const k = Math.min(1, r.age / r.life);
      const out = 1 - (1 - k) ** 3;
      const size = (r.from + (r.to - r.from) * out) / 128;
      r.img.setScale(size, size * r.squash).setAlpha(r.alpha * (1 - k) ** 1.4);
      if (k >= 1) {
        r.live = false;
        r.img.setVisible(false);
      }
    }
    if (this.linesLeft > 0) {
      this.linesLeft -= dt;
      const k = Math.max(0, this.linesLeft / this.linesLife);
      this.lines.setAlpha(k * 0.85).setScale(1.55 + (1 - k) * 0.5).setVisible(this.linesLeft > 0);
    }
    this.strips = this.strips.filter(s => {
      const k = (s.age += dt) / s.o.life;
      if (k >= 1) {
        s.img.destroy();
        return false;
      }
      this.strip(s, k);
      return true;
    });
    const g = this.drawn.clear();
    for (const a of this.arcs) {
      if (!a.live) continue;
      a.age += dt;
      const k = a.age / a.life;
      if (k >= 1) a.live = false;
      else this.drawArc(g, a, k);
    }
    for (const b of this.bolts) {
      if (!b.live) continue;
      b.age += dt;
      if (b.age >= b.life) b.live = false;
      else this.drawBolt(g, b);
    }
  }

  // ---- pieces ----

  private bit(kind: Kind, x: number, y: number): Bit {
    // the oldest gives way when all are out
    const b = this.bits[this.cursor];
    this.cursor = (this.cursor + 1) % POOL;
    b.kind = kind;
    b.live = true;
    b.age = 0;
    b.spin = 0;
    b.drag = 0;
    b.alpha = 1;
    b.img.setTexture(kind === 'dot' ? 'fx-dot' : `fx-${kind}`).setPosition(x, y).setVisible(true).setAlpha(1).setRotation(0);
    b.img.setOrigin(kind === 'streak' ? 0.85 : 0.5, 0.5);
    const light = kind === 'streak' || kind === 'dot';
    b.img.setBlendMode(light ? 'ADD' : 'NORMAL').setDepth(this.depth + (light ? 0.1 : kind === 'puff' ? -0.1 : 0));
    return b;
  }

  /** Long, fast, falling needles of light. */
  sparks(x: number, y: number, n: number, p: Palette, o: SparkOpts = {}): void {
    const { angle = -90, spread = 160, speed = 1100, size = 0.6, gravity = 2300, life = 480 } = o;
    const colors = [p.core, p.hot, p.hot, p.mid];
    for (let i = 0; i < n; i++) {
      const b = this.bit('streak', x, y);
      const a = Phaser.Math.DegToRad(angle + (Math.random() - 0.5) * spread);
      // a few far ones, many near
      const v = speed * (0.25 + 0.75 * Math.random() ** 0.8);
      b.vx = Math.cos(a) * v;
      b.vy = Math.sin(a) * v;
      b.g = gravity;
      b.drag = 1.6;
      b.life = life * (0.5 + Math.random() * 0.8);
      b.from = size * (0.6 + Math.random() * 0.8);
      b.img.setTint(colors[i % colors.length]);
      // so the first frame is a burst already, not a point
      b.img.x += b.vx * 0.012;
      b.img.y += b.vy * 0.012;
      b.img.setRotation(a).setScale((v / 900) * (0.5 + b.from), b.from);
    }
  }

  /** Solid chips that tumble and fall. */
  shards(x: number, y: number, n: number, color: number, speed = 620): void {
    for (let i = 0; i < n; i++) {
      const b = this.bit('shard', x + (Math.random() - 0.5) * 40, y);
      const a = -Math.PI * (0.12 + Math.random() * 0.76);
      const v = speed * (0.4 + Math.random() * 0.7);
      b.vx = Math.cos(a) * v;
      b.vy = Math.sin(a) * v;
      b.g = 2600;
      b.spin = (Math.random() - 0.5) * 26;
      b.life = 520 + Math.random() * 320;
      b.from = b.to = 0.25 + Math.random() * 0.5;
      b.img.setTint(color);
    }
  }

  /** Cartoon smoke. `up`: how fast it rises. */
  puffs(x: number, y: number, n: number, color = 0xffffff, o: { width?: number; up?: number; out?: number; size?: number; life?: number; alpha?: number } = {}): void {
    const { width = 60, up = 120, out = 160, size = 0.9, life = 650, alpha = 0.9 } = o;
    for (let i = 0; i < n; i++) {
      const side = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
      const b = this.bit('puff', x + side * width + (Math.random() - 0.5) * 20, y + (Math.random() - 0.5) * 16);
      b.vx = side * out + (Math.random() - 0.5) * 60;
      b.vy = -up * (0.5 + Math.random());
      b.g = 0;
      b.drag = 2.4;
      b.spin = (Math.random() - 0.5) * 1.6;
      b.life = life * (0.7 + Math.random() * 0.6);
      b.from = size * (0.35 + Math.random() * 0.3);
      b.to = size * (0.9 + Math.random() * 0.5);
      b.alpha = alpha;
      // its first picture is already small: a held frame would show it at full size
      b.img.setRotation(Math.random() * 6).setTint(color).setScale(b.from);
    }
  }

  /** Embers that drift up and go out. */
  embers(x: number, y: number, n: number, p: Palette, width = 160, up = 260): void {
    for (let i = 0; i < n; i++) {
      const b = this.bit('dot', x + (Math.random() - 0.5) * width * 2, y);
      b.vx = (Math.random() - 0.5) * 110;
      b.vy = -up * (0.5 + Math.random());
      b.g = -120;
      b.drag = 0.5;
      b.life = 700 + Math.random() * 900;
      b.from = 0.12 + Math.random() * 0.16;
      b.to = 0;
      // right from the first frame: a hit stop may hold this one, and the picture it took has its old size
      b.img.setTint(i % 3 ? p.hot : p.mid).setScale(b.from);
    }
  }

  /** Light pulled in to a point, for a blow being charged. */
  gather(x: number, y: number, n: number, p: Palette, radius = 170): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = radius * (0.6 + Math.random() * 0.6);
      const b = this.bit('streak', x + Math.cos(a) * r, y + Math.sin(a) * r);
      b.life = 230;
      b.vx = (-Math.cos(a) * r) / 0.24;
      b.vy = (-Math.sin(a) * r) / 0.24;
      b.g = 0;
      b.from = 0.45;
      b.img.setTint(i % 2 ? p.hot : p.core);
    }
  }

  shockRing(x: number, y: number, radius: number, color: number, o: { squash?: number; life?: number; from?: number; alpha?: number } = {}): void {
    const r = this.rings.find(it => !it.live) ?? this.rings[0];
    Object.assign(r, { live: true, age: 0, life: o.life ?? 320, from: o.from ?? 20, to: radius, squash: o.squash ?? 1, alpha: o.alpha ?? 1 });
    r.img.setPosition(x, y).setTint(color).setVisible(true).setAlpha(r.alpha).setScale(r.from / 128, (r.from / 128) * r.squash);
  }

  /** The blur a fast thing leaves: along a curve through `via`, thick where it is now. */
  smear(from: [number, number], via: [number, number], to: [number, number], width: number, p: Palette, life = 150): void {
    const a = this.arcs.find(it => !it.live) ?? this.arcs[0];
    const pts: [number, number][] = [];
    for (let i = 0; i <= 16; i++) {
      const k = i / 16;
      const at = (n: 0 | 1) => (1 - k) ** 2 * from[n] + 2 * k * (1 - k) * via[n] + k * k * to[n];
      pts.push([at(0), at(1)]);
    }
    Object.assign(a, { live: true, age: 0, life, pts, width, color: p.mid, core: p.core });
    this.drawArc(this.drawn, a, 0);
  }

  private drawArc(g: Phaser.GameObjects.Graphics, a: Arc, k: number): void {
    // the tail catches up with the head
    const first = Math.floor(k * 0.85 * (a.pts.length - 2));
    const fade = 1 - k * k;
    for (const [width, color, alpha] of [[a.width, a.color, 0.55], [a.width * 0.62, mix(a.color, a.core, 0.55), 0.8], [a.width * 0.26, a.core, 1]] as const) {
      const left: Phaser.Math.Vector2[] = [];
      const right: Phaser.Math.Vector2[] = [];
      for (let i = first; i < a.pts.length; i++) {
        const [x, y] = a.pts[i];
        const [px, py] = a.pts[Math.max(first, i - 1)];
        const [nx, ny] = a.pts[Math.min(a.pts.length - 1, i + 1)];
        const len = Math.hypot(nx - px, ny - py) || 1;
        const w = (width / 2) * ((i - first) / (a.pts.length - 1 - first)) ** 1.2 * (1 - k * 0.7);
        left.push(new Phaser.Math.Vector2(x - ((ny - py) / len) * w, y + ((nx - px) / len) * w));
        right.push(new Phaser.Math.Vector2(x + ((ny - py) / len) * w, y - ((nx - px) / len) * w));
      }
      g.fillStyle(color, alpha * fade).fillPoints([...left, ...right.reverse()], true);
    }
  }

  lightning(x1: number, y1: number, x2: number, y2: number, p: Palette, o: { life?: number; width?: number } = {}): void {
    const b = this.bolts.find(it => !it.live) ?? this.bolts[0];
    Object.assign(b, { live: true, age: 0, life: o.life ?? 260, pts: [x1, y1, x2, y2], color: p.mid, core: p.core, width: o.width ?? 9, next: 0 });
  }

  private drawBolt(g: Phaser.GameObjects.Graphics, b: Bolt): void {
    const [x1, y1, x2, y2] = b.pts;
    const len = Math.hypot(x2 - x1, y2 - y1);
    const n = Math.max(4, Math.round(len / 34));
    const k = 1 - b.age / b.life;
    // a new crooked path every few frames, the same within them
    const seed = Math.floor(b.age / 45) * 17 + b.color % 7;
    const pts: Phaser.Math.Vector2[] = [];
    for (let i = 0; i <= n; i++) {
      const wild = i === 0 || i === n ? 0 : (((Math.sin(seed * 12.9 + i * 78.2) * 43758.5) % 1) * 2 - Math.sign(Math.sin(seed * 12.9 + i * 78.2))) * Math.min(46, len * 0.11);
      const t = i / n;
      pts.push(new Phaser.Math.Vector2(x1 + (x2 - x1) * t - ((y2 - y1) / len) * wild, y1 + (y2 - y1) * t + ((x2 - x1) / len) * wild));
    }
    g.lineStyle(b.width * 2.6, b.color, 0.35 * k).strokePoints(pts);
    g.lineStyle(b.width, b.color, 0.9).strokePoints(pts);
    g.lineStyle(b.width * 0.4, b.core, 1).strokePoints(pts);
  }

  // ---- whole screen ----

  /** Holds the picture still. The game's clock goes on. */
  hitStop(ms: number): void {
    this.stop = Math.max(this.stop, this.calm ? Math.min(ms, 50) : ms);
  }

  /** Everything seen runs at `rate` for `ms`. */
  slow(rate: number, ms: number): void {
    this.slowRate = rate;
    this.slowLeft = ms;
  }

  /** The camera jumps in at a point and falls back. */
  punch(x: number, y: number, by: number): void {
    if (this.calm) return;
    const { width, height } = this.scene.scale;
    this.scene.cameras.main.setOrigin((x - this.follow.x) / width, (y - this.follow.y) / height);
    this.zoom = Math.max(this.zoom, by);
  }

  shake(px: number, lean = 0): void {
    if (this.calm) return;
    this.shakePx = Math.max(this.shakePx, px);
    this.shakeAt = 0;
    this.lean = lean;
  }

  private moveCamera(dt: number): void {
    const cam = this.scene.cameras.main;
    this.held += (this.hold - this.held) * Math.min(1, dt / 90);
    const go = Math.exp(-dt / 85);
    this.zoom *= go;
    this.shakePx *= Math.exp(-dt / 95);
    this.lean *= go;
    this.shakeAt += dt;
    if (this.zoom < 0.0005) this.zoom = 0;
    if (this.shakePx < 0.3) this.shakePx = 0;
    // swings from side to side, mostly up and down: a blow, not a buzz
    const turn = (this.shakeAt / 34) * Math.PI;
    cam.setScroll(this.follow.x + Math.sin(turn * 0.73) * this.shakePx * 0.55, this.follow.y + Math.cos(turn) * this.shakePx);
    cam.setZoom(1 + this.zoom + (this.calm ? 0 : this.held));
    cam.setRotation(this.lean);
    this.holdPins();
  }

  /** What is pinned stays where it is on the glass. */
  private holdPins(): void {
    const cam = this.scene.cameras.main;
    const z = cam.zoom;
    const [ox, oy] = [cam.width * cam.originX, cam.height * cam.originY];
    for (const p of this.pinned) if (p.it.active) p.it.setPosition((p.x - ox) / z + ox + cam.scrollX, (p.y - oy) / z + oy + cam.scrollY).setScale(1 / z);
  }

  flash(color: number, alpha: number, ms: number): void {
    if (this.calm || this.time - this.flashedAt < FLASH_GAP_MS) return;
    this.flashedAt = this.time;
    this.whiteAlpha = alpha;
    this.whiteLeft = this.whiteLife = ms;
    this.white.setFillStyle(color).setAlpha(alpha).setVisible(true);
  }

  speedLines(x: number, y: number, color: number, ms = 150): void {
    if (this.calm) return;
    this.linesLeft = this.linesLife = ms;
    this.lines.setPosition(x, y).setTint(color).setVisible(true).setAlpha(0.85).setScale(1.55).setRotation(Math.random() * 6);
  }

  /** One frame drawn in ink on white paper. The scene blackens its own figures in `ink`. */
  impactFrame(x: number, y: number, ink: (on: boolean) => void, ms = 60): void {
    if (this.calm || this.time - this.flashedAt < FLASH_GAP_MS) return;
    this.endPaper();
    this.flashedAt = this.time;
    this.paperLeft = ms;
    this.paperOff = () => ink(false);
    this.paper.setVisible(true);
    this.paperLines.setVisible(true).setPosition(x, y).setScale(1.6).setRotation(Math.random() * 6);
    ink(true);
  }

  private endPaper(): void {
    this.paperLeft = 0;
    this.paper.setVisible(false);
    this.paperLines.setVisible(false);
    this.paperOff?.();
    this.paperOff = null;
  }

  /** Everything at once, for something hitting something. */
  impact(x: number, y: number, o: ImpactOpts): void {
    const { power, palette: p } = o;
    this.hitStop(35 + 45 * Math.min(1.3, power));
    this.punch(x, y, 0.028 * power + 0.008);
    this.shake(4 + 11 * power, power > 1.2 ? 0.014 : 0);
    this.star(x, y, 0.45 + 0.5 * power, p);
    this.shockRing(x, y, 130 + 190 * power, p.hot, { squash: 0.42, life: 300 + 90 * power });
    if (power >= 0.9) this.shockRing(x, y, 90 + 130 * power, p.core, { life: 240 });
    this.sparks(x, y, Math.round(16 + 34 * power), p, { speed: 800 + 520 * power, size: 0.45 + 0.3 * power });
    this.puffs(x, y + 6, Math.round(2 + 3 * power), 0xd9cfc4, { width: 50, out: 260 * power, up: 50, size: 0.5 + 0.2 * power, life: 420, alpha: 0.55 });
    if (o.debris) this.shards(x, y, Math.round(4 + 7 * power), 0x4a3c36);
    if (o.ink) {
      this.impactFrame(x, y, o.ink, 45 + 20 * power);
      this.speedLines(x, y, p.hot, 170 + 70 * power);
    }
  }

  /** Nothing when the device asks for less motion, or the pictures did not load. */
  frames(keys: string[], x: number, y: number, o: FrameOpts): void {
    if (this.calm || !keys.every(k => this.scene.textures.exists(k))) return;
    const img = this.scene.add.image(x, y, keys[0]!).setDepth(o.depth ?? this.depth + 0.1).setTint(o.color).setRotation((Math.random() - 0.5) * 0.6);
    if (o.add) img.setBlendMode('ADD');
    const s = { img, keys, age: 0, o, y };
    this.strips.push(s);
    this.strip(s, 0);
  }

  private strip({ img, keys, o, y }: Strip, k: number): void {
    const key = keys[Math.min(keys.length - 1, Math.floor(k * keys.length))]!;
    if (img.texture.key !== key) img.setTexture(key);
    const out = 1 - (1 - k) ** 2;
    img.setDisplaySize(o.size * (1 + (o.grow ?? 0.5) * out), o.size * (1 + (o.grow ?? 0.5) * out));
    img.setY(y - (o.rise ?? 0) * out).setAlpha((o.alpha ?? 1) * Math.min(1, (1 - k) * 2.5));
  }

  private starImg: Phaser.GameObjects.Image | null = null;
  /** A jagged flare that opens and is gone. */
  private star(x: number, y: number, size: number, p: Palette): void {
    const img = (this.starImg ??= this.scene.add.image(0, 0, 'fx-burst').setBlendMode('ADD').setDepth(this.depth + 0.15));
    this.scene.tweens.killTweensOf(img);
    img.setPosition(x, y).setTint(p.core).setRotation(Math.random() * 6).setScale(size).setAlpha(1).setVisible(true);
    this.scene.tweens.add({ targets: img, scale: size * 1.5, alpha: 0, duration: 110, ease: 'Quad.easeIn', onComplete: () => img.setVisible(false) });
  }

  /** How many pieces are out, for checks. */
  live(): number {
    return this.bits.filter(b => b.live).length;
  }
}
