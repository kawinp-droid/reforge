import Phaser from 'phaser';
import type { Special, Weapon } from '../../core/types';
import { ELEMENT_COLOR, art, metalTint, portraitKey, weaponKey } from '../art';
import { ADVENTURERS, BOW_GRIPS, SAD, VILLAGERS, WEAPON_GRIP, type FigurePic, type GripPic } from '../poses';
import { SPECIAL_LOOKS } from '../specialLooks';
import { mix } from './palette';
import { calm } from '../ui';
import { type GestureName, type Pose, Idle, gestureLasts, gesturePose } from './gestures';

/** `stand` is the old plain portrait, which boot always loads: it also takes the place of a pose that is missing. */
export type PersonPose = 'ask' | 'ready' | 'win' | 'hurt' | 'happy' | 'sad' | 'stand';
export type Look = { adventurer: number } | { villager: number } | { special: Special };

/** How long each weapon is in a fist, in pixels of the figure pictures. */
const LONG: Record<string, number> = { sword: 350, axe: 330, spear: 460, dagger: 250, hammer: 325, bow: 370, twin: 270, great: 430, halberd: 480 };

/** Heads or pairs of blades wide enough to hide a face. */
const BROAD = new Set(['twin', 'great', 'halberd']);

/** A bow stands nearly upright in the fist, this far off, its string towards the body. */
export const BOW_TILT = 8;

/** The dwarf's fist is half as big again as the others', and his weapon is thicker to fill it. */
const DWARF = 2;
const handSize = (look: Look): number => ('adventurer' in look && look.adventurer === DWARF ? 1.25 : 1);

/** Bows are held at the middle, where each picture has its grip; the rest by the handle at one end. */
const gripOf = (w: Weapon): { x: number; y: number } =>
  w.recipe.type === 'bow' ? BOW_GRIPS[Number(weaponKey(w.recipe, w.quality).slice(-1)) - 1]! : WEAPON_GRIP[w.recipe.type];

export const weaponLong = (w: Weapon): number => LONG[w.recipe.type]!;

/** A pair in one fist is two swords fanned: the picture of the two crossed is for showing the pair, not for holding it. */
const inFist = (w: Weapon): Weapon => (w.recipe.type === 'twin' ? { ...w, recipe: { ...w.recipe, type: 'sword' } } : w);
/** How far the second blade opens from the first, in degrees, and how long it is beside it. */
const FAN = -34;
const SECOND = 0.86;

/** From the fist to the far end, in the same pixels: the pictures lie corner to corner. */
const reachOf = (w: Weapon): number => weaponLong(w) * (w.recipe.type === 'bow' ? 0.62 : Math.hypot(1 - gripOf(w).x, gripOf(w).y) * 0.95);

/** How much of the flake picture is its ragged top. */
const FLAKE = 0.24;

/** Solid below, breaking up into ever smaller flakes towards the top. */
function flakes(scene: Phaser.Scene): string {
  const key = 'fx-flakes';
  if (scene.textures.exists(key)) return key;
  const W = 384;
  const H = 768;
  const band = H * FLAKE;
  const rnd = new Phaser.Math.RandomDataGenerator(['flakes']);
  const g = scene.make.graphics({}, false).fillStyle(0xffffff);
  g.fillRect(0, band - 6, W, H);
  for (let i = 0; i < 520; i++) {
    const up = rnd.frac() ** 1.7;
    const r = (1 - up) * 13 + 1.5;
    const x = rnd.frac() * W;
    const y = band * (1 - up);
    const turn = rnd.frac() * Math.PI;
    g.fillPoints([0, 1, 2, 3].map(n => new Phaser.Math.Vector2(x + Math.cos(turn + n * 1.571) * r * (n % 2 ? 0.6 : 1.1), y + Math.sin(turn + n * 1.571) * r * (n % 2 ? 0.6 : 1.1))), true);
  }
  g.generateTexture(key, W, H).destroy();
  return key;
}

type Shown = FigurePic & Partial<Pick<GripPic, 'handX' | 'handY' | 'gripAngle' | 'bowTurn' | 'fist'>>;

const plain = (key: string, w: number): Shown => ({
  key, w, h: 700, footX: 0.5, footY: 1, faceX: 0.5, faceY: 0.2, head: 190, handX: 0.86, handY: 0.55, gripAngle: 22,
});

export const poseOf = (look: Look, pose: PersonPose): Shown | null => {
  if (pose === 'stand') return null;
  if ('special' in look) {
    const s = SPECIAL_LOOKS[look.special];
    return pose === 'ask' ? s.waiting : pose === 'ready' ? s.bargaining : pose === 'win' || pose === 'happy' ? s.delighted : null;
  }
  if (pose === 'sad') return 'villager' in look ? null : SAD[look.adventurer]!;
  if ('villager' in look) return pose === 'happy' ? VILLAGERS[look.villager]!.happy : pose === 'ask' ? VILLAGERS[look.villager]!.ask : null;
  return pose === 'happy' ? null : ADVENTURERS[look.adventurer]![pose];
};

/** How far to the side of the middle of a face the hand's line should end up, to leave room for the bow's curve. */
const FACE_CLEAR = 140;

/** Nearly upright; from a fist held under the chin it leans out further, so that it does not cross the eyes. */
const bowTurn = (p: Shown, mirrored: boolean): number => {
  const out = mirrored ? -1 : 1;
  const below = (p.handY! - p.faceY) * p.h;
  const aside = (p.handX! - p.faceX) * p.w * out;
  const lean = below > 0 ? Phaser.Math.RadToDeg(Math.atan((FACE_CLEAR - aside) / below)) : 0;
  return out * Phaser.Math.Clamp(lean, BOW_TILT, 28);
};

/**
 * Someone drawn from the waist up, with the very weapon the player made in their fist. All of it is one body: it
 * breathes, leans, and gives way to a blow (`kick`) with a spring that carries it past the middle and back.
 */
export class Person {
  readonly box: Phaser.GameObjects.Container;
  pose: PersonPose = 'stand';
  pic!: Shown;
  /** 1 or -1: which way they face. */
  flip = 1;
  lean = 0;
  tremble = 0;
  /** How deep and quick they breathe: 1 at rest. */
  breath = 1;
  /** Light from the left and from the right. */
  left = 0xd8d0e0;
  right = 0xffe8cc;
  /** Above the ground, on the screen: the walk's own bounce. */
  lift = 0;
  /** -1 to 1: how far the weapon has swung out with a step. */
  swing = 0;
  /** On the move, or in the middle of something: no shifting about or looking around. */
  walking = false;
  still = false;
  private shade: Phaser.GameObjects.Image;
  private idle = new Idle();
  private doing: { name: GestureName; t: number; times: number } | null = null;
  /** The way they are shown facing: it comes round to `flip`, not at once. */
  private shown: number | null = null;
  private armAngle = 0;
  private readonly quiet = calm();
  /** Out of step with one another. */
  private rate = 0.88 + Math.random() * 0.26;
  private body: Phaser.GameObjects.Image;
  private glow: Phaser.GameObjects.Image;
  private arm: Phaser.GameObjects.Image;
  private fist: Phaser.GameObjects.Image;
  /** The other sword of a pair, behind the first. */
  private second: Phaser.GameObjects.Image;
  private weapon: Weapon | null = null;
  private veil: Phaser.GameObjects.Image | null = null;
  private squash = 0;
  private squashV = 0;
  private tilt = 0;
  private tiltV = 0;
  private clock = Math.random() * 2000;
  private flat: number | null = null;
  /** The weapon's picture is turned over left to right (a bow in the other hand). */
  mirrored = false;
  /** Where the weapon points in the box, in radians from straight up. */
  private aim = 0;

  constructor(private scene: Phaser.Scene, readonly look: Look, pose: PersonPose, depth: number, public x: number, public y: number, public size: number) {
    const img = () => scene.add.image(0, 0, '__DEFAULT').setVisible(false);
    this.shade = img().setTexture('fx-dot').setTint(0x000000).setVisible(true);
    this.body = img().setVisible(true);
    this.glow = img().setTexture('fx-dot').setBlendMode('ADD');
    this.arm = img();
    this.fist = img();
    this.second = img();
    this.box = scene.add.container(x, y, [this.shade, this.glow, this.body, this.second, this.arm, this.fist]).setDepth(depth);
    this.set(pose);
  }

  private get plainKey(): string {
    if ('special' in this.look) return SPECIAL_LOOKS[this.look.special].portrait;
    return 'villager' in this.look ? `villager-${this.look.villager + 1}` : portraitKey(this.look.adventurer, this.pose === 'hurt');
  }

  set(pose: PersonPose): this {
    // one pose gives way to the next with a short squash, not a swap of pictures
    if (this.pic && pose !== this.pose) {
      this.doing = null;
      if (!this.quiet) this.kick(0.055);
    }
    this.pose = pose;
    const wanted = poseOf(this.look, pose);
    if (wanted && this.scene.textures.exists(wanted.key)) this.pic = wanted;
    else {
      const key = art(this.plainKey);
      const frame = this.scene.textures.getFrame(key);
      this.pic = plain(key, (700 * frame.width) / frame.height);
    }
    const p = this.pic;
    this.body.setTexture(p.key).setOrigin(p.footX, p.footY).setDisplaySize(p.w, p.h);
    this.dress();
    this.update(0);
    return this;
  }

  /** Puts a weapon in their hand, or takes it away. */
  hold(weapon: Weapon | null): this {
    this.weapon = weapon;
    this.dress();
    this.colour();
    return this;
  }

  private dress(): void {
    const { weapon, pic: p } = this;
    const on = !!weapon;
    this.arm.setVisible(on);
    this.second.setVisible(weapon?.recipe.type === 'twin');
    this.fist.setVisible(on && !!p.fist && this.scene.textures.exists(p.fist.key));
    this.glow.setVisible(on && !!weapon!.element);
    if (!weapon) return;
    const drawn = inFist(weapon);
    const grip = gripOf(drawn);
    const bow = weapon.recipe.type === 'bow';
    const size = weaponLong(drawn) * handSize(this.look);
    // arms folded around it: it leans on the shoulder, behind them
    const tucked = p.handX === undefined;
    this.mirrored = bow && !tucked && p.handX! < p.faceX;
    this.arm.setTexture(art(weaponKey(drawn.recipe, weapon.quality))).setFlipX(this.mirrored).setOrigin(this.mirrored ? 1 - grip.x : grip.x, grip.y);
    this.arm.setScale(size / Math.max(this.arm.width, this.arm.height));
    // a bow's grip is its middle: on the shoulder it rides higher
    const at = tucked ? { x: p.w * (0.3 - p.footX), y: -p.h * 0.34 - (bow ? size * 0.22 : 0) } : { x: (p.handX! - p.footX) * p.w, y: (p.handY! - p.footY) * p.h };
    const turn = tucked ? -24 : bow ? p.bowTurn ?? bowTurn(p, this.mirrored) : p.gripAngle!;
    this.arm.setPosition(at.x, at.y).setAngle((this.armAngle = turn + (this.mirrored ? 45 : -45)));
    const a = (this.aim = Phaser.Math.DegToRad(turn));
    // the shade and the glow lie under the body; so does a broad weapon that would otherwise lie across the face
    const other = Phaser.Math.DegToRad(turn + FAN);
    const behind = tucked || this.overFace(weapon, at, a) || (drawn !== weapon && this.overFace(weapon, at, other));
    if (behind) {
      this.box.moveBelow(this.arm, this.body);
      this.box.moveBelow(this.second, this.arm);
    } else {
      this.box.moveAbove(this.arm, this.body);
      this.box.moveAbove(this.second, this.body);
      this.box.moveBelow(this.second, this.arm);
    }
    if (drawn !== weapon) this.second.setTexture(this.arm.texture.key).setOrigin(grip.x, grip.y).setScale(this.arm.scale * SECOND).setPosition(at.x, at.y).setAngle(this.armAngle + FAN);
    const half = bow ? 0 : size * 0.34;
    this.glow.setPosition(at.x + Math.sin(a) * half, at.y - Math.cos(a) * half).setDisplaySize(size * 0.8, size * 1.5).setAngle(turn);
    if (weapon.element) this.glow.setTint(ELEMENT_COLOR[weapon.element]);
    if (p.fist) this.fist.setTexture(this.scene.textures.exists(p.fist.key) ? p.fist.key : '__DEFAULT').setOrigin(0).setPosition(p.fist.x - p.footX * p.w, p.fist.y - p.footY * p.h).setDisplaySize(p.fist.w, p.fist.h);
  }

  private overFace(w: Weapon, at: { x: number; y: number }, a: number): boolean {
    if (!BROAD.has(w.recipe.type)) return false;
    const p = this.pic;
    const x = (p.faceX - p.footX) * p.w - at.x;
    const y = (p.faceY - p.footY) * p.h - at.y;
    const along = Phaser.Math.Clamp(x * Math.sin(a) - y * Math.cos(a), 0, reachOf(inFist(w)) * handSize(this.look));
    return Math.hypot(x - Math.sin(a) * along, y + Math.cos(a) * along) < p.head * 0.5 + weaponLong(inFist(w)) * 0.12;
  }

  /** A point of the body (from the foot, in picture pixels) on the screen now. */
  private point(x: number, y: number): { x: number; y: number } {
    const m = this.box.getLocalTransformMatrix();
    return m.transformPoint(x, y) as { x: number; y: number };
  }

  hand(): { x: number; y: number } {
    return this.arm.visible ? this.point(this.arm.x, this.arm.y) : this.chest();
  }

  /** The far end of what they hold, or `k` of the way there. */
  tip(k = 0.94): { x: number; y: number } {
    if (!this.weapon) return this.hand();
    const a = this.aim;
    const long = reachOf(inFist(this.weapon)) * handSize(this.look) * k;
    return this.point(this.arm.x + Math.sin(a) * long, this.arm.y - Math.cos(a) * long);
  }

  chest(): { x: number; y: number } {
    return this.point((this.pic.faceX - this.pic.footX) * this.pic.w * 0.6, -this.pic.h * 0.45);
  }

  face(): { x: number; y: number } {
    return this.point((this.pic.faceX - this.pic.footX) * this.pic.w, (this.pic.faceY - 1) * this.pic.h);
  }

  /** Where the hand of a pose will be, standing as they do now. */
  reach(pose: PersonPose): { x: number; y: number } {
    const p = poseOf(this.look, pose) ?? this.pic;
    const [hx, hy] = [p.handX ?? 0.5, p.handY ?? 0.55];
    return { x: this.x + (hx - p.footX) * p.w * this.size * this.flip, y: this.y + (hy - p.footY) * p.h * this.size };
  }

  /** A movement of the whole body; `times` for the ones that repeat. None where less motion is asked for. */
  gesture(name: GestureName, times = 1): this {
    if (!this.quiet) this.doing = { name, t: 0, times };
    return this;
  }

  /** Stops whatever the body is doing of its own. */
  rest(): this {
    this.doing = null;
    return this;
  }

  /** `squash` below 0 stretches; `tilt` in degrees. */
  kick(squash: number, tilt = 0): void {
    this.squash = squash;
    this.tilt = tilt;
    this.squashV = this.tiltV = 0;
  }

  /** One flat colour all over, for a shape against the light or the ink picture; null for their own colours. */
  fill(color: number | null): this {
    this.flat = color;
    this.colour();
    return this;
  }

  private colour(): void {
    const { flat, left: l, right: r } = this;
    if (flat !== null) {
      this.shade.setVisible(false);
      for (const it of [this.body, this.second, this.arm, this.fist]) it.setTintFill(flat);
      this.glow.setAlpha(0);
      return;
    }
    this.shade.setVisible(true);
    this.body.setTint(l, r, l, r);
    // the fist lies on the body: the light that falls on that part of it
    const p = this.pic;
    const across = (x: number) => mix(l, r, Phaser.Math.Clamp(x / p.w, 0, 1));
    if (p.fist) this.fist.setTint(across(p.fist.x), across(p.fist.x + p.fist.w), across(p.fist.x), across(p.fist.x + p.fist.w));
    if (this.weapon) for (const it of [this.arm, this.second]) it.setTint(metalTint(this.weapon.recipe.metal));
    this.glow.setAlpha(0.5 + 0.14 * Math.sin(this.clock / 210));
  }

  update(dt: number): void {
    this.clock += dt;
    for (let left = Math.min(dt, 100); left > 0; left -= 8) {
      const s = Math.min(8, left) / 1000;
      this.squashV += (-this.squash * 560 - this.squashV * 24) * s;
      this.squash += this.squashV * s;
      this.tiltV += (-this.tilt * 380 - this.tiltV * 20) * s;
      this.tilt += this.tiltV * s;
    }
    const pace = (0.7 + 0.3 * this.breath) * this.rate;
    const chest = Math.sin((this.clock * pace) / 340) * this.breath;
    const sway = Math.sin((this.clock * pace) / 490) * this.breath;
    const shake = this.tremble ? Math.sin(this.clock * 0.19) * this.tremble : 0;

    const stand = this.idle.step(dt, !this.quiet && !this.walking && !this.still && !this.doing);
    let act: Pose | null = null;
    if (this.doing) {
      this.doing.t += dt;
      act = gesturePose(this.doing.name, this.doing.t, this.doing.times);
      if (this.doing.t >= gestureLasts(this.doing.name, this.doing.times)) this.doing = null;
    }
    // turning round takes a moment: they narrow, and widen facing the other way
    this.shown = this.shown === null || this.quiet ? this.flip : this.shown + Phaser.Math.Clamp(this.flip - this.shown, -dt / 60, dt / 60);
    const face = (this.shown < 0 ? -1 : 1) * Math.max(0.6, Math.abs(this.shown));

    const squash = this.squash + (act?.squash ?? 0);
    const lift = this.lift + (stand.lift + (act?.lift ?? 0)) * this.size;
    const side = (stand.x + (act?.x ?? 0) * this.flip) * this.size;
    this.box.setPosition(this.x + sway * 3 + shake + side, this.y - lift);
    this.box.setScale(this.size * face * (1 + squash * 0.8 - chest * 0.004), this.size * (1 - squash + chest * 0.011));
    this.box.setAngle(this.tilt + this.lean + sway * 0.7 + stand.angle + (act?.angle ?? 0) * this.flip);
    // the shade stays where they stand: smaller and fainter as they rise off it
    const up = Phaser.Math.Clamp(lift / (60 * this.size), -0.4, 1);
    const p = this.pic;
    this.shade.setPosition((0.5 - p.footX) * p.w, -p.h * 0.4 + lift / this.size).setDisplaySize(p.w * (1.05 - 0.18 * up), p.h * (0.86 - 0.1 * up)).setAlpha(0.3 - 0.14 * up);
    if (this.weapon) {
      this.arm.setAngle(this.armAngle + this.swing * 7);
      this.second.setAngle(this.armAngle + FAN + this.swing * 9);
    }
    this.colour();
  }

  /** Comes apart from the head down, in flakes, up to `k`; returns how high the edge is on the screen. */
  erase(k: number): number {
    const tall = this.pic.h * this.size;
    if (!this.veil) {
      this.veil = this.scene.make.image({ key: flakes(this.scene) }, false).setOrigin(0.5, 0);
      this.veil.setDisplaySize(this.pic.w * this.size * 1.5, tall * 1.6);
      this.box.setMask(this.veil.createBitmapMask());
    }
    const band = this.veil.displayHeight * FLAKE;
    const edge = this.y - tall - band + (tall + band) * k;
    this.veil.setPosition(this.x, edge);
    return edge + band * 0.55;
  }

  destroy(): void {
    this.box.clearMask(true);
    this.veil?.destroy();
    this.veil = null;
    this.box.destroy();
  }
}

/** Where someone stands behind a counter: `top` for the head, `line` its far edge, `foot` how far down it hides them. */
export interface Room { top: number; line: number; foot: number; most: number; tipTop?: number }

/** As large as the room allows, all of it on the screen, the cut edge of the picture below the counter. */
export function standBehind(scene: Phaser.Scene, look: Look, pose: PersonPose, room: Room, weapon?: Weapon | null): { x: number; y: number; size: number } {
  const probe = new Person(scene, look, pose, 0, 0, 0, 1);
  const p = probe.pic;
  const cut = (pose === 'ask' || pose === 'sad') && poseOf(look, pose) === p ? (p as { cutY?: number }).cutY ?? 1 : 0.86;
  let size = Phaser.Math.Clamp((room.line - room.top) / (cut * p.h), 0.56, room.most);
  size = Math.min(size, 690 / p.w);
  const tip = weapon ? probe.hold(weapon).tip(1) : null;
  probe.destroy();
  if (tip && room.tipTop !== undefined) size = Math.min(size, (room.line - room.tipTop) / (-tip.y - (1 - cut) * p.h));
  let x = 360 - (0.5 - p.footX) * p.w * size * 0.7;
  if (tip) x -= Math.max(0, x + tip.x * size - 692) + Math.min(0, x + tip.x * size - 28);
  // enough below the edge for a breath and a lean
  const y = Phaser.Math.Clamp(room.top + p.h * size, room.line + (1 - cut) * p.h * size + 14, room.foot - 16);
  return { x, y: room.tipTop === undefined ? y : room.line + (1 - cut) * p.h * size + 14, size };
}

/** The weapon alone, held at its grip like in a fist: `long` pixels, pointing `turn` degrees from straight up. */
export function looseWeapon(scene: Phaser.Scene, w: Weapon, size: number, turn: number, depth: number, mirrored = false): Phaser.GameObjects.Image {
  const grip = gripOf(w);
  const pic = scene.add.image(0, 0, art(weaponKey(w.recipe, w.quality))).setFlipX(mirrored).setOrigin(mirrored ? 1 - grip.x : grip.x, grip.y).setTint(metalTint(w.recipe.metal)).setDepth(depth);
  return pic.setScale((weaponLong(w) * size) / Math.max(pic.width, pic.height)).setAngle(turn + (mirrored ? 45 : -45));
}
