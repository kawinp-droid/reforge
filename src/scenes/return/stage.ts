import Phaser from 'phaser';
import type { Return, Weapon } from '../../core/types';
import { art, fit } from '../../view/art';
import { Fx } from '../../view/fx/Fx';
import { cutIn } from '../../view/fx/cutIn';
import { DULL, type Palette, css, paletteOf } from '../../view/fx/palette';
import { Person, looseWeapon, poseOf, standBehind } from '../../view/fx/Person';
import { rays } from '../../view/fx/rays';
import { paint } from '../../view/fx/textures';
import { EASE, Timeline } from '../../view/fx/Timeline';
import { stroll } from '../../view/fx/walk';
import { WEAPON_GRIP } from '../../view/poses';
import { sfx } from '../../view/sound';
import { counter } from '../shop/counter';
import { Door, SKY } from './door';

const WHO = 2;
const COUNTER = 3;
const TOP = 7; // light and pieces: over the words on the counter
const COLD: Palette = { core: 0xe6f0ff, hot: 0xa9c4f0, mid: 0x5a78b8, deep: 0x1c2a52 };
/** Almost black: the shape against the light. Lit from here, the real picture comes up under it. */
const SHAPE = 0x0b070c;

/** The doorway, the counter, and who comes through. What it says and what it costs is the scene's. */
export class ReturnStage {
  readonly fx: Fx;
  readonly play = new Timeline();
  readonly door: Door;
  readonly line: number;
  private who: Person;
  private wood: Phaser.GameObjects.Image;
  private sun: Phaser.GameObjects.Image | null = null;
  private bag: Phaser.GameObjects.Image | null = null;
  private walkTo: { x: number; y: number; size: number };
  private idle: ((dt: number) => void) | null = null;

  constructor(private scene: Phaser.Scene, private entry: Return) {
    const { height } = scene.scale;
    this.line = height - 570;
    this.fx = new Fx(scene, TOP, 1.5);
    this.door = new Door(scene, this.line);
    this.wood = counter(scene, this.line, 570, COUNTER, 0.72);
    const look = { adventurer: entry.adventurer.look };
    this.walkTo = standBehind(scene, look, 'stand', { ...this.room, most: 0.86 });
    this.who = new Person(scene, look, 'stand', WHO, 360, this.walkTo.y, this.walkTo.size * 0.66).fill(SHAPE);
    this.who.box.setVisible(false);
    scene.children.sort('depth');
  }

  private get room() {
    return { top: 132, line: this.line, foot: this.line + 420, most: 1.1 };
  }

  get weapon(): Weapon | null {
    return this.entry.adventurer.weapon;
  }

  /** Returns how far the picture moved on. */
  update(dt: number): number {
    const seen = this.fx.update(dt);
    this.play.update(seen);
    this.who.update(seen);
    this.door.update(seen);
    this.idle?.(seen);
    if (this.sun) this.sun.rotation += seen / 5200;
    return seen;
  }

  private ink = (on: boolean): void => {
    this.who.fill(on ? 0x000000 : null);
    if (on) this.wood.setTintFill(0x000000);
    else this.wood.clearTint();
    this.sun?.setVisible(!on);
  };

  private light(left: number, right: number): void {
    this.who.left = left;
    this.who.right = right;
  }

  // ---- the same for everyone ----

  /** Two blows on the shut door, a breath, and it flies open. */
  knock(): void {
    const { play, door, fx } = this;
    const lintel = door.top + 40;
    sfx('knock');
    for (const [at, hard] of [[30, 9], [210, 14]] as const) {
      play.at(at, () => (door.jolt = hard));
      play.show(at, () => {
        fx.shake(hard * 0.45);
        fx.puffs(360, lintel, 3, 0xa8968a, { width: 170, up: -70, out: 30, size: 0.34, life: 520, alpha: 0.5 });
        fx.shards(360 + (Math.random() - 0.5) * 240, door.top + 90, 4, 0x6d5a4c, 170);
      });
    }
    // whoever it is leans on the door: the light under it swells
    play.span(300, 170, k => (door.gap = 0.35 + 0.65 * k), EASE.fall);
    play.at(470, () => {
      sfx('door');
      this.who.box.setVisible(true);
      this.who.x = 360;
    });
    play.span(470, 130, k => (door.open = 1.04 * k), EASE.out);
    play.span(600, 120, k => (door.open = 1.04 - 0.13 * Math.sin(k * Math.PI) - 0.04 * k));
    play.show(500, () => {
      fx.flash(0xfff0cc, 0.5, 260);
      fx.punch(360, this.line - 220, 0.045);
      fx.shake(11);
      for (const x of [140, 580]) {
        fx.puffs(x, door.foot - 10, 4, 0xcdbba6, { width: 60, up: 70, out: 260, size: 0.62, life: 520, alpha: 0.6 });
        fx.sparks(x, door.top + 260, 7, paletteOf(null), { angle: x < 360 ? 0 : 180, spread: 110, speed: 640, size: 0.4, life: 300 });
      }
      fx.embers(360, this.line, 12, paletteOf(null), 380, 300);
    });
  }

  /** Three steps in, black against the light, and stops. A breath in which it could still be anything. */
  approach(): void {
    const { play, who, fx } = this;
    const to = this.walkTo;
    stroll(play, who, {
      from: { x: who.x, size: who.size }, to, delay: 20, steps: [[200, 0.4], [220, 0.36], [255, 0.24]], hop: 24, tilt: 3,
      onStep: i => {
        fx.shake(i === 2 ? 4 : 2);
        fx.puffs(who.x, this.line + 2, i === 2 ? 4 : 2, 0xcdbba6, { width: 60, up: 40, out: 190, size: 0.46, life: 420, alpha: 0.45 });
      },
    });
    // the picture leans in to see
    play.span(500, 420, k => (fx.hold = 0.035 * k), EASE.soft);
  }

  // ---- home and well ----

  /** A find or a blade worth a closer look: their face comes first. */
  private band(words: string, p: Palette): void {
    const pic = poseOf(this.who.look, 'win')!;
    if (!this.scene.textures.exists(pic.key)) return;
    const key = paint(this.scene, `fx-face-${pic.key}-${p.hot}`, 720, 300, ctx => {
      const g = ctx.createLinearGradient(0, 0, 720, 300);
      g.addColorStop(0, css(p.deep));
      g.addColorStop(0.55, css(p.mid));
      g.addColorStop(1, css(p.hot));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 720, 300);
      const k = 400 / pic.head;
      const img = this.scene.textures.get(pic.key).getSourceImage() as HTMLImageElement;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 250 - pic.faceX * pic.w * k, 158 - pic.faceY * pic.h * k, pic.w * k, pic.h * k);
    });
    cutIn(this.scene, key, this.line - 260, p, words, 640, 30);
  }

  /** How long `win` takes until the words may come. */
  win(big: boolean, name: string): number {
    const { play, who, fx, door, weapon } = this;
    const p = paletteOf(weapon?.element ?? null);
    const to = standBehind(this.scene, who.look, 'win', { ...this.room, tipTop: 118 }, weapon);
    const wait = big && !fx.calm ? 640 : 0;
    const LIFT = wait + 150;
    if (wait) {
      sfx('cutin');
      this.band(name, p);
    }
    // down first
    const y = who.y;
    play.span(wait, 150, k => {
      who.y = y + 46 * k;
      who.lean = -5 * k;
    }, EASE.out);
    door.become(SKY.gold);
    play.at(LIFT, () => {
      who.fill(null).set('win').hold(weapon);
      Object.assign(who, { x: to.x, size: to.size, lean: 0 });
      this.light(0xffe9c8, 0xfff1da);
      who.kick(-0.2, -7);
      who.gesture('proud');
      fx.hold = 0;
      const c = who.chest();
      this.sun = rays(this.scene, 360, c.y - 60, 1250, 0xffcf70, 0.9).setAlpha(0.45);
    });
    play.span(LIFT, 170, k => (who.y = to.y + 46 * (1 - k)), EASE.back);
    play.span(LIFT, 200, k => door.turn(k));
    play.show(LIFT, () => {
      sfx('success');
      // on the leaping fist, a little towards where it settles
      who.update(0);
      const now = who.hand();
      const rest = who.reach('win');
      fx.impact(now.x + (rest.x - now.x) * 0.2, now.y + (rest.y - who.y + to.y - now.y) * 0.2, { power: big ? 1.4 : 1.05, palette: p, ink: this.ink });
      fx.embers(360, this.line, 16, p, 520, 460);
    });
    // light runs up the blade and stands at its end
    play.show(LIFT + 190, () => {
      if (!weapon) return;
      const end = who.tip();
      sfx('slash');
      fx.shockRing(end.x, end.y, 150, p.core, { life: 300, from: 4 });
      fx.sparks(end.x, end.y, 20, p, { spread: 360, speed: 700, size: 0.5, gravity: 240, life: 420 });
      fx.speedLines(end.x, end.y, p.hot, 220);
      who.kick(-0.05, 2);
    });
    let next = 700;
    // full of it: every little while, two bouncing steps
    let bounce = LIFT + 900;
    this.idle = dt => {
      if ((bounce -= dt) <= 0) {
        bounce = 2300;
        who.gesture('hop', 2);
      }
      if ((next -= dt) > 0) return;
      next = 520;
      fx.embers(360, this.line, 3, p, 560, 300);
    };
    return LIFT + 150;
  }

  // ---- hurt ----

  /** The light goes cold and it is raining. Two uneven steps, and the counter holds them up. */
  hurt(): void {
    const { play, who, fx, door } = this;
    const to = standBehind(this.scene, who.look, 'hurt', { ...this.room, most: 0.96 });
    const from = { x: who.x, size: who.size };
    door.become(SKY.rain);
    play.span(0, 620, k => {
      door.turn(k);
      door.rain = k;
    }, EASE.soft);
    play.span(0, 300, k => (fx.hold = 0.035 * (1 - k)), EASE.soft);
    play.at(120, () => {
      who.set('hurt').fill(null);
      this.light(SHAPE, SHAPE);
      who.kick(0.07, 7);
      who.breath = 2.1;
      sfx('injured');
    });
    // the real picture comes up out of the shape as the light changes
    play.span(180, 720, k => {
      const at = (a: number, b: number) => Math.round(a + (b - a) * k);
      this.light((at(11, 156) << 16) | (at(7, 176) << 8) | at(12, 216), (at(11, 214) << 16) | (at(7, 208) << 8) | at(12, 214));
    }, EASE.soft);
    play.span(160, 330, k => {
      who.x = from.x + (to.x + 34 - from.x) * EASE.soft(k);
      who.size = from.size + (to.size - from.size) * 0.6 * k;
      who.y = to.y + 14 * Math.sin(k * Math.PI);
      who.lean = 9 * Math.sin(k * Math.PI * 0.8);
      // hurried off the bad leg
      who.walking = true;
      who.lift = 6 * Math.sin(k * Math.PI);
    });
    play.span(500, 380, k => {
      const lean0 = 9 * Math.sin(Math.PI * 0.8);
      who.x = to.x + 34 * (1 - EASE.soft(k));
      who.size = from.size + (to.size - from.size) * (0.6 + 0.4 * k);
      who.y = to.y + 26 * Math.sin(k * Math.PI);
      who.lean = lean0 * (1 - k) - 6 * Math.sin(k * Math.PI);
      // then up over the good one, and down hard
      who.lift = k < 1 ? 30 * Math.sin(k ** 1.6 * Math.PI) : 0;
      who.walking = k < 1;
    });
    play.show(490, () => {
      who.kick(0.05, -4);
      fx.puffs(who.x, this.line + 2, 2, 0x9fb0c8, { width: 60, up: 24, out: 120, size: 0.4, life: 420, alpha: 0.4 });
    });
    play.show(880, () => {
      who.kick(0.09, 3);
      fx.shake(5);
      fx.puffs(who.x, this.line + 4, 4, 0x9fb0c8, { width: 120, up: 24, out: 190, size: 0.46, life: 460, alpha: 0.4 });
      // rain shaken off
      const c = who.chest();
      fx.sparks(c.x, c.y - 60, 10, COLD, { angle: -90, spread: 220, speed: 260, size: 0.26, gravity: 900, life: 420 });
    });
    play.at(890, () => {
      who.breath = 1.7;
      who.gesture('slump');
    });
    // now and then the wound catches them
    let wince = 3200;
    this.idle = dt => {
      if ((wince -= dt) > 0) return;
      wince = 3400;
      who.gesture('flinch');
      play.at(430, () => void who.gesture('slump'));
    };
  }

  // ---- not coming back ----

  /** The shape comes apart into small lights, from the head down. Then only the doorway, and night. */
  lost(): void {
    const { play, who, fx, door } = this;
    who.still = true;
    sfx('farewell');
    play.span(0, 500, k => (fx.hold = 0.035 * (1 - k)), EASE.soft);
    door.become(SKY.night);
    play.span(100, 1500, k => door.turn(k), EASE.soft);
    let last = 0;
    play.span(260, 1250, k => {
      const y = who.erase(k);
      who.breath = 0.3;
      if (k - last > 0.016 && k < 0.98) {
        last = k;
        const wide = 60 + 190 * Math.min(1, k * 1.7);
        fx.embers(who.x, Math.min(y, this.line) + 6, 5, COLD, wide * who.size * 1.5, 110);
      }
    }, EASE.soft);
    play.at(1511, () => who.box.setVisible(false));
    // the wind takes the door, not all the way
    const open = door.open;
    play.span(900, 1500, k => (door.open = open - 0.32 * k), EASE.soft);
    let t = 0;
    this.idle = dt => {
      t += dt;
      if (t > 2600) door.open = open - 0.32 + 0.025 * Math.sin((t - 2600) / 900);
    };
  }

  // ---- on the counter ----

  /** Their weapon laid down flat, across the boards. */
  lay(y: number, quiet: boolean): void {
    const { weapon, play, fx } = this;
    if (!weapon) return;
    const pic = looseWeapon(this.scene, weapon, 0.92, 84, 5);
    const shadow = this.scene.add.image(364, y + 20, 'fx-dot').setTint(0x000000).setDepth(4.8).setAlpha(0);
    const half = pic.displayWidth;
    // a bow is gripped at its middle, and its belly hangs below that
    const bow = weapon.recipe.type === 'bow';
    // the long-handled ones are held nearer their middle
    const ox = bow ? 360 : 360 - half * (WEAPON_GRIP[weapon.recipe.type].x > 0.3 ? 0.17 : 0.34);
    const drop = bow ? -16 : 0;
    pic.setVisible(false);
    const scale = pic.scale;
    if (weapon.element) {
      const glow = this.scene.add.image(360, y, 'fx-dot').setDisplaySize(half * 1.5, 170).setTint(paletteOf(weapon.element).hot).setBlendMode('ADD').setDepth(4.9).setAlpha(0);
      play.span(200, 420, k => glow.setAlpha((quiet ? 0.22 : 0.34) * k), EASE.soft);
    }
    // lowered by hand: slow, then its weight
    play.span(0, 230, k => {
      pic.setVisible(true).setPosition(ox, y + drop - 46 * (1 - k)).setScale(scale * (1 + 0.16 * (1 - k))).setAngle(84 - 45 - 9 * (1 - k));
      shadow.setDisplaySize(half * (0.9 + 0.5 * k), 34 + 26 * k).setAlpha(0.55 * k);
    }, EASE.fall);
    play.span(231, 170, k => pic.setAngle(39 + 2.2 * Math.sin(k * Math.PI * 2) * (1 - k)));
    play.show(230, () => {
      if (!quiet) sfx('tap');
      fx.puffs(360, y + 18, 4, quiet ? 0x8c9cc4 : 0xa89c94, { width: 210, up: 14, out: 110, size: 0.3, life: 460, alpha: 0.35 });
    });
  }

  /** One spark still falling; it touches the blade and goes out. */
  ember(y: number): void {
    const dot = this.scene.add.image(440, y - 420, 'fx-dot').setTint(0xffa050).setBlendMode('ADD').setDepth(6).setVisible(false);
    const heart = this.scene.add.image(440, y - 420, 'fx-dot').setTint(0xfff0c8).setBlendMode('ADD').setDepth(6).setVisible(false);
    this.play.span(0, 1500, k => {
      const x = 372 + 60 * Math.sin(k * 5.2) * (1 - k * 0.7);
      const now = y - 8 - 400 * (1 - k);
      const s = 46 + 10 * Math.sin(k * 40);
      dot.setVisible(k < 1).setPosition(x, now).setDisplaySize(s, s);
      heart.setVisible(k < 1).setPosition(x, now).setDisplaySize(s * 0.34, s * 0.34);
    }, EASE.soft);
    this.play.show(1500, () => {
      this.fx.shockRing(372, y - 6, 46, 0xffb070, { life: 480, from: 4, squash: 0.4, alpha: 0.6 });
      this.fx.puffs(372, y - 10, 2, 0x9aa4c0, { width: 8, up: 40, out: 10, size: 0.22, life: 900, alpha: 0.4 });
    });
  }

  /** What is left of a weapon that broke: which one it was the pieces do not say. */
  pieces(y: number): void {
    const { play, fx, scene } = this;
    const key = (i: number) => shard(scene, i);
    const at = [[232, 6, -8], [352, -14, 14], [438, 16, -30], [508, -8, 22]];
    at.forEach(([x, dy, turn], i) => {
      const pic = scene.add.image(x!, y, key(i)).setDepth(5).setVisible(false);
      const wait = i * 55;
      play.span(wait, 210, k => pic.setVisible(true).setPosition(360 + (x! - 360) * k, y + dy! - 170 * (1 - k)).setAngle(turn! + (i % 2 ? 200 : -200) * (1 - k)), EASE.fall);
      play.span(wait + 211, 130, k => pic.setY(y + dy! - 16 * Math.sin(k * Math.PI)));
      play.show(wait + 210, () => {
        if (i === 0) sfx('clang');
        fx.sparks(x!, y + dy!, 4, DULL, { angle: -90, spread: 140, speed: 260, size: 0.28, gravity: 900, life: 260 });
        fx.puffs(x!, y + dy! + 12, 1, 0xa89c94, { width: 30, up: 12, out: 60, size: 0.26, life: 360, alpha: 0.35 });
      });
    });
  }

  // ---- what they brought ----

  /** The bag swings over the edge and lands with all its weight. */
  dropBag(): void {
    const { play, fx, scene } = this;
    const at = { x: 628, y: this.line + 66 };
    const bag = (this.bag = scene.add.image(at.x, at.y, sack(scene)).setOrigin(0.5, 0.94).setDepth(5).setVisible(false));
    const from = this.who.chest();
    play.span(0, 170, k => bag.setVisible(true).setPosition(from.x + (at.x - from.x) * k, from.y + (at.y - from.y) * k - Math.sin(k * Math.PI) * 130).setAngle(-50 * (1 - k)).setScale(0.6 + 0.4 * k), EASE.fall);
    play.show(170, () => {
      sfx('impact');
      this.squeeze(0.72);
      fx.shake(7);
      fx.puffs(at.x, at.y - 4, 5, 0xc9b290, { width: 90, up: 40, out: 260, size: 0.5, life: 420, alpha: 0.6 });
      fx.shockRing(at.x, at.y - 4, 130, 0xffe0a0, { squash: 0.35, life: 260, alpha: 0.7 });
    });
  }

  private squeeze(low: number): void {
    const bag = this.bag;
    if (bag) this.play.span(0, 240, k => bag.setScale(1 + (1 - low) * 0.7 * Math.cos(k * 8) * (1 - k), 1 - (1 - low) * Math.cos(k * 8) * (1 - k)));
  }

  private mouth(): { x: number; y: number } {
    return { x: 622, y: this.line - 40 };
  }

  /** Out of the bag, over in an arc, down on its place. `box` is the card that is waiting there, `icon` the thing. */
  toss(icon: Phaser.GameObjects.Image, box: Phaser.GameObjects.Container, color: number, tier: number, last: boolean): void {
    const { play, fx } = this;
    const to = { x: box.x, y: box.y };
    const from = this.mouth();
    const p: Palette = { core: 0xffffff, hot: color, mid: color, deep: 0x1a100c };
    const s = icon.scale;
    let was: [number, number] = [from.x, from.y];
    this.squeeze(0.8);
    sfx('whoosh');
    const high = Math.min(from.y, to.y) - 230;
    play.span(30, 240, k => {
      const at = (a: number, b: number, c: number) => (1 - k) ** 2 * a + 2 * k * (1 - k) * b + k * k * c;
      const now: [number, number] = [at(from.x, (from.x + to.x) / 2, to.x), at(from.y, high, to.y - 30)];
      icon.setVisible(k < 1).setPosition(...now).setAngle(-400 * (1 - k)).setScale(s * (0.5 + 0.9 * Math.sin(Math.min(1, k * 1.15) * Math.PI * 0.72)));
      fx.smear(was, [(was[0] + now[0]) / 2, (was[1] + now[1]) / 2], now, 24, p, 130);
      was = now;
    });
    this.land(270, box, color, tier);
    if (last) this.putAway(330);
  }

  private land(at: number, box: Phaser.GameObjects.Container, color: number, tier: number): void {
    const { play, fx } = this;
    const p: Palette = { core: 0xffffff, hot: color, mid: color, deep: 0x1a100c };
    play.at(at, () => box.setVisible(true));
    play.span(at, 60, k => box.setScale(1.3 - 0.38 * k, 1.3 - 0.45 * k));
    play.span(at + 61, 110, k => box.setScale(0.92 + 0.08 * k, 0.85 + 0.15 * k), EASE.back);
    play.show(at + 30, () => {
      sfx('loot', tier);
      fx.shake(3 + tier);
      fx.shockRing(box.x, box.y, 120 + tier * 14, color, { life: 260 });
      fx.sparks(box.x, box.y - 20, 6 + tier * 4, p, { spread: 360, speed: 380 + tier * 90, size: 0.4, gravity: 500, life: 320 });
      fx.puffs(box.x, box.y + 84, 3, 0xc9b290, { width: 130, up: 16, out: 170, size: 0.36, life: 340, alpha: 0.45 });
    });
  }

  private putAway(at: number): void {
    const bag = this.bag;
    if (!bag) return;
    const y = bag.y;
    // empty: it sinks together, and is pulled back over the edge
    this.play.span(at, 110, k => bag.setScale(1 + 0.16 * k, 1 - 0.4 * k), EASE.out);
    this.play.span(at + 120, 180, k => bag.setPosition(bag.x, y + 20 * k - 120 * k).setScale((1.16 - 0.9 * k), 0.6 * (1 - k)), EASE.fall);
    this.play.at(at + 301, () => {
      bag.destroy();
      this.bag = null;
    });
  }

  /** Something rare: the bag shakes, it shoots up, the room goes dark around it, and it comes down like a hammer. */
  tossGrand(icon: Phaser.GameObjects.Image, box: Phaser.GameObjects.Container, color: number, tier: number, last: boolean): void {
    const { play, fx, scene } = this;
    const { width, height } = scene.scale;
    const p: Palette = { core: 0xffffff, hot: color, mid: color, deep: 0x1a100c };
    const from = this.mouth();
    const stage = { x: 360, y: this.line - 270 };
    const s = icon.scale;
    const large = s * (tier === 5 ? 2.9 : 2.4);
    icon.setDepth(6.5);
    const shade = scene.add.rectangle(width / 2, height / 2, width * 1.2, height * 1.2, 0x0a0504).setDepth(6).setAlpha(0);
    const sun = rays(scene, stage.x, stage.y, 1150, color, 6.1).setAlpha(0);
    const bag = this.bag;
    sfx('charge');
    play.span(0, 260, k => {
      bag?.setAngle(Math.sin(k * 34) * 9 * k).setScale(1 + 0.12 * k, 1 - 0.1 * k);
      shade.setAlpha(0.72 * k);
    });
    play.show(40, () => fx.gather(from.x, from.y + 20, 16, p, 150));
    play.at(261, () => {
      bag?.setAngle(0);
      this.squeeze(0.7);
    });
    let was: [number, number] = [from.x, from.y];
    play.span(260, 150, k => {
      const now: [number, number] = [from.x + (stage.x - from.x) * k, from.y + (stage.y - from.y) * k - Math.sin(k * Math.PI) * 90];
      icon.setVisible(true).setPosition(...now).setAngle(-540 * (1 - k)).setScale(s * 0.5 + (large - s * 0.5) * k);
      fx.smear(was, [(was[0] + now[0]) / 2, (was[1] + now[1]) / 2], now, 44, p, 170);
      was = now;
    }, EASE.out);
    play.show(410, () => {
      sfx('loot', tier);
      fx.impact(stage.x, stage.y, { power: tier === 5 ? 1.5 : 1.1, palette: p, debris: false });
      fx.speedLines(stage.x, stage.y, color, 300);
    });
    play.span(410, 120, k => icon.setScale(large * (1.35 - 0.35 * k)), EASE.out);
    play.span(410, 700, k => {
      sun.setAlpha(Math.min(1, k * 8) * 0.95).setRotation(k * 0.7);
      icon.setPosition(stage.x, stage.y + Math.sin(k * 7) * 9).setAngle(Math.sin(k * 6) * 5);
    });
    play.show(720, () => fx.sparks(stage.x + 40, stage.y - 50, 12, p, { spread: 360, speed: 560, size: 0.42, life: 320 }));
    // up a little, then down
    play.span(1111, 90, k => icon.setPosition(stage.x, stage.y - 50 * k).setScale(large * (1 + 0.1 * k)), EASE.out);
    play.span(1202, 110, k => {
      icon.setVisible(k < 1).setPosition(stage.x + (box.x - stage.x) * k, stage.y - 50 + (box.y - 30 - stage.y + 50) * k).setScale(large + (s - large) * k);
      shade.setAlpha(0.72 * (1 - k));
      sun.setAlpha(0.95 * (1 - k));
    }, EASE.fall);
    play.at(1313, () => {
      shade.destroy();
      sun.destroy();
    });
    this.land(1312, box, color, tier);
    if (last) this.putAway(1400);
  }

  /** They are pleased about something on the counter. */
  cheer(): void {
    this.who.kick(-0.07, 3);
    if (this.who.pose === 'win') this.who.gesture('hop');
  }

  clear(): void {
    this.play.clear();
    this.idle = null;
  }
}

/** The thing itself, on its way to its card. */
export const flying = (scene: Phaser.Scene, id: string): Phaser.GameObjects.Image => fit(scene.add.image(0, 0, art(`mat-${id}`)), 100, 92).setDepth(6.5).setVisible(false);

function sack(scene: Phaser.Scene): string {
  return paint(scene, 'fx-sack', 170, 190, ctx => {
    const body = () => {
      ctx.beginPath();
      ctx.moveTo(56, 62);
      ctx.bezierCurveTo(10, 88, -2, 176, 34, 180);
      ctx.bezierCurveTo(70, 186, 104, 186, 138, 180);
      ctx.bezierCurveTo(172, 172, 160, 88, 114, 62);
      ctx.closePath();
    };
    const neck = () => {
      ctx.beginPath();
      ctx.moveTo(58, 60);
      ctx.quadraticCurveTo(38, 30, 30, 18);
      ctx.quadraticCurveTo(52, 22, 62, 8);
      ctx.quadraticCurveTo(84, 22, 104, 6);
      ctx.quadraticCurveTo(118, 20, 142, 16);
      ctx.quadraticCurveTo(128, 36, 112, 60);
      ctx.closePath();
    };
    const g = ctx.createLinearGradient(10, 0, 160, 0);
    g.addColorStop(0, '#b98a55');
    g.addColorStop(0.45, '#a87443');
    g.addColorStop(1, '#6b4226');
    ctx.lineJoin = 'round';
    for (const draw of [body, neck]) {
      draw();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#1b0f0a';
      ctx.stroke();
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(60,32,18,.6)';
    for (const [a, b, c, d] of [[66, 74, 44, 128], [84, 76, 86, 118], [104, 74, 128, 132], [62, 30, 70, 50], [104, 28, 98, 50]]) {
      ctx.beginPath();
      ctx.moveTo(a!, b!);
      ctx.quadraticCurveTo((a! + c!) / 2 - 4, (b! + d!) / 2, c!, d!);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,220,160,.45)';
    ctx.beginPath();
    ctx.moveTo(26, 150);
    ctx.quadraticCurveTo(22, 108, 50, 80);
    ctx.stroke();
    for (const [color, width] of [['#1b0f0a', 17], ['#d9a84e', 9]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(54, 62);
      ctx.quadraticCurveTo(85, 70, 116, 62);
      ctx.stroke();
    }
  });
}

/** A handle with a stump of steel, and three bits of the rest. */
function shard(scene: Phaser.Scene, i: number): string {
  return paint(scene, `fx-broken-${i}`, 170, 84, ctx => {
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#140d10';
    ctx.lineWidth = 6;
    const poly = (pts: number[], fill: string | CanvasGradient) => {
      ctx.beginPath();
      for (let n = 0; n < pts.length; n += 2) n ? ctx.lineTo(pts[n]!, pts[n + 1]!) : ctx.moveTo(pts[n]!, pts[n + 1]!);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.stroke();
      ctx.fill();
    };
    const steel = ctx.createLinearGradient(0, 18, 0, 66);
    steel.addColorStop(0, '#dfe3ea');
    steel.addColorStop(0.5, '#a2a7b4');
    steel.addColorStop(0.52, '#7a7f8e');
    steel.addColorStop(1, '#595d6c');
    if (i === 0) {
      poly([92, 24, 136, 24, 124, 36, 146, 42, 128, 52, 138, 60, 92, 60], steel);
      poly([8, 32, 76, 32, 76, 52, 8, 52], '#6b3d25');
      ctx.fillStyle = '#3d2115';
      for (let x = 18; x < 72; x += 14) ctx.fillRect(x, 32, 5, 20);
      poly([74, 14, 92, 14, 92, 70, 74, 70], '#b98a4a');
      return;
    }
    const cuts = [[], [30, 26, 118, 22, 104, 40, 126, 58, 44, 60, 56, 42], [46, 24, 108, 34, 96, 58, 40, 52], [34, 28, 92, 24, 140, 42, 88, 60, 46, 56, 56, 42]];
    poly(cuts[i]!, steel);
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.fillRect(60, 32, 26, 3);
  });
}
