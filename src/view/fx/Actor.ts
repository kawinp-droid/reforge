import Phaser from 'phaser';
import { art } from '../art';
import { mix } from './palette';

/** A picture of a figure: `foot` is what it stands on, `hand` what it reaches with, both 0-1 in the picture. */
export interface Pose { key: string; w: number; h: number; footX: number; footY: number; handX?: number; handY?: number; fist?: { key: string; x: number; y: number; w: number; h: number } }

/**
 * A figure drawn in key poses. It never stands dead still (breath), and gives way like something with weight:
 * `kick` squashes or leans it, and a spring brings it back past the middle.
 */
export class Actor<K extends string> {
  readonly img: Phaser.GameObjects.Image;
  pose: K;
  x = 0;
  y = 0;
  /** Trembling, in pixels, for a blow being charged. */
  tremble = 0;
  private squash = 0;
  private squashV = 0;
  private tilt = 0;
  private tiltV = 0;
  /** A lean held on purpose, in degrees. */
  lean = 0;
  private slide = { x: 0, y: 0 };
  private clock = 0;
  private inked = false;
  /** 0-1: light from the right, and its colour. */
  light = 0.6;
  lightColor = 0xffe0b0;
  /** 0 a black outline against a light, 1 in full colour. */
  lit = 1;

  constructor(scene: Phaser.Scene, private poses: Record<K, Pose>, first: K, public size: number, depth: number, x: number, y: number) {
    this.pose = first;
    this.x = x;
    this.y = y;
    this.img = scene.add.image(x, y, '__DEFAULT').setDepth(depth);
    this.set(first);
  }

  private top: { img: Phaser.GameObjects.Image; pose: K; box: { x: number; y: number; w: number; h: number } | null } | null = null;

  private legs: { img: Phaser.GameObjects.Image; to: Partial<Record<K, number>>; tall: number } | null = null;

  /**
   * The pictures end at the thighs. Their last line is drawn on downwards, `tall` pixels, so that no flat edge ever shows
   * above what he stands behind. `to`: where the body ends (0-1 across), for a pose with something else at its lower edge.
   */
  legsOn(tall: number, to: Partial<Record<K, number>> = {}): this {
    this.legs = { to, tall, img: this.img.scene.add.image(0, 0, '__DEFAULT').setDepth(this.img.depth) };
    this.set(this.pose);
    return this;
  }

  /** Changes what he stands in front of. */
  setDepth(depth: number): this {
    this.img.setDepth(depth);
    this.legs?.img.setDepth(depth);
    return this;
  }

  /** The hand holds something in place: only a small breath. */
  private planted = false;

  /** One part of one pose (0-1 in the picture) is drawn again at another depth, in front of what it reaches over.
   * No box: the pose's own picture of its fingers (`fist`), so that what he holds lies between them and his palm. */
  over(pose: K, box: { x: number; y: number; w: number; h: number } | null, depth: number): this {
    this.top = { pose, box, img: this.img.scene.add.image(0, 0, '__DEFAULT').setDepth(depth).setVisible(false) };
    return this;
  }

  private get p(): Pose {
    return this.poses[this.pose];
  }

  set(pose: K, keepPlace = false): this {
    const from = keepPlace ? { x: this.img.x, y: this.img.y } : null;
    this.pose = pose;
    this.planted = false;
    const { key, footX, footY } = this.p;
    const texture = this.img.scene.textures.exists(key) ? key : art('art-missing');
    if (this.img.texture.key !== texture) this.img.setTexture(texture);
    this.img.setOrigin(footX, footY);
    // from where it stood: the figure slides to its new place in a few frames, it does not jump
    if (from) this.slide = { x: from.x - this.x, y: from.y - this.y };
    this.update(0);
    return this;
  }

  /** Starts this far from where it stands, and slides in within a few frames. */
  easeFrom(dx: number, dy: number): this {
    this.slide = { x: dx, y: dy };
    this.update(0);
    return this;
  }

  /** Where the hand of a pose is, seen from the foot. */
  reach(pose: K = this.pose): { x: number; y: number } {
    const p = this.poses[pose];
    return { x: ((p.handX ?? 0.5) - p.footX) * p.w * this.size, y: ((p.handY ?? 0.5) - p.footY) * p.h * this.size };
  }

  /** Where the hand is on the screen now. */
  hand(): { x: number; y: number } {
    const p = this.p;
    const dx = ((p.handX ?? 0.5) - p.footX) * this.img.displayWidth;
    const dy = ((p.handY ?? 0.5) - p.footY) * this.img.displayHeight;
    const r = this.img.rotation;
    return { x: this.img.x + dx * Math.cos(r) - dy * Math.sin(r), y: this.img.y + dx * Math.sin(r) + dy * Math.cos(r) };
  }

  /** Takes a pose standing so that its hand is exactly on a point. */
  handTo(pose: K, x: number, y: number): this {
    const r = this.reach(pose);
    this.x = x - r.x;
    this.y = y - r.y;
    this.slide = { x: 0, y: 0 };
    this.tilt = this.tiltV = this.lean = 0;
    this.set(pose);
    this.planted = true;
    return this;
  }

  /** `squash` below 0 stretches; `tilt` in degrees. */
  kick(squash: number, tilt = 0): void {
    this.squash = squash;
    this.squashV = 0;
    this.tilt = tilt;
    this.tiltV = 0;
  }

  /** A flat black (or white) figure, for the ink picture. */
  ink(on: boolean, color = 0x000000): void {
    this.inked = on;
    if (on) this.img.setTintFill(color);
    else this.shade();
    this.copy();
  }

  private shade(): void {
    const flicker = this.light * (0.92 + 0.08 * Math.sin(this.clock / 61));
    const dark = 0xa79db8;
    const near = mix(dark, this.lightColor, Math.min(1, flicker));
    const far = mix(dark, this.lightColor, Math.min(1, flicker * 0.55));
    const [a, b] = this.lit < 1 ? [mix(0, far, this.lit), mix(0, near, this.lit)] : [far, near];
    this.img.setTint(a, b, a, b);
  }

  update(dt: number): void {
    this.clock += dt;
    // small steps, so a long frame does not throw the spring
    for (let left = Math.min(dt, 100); left > 0; left -= 8) {
      const s = Math.min(8, left) / 1000;
      this.squashV += (-this.squash * 620 - this.squashV * 26) * s;
      this.squash += this.squashV * s;
      this.tiltV += (-this.tilt * 420 - this.tiltV * 22) * s;
      this.tilt += this.tiltV * s;
    }
    const go = Math.exp(-dt / 45);
    this.slide.x *= go;
    this.slide.y *= go;
    // chest and weight go at different paces, so one is always moving when the other turns
    const breath = Math.sin(this.clock / 330) * (this.planted ? 0.6 : 1.7);
    const sway = Math.sin(this.clock / 470) * (this.planted ? 0.4 : 1.5);
    const p = this.p;
    const shakeX = this.tremble ? Math.sin(this.clock * 0.19) * this.tremble : 0;
    this.img.setPosition(this.x + this.slide.x + shakeX + (this.planted ? 0 : sway * 4), this.y + this.slide.y);
    this.img.setScale(
      ((p.w * this.size) / this.img.width) * (1 + this.squash * 0.8 - breath * 0.004),
      ((p.h * this.size) / this.img.height) * (1 - this.squash + breath * 0.011),
    );
    this.img.setAngle(this.tilt + this.lean + sway);
    if (!this.inked) this.shade();
    this.copy();
  }

  private copy(): void {
    this.drawLegs();
    if (!this.top) return;
    const { img, pose, box } = this.top;
    const on = this.pose === pose && this.img.visible;
    img.setVisible(on);
    if (!on) return;
    const me = this.img;
    const fist = this.poses[pose].fist;
    if (box) {
      if (img.texture.key !== me.texture.key) img.setTexture(me.texture.key).setCrop(box.x * me.width, box.y * me.height, box.w * me.width, box.h * me.height);
      img.setOrigin(me.originX, me.originY);
    } else {
      if (!fist || !img.scene.textures.exists(fist.key)) return void img.setVisible(false);
      if (img.texture.key !== fist.key) img.setTexture(fist.key);
      const { w, h } = this.poses[pose];
      img.setOrigin((me.originX * w - fist.x) / fist.w, (me.originY * h - fist.y) / fist.h);
    }
    img.setPosition(me.x, me.y).setScale(me.scaleX, me.scaleY).setAngle(me.angle).setAlpha(me.alpha);
    img.setTint(me.tintTopLeft, me.tintTopRight, me.tintBottomLeft, me.tintBottomRight);
    img.tintFill = me.tintFill;
  }

  private drawLegs(): void {
    if (!this.legs) return;
    const { img, to, tall } = this.legs;
    const me = this.img;
    const line = me.height - 5;
    if (img.texture.key !== me.texture.key) img.setTexture(me.texture.key).setCrop(0, line, me.width * (to[this.pose] ?? 1), 3);
    img.setOrigin(me.originX, line / me.height).setScale(me.scaleX, tall / 3).setAngle(me.angle).setAlpha(me.alpha).setVisible(me.visible);
    // from just inside the picture, along his own lean
    const up = (me.height * me.originY - line) * me.scaleY;
    img.setPosition(me.x + up * Math.sin(me.rotation), me.y - up * Math.cos(me.rotation));
    img.setTint(me.tintBottomLeft, me.tintBottomRight, me.tintBottomLeft, me.tintBottomRight);
    img.tintFill = me.tintFill;
  }
}
