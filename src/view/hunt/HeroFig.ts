import Phaser from 'phaser';
import { HUNT } from '../../core/config';
import type { HuntRun } from '../../core/hunt';
import type { Weapon, WeaponType } from '../../core/types';
import { art, metalTint, weaponKey } from '../art';
import type { Fx } from '../fx/Fx';
import type { Palette } from '../fx/palette';
import { HUNT_PICS, type HuntPic } from '../huntPics';
import { BOW_GRIPS, WEAPON_GRIP } from '../poses';
import { calm } from '../ui';
import { haveView, viewOf, type Facing, type View } from './facing';
import { mixAt, out, smooth, span } from './gaits';
import { Ghosts } from './ghosts';
import { STROKES } from './strokes';
import { warp, type Warp } from './warp';

/** One full run, a step with each leg. */
const RUN = ['run1', 'run2', 'run3', 'run4', 'run5', 'run6'] as const;
type Pose = 'stand' | 'lunge' | (typeof RUN)[number];
const POSES: Pose[] = ['stand', 'lunge', ...RUN];
/** Ground he covers in one full run: the feet keep pace with it instead of sliding. */
const RUN_LENGTH = 165;
/** How long each picture is shown, of one step: the foot is under him longest. */
const BEATS = [0.3, 0.68] as const;
/** Shown at this part of the picture's size: about 165 high. */
const SIZE = 0.72;
export const HERO_H = 250 * SIZE;
/** Length of each weapon from end to end, a little over life size so that it reads on a phone. */
const LONG: Record<WeaponType, number> = {
  sword: 190, axe: 172, spear: 245, dagger: 122, hammer: 178, bow: 168, twin: 148, great: 252, halberd: 250,
};
/** How he carries it, in degrees: standing, and running, when it lies over the shoulder. */
const REST: Partial<Record<WeaponType, [stand: number, run: number]>> = {
  spear: [-72, -111], bow: [12, 12], great: [-116, -122], halberd: [-74, -113],
};
const HELD: [number, number] = [-58, -111];
/** The second blade points down behind him. */
const OFF_REST = 152;
/** The middle of his other hand in each picture, as parts of it: where it is drawn, or where the arm goes out of sight. */
const OFF_HAND: Record<View, Record<Pose, [x: number, y: number]>> = {
  side: {
    stand: [0.21, 0.73], lunge: [0.25, 0.55], run1: [0.28, 0.6], run2: [0.6, 0.57], run3: [0.41, 0.61], run4: [0.25, 0.61], run5: [0.64, 0.57], run6: [0.32, 0.6],
  },
  front: {
    stand: [0.23, 0.75], lunge: [0.3, 0.54], run1: [0.09, 0.61], run2: [0.11, 0.61], run3: [0.08, 0.61], run4: [0.19, 0.56], run5: [0.18, 0.56], run6: [0.18, 0.56],
  },
  sfront: {
    stand: [0.22, 0.74], lunge: [0.31, 0.54], run1: [0.23, 0.62], run2: [0.63, 0.58], run3: [0.43, 0.62], run4: [0.24, 0.62], run5: [0.63, 0.58], run6: [0.33, 0.59],
  },
  sback: {
    stand: [0.18, 0.73], lunge: [0.17, 0.55], run1: [0.13, 0.6], run2: [0.21, 0.56], run3: [0.28, 0.57], run4: [0.09, 0.61], run5: [0.19, 0.56], run6: [0.15, 0.61],
  },
  back: {
    stand: [0.17, 0.73], lunge: [0.18, 0.5], run1: [0.1, 0.65], run2: [0.06, 0.67], run3: [0.07, 0.67], run4: [0.07, 0.68], run5: [0.07, 0.7], run6: [0.05, 0.68],
  },
};

const { sin, cos, abs, max, min, sign, hypot, floor, PI } = Math;
const TILT = HUNT.tilt;
const RAD = PI / 180;

interface Shot { key: string; fist: string; pic: HuntPic; offX: number; offY: number }
type Views = Record<View, Record<Pose, Shot>>;
const nameOf = (view: View, pose: Pose) => (view === 'side' ? `hunt-hero-${pose}` : `hunt-hero-${view}-${pose}`);

/** The pictures of each view, and the nearest one's for a view that has none. */
function findViews(): Views {
  const of = (want: View) => {
    const view = haveView(want, v => POSES.every(p => !!HUNT_PICS[nameOf(v, p)]));
    return Object.fromEntries(POSES.map(p => {
      const key = nameOf(view, p);
      const pic = HUNT_PICS[key]!;
      const [offX, offY] = OFF_HAND[view][p];
      return [p, { key, fist: `${key}-fist`, pic, offX, offY }];
    })) as Record<Pose, Shot>;
  };
  return { side: of('side'), front: of('front'), back: of('back'), sfront: of('sfront'), sback: of('sback') };
}

/** The smith on the ground with his weapon in the fist: picture, weapon and front fist move as one. */
export class HeroFig {
  readonly root: Phaser.GameObjects.Container;
  readonly shadow: Phaser.GameObjects.Image;
  /** Turn and squash in two parts, see warp.ts. */
  private body: Phaser.GameObjects.Container;
  private inner: Phaser.GameObjects.Container;
  private pic: Phaser.GameObjects.Image;
  private fist: Phaser.GameObjects.Image;
  /** Behind him while it points back, in front of him otherwise. */
  private behind: Phaser.GameObjects.Image;
  private front: Phaser.GameObjects.Image;
  /** Where the blade was a moment ago. */
  private trail: Phaser.GameObjects.Image[];
  /** The second blade, and the fist around it. */
  private off: Phaser.GameObjects.Image | null = null;
  private offFist: Phaser.GameObjects.Image | null = null;
  private glow: Phaser.GameObjects.Image;
  private ghosts: Ghosts;
  private views = findViews();
  private shot: Shot;
  private look8: Facing = viewOf(0);
  private side = 1;
  private askew = 0;
  private type: WeaponType;
  private long: number;
  private angle = -60;
  private offAngle = OFF_REST;
  /** The angles the blow began at. */
  private begun = -60;
  private offBegun = OFF_REST;
  private shoulder = 0;
  private stride = 0;
  private foot = 0;
  private time = 0;
  private struck = 0;
  private blows = -1;
  private was = Infinity;
  private rested = 0;
  private fallen = 0;
  private slowX = 0;
  private slowY = 0;
  private ran = false;
  private rolled = false;
  private depth = NaN;
  private lit = false;
  private w: Warp = { turn: 0, sx: 1, sy: 1, inner: 0 };
  private still = calm();

  constructor(scene: Phaser.Scene, weapon: Weapon, private fx: Fx, palette: Palette) {
    const { recipe, quality, element } = weapon;
    this.type = recipe.type;
    this.long = LONG[this.type] / SIZE;
    this.shadow = scene.add.image(0, 0, 'fx-dot').setTint(0).setAlpha(0.5).setDisplaySize(118, 46).setDepth(3);
    this.shot = this.views.side.stand;
    const { key, fist, pic } = this.shot;
    const made = (k: string) => scene.add.image(0, 0, art(k)).setOrigin(pic.footX, pic.footY);
    this.pic = made(key);
    this.fist = made(fist);
    // of the twin blades the picture shows both, crossed: in the hands they are two short swords
    const held = this.type === 'twin' ? weaponKey({ type: 'sword' }, quality) : weaponKey(recipe, quality);
    const grip = this.type === 'bow' ? BOW_GRIPS[Number(held.slice(-1)) - 1]! : WEAPON_GRIP[this.type === 'twin' ? 'sword' : this.type];
    const arm = () => {
      const img = scene.add.image(0, 0, art(held)).setOrigin(grip.x, grip.y).setTint(metalTint(recipe.metal));
      return img.setScale(this.long / hypot(img.width, img.height));
    };
    this.behind = arm();
    this.front = arm();
    this.trail = this.type === 'bow' ? [] : [arm(), arm()].map((a, i) => a.setTintFill(palette.hot).setAlpha(i ? 0.14 : 0.26).setVisible(false));
    this.glow = scene.add.image(0, 0, 'fx-dot').setBlendMode('ADD').setTint(palette.mid).setVisible(!!element).setAlpha(0.55).setDisplaySize(190, 190);
    const parts: Phaser.GameObjects.Image[] = [this.glow, this.behind, this.pic];
    if (this.type === 'twin') {
      const p = this.views.side.stand.pic;
      this.off = arm();
      this.offFist = made(fist).setOrigin(p.handX!, p.handY!);
      parts.push(this.off, this.offFist);
    }
    this.inner = scene.add.container(0, 0, [...parts, ...this.trail, this.front, this.fist]);
    this.body = scene.add.container(0, 0, [this.inner]);
    this.root = scene.add.container(0, 0, [this.body]);
    this.ghosts = new Ghosts(scene, this.root, 6, art(key), palette.hot, 0.26, 0.4);
  }

  /** The weapon's far end on the screen. */
  tip(): { x: number; y: number } {
    const w = this.front;
    const long = this.long * (this.type === 'bow' ? 0.2 : 0.72);
    const a = this.angle * RAD;
    return this.inner.getWorldTransformMatrix().transformPoint(w.x + cos(a) * long, w.y + sin(a) * long);
  }

  /** Which of the three blows he is in, 0-2, and whether it comes from below: the light that follows it should too. */
  get blow(): { n: number; turned: boolean } {
    const n = max(0, this.blows) % 3;
    return { n, turned: STROKES[this.type][n]!.turned };
  }

  /** Struck: he flashes and is thrown back a little. */
  hurt(): void {
    this.struck = 0.22;
  }

  update(run: HuntRun, dt: number): void {
    const h = run.hero;
    const w = HUNT.weapon[this.type];
    const { swing } = run;
    this.time += dt;
    this.struck = max(0, this.struck - dt);
    const [x, y] = [h.x, h.y * TILT];
    const speed = hypot(h.vx, h.vy);
    const running = h.moving && speed > 20;
    const rolling = h.roll.t > 0 && run.phase !== 'beaten';

    // ---- the way he looks ----
    this.rested = swing.on ? 0 : this.rested + dt;
    if (rolling) this.look8 = viewOf(Math.atan2(h.roll.dy, h.roll.dx), this.look8);
    else if (swing.on) this.look8 = viewOf(h.aim, this.look8);
    // between two blows he keeps his eyes on what he fights
    else if (running && this.rested > 0.1) this.look8 = viewOf(Math.atan2(h.vy, h.vx), this.look8);
    const { view, flip } = this.look8;
    const f = flip ? -1 : 1;
    this.side += (f - this.side) * min(1, dt * 22);
    if (abs(f - this.side) < 0.03) this.side = f;
    const shots = this.views[view];
    const flat = shots.stand.key === this.views.side.stand.key;
    const askew = !flat || view === 'side' ? 0 : view === 'front' || view === 'back' ? 1 : 0.5;
    this.askew += (askew - this.askew) * min(1, dt * 12);

    // where he aims, as seen on the screen and with him facing right
    const aim = Math.atan2(sin(h.aim) * TILT, cos(h.aim));
    let to = (f > 0 ? aim : PI - aim) / RAD;
    to = ((((to + 180) % 360) + 360) % 360) - 180;

    // ---- the body ----
    let pose: Pose = 'stand';
    let [hop, tip, shear, sx, sy, push] = [0, 0, 0, 1, 1, 0];
    const [stands, runs] = REST[this.type] ?? HELD;
    let rest = stands + sin(this.time * 2.2) * 2;
    let offRest = OFF_REST + sin(this.time * 2.2 + 1) * 3;

    // starts leaning into it, stops leaning back
    const ease = min(1, dt * 7);
    this.slowX += (h.vx - this.slowX) * ease;
    this.slowY += (h.vy - this.slowY) * ease;
    const jerk = max(-1, min(1, ((h.vx - this.slowX) * f + abs(h.vy) * 0.35 - abs(this.slowY) * 0.35) / HUNT.speed));
    if (!rolling) shear += jerk * 0.2;

    if (running) {
      // `stride` counts steps, two to a full run; stepping back from what he fights, the run goes backwards
      const back = h.vx * cos(h.aim) + h.vy * sin(h.aim) < -40 && (swing.on || this.rested <= 0.1);
      this.stride = (this.stride + (dt * speed * 2 * (back ? -1 : 1)) / RUN_LENGTH + 2) % 2;
      const step = floor(this.stride);
      const k = this.stride - step;
      pose = RUN[step * 3 + (k < BEATS[0] ? 0 : k < BEATS[1] ? 1 : 2)]!;
      // off the ground as he pushes away, down again onto the other foot; the pictures hold most of it
      const air = sin(PI * span(k, BEATS[1] - 0.08, 1));
      const land = max(0, 1 - k / 0.22);
      hop = air * (7 + 5 * this.askew);
      tip = (back ? -3 : 3 + air * 2) * RAD;
      sx = 1 + land * 0.04;
      sy = 1 - land * 0.055;
      // up or down the screen the side pictures would seem to slide: the shoulders go from side to side instead
      const roll = sin(PI * this.stride) * this.askew;
      tip += roll * 0.06;
      shear += roll * 0.03;
      // carried over the shoulder, behind him the whole time, nodding with every step
      if (this.type !== 'bow') rest = runs + sin(k * PI * 2 - 0.6) * 5;
      offRest = 162 + sin(k * PI * 2 + 0.6) * 9;
      if (step !== this.foot) {
        this.foot = step;
        if (!rolling) this.fx.puffs(x - f * 14, y - 2, 2, 0xd9c7a8, { width: 10, up: 24, out: 46, size: 0.2, life: 340, alpha: 0.45 });
      }
    } else {
      sy = 1 + sin(this.time * 3.4) * 0.014;
      sx = 2 - sy;
      // both heels dig in
      if (this.ran && hypot(this.slowX, this.slowY) > HUNT.speed * 0.6) {
        this.fx.puffs(x + sign(this.slowX) * 16, y, 3, 0xd9c7a8, { width: 16, up: 26, out: 70, size: 0.3, life: 380, alpha: 0.5 });
      }
    }
    this.ran = running;
    sx *= 1 - 0.13 * this.askew;
    if (this.askew) sy *= 1 + (view === 'back' || view === 'sback' ? -0.025 : 0.015) * this.askew;

    // seen from behind, the hand with the weapon is on the other side of him: carried the other way round
    const far = shots.stand.pic;
    if (this.type !== 'bow' && far.handX! < far.footX) {
      rest = -180 - rest;
      offRest = 180 - offRest;
    }

    // ---- the weapon ----
    let slide = 0;
    let trail = 0;
    let sweep = 0;
    if (swing.on && swing.t < this.was) {
      this.blows = this.rested > 1.1 || this.blows < 0 ? 0 : this.blows + 1;
      this.begun = this.angle;
      this.offBegun = this.offAngle;
    }
    if (this.rested > 1.1) this.blows = -1;
    this.was = swing.on ? swing.t : Infinity;
    if (swing.on && !rolling) {
      const s = STROKES[this.type][max(0, this.blows) % 3]!;
      const p = swing.t / w.every;
      const heavy = s.weight;
      // the heavier, the longer it hangs before it falls, and the faster it does
      const top = w.hit * (heavy > 1.4 ? 0.76 : 0.68);
      const set = out(span(p, 0, top * 0.92));
      const go = span(p, top, w.hit * (heavy > 1.4 ? 1.06 : 1.12));
      const past = span(p, w.hit * 1.08, w.hit * 1.08 + 0.22);
      const back = smooth(span(p, w.hit * 1.12 + (heavy > 1.4 ? 0.26 : 0.18), 1));
      const hit = 1 - span(p, w.hit, w.hit + 0.25);
      const pierce = s.reach > 0;
      const way = sign(s.to - s.from) || 1;
      // carried on by its own weight after the blow, and only then drawn in
      const end = to + s.to + (pierce ? 0 : way * 11 * min(1.6, heavy) * out(past));
      this.angle = go > 0 ? mixAt(to + s.from, end, out(go)) : mixAt(this.begun, to + s.from - (pierce ? 0 : way * 7 * span(p, top * 0.6, top)), set);
      if (back > 0) this.angle = mixAt(end, rest, back);
      if (go > 0 && go < 1 && !pierce && this.type !== 'bow') {
        trail = 1;
        sweep = to + s.from - this.angle;
      }
      if (s.off) {
        const [from, until] = s.off;
        this.offAngle = go > 0 ? mixAt(to + from, to + until, out(go)) : mixAt(this.offBegun, to + from, set);
        if (back > 0) this.offAngle = mixAt(to + until, offRest, back);
      } else this.offAngle += (offRest - 14 * go * (1 - back) - this.offAngle) * min(1, dt * 14);
      // on the run the legs keep running under the blow
      if (!running) pose = go > 0 && back < 0.55 ? 'lunge' : 'stand';
      const hold = go * (1 - back);
      const lean = go > 0 ? 0.16 * heavy * (1 - back) : -0.16 * heavy * set;
      shear += lean * 0.65;
      tip = mixAt(tip, lean * 0.4, 0.8);
      sx *= 1 - 0.06 * heavy * set * (1 - go) + 0.09 * heavy * hold * hit;
      sy *= 1 + 0.06 * heavy * set * (1 - go) - 0.08 * heavy * hold * hit;
      push = -8 * heavy * set * (1 - go) + (19 + 6 * heavy) * hold;
      hop += sin(PI * span(p, w.hit * 0.2, w.hit * 1.05)) * s.hop;
      // the shaft slides through the fist, never out of it
      slide = -s.back * set * (1 - go) + s.reach * hold;
      if (this.type === 'bow') push = -6 * set * (1 - go) - 14 * heavy * go * (1 - back);
    } else {
      this.angle += (rest - this.angle) * min(1, dt * 13);
      this.offAngle += (offRest - this.offAngle) * min(1, dt * 13);
    }

    // ---- what happens to him ----
    let small = 1;
    let turned = 0;
    if (rolling) {
      const k = 1 - h.roll.t / HUNT.roll.seconds;
      const tuck = sin(PI * span(k, 0, 1)) ** 0.5;
      if (!this.rolled) this.fx.puffs(x, y, 4, 0xd9c7a8, { width: 26, up: 30, out: 110, size: 0.36, life: 400, alpha: 0.5 });
      pose = this.still ? 'lunge' : k < 0.12 || k > 0.9 ? 'run3' : 'run2';
      [sx, sy, push, tip, shear] = [1 + 0.06 * tuck, 1 - 0.3 * tuck, 0, 0, 0];
      sx *= 1 - 0.13 * this.askew;
      hop = 13 * sin(PI * k);
      // drawn in against the chest
      small = 1 - 0.38 * tuck;
      slide = -10 * tuck;
      this.angle = mixAt(-96, -128, k);
      this.offAngle = 140;
      if (!this.still) turned = 2 * PI * mixAt(k, smooth(k), 0.6);
    }
    const ended = this.rolled && !rolling;
    this.rolled = rolling;
    if (ended && run.phase !== 'beaten') {
      this.fx.puffs(x, y, 4, 0xd9c7a8, { width: 20, up: 26, out: 90, size: 0.32, life: 380, alpha: 0.5 });
    }
    if (run.phase === 'beaten') {
      this.fallen = min(1, this.fallen + dt * 1.9);
      // to his knees first, then over backwards, and one small bounce
      const k = this.fallen;
      const drop = span(k, 0.18, 0.72);
      tip = -1.53 * drop * drop + 0.1 * sin(PI * span(k, 0.72, 1));
      shear = -0.12 * sin(PI * span(k, 0, 0.4));
      sy = 1 - 0.12 * sin(PI * span(k, 0, 0.36));
      sx = 1;
      hop = 6 * sin(PI * span(k, 0.72, 1));
      this.angle = mixAt(this.angle, 24, min(1, dt * 8));
      pose = 'stand';
    }
    if (this.struck > 0) {
      const k = this.struck / 0.22;
      shear -= 0.24 * k * k;
      sy *= 1 - 0.09 * k * k;
      push -= 20 * k;
    }

    // ---- onto the screen ----
    const px = cos(aim) * push;
    const py = sin(aim) * push * 0.5;
    // tumbling goes about his middle, not about his feet
    const half = HERO_H * 0.4 * sy;
    const rx = -sin(turned * f) * half;
    const ry = -half * (1 - cos(turned));
    this.root.setPosition(x + px, y + py);
    const depth = 10 + y / 1000;
    if (depth !== this.depth) this.root.setDepth((this.depth = depth));
    this.shadow.setPosition(x + px * 0.6, y).setDisplaySize(118 - hop * 0.7, 46 - hop * 0.3);
    const wide = abs(this.side) < 0.3 ? 0.3 * f : this.side;
    warp(this.w, wide, tip + turned, shear, SIZE * sx, SIZE * sy);
    this.body.setPosition(rx, ry - hop).setRotation(this.w.turn).setScale(this.w.sx, this.w.sy);
    this.inner.setRotation(this.w.inner);

    const shot = shots[pose];
    const { pic } = shot;
    if (shot !== this.shot) {
      this.shot = shot;
      this.pic.setTexture(art(shot.key)).setOrigin(pic.footX, pic.footY);
      this.fist.setTexture(art(shot.fist)).setOrigin(pic.footX, pic.footY);
    }
    const a = this.angle * RAD;
    const hx = (pic.handX! - pic.footX) * pic.w + cos(a) * slide;
    const hy = (pic.handY! - pic.footY) * pic.h + sin(a) * slide;
    // the pictures of the weapons point up to the right, a bow shoots down to the right
    const turn = this.type === 'bow' ? -45 : 45;
    // turned away from us, he has his hands in front of him: on his far side, blade and fist and all
    const away = !flat && (view === 'back' || view === 'sback');
    const back = away ? sin(a) < 0.35 : this.type !== 'bow' && cos(a) < -0.12 && !(trail && this.type !== 'spear');
    const blade = back ? this.behind : this.front;
    const long = (this.long / hypot(blade.width, blade.height)) * small;
    this.behind.setVisible(back);
    this.front.setVisible(!back);
    blade.setPosition(hx, hy).setAngle(this.angle + turn).setScale(long);
    this.fist.setVisible(!away || !back);
    for (let i = 0; i < this.trail.length; i++) {
      this.trail[i]!.setVisible(!!trail).setPosition(hx, hy).setAngle(this.angle + turn + max(-34, min(34, sweep)) * (i + 1) * 0.55);
    }
    this.glow.setPosition(hx + cos(a) * 70 * small, hy + sin(a) * 70 * small);
    if (this.off && this.offFist) {
      const ox = (shot.offX - pic.footX) * pic.w;
      const oy = (shot.offY - pic.footY) * pic.h;
      this.off.setPosition(ox, oy).setAngle(this.offAngle + 45).setScale(long);
      // only the side pictures take a second fist: the turned ones have their own hand, and the blade goes under it
      const turnedView = !flat && view !== 'side';
      if (turnedView) this.inner.moveBelow<Phaser.GameObjects.GameObject>(this.off, this.pic);
      else this.inner.moveAbove<Phaser.GameObjects.GameObject>(this.off, this.pic);
      this.offFist.setPosition(ox, oy).setVisible(!turnedView);
    }
    this.shoulder = hy;

    if (rolling && !this.still) this.ghosts.leave(dt, 0.045, this.pic, this.root.x + rx, this.root.y + ry - hop, turned * f, wide * SIZE * sx, SIZE * sy);
    this.ghosts.update(dt, this.root.x, this.root.y);

    const flash = this.struck > 0.14;
    if (flash !== this.lit) {
      this.lit = flash;
      for (const p of [this.pic, this.fist, this.offFist]) flash ? p?.setTintFill(0xff5a4a) : p?.clearTint();
    }
    // he flickers while nothing can touch him
    this.body.setAlpha(h.safe > 0 && !rolling && run.phase === 'fight' && !flash && abs(sin(this.time * 26)) > 0.55 ? 0.82 : 1);
  }

  /** The middle of his chest on the screen. */
  chest(): { x: number; y: number } {
    return { x: this.root.x, y: this.root.y + this.shoulder * SIZE };
  }
}
