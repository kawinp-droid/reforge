import type Phaser from 'phaser';
import { Actor } from '../fx/Actor';
import { type Point, pushLayers } from '../fx/cinema';
import { PEOPLE } from '../storyPics';

export type Who = keyof typeof PEOPLE;

/** One setting of the camera: layers at different distances, and what lives in them. */
export class Shot {
  readonly root: Phaser.GameObjects.Container;
  private layers: [Phaser.GameObjects.Container, number][] = [];
  private live: ((dt: number) => void)[] = [];
  private bin: { destroy(): void }[] = [];

  constructor(readonly scene: Phaser.Scene, depth: number) {
    this.root = scene.add.container(0, 0).setDepth(depth);
  }

  /** `near` as in `pushLayers`: 1 for the subject, less behind it, more in front. */
  layer(near: number): Phaser.GameObjects.Container {
    const c = this.scene.add.container(0, 0);
    this.root.add(c);
    this.layers.push([c, near]);
    return c;
  }

  /** What `make` puts on the scene goes into a layer, in the order it was made. */
  into<T>(layer: Phaser.GameObjects.Container, make: () => T): T {
    const list = this.scene.children.list;
    const before = new Set(list);
    const made = make();
    const fresh = list.filter(o => !before.has(o)).sort((a, b) => (a as Phaser.GameObjects.Image).depth - (b as Phaser.GameObjects.Image).depth);
    layer.add(fresh);
    return made;
  }

  each(run: (dt: number) => void): void {
    this.live.push(run);
  }

  own(it: { destroy(): void }): void {
    this.bin.push(it);
  }

  /** The camera: the point `focus` stands at `to` on the glass, `zoom` times as big. */
  look(focus: Point, to: Point, zoom: number): void {
    pushLayers(this.layers, focus, to, zoom);
  }

  /** Where a point of a layer is on the glass. */
  glass(layer: Phaser.GameObjects.Container, x: number, y: number): Point {
    return { x: layer.x + x * layer.scaleX, y: layer.y + y * layer.scaleY };
  }

  get on(): boolean {
    return this.root.visible;
  }

  show(on: boolean): this {
    this.root.setVisible(on);
    return this;
  }

  update(dt: number): void {
    if (this.on) for (const run of this.live) run(dt);
  }

  destroy(): void {
    this.live = [];
    for (const it of this.bin) it.destroy();
    this.root.destroy();
  }
}

/** A person of the stories. A change of pose melts over a few frames, and has weight. */
export class Player<K extends Who> {
  readonly actor: Actor<K>;
  private ghosts: { img: Phaser.GameObjects.Image; left: number; ms: number }[] = [];

  constructor(private shot: Shot, private layer: Phaser.GameObjects.Container, poses: readonly K[], size: number, x: number, y: number, legs = 0) {
    const table = Object.fromEntries(poses.map(k => {
      const { key, w, h, footX, footY } = PEOPLE[k];
      return [k, { key, w, h, footX: footX / w, footY: footY / h }];
    })) as Record<K, { key: string; w: number; h: number; footX: number; footY: number }>;
    this.actor = shot.into(layer, () => {
      const actor = new Actor<K>(shot.scene, table, poses[0], size, 0, x, y);
      return legs ? actor.legsOn(legs) : actor;
    });
    shot.each(dt => {
      this.actor.update(dt);
      for (const g of this.ghosts) g.img.setAlpha(Math.max(0, (g.left -= dt) / g.ms));
      this.ghosts = this.ghosts.filter(g => g.left > 0 || void g.img.destroy());
    });
  }

  /** Where a point of a pose's picture (its own pixels) is, seen from the foot. */
  at(pose: K, px: number, py: number): Point {
    const p = PEOPLE[pose];
    return { x: (px - p.footX) * this.actor.size, y: (py - p.footY) * this.actor.size };
  }

  /** `melt`: ms until the old pose is gone; long for a dream. */
  pose(pose: K, x: number, y: number, squash = -0.03, tilt = 0, melt = 66): this {
    const { actor } = this;
    const old = actor.img;
    const ghost = this.shot.scene.add.image(old.x, old.y, old.texture.key).setOrigin(old.originX, old.originY).setScale(old.scaleX, old.scaleY).setAngle(old.angle);
    ghost.setTint(old.tintTopLeft, old.tintTopRight, old.tintBottomLeft, old.tintBottomRight);
    this.layer.addAt(ghost, this.layer.getIndex(old) + 1);
    this.ghosts.push({ img: ghost, left: melt, ms: melt * 1.7 });
    actor.x = x;
    actor.y = y;
    actor.set(pose, true);
    actor.kick(squash, tilt);
    return this;
  }
}
