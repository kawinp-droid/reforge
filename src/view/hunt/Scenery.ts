import Phaser from 'phaser';
import { HUNT } from '../../core/config';
import { material } from '../../core/data';
import type { Drop, HuntRun, Mark, Shot } from '../../core/hunt';
import type { WeaponType } from '../../core/types';
import { TIER_COLOR, art } from '../art';
import type { Palette } from '../fx/palette';
import { MARK } from './atlas';
import { piece, sheetKey } from './pieces';
import { type Fall, SHOT_TINT, type ShotPic } from './looks';
import { DIGIT } from './textures';

const { sin, cos, min, max, PI } = Math;
const TILT = HUNT.tilt;
/** Where the middle of a shot's head lies in its picture. */
const HEAD = 130 / 176;
/** How high over the ground a shot flies. */
const UP = 46;
/** The heavy blades leave a broad light. */
export const WIDE: ReadonlySet<WeaponType> = new Set<WeaponType>(['axe', 'great', 'halberd']);

interface Slash { box: Phaser.GameObjects.Container; dark: Phaser.GameObjects.Image; light: Phaser.GameObjects.Image; age: number; life: number; from: number; to: number; size: number; kind: 'turn' | 'thrust' | 'crack' }
interface Num { box: Phaser.GameObjects.Container; digits: Phaser.GameObjects.Image[]; age: number; live: boolean; x: number; y: number; vx: number; size: number }
interface Flying { ball: Phaser.GameObjects.Image; tail: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Image }
/** One warning: everything in the measures of the ground, flattened as a whole. */
interface Sign { box: Phaser.GameObjects.Container; field: Phaser.GameObjects.Image; heat: Phaser.GameObjects.Image; rim: Phaser.GameObjects.Image; edge: Phaser.GameObjects.Image; go: Phaser.GameObjects.Image[]; band: Phaser.GameObjects.Graphics }
interface Lying { beam: Phaser.GameObjects.Image; star: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; pic: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Image }

/** What lies, flies and flashes in a hunt, other than the figures. Everything is made once and used again. */
export class Scenery {
  private signs = new Map<number, Sign>();
  private freeSigns: Sign[] = [];
  private scars: Phaser.GameObjects.Image[] = [];
  private slashes: Slash[] = [];
  private slashAt = 0;
  private nums: Num[] = [];
  private numAt = 0;
  private shots = new Map<number, Flying>();
  private freeShots: Flying[] = [];
  private drops = new Map<number, Lying>();
  private freeDrops: Lying[] = [];
  /** Marks something falls on, and what falls. */
  private falling = new Map<number, Flying>();
  private time = 0;

  constructor(private scene: Phaser.Scene, private palette: Palette) {
    for (let i = 0; i < 5; i++) {
      const dark = scene.add.image(0, 0, 'hunt-slash');
      const light = scene.add.image(0, 0, 'hunt-slash').setBlendMode('ADD');
      this.slashes.push({ box: scene.add.container(0, 0, [dark, light]).setScale(1, TILT).setVisible(false), dark, light, age: 0, life: 0, from: 0, to: 0, size: 1, kind: 'turn' });
    }
    for (let i = 0; i < 26; i++) {
      const digits = Array.from({ length: 5 }, () => scene.add.image(0, 0, 'hunt-digits', 0));
      this.nums.push({ box: scene.add.container(0, 0, digits).setDepth(32).setVisible(false), digits, age: 0, live: false, x: 0, y: 0, vx: 0, size: 1 });
    }
  }

  /** The light a blow leaves, round x,y on the ground. `turned`: the blade went the other way. */
  slash(type: WeaponType, x: number, y: number, aim: number, turned: boolean): void {
    if (type === 'bow') return;
    const s = this.slashes[(this.slashAt = (this.slashAt + 1) % this.slashes.length)];
    const w = HUNT.weapon[type];
    s.kind = type === 'spear' ? 'thrust' : type === 'hammer' ? 'crack' : 'turn';
    const key = s.kind === 'thrust' ? 'hunt-thrust' : s.kind === 'crack' ? 'hunt-crack' : WIDE.has(type) ? 'hunt-slash-wide' : 'hunt-slash';
    const side = turned ? -1 : 1;
    s.age = 0;
    s.life = s.kind === 'crack' ? 0.75 : WIDE.has(type) ? 0.27 : type === 'dagger' || type === 'twin' ? 0.15 : 0.2;
    s.from = s.kind === 'turn' ? aim - 0.75 * side : aim;
    s.to = s.kind === 'turn' ? aim + 0.3 * side : aim;
    s.size = s.kind === 'thrust' ? (w.reach + 75) / 512 : s.kind === 'crack' ? (w.arc * 1.15) / 250 : (w.reach + 38) / 250;
    // in front of him when he strikes down the screen, behind him when up
    s.box.setPosition(x, y * TILT - (s.kind === 'crack' ? 0 : 58)).setVisible(true);
    s.box.setDepth(s.kind === 'crack' ? 2.5 : sin(aim) < -0.5 ? 9.995 + (y * TILT) / 1000 : 25);
    for (const img of [s.dark, s.light]) img.setTexture(key).setOrigin(s.kind === 'thrust' ? 0 : 0.5, 0.5).setFlipY(turned);
    s.dark.setTint(s.kind === 'crack' ? 0x1a0d10 : this.palette.mid);
    s.light.setTint(s.kind === 'crack' ? this.palette.mid : this.palette.hot);
  }

  number(x: number, y: number, amount: number, color: number, size: number, bang = false, plus = false): void {
    const n = this.nums[(this.numAt = (this.numAt + 1) % this.nums.length)];
    const s = (plus ? '+' : '') + String(amount).slice(0, 4 - (plus ? 1 : 0)) + (bang ? '!' : '');
    n.digits.forEach((d, i) => {
      d.setVisible(i < s.length);
      if (i < s.length) d.setFrame(s[i] === '!' ? 10 : s[i] === '+' ? 11 : Number(s[i])).setTint(color).setX((i - (s.length - 1) / 2) * DIGIT.step);
    });
    Object.assign(n, { age: 0, live: true, x, y, vx: (Math.random() - 0.5) * 90, size });
    n.box.setVisible(true).setAlpha(1);
  }

  /** A crack that stays in the ground for a while. */
  scar(x: number, y: number, size: number): void {
    const img = (this.scars.length < 4 ? this.scene.add.image(0, 0, 'hunt-crack') : this.scars.shift()!).setDepth(1).setTint(0x160a0c);
    this.scars.push(img);
    this.scene.tweens.killTweensOf(img);
    img.setPosition(x, y * TILT).setScale(size / 250, (size / 250) * TILT).setRotation(x).setAlpha(0.8).setVisible(true);
    this.scene.tweens.add({ targets: img, alpha: 0, delay: 2600, duration: 1600 });
  }

  /** A new floor: the ground is not yet broken. */
  clear(): void {
    for (const img of this.scars) img.destroy();
    this.scars = [];
  }

  /** Marks of this monster are where something comes down from above. */
  fallOn(run: HuntRun, by: number, what: Fall): void {
    for (const m of run.marks) {
      if (m.by !== by || m.t > 0.05 || this.falling.has(m.id)) continue;
      const f = this.flying();
      if (what === 'rock') f.ball.setTexture(sheetKey(), 'rock').setOrigin(0.5);
      else f.ball.setTexture(sheetKey(), `shot-${what}`).setOrigin(HEAD, 0.5);
      f.ball.clearTint().setData('rock', what === 'rock');
      f.tail.setTint(what === 'rock' ? 0xffa040 : SHOT_TINT[what]);
      this.falling.set(m.id, f);
    }
  }

  private flying(): Flying {
    const f = this.freeShots.pop() ?? {
      shadow: this.scene.add.image(0, 0, 'fx-dot').setTint(0).setDepth(3),
      tail: this.scene.add.image(0, 0, 'hunt-thrust').setOrigin(0.9, 0.5).setBlendMode('ADD').setDepth(28),
      ball: piece(this.scene, 0, 0, 'rock').setDepth(28.1),
    };
    // placed before it is seen
    for (const o of [f.shadow, f.tail, f.ball]) o.setVisible(false);
    return f;
  }

  private store(f: Flying): void {
    for (const o of [f.shadow, f.tail, f.ball]) o.setVisible(false);
    this.freeShots.push(f);
  }

  update(run: HuntRun, dt: number, shot: ShotPic): void {
    this.time += dt;
    this.marks(run.marks);
    this.fall(run.marks);
    this.fly(run.shots, shot, run.hero);
    this.lie(run.drops, dt);

    for (const s of this.slashes) {
      if (!s.box.visible) continue;
      s.age += dt;
      const k = s.age / s.life;
      if (k >= 1) {
        s.box.setVisible(false);
        continue;
      }
      const o = 1 - (1 - k) ** 3;
      const a = s.from + (s.to - s.from) * o;
      s.dark.setRotation(a);
      s.light.setRotation(a);
      const fade = k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55;
      if (s.kind === 'thrust') {
        const long = s.size * (0.55 + 0.5 * o);
        s.dark.setScale(long, 1.25 * (1 - k * 0.7)).setAlpha(0.8 * fade);
        s.light.setScale(long, 0.8 * (1 - k * 0.8)).setAlpha(fade);
      } else if (s.kind === 'crack') {
        const size = s.size * (0.6 + 0.4 * min(1, k * 8));
        s.dark.setScale(size).setAlpha(0.75 * fade);
        s.light.setScale(size).setAlpha(max(0, 1 - k * 2.4));
      } else {
        const size = s.size * (0.86 + 0.16 * o);
        s.dark.setScale(size * 1.03).setAlpha(0.85 * fade);
        s.light.setScale(size * 0.98).setAlpha(fade);
      }
    }

    for (const n of this.nums) {
      if (!n.live) continue;
      n.age += dt;
      const k = n.age / 0.75;
      if (k >= 1) {
        n.live = false;
        n.box.setVisible(false);
        continue;
      }
      const pop = k < 0.12 ? 0.5 + (k / 0.12) * 0.95 : k < 0.25 ? 1.45 - ((k - 0.12) / 0.13) * 0.45 : 1;
      n.box.setPosition(n.x + n.vx * n.age, n.y - 78 * (1 - (1 - k) ** 2)).setScale(n.size * pop).setAlpha(k > 0.65 ? (1 - k) / 0.35 : 1);
    }
  }

  private sign(m: Mark): Sign {
    let g = this.freeSigns.pop();
    if (!g) {
      const { scene } = this;
      const band = scene.add.graphics();
      const field = piece(scene, 0, 0, 'mark', 1);
      const heat = piece(scene, 0, 0, 'mark-heat', 1);
      const rim = piece(scene, 0, 0, 'mark-rim', 1);
      const edge = piece(scene, 0, 0, 'mark-edge', 1);
      const go = [0, 1, 2, 3].map(() => piece(scene, 0, 0, 'lane-go', 1));
      g = { band, field, heat, rim, edge, go, box: scene.add.container(0, 0, [band, field, heat, ...go, edge, rim]).setDepth(2) };
    }
    this.signs.set(m.id, g);
    const line = m.shape === 'line';
    const ringed = m.shape === 'ring';
    g.field.setFrame(line ? 'lane' : 'mark').setVisible(!ringed).setOrigin(line ? 0 : 0.5, 0.5);
    g.heat.setFrame(line ? 'lane-heat' : 'mark-heat').setVisible(!ringed).setOrigin(line ? 0 : 0.5, 0.5);
    g.rim.setFrame(line ? 'lane-head' : m.size < 130 && !ringed ? 'mark-small' : 'mark-rim').setOrigin(line ? 16 / 120 : 0.5, 0.5);
    g.edge.setVisible(ringed);
    g.band.clear();
    for (const go of g.go) go.setVisible(false);
    g.box.setPosition(m.x, m.y * TILT).setScale(1, TILT).setVisible(true);
    return g;
  }

  /**
   * One sign for danger everywhere: a red field with a white-hot rim on ink, which reads on grass, lava and pale
   * stone alike. The brighter field grows in it; when it touches the rim, the blow falls.
   */
  private marks(marks: Mark[]): void {
    for (const m of marks) {
      const g = this.signs.get(m.id) ?? this.sign(m);
      const k = min(1, m.t / m.life);
      const pop = 1 + 0.12 * max(0, 1 - m.t * 7);
      // just before: the rim flares
      const late = k > 0.78;
      const flare = late && sin(this.time * 50) > 0;
      flare ? g.rim.setTintFill(0xffffff) : g.rim.clearTint();
      if (m.shape === 'line') {
        const high = m.size / MARK.lane;
        const head = 70 * high;
        const long = max(10, m.len - head * 0.6);
        // each turned with the lane, as the box itself must stay flat
        const [c, s] = [cos(m.aim), sin(m.aim)];
        g.field.setRotation(m.aim).setScale(long / 64, high * pop);
        g.heat.setRotation(m.aim).setScale((long * k) / 64, high);
        g.rim.setPosition(c * long, s * long).setRotation(m.aim).setScale(high * pop);
        g.go.forEach((go, i) => {
          const far = (((i + this.time * 1.7) % 4) / 4) * long;
          go.setVisible(far > 30 && far < long - 30).setPosition(c * far, s * far).setRotation(m.aim).setScale(high * 0.72).setAlpha(0.9 * min(1, (long - far) / 90));
        });
      } else if (m.shape === 'circle') {
        const size = m.size / MARK.r;
        g.field.setPosition(0, 0).setRotation(0).setScale(size * pop);
        g.heat.setPosition(0, 0).setRotation(m.id).setScale(size * k);
        g.rim.setPosition(0, 0).setRotation(0).setScale((m.size < 130 ? size * 2 : size) * pop);
      } else {
        g.rim.setPosition(0, 0).setRotation(0).setScale((m.size / MARK.r) * pop);
        g.edge.setScale(m.inner / MARK.r);
        const wide = m.size - m.inner;
        g.band.clear().lineStyle(wide, 0xc8141e, 0.5).strokeCircle(0, 0, m.inner + wide / 2);
        g.band.lineStyle(max(1, wide * k), 0xff6a30, 0.5).strokeCircle(0, 0, m.inner + (wide * k) / 2);
        g.band.lineStyle(9, 0xffd080, 0.85).strokeCircle(0, 0, m.inner + wide * k);
      }
    }
    for (const [id, g] of this.signs) {
      if (marks.some(m => m.id === id)) continue;
      this.signs.delete(id);
      g.box.setVisible(false);
      this.freeSigns.push(g);
    }
  }

  private fall(marks: Mark[]): void {
    for (const [id, f] of this.falling) {
      const m = marks.find(x => x.id === id);
      if (!m) {
        this.falling.delete(id);
        this.store(f);
        continue;
      }
      const left = m.life - m.t;
      const k = max(0, 1 - left / 0.5);
      const y = m.y * TILT - (1 - k * k) * 760;
      f.ball.setVisible(k > 0).setPosition(m.x, y);
      if (f.ball.getData('rock')) f.ball.setScale(0.55 + min(0.45, m.size / 260)).setRotation(this.time * 7);
      else f.ball.setScale(0.7 + min(0.5, m.size / 260)).setRotation(PI / 2);
      f.tail.setVisible(k > 0).setPosition(m.x, y).setRotation(PI / 2).setScale(0.42, 0.9).setAlpha(0.8);
      f.shadow.setVisible(true).setPosition(m.x, m.y * TILT).setDisplaySize(50 + 60 * k, 20 + 24 * k).setAlpha(0.5);
    }
  }

  private fly(shots: Shot[], pic: ShotPic, hero: { x: number; y: number }): void {
    for (const s of shots) {
      let f = this.shots.get(s.id);
      if (!f) {
        f = this.flying();
        this.shots.set(s.id, f);
        if (s.mine) f.ball.setTexture('hunt-arrow').setOrigin(0.5);
        else f.ball.setTexture(sheetKey(), `shot-${pic}`).setOrigin(HEAD, 0.5);
        f.tail.setTint(s.mine ? (s.crit ? 0xffd84a : this.palette.hot) : SHOT_TINT[pic]).setAlpha(s.mine ? 1 : 0.7);
      }
      const [x, y] = [s.x, s.y * TILT - UP];
      const a = Math.atan2(s.vy * TILT, s.vx);
      f.ball.setVisible(true).setPosition(x, y).setRotation(a);
      f.ball.setScale(s.mine ? (s.crit ? 1.05 : 0.85) : (s.size / 27) * (1.12 + 0.08 * sin(this.time * 18)));
      f.tail.setVisible(true).setPosition(x, y).setRotation(a).setScale(s.mine ? min(0.42, Math.hypot(s.x - hero.x, s.y - hero.y) / 1100) : 0.3, s.mine ? 0.34 : s.size / 24);
      f.shadow.setVisible(true).setPosition(x, s.y * TILT).setDisplaySize(s.size * 3, s.size * 1.2).setAlpha(0.45);
    }
    for (const [id, f] of this.shots) {
      if (shots.some(s => s.id === id)) continue;
      this.shots.delete(id);
      this.store(f);
    }
  }

  private lie(drops: Drop[], dt: number): void {
    for (const d of drops) {
      let l = this.drops.get(d.id);
      const y = d.y * TILT;
      if (!l) {
        l = this.freeDrops.pop() ?? {
          shadow: this.scene.add.image(0, 0, 'fx-dot').setTint(0).setAlpha(0.5).setDepth(3),
          beam: piece(this.scene, 0, 0, 'beam', 1).setOrigin(0.5, 0.86).setBlendMode('ADD'),
          star: piece(this.scene, 0, 0, 'star', 0.5).setBlendMode('ADD'),
          glow: this.scene.add.image(0, 0, 'fx-dot').setBlendMode('ADD'),
          pic: this.scene.add.image(0, 0, art(`mat-${d.item}`)),
        };
        this.drops.set(d.id, l);
        l.pic.setTexture(art(`mat-${d.item}`));
        l.pic.setScale(68 / max(l.pic.width, l.pic.height));
        const tier = material(d.item).tier;
        for (const o of [l.glow, l.beam]) o.setTint(TIER_COLOR[tier - 1]);
        // the better the piece, the taller its light
        l.beam.setData('long', 0.5 + tier * 0.17);
        for (const o of Object.values(l) as Phaser.GameObjects.Image[]) o.setVisible(true);
      }
      // thrown up, then bobbing where it lies
      const up = d.t < 0.4 ? sin((d.t / 0.4) * PI) * 95 : 8 + 6 * sin(this.time * 4 + d.id);
      l.shadow.setPosition(d.x, y).setDisplaySize(60, 24);
      l.glow.setPosition(d.x, y - 24 - up).setDisplaySize(130, 130).setAlpha(0.6 + 0.2 * sin(this.time * 5 + d.id)).setDepth(9 + y / 1000);
      const lies = min(1, max(0, (d.t - 0.3) * 4));
      l.beam.setPosition(d.x, y).setScale(1, (l.beam.getData('long') as number) * lies).setAlpha((0.6 + 0.15 * sin(this.time * 3 + d.id)) * lies).setDepth(9 + y / 1000);
      const wink = (this.time * 0.9 + d.id * 0.37) % 1;
      l.star.setPosition(d.x + 20, y - 46 - up).setScale(0.75 * sin(min(1, wink * 2.4) * PI)).setAngle(wink * 80).setDepth(10.01 + y / 1000);
      l.pic.setPosition(d.x, y - 26 - up).setDepth(10 + y / 1000);
      l.pic.angle += d.t < 0.4 ? dt * 900 : -l.pic.angle * min(1, dt * 14);
    }
    for (const [id, l] of this.drops) {
      if (drops.some(d => d.id === id)) continue;
      this.drops.delete(id);
      for (const o of Object.values(l) as Phaser.GameObjects.Image[]) o.setVisible(false);
      l.pic.angle = 0;
      this.freeDrops.push(l);
    }
  }
}

/** The way `aim` on the ground points on the screen. */
export const towards = (aim: number): number => Math.atan2(sin(aim) * TILT, cos(aim));
