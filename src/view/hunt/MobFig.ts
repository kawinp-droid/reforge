import Phaser from 'phaser';
import { HUNT } from '../../core/config';
import type { Mob } from '../../core/hunt';
import type { HuntMove } from '../../core/types';
import { art } from '../art';
import type { Fx } from '../fx/Fx';
import { PALETTE } from '../fx/palette';
import { HUNT_PICS, type HuntPic } from '../huntPics';
import { calm } from '../ui';
import { haveView, viewOf, type Facing, type View } from './facing';
import { DYING, FLINCH, STRIKE, carry, fall, flinch, landsAt, out, smooth, span, stepsOf, still, strideOf, strikeOut, windUp, type Motion } from './gaits';
import { Ghosts, onScreen } from './ghosts';
import type { MobLook } from './looks';
import { piece } from './pieces';
import { warp, type Warp } from './warp';

const { sin, cos, abs, max, min, floor, sign, hypot, PI } = Math;
const TILT = HUNT.tilt;
/** The fill of the great gauge, made as small as the one over a monster. */
const LONG = 468;
const BAR = 60 / LONG;
const WAKE = 0.5;
const back = (k: number) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
/** The one pictures are drawn for is the side; it looks left there, and right in the other views. */
const drawn = (view: View): 1 | -1 => (view === 'side' ? -1 : 1);

interface Shot { key: string; pic: HuntPic }
/** Which pictures there are of a kind, looked up once. */
const known = new Map<string, Record<View, Shot[]>>();
function shotsOf(pic: string): Record<View, Shot[]> {
  let all = known.get(pic);
  if (!all) {
    const name = (v: View, n: number) => (v === 'side' ? `${pic}-${n}` : `${pic}-${v}-${n}`);
    const of = (view: View): Shot[] => {
      const v = haveView(view, o => !!HUNT_PICS[name(o, 1)] && !!HUNT_PICS[name(o, 2)]);
      return [1, 2].map(n => ({ key: name(v, n), pic: HUNT_PICS[name(v, n)]! }));
    };
    all = { side: of('side'), front: of('front'), back: of('back'), sfront: of('sfront'), sback: of('sback') };
    known.set(pic, all);
  }
  return all;
}

/** One monster: two pictures to a view, and everything else from how they are moved. */
export class MobFig {
  readonly root: Phaser.GameObjects.Container;
  private shadow: Phaser.GameObjects.Image;
  private body: Phaser.GameObjects.Container;
  private pic: Phaser.GameObjects.Image;
  /** Its outline in one colour, seen around a champion. */
  private rim: Phaser.GameObjects.Image | null = null;
  private life: Phaser.GameObjects.Container;
  private bar: Phaser.GameObjects.Image;
  private pale: Phaser.GameObjects.Image;
  private ghosts: Ghosts | null = null;
  private time: number;
  private born = 0;
  private struck = 0;
  private strike = 0;
  private blow: HuntMove['kind'] = 'slam';
  private waking = 0;
  private roaring = 0;
  private roarFor = 1;
  private shown = 1;
  private lifeFor = 0;
  private cropped = -1;
  private landed = false;
  private shots: Record<View, Shot[]>;
  private shot: Shot | null = null;
  private look8: Facing;
  /** -1 to 1 while it turns round. */
  private side: number;
  private keen: number;
  private go = 0;
  private stride: number;
  private hx: number;
  private hy = 0;
  private lastX: number;
  private lastY: number;
  /** The way the last blow went. */
  private bx = 1;
  private by = 0;
  /** Struck by a blow nobody told it the way of. */
  private blind = false;
  private fume = 0;
  private lit = -1;
  private depth = NaN;
  private off = false;
  private m: Motion = { up: 0, tip: 0, shear: 0, sx: 1, sy: 1, dx: 0, dy: 0 };
  private w: Warp = { turn: 0, sx: 1, sy: 1, inner: 0 };
  /** How it left: thrown along `vx`, `vy`. */
  private dying: { t: number; vx: number; vy: number; way: number; thud: boolean } | null = null;
  readonly h: number;
  boss: boolean;
  /** Its part of the picture's size: the strong one of a floor is larger. */
  private size: number;
  private crown: Phaser.GameObjects.Image[] = [];
  private still = calm();

  constructor(private scene: Phaser.Scene, readonly mob: Mob, pic: string, private look: MobLook, private fx: Fx) {
    const { awake, champion } = mob;
    this.boss = mob.is === 'boss';
    this.size = look.size * (mob.elite ? HUNT.elite.body : champion ? HUNT.champion.body : 1);
    this.time = mob.id * 1.7;
    this.stride = (mob.id * 0.37) % 1;
    this.look8 = viewOf(mob.face > 0 ? 0 : PI);
    this.side = this.hx = mob.face > 0 ? 1 : -1;
    this.lastX = mob.x;
    this.lastY = mob.y;
    // one that sleeps has been here all along: it does not jump into the picture
    this.keen = !awake ? 0 : 1;
    if (!awake) {
      this.born = 9;
      this.landed = true;
    }
    this.shadow = scene.add.image(0, 0, 'fx-dot').setTint(0).setDepth(3);
    this.shots = shotsOf(pic);
    this.pic = scene.add.image(0, 0, art(this.shots.side[0]!.key));
    this.h = this.shots.side[0]!.pic.h * this.size;
    this.body = scene.add.container(0, 0, [this.pic]);
    if (champion || mob.elite) {
      this.rim = scene.add.image(0, 0, this.pic.texture.key).setTintFill(mob.elite ? 0xffc23c : 0xff4a34).setAlpha(0.85);
      this.body.addAt(this.rim, 0);
    }
    this.show(this.shots.side[0]!);
    const bar = () => piece(scene, -30, 0, 'fill-boss').setOrigin(0, 0.5).setScale(BAR, 0.24);
    this.pale = bar().setTintFill(0xfff0d0);
    this.bar = bar();
    this.life = scene.add.container(0, 0, [piece(scene, 0, 0, 'mini'), this.pale, this.bar]).setVisible(false);
    this.root = scene.add.container(0, 0, [this.body, this.life]);
    if (mob.elite || champion) {
      // the strong one: light about it, gold with a skull for the strong one of the floor, red for the head of a pack
      const aura = scene.add.image(0, -this.h * 0.45, 'fx-dot').setTint(mob.elite ? 0xffb020 : 0xff3a20).setBlendMode('ADD').setDisplaySize(this.h * 1.7, this.h * 1.6).setAlpha(0.5);
      const skull = piece(scene, 0, -this.h - 44, 'skull', mob.elite ? 0.56 : 0.4).setTint(mob.elite ? 0xffd060 : 0xff8a6a);
      this.root.addAt(aura, 0);
      this.root.add(skull);
      this.crown = [aura, skull];
    }
  }

  /** Where numbers and sparks belong. */
  middle(): { x: number; y: number } {
    return { x: this.root.x, y: this.root.y + this.body.y - this.h * 0.5 };
  }

  /**
   * Struck; `aim`: the way the blow goes on the ground, away from him when left out. `light`: hurt by the fire or poison
   * on it: only its gauge shows.
   */
  hit(aim?: number, light = false): void {
    this.lifeFor = 2.2;
    if (light) return;
    this.struck = FLINCH;
    this.blind = aim === undefined;
    if (aim === undefined) return;
    this.bx = cos(aim);
    this.by = sin(aim);
  }

  act(): void {
    this.strike = STRIKE;
    this.blow = this.mob.move?.kind ?? 'slam';
  }

  /** For the cutscene: draws breath, then roars for the rest of the time. */
  roar(seconds: number): void {
    this.roaring = this.roarFor = max(0.1, seconds);
  }

  die(aim: number): void {
    const v = this.boss ? 0 : 1;
    const long = DYING[this.look.gait];
    // it ends the same way off, however long it takes to fall
    const far = (this.look.gait === 'stomp' || this.look.gait === 'sway' ? 46 : this.look.gait === 'float' ? 70 : 175) / long;
    this.dying = { t: 0, vx: cos(aim) * v * far, vy: sin(aim) * v * far * TILT, way: abs(cos(aim)) < 0.1 ? -this.look8way() : sign(cos(aim)), thud: false };
    this.life.setVisible(false);
    this.rim?.setVisible(false);
    for (const o of this.crown) o.setVisible(false);
    this.ghosts?.clear();
  }

  /** False once it is gone. A big one lets `hero` be seen when he stands behind it. */
  update(dt: number, hero?: { x: number; y: number }): boolean {
    const m = this.mob;
    const slow = m.slow > 0;
    this.time += dt * (m.angry ? 1.5 : 1) * (slow ? 0.55 : 1);
    this.born += dt;
    this.struck = max(0, this.struck - dt);
    this.strike = max(0, this.strike - dt);
    this.waking = max(0, this.waking - dt);
    this.roaring = max(0, this.roaring - dt);
    this.lifeFor -= dt;
    const [x, y] = [m.x, m.y * TILT];

    const away = !onScreen(this.scene, x, y, this.h);
    if (away !== this.off) {
      this.off = away;
      this.root.setVisible(!away);
      this.shadow.setVisible(!away);
      this.ghosts?.clear();
    }
    if (this.dying) return this.leave(dt, x, y);

    if (!m.awake) this.keen = max(0, this.keen - dt * 1.5);
    else {
      if (this.keen === 0) this.waking = WAKE;
      this.keen = min(1, this.keen + dt * 5);
    }
    if (away) {
      // nobody sees it: only where it is, so that nothing jumps when it comes into the picture
      this.lastX = m.x;
      this.lastY = m.y;
      this.go = m.moving ? 1 : 0;
      this.root.setPosition(x, y);
      return true;
    }
    this.pace(dt, hero);
    this.pose(dt, x, y, hero, slow);
    return true;
  }

  /** How far it has walked, which way, and where it looks. */
  private pace(dt: number, hero?: { x: number; y: number }): void {
    const { mob: m, look } = this;
    const [gx, gy] = [m.x - this.lastX, m.y - this.lastY];
    this.lastX = m.x;
    this.lastY = m.y;
    const far = hypot(gx, gy);
    this.go += ((m.moving ? 1 : 0) - this.go) * min(1, dt * 9);
    if (far > 0.01 && far < 60) {
      const k = min(1, dt * 10);
      this.hx += (gx / far - this.hx) * k;
      this.hy += (gy / far - this.hy) * k;
      const was = this.stride;
      const round = far / strideOf(look.gait, this.boss);
      this.stride = (was + min(0.2, round)) % 1;
      const n = stepsOf(look.gait);
      if (n && this.go > 0.4 && m.state === 'walk') {
        // dust where the foot comes down
        const at = landsAt(look.gait);
        if (floor((was - at + 1) * n) !== floor((was - at + 1 + min(0.2, round)) * n)) {
          if (this.boss) this.fx.puffs(m.x, m.y * TILT, 3, 0xd9c7a8, { width: 60, up: 34, out: 120, size: 0.5, life: 420, alpha: 0.45 });
          else this.fx.puffs(m.x - this.hx * 12, m.y * TILT, 1, 0xd9c7a8, { width: 8, up: 22, out: 30, size: 0.24, life: 320, alpha: 0.38 });
        }
      }
    }
    let angle: number;
    if (m.state === 'wind' || this.strike > 0) angle = m.aim;
    else if (m.state === 'act') angle = Math.atan2(this.hy, this.hx);
    else if (this.keen > 0 && hero) angle = Math.atan2(hero.y - m.y, hero.x - m.x);
    else if (this.go > 0.3) angle = Math.atan2(this.hy, this.hx);
    else {
      // looks about: now this way, now that
      const base = Math.atan2(this.hy, this.hx);
      const s = sin(this.time * 0.62 + m.id * 2.1);
      angle = s > 0.62 ? base + PI * 0.8 : s < -0.72 ? base - PI * 0.35 : base;
    }
    this.look8 = viewOf(angle, this.look8);
    const to = this.look8way();
    this.side += (to - this.side) * min(1, dt * (this.boss ? 9 : 14));
    if (abs(to - this.side) < 0.02) this.side = to;
  }

  private look8way(): 1 | -1 {
    return this.look8.flip ? -1 : 1;
  }

  private pose(dt: number, x: number, y: number, hero: { x: number; y: number } | undefined, slow: boolean): void {
    const { mob: m, look, m: o, time: t } = this;
    const way = this.look8way();
    still(o);
    const rush = m.state === 'act';
    carry(o, look.gait, this.boss, this.stride, this.go, t, this.keen, rush, this.hx, this.hy);

    let second = rush;
    let aura = 0;
    if (this.waking > 0) {
      // starts up: a jump on the spot, wide awake as it lands
      const k = 1 - this.waking / WAKE;
      const j = sin(PI * span(k, 0.12, 0.62));
      o.up += j * (this.boss ? 10 : 38);
      o.sy *= 1 + 0.16 * j - 0.18 * sin(PI * span(k, 0.6, 0.95)) - 0.12 * sin(PI * span(k, 0, 0.16));
      o.sx *= 1 - 0.1 * j + 0.14 * sin(PI * span(k, 0.6, 0.95));
      o.tip -= 0.14 * j;
      second = k > 0.15 && k < 0.75;
    }
    const [ax, ay] = [cos(m.aim), sin(m.aim)];
    if (m.state === 'wind' && m.move) {
      const k = min(1, m.t / m.of);
      second = windUp(o, m.move.kind, look.gait, this.boss, k, t, ax, ay, this.still);
      const lit = 0.5 + 0.5 * sin(k * k * 34);
      const c = Math.round(255 - 130 * lit * min(1, k * 2));
      this.tint((255 << 16) | (c << 8) | c);
    } else this.tint(this.hue(slow));
    if (this.strike > 0) second = strikeOut(o, this.blow, this.boss, 1 - this.strike / STRIKE, ax, ay) || rush;
    if (this.roaring > 0) {
      const k = 1 - this.roaring / this.roarFor;
      const breath = out(span(k, 0, 0.22)) * (1 - smooth(span(k, 0.22, 0.3)));
      const cry = smooth(span(k, 0.22, 0.3)) * (1 - smooth(span(k, 0.86, 1)));
      const shiver = this.still ? 0 : sin(t * 78) * cry;
      o.sy *= 1 + 0.09 * breath - 0.05 * cry + shiver * 0.012;
      o.sx *= 1 + 0.03 * breath + 0.08 * cry - shiver * 0.014;
      o.tip += -0.1 * breath + 0.07 * cry + shiver * 0.008;
      o.shear += -0.06 * breath + 0.1 * cry + sin(t * 9) * 0.03 * cry;
      o.dx += shiver * 3;
      second = cry > 0.2;
      aura = cry;
    }
    if (this.struck > 0) {
      const k = this.struck / FLINCH;
      if (this.blind && hero) {
        this.blind = false;
        const [gx, gy] = [m.x - hero.x, m.y - hero.y];
        const far = hypot(gx, gy);
        if (far > 1) {
          this.bx = gx / far;
          this.by = gy / far;
        }
      }
      flinch(o, this.boss || !!m.elite, k, this.bx, this.by, way);
      if (k > 0.74) this.tint(0xffffff, true);
    }

    // comes in: a boss from above, the others out of a puff of dust
    let grow = 1;
    if (this.boss) {
      const k = min(1, this.born / 0.4);
      o.up += (1 - k * k) * 900;
      if (k >= 1 && !this.landed) {
        this.landed = true;
        this.fx.impact(x, y, { power: 1.3, palette: { core: 0xffffff, hot: 0xffe0a0, mid: 0xd0a060, deep: 0x6a4020 } });
        this.fx.shockRing(x, y, 420, 0xffe2b0, { squash: TILT });
        this.fx.puffs(x, y, 12, 0xd9c7a8, { width: 130, up: 70, out: 420, size: 1.1, life: 700 });
        this.fx.shake(20);
      }
      if (this.landed) o.sy *= 1 - 0.22 * max(0, 1 - (this.born - 0.4) * 5);
    } else if (this.born < 0.32) grow = back(this.born / 0.32);

    const shot = this.shots[this.look8.view][second ? 1 : 0]!;
    // no picture of its front or back: narrower, as something that is turned away from us is
    const { view } = this.look8;
    if (view !== 'side' && this.shownView(view) === 'side') o.sx *= view === 'front' || view === 'back' ? 0.88 : 0.95;
    this.show(shot);
    this.place(x, y, o, grow);

    if (rush && !this.still) {
      this.ghosts ??= new Ghosts(this.scene, this.root, 4, shot.key, look.chips, 0.26, 0.42);
      this.ghosts.leave(dt, 0.055, this.pic, this.root.x, this.root.y - o.up, o.tip * way, way * o.sx * this.size * drawn(this.shownView(this.look8.view)), o.sy * this.size);
    }
    this.ghosts?.update(dt, this.root.x, this.root.y);
    this.fumes(dt, x, y, slow);

    if (this.boss && hero) {
      const hides = hero.y < m.y && (m.y - hero.y) * TILT < this.h * 0.9 && abs(hero.x - m.x) < this.h * 0.62;
      this.body.alpha += ((hides ? 0.42 : 1) - this.body.alpha) * min(1, dt * 9);
    }
    const wide = m.kind.body * 2.7 * look.shadow;
    this.shadow.setPosition(x + o.dx, y + o.dy).setDisplaySize(wide * (1 - min(0.5, o.up / 900)) * grow * (0.5 + 0.5 * o.sx), wide * 0.4 * grow).setAlpha(o.up > 200 ? 0.25 : 0.55);

    if (this.crown.length) {
      this.crown[0]!.setY(-o.up - this.h * 0.45).setAlpha(0.4 + 0.16 * sin(t * 4) + aura * 0.3);
      this.crown[1]!.setY(-o.up - this.h - 44 + sin(t * 3) * 4);
    }
    this.gauge(dt, o.up);
  }

  private place(x: number, y: number, o: Motion, grow: number): void {
    const { w, size, look8 } = this;
    const turn = abs(this.side) < 0.25 ? 0.25 * (sign(this.side) || 1) : this.side;
    warp(w, turn, o.tip, o.shear, o.sx * size * grow * drawn(this.shownView(look8.view)), o.sy * size * grow);
    this.root.setPosition(x + o.dx, y + o.dy);
    const depth = 10 + y / 1000;
    if (depth !== this.depth) this.root.setDepth((this.depth = depth));
    this.body.setPosition(0, -o.up).setRotation(w.turn).setScale(w.sx, w.sy);
    this.pic.setRotation(w.inner);
    this.rim?.setRotation(w.inner);
  }

  /** The view whose pictures stand in for this one. */
  private shownView(view: View): View {
    const s = this.shots[view][0]!.key;
    return s === this.shots.side[0]!.key ? 'side' : view;
  }

  private show(s: Shot): void {
    if (s === this.shot) return;
    this.shot = s;
    const { pic: p } = s;
    this.pic.setTexture(art(s.key)).setOrigin(p.footX, p.footY);
    // larger about the middle of the picture, so that it looks out all round
    const big = 1 + 13 / p.h;
    this.rim?.setTexture(art(s.key)).setOrigin(0.5 - (0.5 - p.footX) / big, 0.5 - (0.5 - p.footY) / big).setScale(big);
  }

  private hue(slow: boolean): number {
    const m = this.mob;
    const beat = 0.5 + 0.5 * sin(this.time * 9);
    if (m.burn > 0) return Phaser.Display.Color.GetColor(255, 150 + 55 * beat, 90 + 40 * beat);
    if (slow) return 0x8cc4ff;
    if (m.poison > 0) return Phaser.Display.Color.GetColor(150 + 40 * beat, 235, 110 + 30 * beat);
    if (m.angry) return 0xffc4b4;
    return 0xffffff;
  }

  /** What rises off one that burns, is poisoned or freezes. */
  private fumes(dt: number, x: number, y: number, slow: boolean): void {
    const burn = this.mob.burn > 0;
    const venom = this.mob.poison > 0;
    if (!burn && !venom && !slow) return;
    this.fume -= dt;
    if (this.fume > 0) return;
    this.fume = burn ? 0.09 : 0.26;
    const wide = this.mob.kind.body * 0.7;
    const up = this.body.y;
    if (burn) this.fx.embers(x, y + up - this.h * 0.35, 1, PALETTE.fire, wide, 230);
    if (venom) this.fx.puffs(x + sin(this.time * 7) * wide, y + up - this.h * 0.55, 1, 0x9ae84a, { width: 6, up: 70, out: 20, size: 0.26, life: 620, alpha: 0.55 });
    if (slow) this.fx.puffs(x + cos(this.time * 5) * wide, y - 4, 1, 0xd8f2ff, { width: 6, up: 12, out: 34, size: 0.34, life: 620, alpha: 0.5 });
  }

  private gauge(dt: number, up: number): void {
    const m = this.mob;
    if (this.boss || (this.lifeFor <= 0 && !m.elite)) {
      if (this.life.visible) this.life.setVisible(false);
      return;
    }
    const left = max(0, m.hp / m.max);
    this.shown += (left - this.shown) * min(1, dt * 9);
    this.life.setVisible(true).setY(-up - this.h - 14);
    if (abs(this.shown - this.cropped) < 0.001) return;
    this.cropped = this.shown;
    this.pale.setCrop(0, 0, LONG * this.shown, 40);
    this.bar.setCrop(0, 0, LONG * left, 40);
  }

  private leave(dt: number, x: number, y: number): boolean {
    const d = this.dying!;
    const { m: o, look } = this;
    d.t += dt;
    const long = this.boss ? 1.15 : DYING[look.gait];
    const k = min(1, d.t / long);
    still(o);
    if (k >= 1 || (this.off && !this.boss)) {
      this.destroy();
      return false;
    }
    let left: number;
    if (this.boss) {
      // shakes itself to pieces where it stands, and goes down on its knees
      const sag = smooth(span(k, 0.35, 1));
      if (!this.still) o.dx = sin(d.t * 95) * 9 * (1 - k * 0.4);
      o.up = look.gait === 'float' || look.gait === 'fly' ? 40 * (1 - sag) : 0;
      o.sx = 1 + k * 0.08;
      o.sy = 1 + 0.07 * sin(PI * span(k, 0, 0.35)) - 0.2 * sag;
      o.shear = look.gait === 'sway' ? d.way * this.look8way() * sag * 0.4 : 0.14 * sag;
      this.show(this.shots[this.look8.view][1]!);
      this.tint(0xffffff, sin(d.t * 40) > 0.2);
      left = k > 0.8 ? (1 - k) * 5 : 1;
    } else {
      left = fall(o, look.gait, k, this.h, d.way, this.look8way());
      const far = out(k) * long;
      o.dx += d.vx * far;
      o.dy += d.vy * far;
      this.tint(0xffffff, d.t < 0.07);
      if (!d.thud && k > 0.66) {
        d.thud = true;
        this.fx.puffs(x + o.dx + d.way * this.h * 0.3, y + o.dy, look.gait === 'stomp' ? 5 : 3, 0xd9c7a8, { width: this.h * 0.35, up: 30, out: 130, size: 0.42, life: 420, alpha: 0.5 });
      }
    }
    this.place(x, y, o, 1);
    this.root.setAlpha(left);
    this.shadow.setPosition(x + o.dx, y + o.dy).setAlpha(0.4 * (1 - k));
    return true;
  }

  private tint(color: number, fill = false): void {
    const lit = fill ? color + 0x1000000 : color;
    if (lit === this.lit) return;
    this.lit = lit;
    fill ? this.pic.setTintFill(color) : color === 0xffffff ? this.pic.clearTint() : this.pic.setTint(color);
  }

  destroy(): void {
    this.root.destroy();
    this.shadow.destroy();
  }
}
