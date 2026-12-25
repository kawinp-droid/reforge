import Phaser from 'phaser';
import type { Special, Weapon } from '../../core/types';
import { t } from '../../i18n';
import { art } from '../../view/art';
import { badge } from '../../view/haggleArt';
import { rays } from '../../view/fx/rays';
import { SPECIAL_LOOKS } from '../../view/specialLooks';
import { Fx } from '../../view/fx/Fx';
import { DULL, paletteOf } from '../../view/fx/palette';
import { type Look, Person, type PersonPose, looseWeapon, poseOf, standBehind, weaponLong } from '../../view/fx/Person';
import { EASE, Timeline } from '../../view/fx/Timeline';
import { stroll } from '../../view/fx/walk';
import { sfx } from '../../view/sound';
import { INK, plate, txt } from '../../view/ui';
import { counter } from './counter';

/** `gift`: an order handed over, and the material that comes with the pay. */
export interface Sold { weapon: Weapon; price: number; chance: number | null; gift?: string }

const WHO = 2;
const TOP = 6; // light and pieces, over the counter
const now = (): number => performance.now();

/** One gold coin, seen from the front. */
export function coinTexture(scene: Phaser.Scene): string {
  const key = 'shop-coin';
  if (scene.textures.exists(key)) return key;
  const g = scene.make.graphics({}, false);
  g.fillStyle(0x3a2208).fillCircle(40, 40, 39);
  g.fillStyle(0xd98f1c).fillCircle(40, 40, 34);
  g.fillStyle(0xffcf4a).fillCircle(38, 37, 30);
  g.lineStyle(4, 0xb8740f).strokeCircle(39, 39, 20);
  g.fillStyle(0xb8740f).fillPoints([[39, 25], [50, 39], [39, 53], [28, 39]].map(([x, y]) => new Phaser.Math.Vector2(x, y)), true);
  g.fillStyle(0xfff3b8, 0.9).fillEllipse(24, 22, 14, 8);
  g.generateTexture(key, 80, 80).destroy();
  return key;
}

/** The coins of the top strip. */
const PURSE = { x: 46, y: 48 };
const DOOR_X = 124;

/** The place in front of the counter: who comes, what they do with a weapon, how they go. */
export class ShopStage {
  readonly fx: Fx;
  readonly play = new Timeline();
  person: Person | null = null;
  /** Something is being shown that the save already holds. */
  busy = false;
  private wood: Phaser.GameObjects.Image;
  private light: Phaser.GameObjects.Image;
  private loose = new Set<Phaser.GameObjects.GameObject & { destroy(): void }>();
  private last = performance.now();
  private near = 0;
  /** What surrounds a special customer while they stand here. */
  private halo: { glow: Phaser.GameObjects.Image; turn: Phaser.GameObjects.Image; mark: Phaser.GameObjects.Container } | null = null;

  /** `line`: the far edge of the counter; `foot`: where the trip list begins. */
  constructor(private scene: Phaser.Scene, readonly line: number, private foot: number) {
    this.fx = new Fx(scene, TOP, 1.5);
    this.wood = counter(scene, line, foot - line + 1, 3);
    this.light = scene.add.image(DOOR_X, line - 250, 'fx-dot').setDisplaySize(420, 760).setTint(0xcfeaff).setBlendMode('ADD').setAlpha(0).setDepth(1);
    scene.children.sort('depth');
  }

  update(): void {
    const now = performance.now();
    const dt = Math.min(50, now - this.last);
    this.last = now;
    const seen = this.fx.update(dt);
    this.play.update(seen);
    this.person?.update(seen);
    if (this.halo && this.person) this.hang(this.halo, this.person);
  }

  private hang({ glow, turn, mark }: NonNullable<ShopStage['halo']>, who: Person): void {
    const f = who.face();
    const head = who.pic.head * who.size;
    glow.setPosition(f.x, f.y + head * 0.7);
    turn.setPosition(f.x, f.y + head * 0.3).setAngle(this.fx.calm ? 0 : now() / 260);
    mark.setPosition(Math.min(640, f.x + head * 1.05), f.y - head * 0.25 + (this.fx.calm ? 0 : Math.sin(now() / 420) * 6));
  }

  private unhalo(): void {
    if (!this.halo) return;
    for (const o of Object.values(this.halo)) this.drop(o);
    this.halo = null;
  }

  /**
   * Someone special: their own light on them, a turning glow behind and their emblem beside the head. With `walk`,
   * a beam at the door and a banner with `title` across the shop.
   */
  special(kind: Special, walk: boolean, title: string, sub: string): void {
    const who = this.person;
    if (!who) return;
    const look = SPECIAL_LOOKS[kind];
    [who.left, who.right] = look.light;
    const glow = this.keep(this.scene.add.image(0, 0, 'fx-dot').setDisplaySize(620, 720).setTint(look.aura).setBlendMode('ADD').setAlpha(0.45).setDepth(1.1));
    const turn = this.keep(rays(this.scene, 0, 0, 760, look.aura, 1.2).setAlpha(0.4));
    const mark = this.keep(badge(this.scene, 0, 0, 92, look.emblem).setDepth(TOP - 3));
    this.halo = { glow, turn, mark };
    this.hang(this.halo, who);
    if (!walk) return;
    sfx('success');
    this.fx.flash(look.aura, 0.5, 260);
    const y = this.line - 130;
    const banner = this.keep(this.scene.add.container(360, y).setDepth(65));
    const name = txt(this.scene, 40, -20, title, 52, INK.gold, { weight: 700, stroke: true });
    name.setScale(Math.min(1, 500 / name.width));
    banner.add([
      this.scene.add.rectangle(0, 0, 760, 190, look.aura, 0.28).setBlendMode('ADD'),
      plate(this.scene, 0, 0, 704, 156, 'gold'),
      badge(this.scene, -262, 0, 132, look.emblem),
      name,
      txt(this.scene, 40, 40, sub, 30, INK.cream, { weight: 600, stroke: true }),
    ]);
    this.play.span(0, 240, k => banner.setX(360 - 760 * (1 - k)), EASE.back);
    this.play.show(150, () => {
      sfx('impact');
      this.fx.shake(6);
      this.fx.embers(360, y + 90, 26, { core: 0xffffff, hot: look.aura, mid: look.aura, deep: look.aura }, 320, 320);
    });
    this.play.span(1150, 170, k => banner.setX(360 + 760 * k).setAlpha(1 - k * 0.5), EASE.fall);
    this.play.at(1321, () => this.drop(banner));
  }

  /** Gone already, with nothing to show: the sheet over the shop showed it. */
  vanish(): void {
    this.clear();
  }

  /** To the end of whatever is being shown. */
  skip(): void {
    if (!this.play.done) this.play.skip();
  }

  private keep<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.loose.add(o);
    return o;
  }

  private drop(o: Phaser.GameObjects.GameObject): void {
    this.loose.delete(o);
    o.destroy();
  }

  clear(): void {
    this.play.clear();
    for (const o of this.loose) o.destroy();
    this.loose.clear();
    this.person?.destroy();
    this.person = null;
    this.halo = null;
    this.busy = false;
  }

  private ink = (on: boolean): void => {
    this.person?.fill(on ? 0x000000 : null);
    if (on) this.wood.setTintFill(0x000000);
    else this.wood.clearTint();
  };

  private place(look: Look, pose: PersonPose, top: number, most: number, weapon?: Weapon): { x: number; y: number; size: number } {
    return standBehind(this.scene, look, pose, { top, line: this.line, foot: this.foot, most }, weapon);
  }

  // ---- coming in ----

  /** `walk`: from the door; otherwise they are here already. `ready` when they stand at the counter. */
  greet(look: Look, walk: boolean, top: number, ready: () => void): void {
    this.clear();
    this.near = top;
    const to = this.place(look, 'ask', top, 0.98);
    const who = (this.person = new Person(this.scene, look, 'ask', WHO, to.x, to.y, to.size));
    if (!walk || this.fx.calm) {
      ready();
      return;
    }
    sfx('door');
    who.x = DOOR_X;
    who.size = to.size * 0.56;
    who.fill(0x1c1626);
    this.play.span(0, 420, k => this.light.setAlpha(0.95 * (1 - k)), EASE.out);
    this.play.at(70, () => who.fill(null));
    // turned the way they walk, and round to the front on arriving
    who.flip = this.facesLeft(who) ? -1 : 1;
    stroll(this.play, who, {
      from: { x: DOOR_X, size: to.size * 0.56 }, to, delay: 40, steps: [[160, 0.42], [170, 0.37], [195, 0.21]],
      onStep: i => i < 2 && this.dust(who),
    });
    this.play.at(40 + 525, () => {
      who.flip = 1;
      who.kick(0.075, 3);
      this.play.span(0, 90, k => (who.x = to.x + 9 * k), EASE.out);
      this.play.span(90, 170, k => (who.x = to.x + 9 * (1 - k)), EASE.soft);
      this.fx.puffs(to.x, this.line + 4, 4, 0xd8c8b4, { width: 90, up: 50, out: 260, size: 0.55, life: 420, alpha: 0.6 });
      this.fx.shake(3);
    });
    this.play.at(40 + 525 + 60, () => {
      who.gesture('nod');
      ready();
    });
  }

  private dust(who: Person): void {
    this.fx.puffs(who.x, this.line + 2, 2, 0xc9b9a6, { width: 34, up: 40, out: 120, size: 0.36, life: 320, alpha: 0.5 });
  }

  /** Another pose where they stand, placed as that picture needs. */
  strike(pose: PersonPose, top: number): void {
    const who = this.person;
    if (!who) return;
    const to = this.place(who.look, pose, top, who.size);
    who.set(pose);
    Object.assign(who, to, { lean: 0 });
  }

  // ---- a sale ----

  sale(sold: Sold, done: () => void): void {
    const who = this.person;
    if (!who) return done();
    this.settle(who);
    who.still = true;
    this.busy = true;
    const { weapon, chance } = sold;
    const villager = 'villager' in who.look;
    const good = chance === null || chance >= 0.7;
    const bad = chance !== null && chance < 0.45;
    const p = paletteOf(weapon.element);
    const pose: PersonPose = sold.gift ? 'win' : villager ? 'happy' : 'ready';
    const to = this.place(who.look, pose, Math.min(this.near, this.line - 430), 1.08, weapon);
    const long = weaponLong(weapon) * to.size;

    // over the counter, turning, growing smaller as it goes away from us
    const probe = new Person(this.scene, who.look, pose, 0, to.x, to.y, to.size).hold(weapon);
    const hand = probe.hand();
    const tip = probe.tip();
    const mirrored = probe.mirrored;
    probe.destroy();
    const turn = Phaser.Math.RadToDeg(Math.atan2(tip.x - hand.x, hand.y - tip.y));
    const pic = this.keep(looseWeapon(this.scene, weapon, to.size, turn, TOP + 1, mirrored));
    const held = pic.angle;
    const scale = pic.scale;
    const start = { x: 360 + (hand.x < 360 ? 210 : -210), y: this.foot + 60 };
    const via = { x: start.x, y: Math.min(hand.y - 150, this.line - 330) };
    const spin = (hand.x < 360 ? -1 : 1) * (bad ? 360 : 720);
    let was: [number, number] = [start.x, start.y];
    const FLY = 250;
    sfx('whoosh');
    this.play.span(0, FLY, k => {
      const at = (a: number, b: number, c: number) => (1 - k) ** 2 * a + 2 * k * (1 - k) * b + k * k * c;
      const now: [number, number] = [at(start.x, via.x, hand.x), at(start.y, via.y, hand.y)];
      pic.setPosition(...now).setAngle(held - spin * (1 - k)).setScale(scale * (1.75 - 0.75 * k));
      this.fx.smear(was, [(was[0] + now[0]) / 2, (was[1] + now[1]) / 2], now, 60 * to.size, p, 120);
      was = now;
    });
    // they see it coming
    who.kick(0.05, hand.x < 360 ? 4 : -4);
    this.play.span(0, FLY, k => (who.lean = (hand.x < 360 ? 5 : -5) * Math.sin(k * Math.PI)));

    this.play.at(FLY, () => {
      this.drop(pic);
      who.set(pose).hold(weapon);
      Object.assign(who, to, { lean: 0 });
      who.kick(bad ? 0.17 : -0.13, (hand.x < 360 ? -1 : 1) * (bad ? 13 : 7));
    });
    this.play.show(FLY, () => {
      sfx(bad ? 'clang' : 'impact');
      this.fx.impact(hand.x, hand.y, { power: bad ? 0.34 : good ? 1 : 0.62, palette: bad ? DULL : p, ink: good ? this.ink : undefined });
      if (bad) this.fx.puffs(who.x, this.line + 4, 5, 0xb9aa9a, { width: 110, up: 40, out: 240, size: 0.6, life: 480, alpha: 0.7 });
    });
    // a hop of joy, or a proud showing of it; shoulders down when it is not what they hoped
    this.play.show(FLY + 120, () => void who.gesture(bad ? 'slump' : villager || sold.gift ? 'hop' : 'proud'));
    if (bad) {
      // too much for them, or too little for where they go: it drags the arm down, they right it, not quite sure
      this.play.span(FLY + 40, 420, k => {
        who.lean = Math.sin(k * Math.PI * 3) * 6 * (1 - k);
        who.y = to.y + 16 * Math.sin(k * Math.PI);
      });
    } else {
      this.play.show(FLY + 170, () => {
        const end = who.tip();
        if (good) {
          sfx('slash');
          this.fx.speedLines(who.face().x, who.face().y, p.hot, 260);
          this.fx.embers(who.x, this.line, 12, p, 200, 420);
          if (villager) this.fx.shockRing(who.face().x, who.face().y, 260, p.hot, { life: 360 });
        }
        this.fx.shockRing(end.x, end.y, good ? 120 : 70, p.core, { life: 240, from: 4 });
        this.fx.sparks(end.x, end.y, good ? 18 : 9, p, { spread: 360, speed: 620, size: 0.5, gravity: 200, life: 340 });
        who.kick(-0.06);
      });
      // light runs along the blade
      const glint = this.keep(this.scene.add.image(0, 0, 'fx-burst').setTint(p.core).setBlendMode('ADD').setDepth(TOP + 1).setVisible(false));
      this.play.span(FLY + 90, 200, k => {
        const a = who.hand();
        const b = who.tip();
        glint.setVisible(k < 1).setPosition(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k).setScale((0.12 + 0.3 * k) * (long / 200)).setRotation(k * 2);
      });
      this.play.at(FLY + 291, () => this.drop(glint));
    }
    this.coins(sold.price, FLY + 90, who);
    if (sold.gift) this.gift(sold.gift, FLY + 90, who);
    this.leave(who, FLY + (bad ? 480 : 440), !bad);
    this.play.at(FLY + (bad ? 480 + 520 : 440 + 370), () => this.finish(done));
  }

  /** An order taken: a nod, and off they go. */
  bye(done: () => void): void {
    const who = this.person;
    if (!who) return done();
    this.settle(who);
    this.busy = true;
    who.gesture('nod');
    this.leave(who, 260, false);
    this.play.at(260 + 520, () => this.finish(done));
  }

  /** The extra material jumps up where it can be seen, then drops into the stock sign. */
  private gift(id: string, at: number, who: Person): void {
    this.play.show(at, () => {
      const c = who.chest();
      const up = { x: this.scene.scale.width - 120, y: this.line - 330 };
      const stock = { x: this.scene.scale.width * 0.625, y: this.scene.scale.height - 80 };
      const pic = this.keep(this.scene.add.image(c.x, c.y, art(`mat-${id}`)).setDepth(62));
      const size = 120 / Math.max(pic.width, pic.height);
      const word = this.keep(txt(this.scene, up.x, up.y + 80, `+1 ${t(`mat.${id}`)}`, 30, INK.gold, { weight: 700, stroke: true }).setDepth(62).setScale(0));
      this.play.span(0, 190, k => pic.setPosition(c.x + (up.x - c.x) * k, c.y + (up.y - c.y) * k).setScale(size * (0.5 + 0.5 * k)), EASE.back);
      this.play.span(150, 140, k => word.setScale(k), EASE.back);
      this.play.span(330, 220, k => {
        pic.setPosition(up.x + (stock.x - up.x) * k, up.y + (stock.y - up.y) * k).setScale(size * (1 - 0.6 * k));
        word.setAlpha(1 - k);
      }, EASE.fast);
      this.play.at(551, () => {
        this.drop(pic);
        this.drop(word);
        this.fx.shockRing(stock.x, stock.y, 90, 0xffd45a, { life: 200, from: 10 });
      });
    });
  }

  /** Whoever is in the middle of something stands where that would have ended. */
  private settle(who: Person): void {
    this.play.skip();
    who.rest();
    who.lean = 0;
  }

  private finish(done: () => void): void {
    this.clear();
    done();
  }

  /** Turns to the door and goes: a dash, or slowly. */
  private leave(who: Person, at: number, brisk: boolean, left?: boolean): void {
    let from = { x: 0, size: 1 };
    this.play.at(at, () => {
      this.unhalo();
      from = { x: who.x, size: who.size };
      who.still = true;
      if (brisk) who.rest();
      who.flip = (left ?? this.facesLeft(who)) ? 1 : -1;
      who.kick(0.09, brisk ? 8 : 2);
    });
    if (brisk) {
      this.play.span(at, 100, k => (who.lean = 7 * k), EASE.out);
      this.play.show(at + 100, () => {
        sfx('whoosh');
        this.fx.puffs(who.x + 40, this.line + 4, 5, 0xd8c8b4, { width: 60, up: 60, out: 220, size: 0.6, life: 400, alpha: 0.7 });
        const c = who.chest();
        for (const dy of [-120, 0, 90]) this.fx.smear([c.x + 60, c.y + dy], [(c.x + DOOR_X) / 2, c.y + dy], [DOOR_X, c.y + dy + 60], 26, paletteOf(null), 200);
      });
      this.play.span(at + 100, 250, k => {
        who.x = from.x + (DOOR_X - 40 - from.x) * k;
        who.size = from.size * (1 - 0.5 * k);
        who.lean = 7 - 20 * k;
        // two quick bounds, the weapon swinging
        who.lift = this.fx.calm ? 0 : Math.abs(Math.sin(k * Math.PI * 2)) * 44 * who.size;
        who.swing = Math.sin(k * Math.PI * 4);
      }, EASE.fall);
    } else {
      this.play.at(at + 60, () => {
        // whoever is downhearted drags their feet
        const tired = who.pose === 'sad';
        stroll(this.play, who, {
          from, to: { x: DOOR_X - 20, size: from.size * 0.52 }, steps: [[140, 0.25], [140, 0.35], [155, 0.4]],
          hop: tired ? 14 : 30, tilt: tired ? 2.5 : 4.5, onStep: () => this.dust(who),
        });
        this.play.span(300, 135, k => who.box.setAlpha(1 - 0.6 * k));
      });
    }
    this.play.span(at + (brisk ? 250 : 380), 120, k => this.light.setAlpha(0.8 * Math.sin(Math.min(1, k) * Math.PI)));
  }

  private facesLeft(who: Person): boolean {
    return who.pic.faceX < who.pic.footX;
  }

  /** The price jumps out of their purse and into ours. */
  private coins(price: number, at: number, who: Person): void {
    const n = Phaser.Math.Clamp(Math.round(price / 14), 6, 14);
    const key = coinTexture(this.scene);
    this.play.show(at, () => {
      sfx('coin');
      const c = who.chest();
      const from = { x: c.x, y: Math.min(c.y + 60, this.line - 20) };
      this.fx.sparks(from.x, from.y, 12, paletteOf(null), { spread: 120, speed: 700, size: 0.4, life: 300 });
      for (let i = 0; i < n; i++) {
        const coin = this.keep(this.scene.add.image(from.x, from.y, key).setDepth(60).setVisible(false));
        const size = 0.5;
        // to both sides, so the face stays free
        const side = i % 2 ? 1 : -1;
        const out = { x: Phaser.Math.Clamp(from.x + side * (120 + Math.random() * 170), 30, 690), y: from.y - 10 - Math.random() * 190 };
        const wait = i * 13;
        const turn = Math.random() * 6;
        this.play.span(wait, 210, k => {
          const up = EASE.out(k);
          coin.setVisible(true).setPosition(from.x + (out.x - from.x) * up, from.y + (out.y - from.y) * up).setScale(size * Math.cos(turn + k * 9), size);
        });
        this.play.span(wait + 211, 230, k => {
          coin.setPosition(out.x + (PURSE.x - out.x) * k, out.y + (PURSE.y - out.y) * k - Math.sin(k * Math.PI) * 60).setScale(size * Math.cos(turn + 9 + k * 7), size);
        }, EASE.fast);
        this.play.at(wait + 442, () => {
          this.drop(coin);
          if (i % 4 === 0) this.fx.shockRing(PURSE.x, PURSE.y, 70, 0xffd45a, { life: 200, from: 10 });
        });
      }
      const more = this.keep(txt(this.scene, 116, 128, `+${price.toLocaleString('en-US')}`, 40, INK.gold, { weight: 700, stroke: true }).setDepth(61).setScale(0));
      this.play.span(400, 160, k => more.setScale(k), EASE.back);
      this.play.span(620, 240, k => more.setPosition(116, 128 - 30 * k).setAlpha(1 - k * k), EASE.fall);
    });
  }

  // ---- no sale ----

  refuse(done: () => void): void {
    const who = this.person;
    if (!who) return done();
    this.settle(who);
    who.still = true;
    this.busy = true;
    let y = who.y;
    const away = this.facesLeft(who);
    // the adventurers hang their heads; villagers have no such picture
    const sad = poseOf(who.look, 'sad');
    const droops = !!sad && this.scene.textures.exists(sad.key);
    // long enough to be seen
    const goes = droops ? 900 : 430;
    // a breath held, then let go: the shoulders come down
    this.play.span(0, 90, k => (who.y = y - 8 * k), EASE.out);
    this.play.span(91, 200, k => {
      who.y = y - 8 + 34 * k;
      who.lean = 4 * k * (away ? -1 : 1);
    }, EASE.fall);
    this.play.at(200, () => {
      if (droops) {
        // the same scale, with the face where it was
        const was = who.pic;
        who.hold(null).set('sad');
        const now = who.pic;
        who.x += ((was.faceX - was.footX) * was.w - (now.faceX - now.footX) * now.w) * who.size;
        y += ((1 - now.faceY) * now.h - (1 - was.faceY) * was.h) * who.size;
        who.y = y + 26;
      }
      who.kick(0.07);
      who.gesture('slump');
      who.left = 0x9d94ab;
      who.right = 0xb0a5b4;
      who.breath = 1.6;
    });
    this.play.show(230, () => {
      const f = who.face();
      this.fx.puffs(f.x + 40, f.y + 60, 2, 0xe8e4f0, { width: 12, up: 26, out: 60, size: 0.34, life: 520, alpha: 0.6 });
    });
    this.leave(who, goes, false, away);
    this.play.at(goes + 520, () => this.finish(done));
  }
}
