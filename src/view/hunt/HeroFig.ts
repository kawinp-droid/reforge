import Phaser from 'phaser';
import { HUNT } from '../../core/config';
import type { HuntRun } from '../../core/hunt';
import type { Weapon, WeaponType } from '../../core/types';
import { art, metalTint, weaponKey } from '../art';
import type { Fx } from '../fx/Fx';
import type { Palette } from '../fx/palette';
import { HUNT_PICS } from '../huntPics';
import { BOW_GRIPS, WEAPON_GRIP } from '../poses';

/** One full run, a step with each leg. */
const RUN = ['run1', 'run2', 'run3', 'run4', 'run5', 'run6'] as const;
type Pose = 'stand' | 'lunge' | (typeof RUN)[number];
const POSES: Pose[] = ['stand', 'lunge', ...RUN];
/** Ground he covers in one full run: the feet keep pace with it instead of sliding. */
const RUN_LENGTH = 165;
/** How long each picture is shown, of one step: the foot is under him longest. */
const BEATS = [0.3, 0.68];
/** Shown at this part of the picture's size: about 165 high. */
const SIZE = 0.72;
export const HERO_H = 250 * SIZE;
/** Length of each weapon from end to end, a little over life size so that it reads on a phone. */
const LONG: Record<WeaponType, number> = { sword: 190, axe: 172, spear: 245, dagger: 122, hammer: 178, bow: 168 };
/** How the blade goes round the aim, in degrees: drawn back to `from`, through to `to`. */
const SWING: Record<WeaponType, { from: number; to: number }> = {
  dagger: { from: -95, to: 60 }, sword: { from: -130, to: 100 }, axe: { from: -155, to: 135 }, spear: { from: -8, to: 0 }, hammer: { from: -150, to: 42 }, bow: { from: 0, to: 0 },
};

const { sin, cos, abs, max, min, PI } = Math;
const out = (k: number) => 1 - (1 - k) ** 3;
const span = (v: number, a: number, b: number) => min(1, max(0, (v - a) / (b - a)));
const mixAt = (a: number, b: number, k: number) => a + (b - a) * k;

/** The smith on the ground with his weapon in the fist: picture, weapon and front fist move as one. */
export class HeroFig {
  readonly root: Phaser.GameObjects.Container;
  readonly shadow: Phaser.GameObjects.Image;
  private body: Phaser.GameObjects.Container;
  private pics: Record<Pose, Phaser.GameObjects.Image>;
  private fists: Record<Pose, Phaser.GameObjects.Image>;
  /** Behind him while it points back, in front of him otherwise. */
  private behind: Phaser.GameObjects.Image;
  private front: Phaser.GameObjects.Image;
  private glow: Phaser.GameObjects.Image;
  private type: WeaponType;
  private angle = -60;
  private shoulder = 0;
  private stride = 0;
  private foot = 0;
  private time = 0;
  private struck = 0;
  private blows = 0;
  private was = 0;
  private fallen = 0;

  constructor(scene: Phaser.Scene, weapon: Weapon, private fx: Fx, palette: Palette) {
    const { recipe, quality, element } = weapon;
    this.type = recipe.type;
    this.shadow = scene.add.image(0, 0, 'fx-dot').setTint(0).setAlpha(0.5).setDisplaySize(118, 46).setDepth(3);
    const make = (key: string, pose: Pose) => {
      const p = HUNT_PICS[`hunt-hero-${pose}`];
      return scene.add.image(0, 0, art(key)).setOrigin(p.footX, p.footY).setVisible(false);
    };
    this.pics = Object.fromEntries(POSES.map(p => [p, make(`hunt-hero-${p}`, p)])) as Record<Pose, Phaser.GameObjects.Image>;
    this.fists = Object.fromEntries(POSES.map(p => [p, make(`hunt-hero-${p}-fist`, p)])) as Record<Pose, Phaser.GameObjects.Image>;
    const shape = Number(weaponKey(recipe, quality).slice(-1));
    const grip = this.type === 'bow' ? BOW_GRIPS[shape - 1]! : WEAPON_GRIP[this.type];
    const arm = () => {
      const img = scene.add.image(0, 0, art(weaponKey(recipe, quality))).setOrigin(grip.x, grip.y).setTint(metalTint(recipe.metal));
      return img.setScale(LONG[this.type] / SIZE / Math.hypot(img.width, img.height));
    };
    this.behind = arm();
    this.front = arm();
    this.glow = scene.add.image(0, 0, 'fx-dot').setBlendMode('ADD').setTint(palette.mid).setVisible(!!element).setAlpha(0.55).setDisplaySize(190, 190);
    this.body = scene.add.container(0, 0, [this.glow, this.behind, ...POSES.map(p => this.pics[p]), this.front, ...POSES.map(p => this.fists[p])]);
    this.root = scene.add.container(0, 0, [this.body]);
  }

  /** The weapon's far end on the screen. */
  tip(): { x: number; y: number } {
    const w = this.front;
    const long = (LONG[this.type] / SIZE) * (this.type === 'bow' ? 0.2 : 0.72);
    const a = (this.angle * PI) / 180;
    return this.body.getWorldTransformMatrix().transformPoint(w.x + cos(a) * long, w.y + sin(a) * long);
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
    const [x, y] = [h.x, h.y * HUNT.tilt];

    // where he aims, as seen on the screen and with him facing right
    const aim = Math.atan2(sin(h.aim) * HUNT.tilt, cos(h.aim));
    let to = (h.face > 0 ? aim : PI - aim) * (180 / PI);
    to = ((to + 540) % 360) - 180;
    if (swing.on && swing.t < this.was) this.blows++;
    this.was = swing.on ? swing.t : Infinity;

    let pose: Pose = 'stand';
    let [hop, lean, sx, sy, push] = [0, 0, 1, 1, 0];
    let rest = -58 + sin(this.time * 2.2) * 2;
    if (this.type === 'spear') rest = -72;
    if (this.type === 'bow') rest = 12;

    const speed = Math.hypot(h.vx, h.vy);
    if (h.moving && speed > 20) {
      // `stride` counts steps, two to a full run; stepping back from what he fights, the run goes backwards
      const back = h.vx * h.face < -40;
      this.stride = (this.stride + (dt * speed * 2 * (back ? -1 : 1)) / RUN_LENGTH + 2) % 2;
      const step = Math.floor(this.stride);
      const k = this.stride - step;
      pose = RUN[step * 3 + (k < BEATS[0] ? 0 : k < BEATS[1] ? 1 : 2)]!;
      // off the ground as he pushes away, down again onto the other foot; the pictures hold most of it
      const air = sin(PI * span(k, BEATS[1] - 0.08, 1));
      const land = max(0, 1 - k / 0.22);
      hop = air * 7;
      lean = back ? -3 : 3 + air * 2;
      sx = 1 + land * 0.035;
      sy = 1 - land * 0.045;
      // carried over the shoulder, behind him the whole time, nodding with every step
      if (this.type !== 'bow') rest = -111 + sin(k * PI * 2 - 0.6) * 5;
      if (step !== this.foot) {
        this.foot = step;
        this.fx.puffs(x - h.face * 14, y - 2, 2, 0xd9c7a8, { width: 10, up: 24, out: 46, size: 0.2, life: 340, alpha: 0.45 });
      }
    } else {
      sy = 1 + sin(this.time * 3.4) * 0.014;
      sx = 2 - sy;
    }

    this.angle = rest;
    let slide = 0;
    if (swing.on) {
      const p = swing.t / w.every;
      const set = span(p, 0, w.hit * 0.7);
      const go = span(p, w.hit * 0.7, w.hit * 1.12);
      const back = span(p, w.hit * 1.12 + 0.18, 1);
      const turned = (this.type === 'sword' || this.type === 'dagger') && this.blows % 2 === 1;
      const s = SWING[this.type];
      const [from, end] = turned ? [to - s.from * 0.8, to - s.to * 0.95] : [to + s.from, to + s.to];
      this.angle = go > 0 ? mixAt(from, end, out(go)) : mixAt(rest, from, out(set));
      if (back > 0) this.angle = mixAt(end, rest, back * back * (3 - 2 * back));
      const heavy = this.type === 'hammer' || this.type === 'axe' ? 1.6 : 1;
      // on the run the legs keep running under the blow
      if (!h.moving) pose = go > 0 && back < 0.55 ? 'lunge' : 'stand';
      const hold = go * (1 - back);
      lean = mixAt(lean, go > 0 ? 9 * heavy * (1 - back) : -9 * heavy * set, 0.8);
      sx *= 1 - 0.06 * heavy * set * (1 - go) + 0.09 * heavy * hold * (1 - span(p, w.hit, w.hit + 0.25));
      sy *= 1 + 0.06 * heavy * set * (1 - go) - 0.08 * heavy * hold * (1 - span(p, w.hit, w.hit + 0.25));
      push = -8 * set * (1 - go) + 24 * hold;
      if (this.type === 'hammer') hop += sin(PI * span(p, w.hit * 0.2, w.hit * 1.05)) * 46;
      if (this.type === 'axe') hop += sin(PI * span(p, w.hit * 0.3, w.hit * 1.1)) * 16;
      // the shaft slides through the fist, never out of it
      if (this.type === 'spear') slide = -34 * set * (1 - go) + 62 * hold;
      if (this.type === 'bow') push = -6 * set * (1 - go) - 14 * go * (1 - back);
    }
    if (run.phase === 'beaten') {
      this.fallen = min(1, this.fallen + dt * 2.6);
      lean = -88 * out(this.fallen);
      hop = sin(this.fallen * PI) * 40;
      this.angle = -20;
      pose = 'stand';
    }
    if (this.struck > 0) {
      lean -= 60 * this.struck;
      push -= 90 * this.struck;
    }

    const px = cos(aim) * push;
    const py = sin(aim) * push * 0.5;
    this.root.setPosition(x + px, y + py).setDepth(10 + y / 1000);
    this.shadow.setPosition(x + px * 0.6, y).setDisplaySize(118 - hop * 0.7, 46 - hop * 0.3);
    this.body.setPosition(0, -hop).setAngle(lean * h.face).setScale(h.face * SIZE * sx, SIZE * sy);

    const pic = HUNT_PICS[`hunt-hero-${pose}`];
    for (const p of POSES) {
      this.pics[p].setVisible(p === pose);
      this.fists[p].setVisible(p === pose);
    }
    const a = (this.angle * PI) / 180;
    const hx = (pic.handX! - pic.footX) * pic.w + cos(a) * slide;
    const hy = (pic.handY! - pic.footY) * pic.h + sin(a) * slide;
    // the pictures of the weapons point up to the right, a bow shoots down to the right
    const turn = this.angle + (this.type === 'bow' ? -45 : 45);
    const back = this.type !== 'bow' && cos(a) < -0.12;
    this.behind.setPosition(hx, hy).setAngle(turn).setVisible(back);
    this.front.setPosition(hx, hy).setAngle(turn).setVisible(!back);
    this.glow.setPosition(hx + cos(a) * 70, hy + sin(a) * 70);
    this.shoulder = hy;

    const flash = this.struck > 0.14;
    for (const p of [this.pics[pose], this.fists[pose]]) flash ? p.setTintFill(0xff5a4a) : p.clearTint();
    // he flickers while nothing can touch him
    this.body.setAlpha(h.safe > 0 && run.phase === 'fight' && !flash && abs(sin(this.time * 26)) > 0.55 ? 0.6 : 1);
  }

  /** The middle of his chest on the screen. */
  chest(): { x: number; y: number } {
    return { x: this.root.x, y: this.root.y + this.shoulder * SIZE };
  }
}
