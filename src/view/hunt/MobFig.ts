import Phaser from 'phaser';
import { HUNT } from '../../core/config';
import type { Mob } from '../../core/hunt';
import { art } from '../art';
import type { Fx } from '../fx/Fx';
import { HUNT_PICS } from '../huntPics';
import type { MobLook } from './looks';
import { piece } from './pieces';

const { sin, max, min, PI } = Math;
const TILT = HUNT.tilt;
/** The fill of the great gauge, made as small as the one over a monster. */
const LONG = 468;
const BAR = 60 / LONG;
const back = (k: number) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;

/** One monster: two pictures, and everything else from how they are moved. */
export class MobFig {
  readonly root: Phaser.GameObjects.Container;
  private shadow: Phaser.GameObjects.Image;
  private body: Phaser.GameObjects.Container;
  private pics: Phaser.GameObjects.Image[];
  private life: Phaser.GameObjects.Container;
  private bar: Phaser.GameObjects.Image;
  private pale: Phaser.GameObjects.Image;
  private time: number;
  private born = 0;
  private struck = 0;
  private strike = 0;
  private shown = 1;
  private lifeFor = 0;
  private facing: number;
  private landed = false;
  /** How it left: thrown along `aim`. */
  private dying: { t: number; vx: number; vy: number; y: number } | null = null;
  readonly h: number;
  boss: boolean;
  /** Its part of the picture's size: the strong one of a floor is larger. */
  private size: number;
  private crown: Phaser.GameObjects.Image[] = [];

  constructor(scene: Phaser.Scene, readonly mob: Mob, pic: string, private look: MobLook, private fx: Fx) {
    this.boss = mob.is === 'boss';
    this.size = look.size * (mob.elite ? HUNT.elite.body : 1);
    this.time = mob.id * 1.7;
    this.facing = mob.face;
    this.shadow = scene.add.image(0, 0, 'fx-dot').setTint(0).setDepth(3);
    this.pics = [1, 2].map(n => {
      const p = HUNT_PICS[`${pic}-${n}`];
      return scene.add.image(0, 0, art(`${pic}-${n}`)).setOrigin(p.footX, p.footY).setVisible(n === 1);
    });
    this.h = HUNT_PICS[`${pic}-1`].h * this.size;
    this.body = scene.add.container(0, 0, this.pics);
    const bar = () => piece(scene, -30, 0, 'fill-boss').setOrigin(0, 0.5).setScale(BAR, 0.24);
    this.pale = bar().setTintFill(0xfff0d0);
    this.bar = bar();
    this.life = scene.add.container(0, 0, [piece(scene, 0, 0, 'mini'), this.pale, this.bar]).setVisible(false);
    this.root = scene.add.container(0, 0, [this.body, this.life]);
    if (mob.elite) {
      // the strong one of the floor: gold light about it and a skull over its head
      const aura = scene.add.image(0, -this.h * 0.45, 'fx-dot').setTint(0xffb020).setBlendMode('ADD').setDisplaySize(this.h * 1.7, this.h * 1.6).setAlpha(0.55);
      const skull = piece(scene, 0, -this.h - 44, 'skull', 0.56).setTint(0xffd060);
      this.root.addAt(aura, 0);
      this.root.add(skull);
      this.crown = [aura, skull];
    }
  }

  /** Where numbers and sparks belong. */
  middle(): { x: number; y: number } {
    return { x: this.root.x, y: this.root.y + this.body.y - this.h * 0.5 };
  }

  hit(): void {
    this.struck = 0.16;
    this.lifeFor = 2.2;
  }

  act(): void {
    this.strike = 0.34;
  }

  die(aim: number): void {
    const v = this.boss ? 60 : 620;
    this.dying = { t: 0, vx: Math.cos(aim) * v, vy: sin(aim) * v * TILT, y: 0 };
    this.life.setVisible(false);
    for (const o of this.crown) o.setVisible(false);
  }

  /** False once it is gone. A big one lets `hero` be seen when he stands behind it. */
  update(dt: number, hero?: { x: number; y: number }): boolean {
    const { mob: m, look } = this;
    this.time += dt * (m.angry ? 1.5 : 1);
    this.born += dt;
    this.struck = max(0, this.struck - dt);
    this.strike = max(0, this.strike - dt);
    const [x, y] = [m.x, m.y * TILT];

    if (this.dying) {
      const d = this.dying;
      d.t += dt;
      const long = this.boss ? 1.15 : 0.34;
      const k = min(1, d.t / long);
      if (this.boss) {
        // shakes itself to pieces where it stands
        this.root.setPosition(x + sin(d.t * 95) * 9 * (1 - k * 0.4), y);
        this.body.setScale(this.facing * -this.size * (1 + k * 0.08), this.size * (1 + k * 0.05));
        this.root.setAlpha(k > 0.8 ? (1 - k) * 5 : 1);
        for (const p of this.pics) sin(d.t * 40) > 0.2 ? p.setTintFill(0xffffff) : p.clearTint();
      } else {
        this.root.setPosition(x + d.vx * d.t, y + d.vy * d.t);
        this.body.setPosition(0, -sin(min(1, k * 1.1) * PI) * 70 - 8).setAngle(d.vx >= 0 ? k * 210 : -k * 210);
        this.body.setScale(this.facing * -this.size * (1 - k * 0.65), this.size * (1 - k * 0.65));
        for (const p of this.pics) k < 0.3 ? p.setTintFill(0xffffff) : p.clearTint();
        this.root.setAlpha(k > 0.7 ? (1 - k) / 0.3 : 1);
      }
      this.shadow.setAlpha(0.35 * (1 - k));
      if (k >= 1) {
        this.destroy();
        return false;
      }
      return true;
    }

    let [up, lean, sx, sy, dx, dy] = [0, 0, 1, 1, 0, 0];
    const t = this.time;
    if (look.gait === 'hop') {
      const k = (t * 1.5) % 1;
      const go = m.moving ? 1 : 0.45;
      const j = k < 0.55 ? sin((k / 0.55) * PI) : 0;
      up = j * 24 * go;
      const flat = k >= 0.55 ? sin(((k - 0.55) / 0.45) * PI) : 0;
      sx = 1 - j * 0.08 * go + flat * 0.13 * go;
      sy = 1 + j * 0.1 * go - flat * 0.15 * go;
    } else if (look.gait === 'gallop') {
      const fast = m.state === 'act' ? 3.4 : 1.5;
      const k = m.moving || m.state === 'act' ? sin(t * fast * 2 * PI) : 0;
      up = Math.abs(k) * 11;
      lean = k * 5;
      sy = 1 + (m.moving ? 0 : sin(t * 3) * 0.02);
    } else if (look.gait === 'fly') {
      up = 46 + sin(t * 5) * 9;
      const beat = sin(t * (m.state === 'act' ? 24 : 13));
      sx = 1 + beat * 0.07;
      sy = 1 - beat * 0.06;
      lean = m.moving ? -6 : sin(t * 2.4) * 4;
    } else if (look.gait === 'float') {
      up = 40 + sin(t * 2.6) * 12;
      lean = sin(t * 1.9) * 5;
    } else if (look.gait === 'sway') {
      lean = sin(t * 2.2) * 4;
      sy = 1 + sin(t * 3.1) * 0.03;
      sx = 2 - sy;
    } else {
      // heavy: from one foot to the other
      const k = sin(t * (this.boss ? 4.4 : 6));
      up = m.moving ? Math.abs(k) * (this.boss ? 9 : 7) : 0;
      lean = m.moving ? k * (this.boss ? 2.6 : 5) : 0;
      sy = 1 + (m.moving ? 0 : sin(t * 2.6) * 0.015);
    }

    let second = this.strike > 0 || m.state === 'act';
    if (m.state === 'wind' && m.move) {
      // draws back, trembling, and swells just before it lets go
      const k = min(1, m.t / m.of);
      if (m.move.kind === 'leap' && k > 0.5) {
        const j = (k - 0.5) * 2;
        up += sin(j * PI) * 260;
        second = true;
        sy = 1.08;
      } else {
        const set = 1 - (1 - min(1, k * 1.6)) ** 2;
        lean += 9 * set;
        dx = -m.face * 10 * set + (k > 0.6 ? sin(t * 70) * 3 : 0);
        sx *= 1 + 0.1 * set;
        sy *= 1 - 0.1 * set;
      }
      const lit = 0.5 + 0.5 * sin(k * k * 34);
      const c = Math.round(255 - 130 * lit * min(1, k * 2));
      this.tint(Phaser.Display.Color.GetColor(255, c, c));
    } else this.tint(m.angry ? 0xffc4b4 : 0xffffff);
    if (this.strike > 0) {
      const k = this.strike / 0.34;
      dx += Math.cos(m.aim) * 26 * k;
      dy += sin(m.aim) * 14 * k;
      lean -= 10 * k;
      sx *= 1 + 0.12 * k;
      sy *= 1 - 0.08 * k;
    }
    if (this.struck > 0) {
      const k = this.struck / 0.16;
      sx *= 1 + 0.16 * k * (this.boss ? 0.35 : 1);
      sy *= 1 - 0.14 * k * (this.boss ? 0.35 : 1);
      if (this.struck > 0.1) this.tint(0xffffff, true);
    }

    // comes in: a boss from above, the others out of a puff of dust
    let grow = 1;
    if (this.boss) {
      const k = min(1, this.born / 0.4);
      up += (1 - k * k) * 900;
      if (k >= 1 && !this.landed) {
        this.landed = true;
        this.fx.impact(x, y, { power: 1.3, palette: { core: 0xffffff, hot: 0xffe0a0, mid: 0xd0a060, deep: 0x6a4020 } });
        this.fx.shockRing(x, y, 420, 0xffe2b0, { squash: TILT });
        this.fx.puffs(x, y, 12, 0xd9c7a8, { width: 130, up: 70, out: 420, size: 1.1, life: 700 });
        this.fx.shake(20);
      }
      sy *= this.landed ? 1 - 0.22 * max(0, 1 - (this.born - 0.4) * 5) : 1;
    } else grow = back(min(1, this.born / 0.32));

    this.facing += (m.face - this.facing) * min(1, dt * 16);
    const turn = Math.abs(this.facing) < 0.25 ? 0.25 * Math.sign(this.facing || 1) : this.facing;
    this.root.setPosition(x + dx, y + dy).setDepth(10 + y / 1000);
    this.body.setPosition(0, -up).setAngle(lean * -m.face).setScale(-turn * this.size * sx * grow, this.size * sy * grow);
    if (this.boss && hero) {
      const hides = hero.y < m.y && (m.y - hero.y) * TILT < this.h * 0.9 && Math.abs(hero.x - m.x) < this.h * 0.62;
      this.body.alpha += ((hides ? 0.6 : 1) - this.body.alpha) * min(1, dt * 9);
    }
    this.pics[0].setVisible(!second);
    this.pics[1].setVisible(second);
    const wide = m.kind.body * 2.7 * look.shadow;
    this.shadow.setPosition(x, y).setDisplaySize(wide * (1 - min(0.5, up / 900)) * grow, wide * 0.4 * grow).setAlpha(up > 200 ? 0.25 : 0.55);

    this.lifeFor -= dt;
    const left = max(0, m.hp / m.max);
    if (this.crown.length) {
      this.crown[0].setY(-up - this.h * 0.45).setAlpha(0.42 + 0.18 * sin(this.time * 4));
      this.crown[1].setY(-up - this.h - 44 + sin(this.time * 3) * 4);
    }
    if (this.boss || (this.lifeFor <= 0 && !m.elite)) this.life.setVisible(false);
    else {
      this.shown += (left - this.shown) * min(1, dt * 9);
      this.life.setVisible(true).setY(-up - this.h - 14);
      this.pale.setCrop(0, 0, LONG * this.shown, 40);
      this.bar.setCrop(0, 0, LONG * left, 40);
    }
    return true;
  }

  private tint(color: number, fill = false): void {
    for (const p of this.pics) fill ? p.setTintFill(color) : color === 0xffffff ? p.clearTint() : p.setTint(color);
  }

  destroy(): void {
    this.root.destroy();
    this.shadow.destroy();
  }
}
