import type Phaser from 'phaser';
import { duck, music, sfx } from '../../audio';
import { flameTexture } from '../../scenes/forge/stage';
import { art } from '../art';
import { setBackdrop, setPalette } from '../forgeSet';
import { cutIn } from '../fx/cutIn';
import { Fire } from '../fx/Fire';
import type { Palette } from '../fx/palette';
import { rays } from '../fx/rays';
import { EASE } from '../fx/Timeline';
import { CUTIN } from '../poses';
import { anvilOf, hearth, slabOf, STRIKE } from './hearth';
import { heroIn, swingAt } from './hero';
import { blow, drift, ingot, lerp, light, mirrored, shade, vignette } from './kit';
import { Player, Shot } from './Shot';
import type { Staging, Tale } from './tale';
import type { Touch } from './touch';

const WHO = 'story.who.smith3';
const CUT_DEPTH = 25;
/** The contest: blows in turn, the first after this long, each sooner than the one before. */
const FIRST_MS = 640;
const LAST_MS = 135;
const TURNS = 32;
/** His size beside the hero, and in his own half of the glass. */
const SIZE = 0.78;
const SMALL = 0.68;
/** The low end of his hammer in the picture of his blow, seen from the foot. */
const BLOW = { x: 623 - 288, y: 651 - 675 };

let shots: Shot[] = [];

/** The cave of lava, and who is waiting there. */
function dare(tale: Tale, from: number): number {
  const { scene, tl, fx, calm, set } = tale;
  const { width, height } = scene.scale;
  const p = setPalette(set);
  const base = Math.max(width / 720, height / 1280);
  const shot = new Shot(scene, 1);
  shots.push(shot);
  const far = shot.layer(0.7);
  const back = shot.layer(0.9);
  const body = shot.layer(1);
  const near = shot.layer(1.3);
  far.add(scene.add.image(360, 640, art('bg-lava-forge')).setDisplaySize(960, 1707));
  const falls = [light(far, 90, 640, 420, 900, 0xff5a1a, 0.3), light(far, 640, 640, 420, 900, 0xff5a1a, 0.3)];
  const maw = light(back, 360, 640, 760, 760, 0xff7a24, 0.4);
  const burst = shot.into(back, () => rays(scene, 360, 520, 1700, p.hot, 0)).setAlpha(0);
  const him = new Player(shot, body, ['smith3-arms'], 1.08, 360, 1230);
  him.actor.lightColor = 0xffb070;
  him.actor.light = 1;
  him.actor.lit = 0;
  drift(shot, near, 44, { color: 0xffa040, size: 13, fall: -170, sway: 40, alpha: 0.9 });
  vignette(shot);
  const cam = { x: 360, y: 60, zoom: 1.3 };
  let clock = 0;
  shot.each(dt => {
    clock += dt;
    burst.angle += dt * 0.012;
    falls.forEach((f, i) => f.setAlpha(0.28 + 0.1 * Math.sin(clock / 170 + i * 2)));
    maw.setAlpha(0.42 + 0.14 * Math.sin(clock / 260));
    shot.look(cam, { x: width / 2, y: height * 0.42 }, cam.zoom * base);
  });

  tl.at(from, () => music(null));
  tl.span(from, 1000, k => tale.veil(0x0c0302, 1 - k), EASE.soft);
  tl.at(from + 200, () => sfx('fire'));
  if (calm) Object.assign(cam, { x: 360, y: 560, zoom: 1.02 });
  else tl.span(from + 100, 3000, k => {
    cam.y = lerp(60, 600, k);
    cam.zoom = lerp(1.3, 1.02, k);
  }, EASE.soft);
  // the hammer's foot on the rock: the cave answers, and he stands in the light of it
  const seen = from + 3050;
  tl.at(seen, () => {
    sfx('impact');
    sfx('ignite');
    if (!calm) {
      fx.shake(16);
      fx.hitStop(90);
    }
    him.actor.kick(-0.03, -1);
    fx.flash(0xff9a40, 0.4, 240);
    for (const x of [0.12, 0.88]) {
      fx.embers(width * x, height * 0.72, 22, p, 180, 900);
      fx.puffs(width * x, height * 0.8, 6, 0x6a3020, { width: 160, up: 160, out: 90, size: 1.1, life: 900, alpha: 0.5 });
    }
  });
  tl.span(seen, 360, k => {
    him.actor.lit = k;
    burst.setAlpha(0.75 * k);
  }, EASE.out);
  const one = tale.say(seen + 500, WHO, 'story.firecave.1');
  if (!calm) {
    // he laughs with his whole chest
    for (let i = 0; i < 6; i++) tl.show(seen + 620 + i * 170, () => him.actor.kick(i % 2 ? 0.012 : -0.028, 0));
    tl.span(one, 1500, k => {
      cam.zoom = 1.02 + 0.36 * k;
      cam.y = lerp(600, 380, k);
    }, EASE.out);
  }
  const two = tale.say(one + 100, WHO, 'story.firecave.2');
  // eye to eye
  const ms = 1150;
  tl.at(two, () => {
    sfx('cutin');
    fx.flash(0xffffff, 0.5, 120);
    cutIn(scene, 'cutin-dragon', height * 0.33, p, '', ms, CUT_DEPTH);
  });
  tl.at(two + 330, () => {
    sfx('cutin');
    cutIn(scene, CUTIN.hero, height * 0.66, setPalette('village'), '', ms - 180, CUT_DEPTH);
    if (!calm) fx.shake(10);
  });
  tale.hold(two, two + ms + 200);
  tl.span(two + 100, 500, k => burst.setAlpha(0.75 + 0.25 * k));
  tl.at(two + ms, () => shot.show(false));
  return two + ms;
}

/** Two forges on one glass, cut apart by a burning seam that each blow pushes towards the other. */
class Split {
  readonly upper: Shot;
  readonly lower: Shot;
  private seam: Phaser.GameObjects.Container;
  private edge: Phaser.GameObjects.Graphics;
  private glow: Phaser.GameObjects.Image;
  private cuts: Phaser.GameObjects.Graphics[];
  private masks: Phaser.Display.Masks.GeometryMask[];
  private clock = 0;
  /** Where the seam is pushed to; it always comes back. */
  push = 0;
  private at = 0;
  /** 0-1: how hot the contest is. */
  heat = 0;
  /** 0-1: the light of the seam eats both halves. */
  open = 0;

  constructor(private scene: Phaser.Scene, private p: Palette) {
    const { width } = scene.scale;
    this.upper = new Shot(scene, 2).show(false);
    this.lower = new Shot(scene, 2).show(false);
    this.cuts = [0, 1].map(() => scene.make.graphics({}, false));
    this.masks = this.cuts.map(g => g.createGeometryMask());
    this.upper.root.setMask(this.masks[0]);
    this.lower.root.setMask(this.masks[1]);
    this.glow = scene.add.image(width / 2, 0, 'fx-dot').setTint(p.mid).setBlendMode('ADD');
    this.edge = scene.add.graphics();
    this.seam = scene.add.container(0, 0, [this.glow, this.edge]).setDepth(3).setVisible(false);
  }

  get y(): number {
    return this.scene.scale.height * 0.49 + this.at;
  }

  show(on: boolean): void {
    this.upper.show(on);
    this.lower.show(on);
    this.seam.setVisible(on);
  }

  update(dt: number): void {
    if (!this.upper.on) return;
    this.clock += dt;
    this.push *= Math.exp(-dt / 260);
    this.at += (this.push - this.at) * Math.min(1, dt / 45);
    const { width, height } = this.scene.scale;
    const slant = 62;
    const line = (off: number) => {
      const jag = 3 + 13 * this.heat;
      return Array.from({ length: 13 }, (_, i) => ({
        x: -40 + ((width + 80) * i) / 12,
        y: this.y + slant - (2 * slant * i) / 12 + off + (i % 2 ? 1 : -1) * jag * (0.6 + 0.4 * Math.sin(this.clock / 40 + i * 1.9)),
      }));
    };
    const mid = line(0);
    const [up, low] = this.cuts;
    up.clear().fillStyle(0xffffff).fillPoints([{ x: -60, y: -80 }, { x: width + 60, y: -80 }, ...mid.slice().reverse()], true);
    low.clear().fillStyle(0xffffff).fillPoints([{ x: -60, y: height + 80 }, { x: width + 60, y: height + 80 }, ...mid.slice().reverse()], true);
    const wide = 5 + 9 * this.heat + 120 * this.open;
    this.edge.clear();
    for (const [w, color] of [[wide + 16, 0x140504], [wide + 7, this.p.mid], [wide, this.p.hot], [wide * 0.45, 0xffffff]] as const) {
      this.edge.lineStyle(w, color, 1).strokePoints(mid, false);
    }
    this.glow.setPosition(width / 2, this.y).setAngle(-9).setDisplaySize(width * 1.7, 150 + 330 * this.heat + 1500 * this.open).setAlpha(0.3 + 0.35 * this.heat + 0.3 * this.open);
    this.upper.update(dt);
    this.lower.update(dt);
  }

  destroy(): void {
    this.upper.root.clearMask();
    this.lower.root.clearMask();
    this.masks.forEach(m => m.destroy());
    this.cuts.forEach(g => g.destroy());
    this.seam.destroy();
    this.upper.destroy();
    this.lower.destroy();
  }
}

let split: Split | null = null;

/** The contest: his anvil above, the hero's below, faster and faster. */
function contest(tale: Tale, from: number): number {
  const { scene, tl, fx, calm, set } = tale;
  const { width, height } = scene.scale;
  const p = setPalette(set);
  const gold = setPalette('village');
  const base = Math.max(width / 720, height / 1280);
  const two = (split = new Split(scene, p));
  const { upper, lower } = two;

  // his forge, seen from the other side: he looks down at the hero from the right
  const ub = upper.layer(1);
  const um = upper.layer(1);
  const uf = upper.layer(1);
  const backU = mirrored(ub, 360);
  const manU = mirrored(um, 360);
  const frontU = mirrored(uf, 360);
  const fireU = hearth(upper, set, backU, frontU, STRIKE.y + 6);
  const him = new Player(upper, manU, ['smith3-raised', 'smith3-struck'], SMALL, 0, 0, 160);
  const HIM = { x: STRIKE.x - 8 - BLOW.x * SMALL, y: STRIKE.y - 12 - BLOW.y * SMALL };
  him.actor.lightColor = 0xffb478;
  frontU.add(scene.add.image(STRIKE.x, STRIKE.y - 8, ingot(scene, p, 'dragon')).setScale(0.92, 0.8));
  const hotU = light(frontU, STRIKE.x, STRIKE.y - 14, 420, 220, p.mid, 0.4);
  vignette(upper, 0.6);

  const lb = lower.layer(1);
  const lm = lower.layer(1);
  const lf = lower.layer(1);
  const lt = lower.layer(1);
  const fireL = hearth(lower, '', lb, lf, STRIKE.y + 6);
  const hero = heroIn(lower, lm, lt, 130, 650);
  const take = swingAt(hero, { x: STRIKE.x + 26, y: STRIKE.y - 14 }, 20);
  hero.lightColor = 0xffe0a8;
  lf.add(scene.add.image(STRIKE.x + 12, STRIKE.y - 8, ingot(scene, gold, 'gold')).setScale(0.92, 0.8));
  const hotL = light(lf, STRIKE.x + 12, STRIKE.y - 14, 420, 220, gold.mid, 0.4);
  shade(lower, lb, 0x0e2c66).setAlpha(0.3);
  vignette(lower, 0.6);

  const stand = (raised: boolean) => {
    him.actor.x = HIM.x + (raised ? 50 : 0);
    him.actor.y = HIM.y + (raised ? 24 : 0);
  };
  stand(true);
  const kickU = { x: 0, zoom: 0 };
  const kickL = { x: 0, zoom: 0 };
  let ember = 0;
  const looks = (dt: number) => {
    for (const k of [kickU, kickL]) {
      k.x *= Math.exp(-dt / 120);
      k.zoom *= Math.exp(-dt / 160);
    }
    const near = 1.04 + (calm ? 0 : 0.1 * two.heat);
    upper.look({ x: 360 + kickU.x, y: 392 }, { x: width / 2, y: height * 0.27 }, (near + kickU.zoom) * base);
    lower.look({ x: 340 + kickL.x, y: 512 }, { x: width / 2, y: height * 0.735 }, (near + kickL.zoom) * base);
    him.actor.light = Math.min(1, 0.35 + fireU.light * 0.5);
    hero.light = Math.min(1, 0.35 + fireL.light * 0.5);
    if ((ember -= dt) < 0) {
      ember = 210 - 170 * two.heat;
      fx.embers(Math.random() * width, two.y, 1 + Math.round(two.heat * 2), p, 260, 420 + 500 * two.heat);
    }
  };
  lower.each(looks);
  const anvilU = () => upper.glass(ub, 720 - STRIKE.x + 8, STRIKE.y - 12);
  const anvilL = () => lower.glass(lb, STRIKE.x + 26, STRIKE.y - 14);

  // the ring that closes on the hero's anvil: when it meets the still one, he strikes
  const still = scene.add.image(0, 0, 'fx-ring').setTint(0xffffff).setDepth(21).setVisible(false);
  const closing = scene.add.image(0, 0, 'fx-ring').setTint(gold.hot).setDepth(21).setVisible(false);
  lower.own(still);
  lower.own(closing);

  tl.span(from, 260, k => tale.bars.set(1 - 0.7 * k), EASE.out);
  tl.at(from, () => {
    two.show(true);
    fireU.power = fireL.power = 0.4;
    him.actor.set('smith3-raised');
    take('windup');
    fx.flash(0xffffff, 0.7, 180);
    sfx('whoosh');
    sfx('ignite');
    if (!calm) fx.shake(14);
    two.push = -90;
  });

  let turn = 0;
  let t = -260;
  let queued = false;
  let pause = 0;
  let good = 0;
  /** Since his hammer came down, while it still lies there. */
  let down = Infinity;
  let done = 0;
  const gap = () => Math.max(LAST_MS, FIRST_MS * 0.93 ** turn);
  const heroTurn = () => turn % 2 === 1;
  const strike = (extra: boolean) => {
    const heat = (turn + 1) / TURNS;
    two.heat = heat;
    const power = 0.35 + 0.55 * heat + (extra ? 0.3 : 0);
    if (heroTurn()) {
      const g = anvilL();
      take('strike', power);
      down = 0;
      blow(tale, g.x, g.y, gold, power);
      fireL.surge(0.3 + 0.5 * heat);
      fireL.power = 0.4 + 0.75 * heat;
      hotL.setAlpha(0.5 + 0.4 * heat);
      two.push -= calm ? 0 : 34 + 40 * heat + (extra ? 40 : 0);
      if (!calm) kickL.zoom = 0.03 + 0.05 * power;
      if (extra) {
        good++;
        sfx('coin', Math.min(8, good));
        fx.shockRing(g.x, g.y, 330, 0xffffff, { life: 300 });
        fx.sparks(g.x, g.y, 18, gold, { angle: -90, spread: 120, speed: 1300, size: 1.3, gravity: 900 });
      }
    } else {
      const g = anvilU();
      stand(false);
      him.actor.set('smith3-struck').kick(0.09, 4);
      blow(tale, g.x, g.y, p, power);
      fireU.surge(0.3 + 0.5 * heat);
      fireU.power = 0.4 + 0.75 * heat;
      hotU.setAlpha(0.5 + 0.4 * heat);
      two.push += calm ? 0 : 34 + 40 * heat;
      if (!calm) kickU.zoom = 0.03 + 0.05 * power;
    }
    turn++;
    t = 0;
    queued = false;
    // the eyes, once each
    if (turn === 11 || turn === 18) {
      const his = turn === 11;
      pause = 560;
      sfx('cutin');
      cutIn(scene, his ? 'cutin-dragon' : CUTIN.hero, height * (his ? 0.27 : 0.73), his ? p : gold, '', 620, CUT_DEPTH);
    }
  };
  const beating: Touch = {
    words: 'story.firecave.tap',
    hand: () => ({ ...anvilL(), down: heroTurn() ? Math.max(0, 1 - Math.abs(t - gap()) / 170) : 0 }),
    open: () => {
      still.setVisible(true);
      closing.setVisible(true);
    },
    down: () => {
      const g = anvilL();
      if (turn >= TURNS || pause > 0) return;
      if (heroTurn() && t > gap() * 0.42) return strike(true);
      queued = gap() < 330;
      fx.sparks(g.x, g.y, 5, gold, { angle: -90, spread: 120, speed: 460, size: 0.7 });
    },
    update: dt => {
      if (turn >= TURNS) {
        still.setVisible(false);
        closing.setVisible(false);
        return (done += dt) > 160;
      }
      const g = anvilL();
      const k = heroTurn() ? Math.max(0, Math.min(1, t / gap())) : 0;
      const size = 190;
      still.setPosition(g.x, g.y).setDisplaySize(size, size).setAlpha(pause > 0 ? 0 : 0.95);
      closing.setPosition(g.x, g.y).setDisplaySize(size * (2.7 - 1.7 * k), size * (2.7 - 1.7 * k)).setAlpha(pause > 0 || !heroTurn() ? 0 : 0.35 + 0.65 * k);
      // the hammer rests on the metal, then comes up a little
      if (down < 130 && (down += dt) >= 130) take('rebound');
      if (pause > 0) {
        pause -= dt;
        return false;
      }
      const was = t;
      t += dt;
      const D = gap();
      const passed = (ms: number) => was <= ms && t > ms;
      if (heroTurn()) {
        if (passed(D * 0.1)) take(D > 260 ? 'windup' : 'half');
        if (D > 260 && passed(D * 0.5)) take('top');
        if (passed(D - 46)) take('half');
      } else if (passed(D * 0.1)) {
        stand(true);
        him.actor.set('smith3-raised', true).kick(-0.05, -4);
      }
      if (t >= D) strike(queued);
      return false;
    },
  };
  const gate = from + 420;
  tale.play(gate, beating);

  // both draw back for the last one, and the seam cannot hold any more
  const OUT = gate + 1050;
  tale.hold(gate, OUT + 3200);
  tl.at(gate + 10, () => {
    take('windup');
    stand(true);
    him.actor.set('smith3-raised', true).kick(-0.08, -5);
    sfx('charge');
    duck(0, 0.3);
  });
  tl.span(gate + 10, 1000, k => {
    two.open = k * k * k;
    hero.tremble = him.actor.tremble = 4 * k;
    two.heat = 1;
    if (!calm && Math.random() < 0.25 + k * 0.4) fx.lightning(Math.random() * width, two.y + 40, Math.random() * width, two.y + (Math.random() - 0.5) * 500, p, { life: 120, width: 7 });
  });
  if (!calm) for (let ms = 100; ms < 1000; ms += 130) tl.show(gate + ms, () => fx.shake(5 + ms / 80));
  tl.at(OUT, () => two.show(false));
  return OUT;
}

/** One anvil in the middle of the lava, and both hammers come down on it. */
function storm(tale: Tale, from: number): number {
  const { scene, tl, fx, calm, set } = tale;
  const { width, height } = scene.scale;
  const p = setPalette(set);
  const base = Math.max(width / 720, height / 1280);
  const shot = new Shot(scene, 1).show(false);
  shots.push(shot);
  const far = shot.layer(0.8);
  const back = shot.layer(1);
  const men = shot.layer(1);
  const front = shot.layer(1);
  const top = shot.layer(1);
  const near = shot.layer(1.2);
  far.add(scene.add.image(360, 560, art('bg-lava-forge')).setDisplaySize(960, 1707));
  const wheel = shot.into(back, () => rays(scene, 360, 560, 2000, p.hot, 0)).setAlpha(0);
  const wheel2 = shot.into(back, () => rays(scene, 360, 560, 1500, p.mid, 0)).setAlpha(0);
  // walls of fire around the anvil, and in front of it
  const flame = flameTexture(scene, null);
  const walls = [[60, 760, 330, 760], [660, 760, 330, 760], [210, 700, 300, 900], [520, 700, 300, 900], [362, 650, 380, 1050]].map(([x, y, w, h]) => shot.into(back, () => new Fire(scene, x, y, w, h, flame, p, 0, 0)));
  const fore = [[-30, 1200, 420, 460], [750, 1200, 420, 460], [360, 1260, 520, 260]].map(([x, y, w, h]) => shot.into(near, () => new Fire(scene, x, y, w, h, flame, p, 0, 0)));
  const all = [...walls, ...fore];
  const right = mirrored(men, 360);
  const HIT = { x: STRIKE.x - 6, y: STRIKE.y - 12 };
  const foot = { x: 720 - HIT.x - BLOW.x * SIZE, y: HIT.y - BLOW.y * SIZE };
  const hero = heroIn(shot, men, top, 130, 650);
  // each on his own end of the metal
  const APART = 46;
  const take = swingAt(hero, { x: HIT.x - APART, y: HIT.y - 2 }, 50);
  const him = new Player(shot, right, ['smith3-struck', 'smith3-breath', 'smith3-raised'], SIZE, foot.x - APART, foot.y, 420);
  hero.legsOn(420);
  him.actor.lightColor = hero.lightColor = 0xffb878;
  him.actor.light = hero.light = 1;
  // low walls hide where they stand
  front.add(slabOf(scene, STRIKE.y + 6));
  mirrored(front, 360).add(slabOf(scene, STRIKE.y + 6));
  const anvil = anvilOf(scene, set);
  if (anvil) front.add(anvil);
  front.add(scene.add.image(HIT.x + 6, STRIKE.y - 8, ingot(scene, p, 'dragon')).setScale(0.92, 0.8));
  const hot = light(front, HIT.x, STRIKE.y - 14, 460, 260, p.hot, 0.6);
  drift(shot, near, 60, { color: 0xffb050, size: 15, fall: -420, sway: 90, alpha: 1 });
  // as big as fits between the sides of a tall screen
  const WIDE = Math.min(1, 1 / base);
  const close = new Player(shot, near, ['smith3-give'], WIDE, 440, 1130);
  close.actor.img.setVisible(false);
  close.actor.lightColor = 0xffc890;
  close.actor.light = 0.9;
  vignette(shot, 0.75);
  const glint = light(near, 0, 0, 10, 10, p.hot);
  const cam = { x: 360, y: 500, zoom: 1.2 };
  let wind = 0;
  let ember = 0;
  shot.each(dt => {
    wheel.angle += dt * (0.01 + 0.09 * wind);
    wheel2.angle -= dt * (0.02 + 0.07 * wind);
    all.forEach(f => f.update(dt));
    if ((ember -= dt) < 0) {
      ember = 170 - 140 * wind;
      fx.embers(Math.random() * width, height * (0.5 + Math.random() * 0.4), 2, p, 300, 500 + 600 * wind);
    }
    shot.look(cam, { x: width / 2, y: height * 0.42 }, cam.zoom * base);
  });

  tl.span(from + 300, 900, k => tale.bars.set(0.3 + 0.7 * k), EASE.out);
  tl.at(from, () => {
    shot.show(true);
    shot.look(cam, { x: width / 2, y: height * 0.42 }, cam.zoom * base);
    take('strike', 1);
    him.actor.set('smith3-struck').kick(0.11, 5);
    walls.forEach(f => (f.power = 0.5));
    const g = shot.glass(front, HIT.x + 8, HIT.y);
    sfx('explode');
    sfx('impact');
    sfx('clang');
    if (!calm) {
      fx.impactFrame(g.x, g.y, on => {
        hero.ink(on);
        him.actor.ink(on);
        far.setVisible(!on);
        back.setVisible(!on);
      }, 90);
      fx.hitStop(250);
      fx.shake(34, 1.5);
      fx.punch(g.x, g.y, 0.09);
      fx.speedLines(g.x, g.y, 0xffe0a0, 420);
    }
    fx.flash(0xfff0c0, 0.8, 300);
    fx.sparks(g.x, g.y, 70, p, { angle: -90, spread: 180, speed: 1500, size: 1.6, gravity: 1100, life: 1200 });
    fx.shockRing(g.x, g.y, 760, p.hot, { squash: 0.4, life: 700 });
    fx.shockRing(g.x, g.y, 460, 0xffffff, { squash: 0.4, life: 420 });
  });
  // the storm: the fire climbs around them, and he adds his own breath
  if (!calm) tl.span(from + 200, 2600, k => {
    cam.zoom = lerp(1.2, 0.98, k);
    cam.y = lerp(500, 470, k);
  }, EASE.soft);
  tl.span(from + 250, 1700, k => {
    wind = k;
    wheel.setAlpha(0.75 * k);
    wheel2.setAlpha(0.6 * k);
    walls.forEach((f, i) => (f.power = 0.5 + 0.75 * k + 0.1 * (i % 2)));
    fore.forEach(f => (f.power = 0.8 * k));
  });
  if (!calm) for (let ms = 400; ms < 2500; ms += 230) tl.show(from + ms, () => fx.shake(7 + ms / 300));
  for (const ms of [420, 1000, 1500]) tl.show(from + ms, () => sfx('fire'));
  const roar = from + 1150;
  tl.at(roar - 260, () => {
    him.pose('smith3-raised', foot.x + 50, foot.y + 30, -0.06, -5);
    take('rebound');
    sfx('charge');
  });
  tl.at(roar, () => {
    him.pose('smith3-breath', foot.x + 130, foot.y + 40, 0.06, -6);
    him.actor.lean = -22;
    sfx('explode');
    sfx('ignite');
    all.forEach(f => f.surge(0.9));
    if (!calm) fx.hitStop(70);
  });
  // his head is thrown back: the fire goes up into the storm
  const m = him.at('smith3-breath', 590, 160);
  const back22 = (-22 * Math.PI) / 180;
  const mouth = { x: m.x * Math.cos(back22) - m.y * Math.sin(back22), y: m.x * Math.sin(back22) + m.y * Math.cos(back22) };
  for (let ms = 0; ms < 1250; ms += 45) tl.show(roar + ms, () => {
    const a = shot.glass(men, 720 - (him.actor.x + mouth.x), him.actor.y + mouth.y);
    fx.sparks(a.x, a.y, 7, p, { angle: 202 + Math.random() * 10, spread: 30, speed: 1250, size: 1.7, gravity: -500, life: 620 });
    fx.puffs(a.x - 100 - Math.random() * 260, a.y - 60 - Math.random() * 90, 1, ms % 90 ? 0xff8a30 : 0xffd070, { width: 90, up: 200, out: 60, size: 1.5, life: 420, alpha: 0.55 });
  });
  tl.span(roar, 1300, k => hot.setDisplaySize(460 + 900 * k, 260 + 900 * k).setAlpha(0.6 + 0.4 * k));
  const white = roar + 1150;
  tl.span(white, 380, k => tale.veil(0xffe2a0, k), EASE.fall);
  tl.at(white + 400, () => {
    // it has burnt out: quiet, and two smiths beside a finished bar
    wind = 0;
    wheel.setAlpha(0.2);
    wheel2.setAlpha(0);
    hot.setDisplaySize(460, 260).setAlpha(0.7);
    all.forEach(f => f.setVisible(false));
    men.setVisible(false);
    top.setVisible(false);
    front.setVisible(false);
    close.actor.img.setVisible(true);
    stand(WIDE);
    Object.assign(cam, { x: 360, y: 500, zoom: 1.06 });
    if (!calm) close.actor.easeFrom(0, 60);
    music('forge');
    duck(1, 1);
  });
  tl.span(white + 480, 700, k => tale.veil(0xffe2a0, 1 - k), EASE.soft);
  const stand = (size: number) => {
    close.actor.size = size;
    close.actor.x = 360 + 88 * size;
    close.actor.y = 1130 + (size - WIDE) * 400;
  };
  const laugh = white + 700;
  if (!calm) for (let i = 0; i < 9; i++) tl.show(laugh + i * 165, () => close.actor.kick(i % 2 ? 0.014 : -0.03, i % 2 ? 0.6 : -0.8));
  const three = tale.say(laugh + 150, WHO, 'story.firecave.3');
  const four = tale.say(three + 100, WHO, 'story.firecave.4');
  tl.at(four, () => {
    close.actor.kick(-0.05, -3);
    sfx('cutin');
  });
  tl.span(four, calm ? 1 : 480, k => stand(WIDE * (1 + 0.08 * k)), EASE.out);
  shot.each(() => {
    const at = close.at('smith3-give', 115, 190);
    glint.setPosition(close.actor.x + at.x, close.actor.y + at.y);
  });
  tl.span(four + 80, 700, k => glint.setDisplaySize(260 + 220 * k, 260 + 220 * k).setAlpha(Math.sin(Math.PI * k) * 0.8));
  const five = tale.say(four + 150, WHO, 'story.firecave.5');
  tl.at(five, () => sfx('ignite'));
  tl.span(five, 700, k => {
    glint.setDisplaySize(260 + 2300 * k, 260 + 2300 * k).setAlpha(k);
    tale.veil(p.core, k);
  }, EASE.fall);
  tl.at(five + 720, () => shot.show(false));
  return five + 720;
}

/** The third master: the dragon-folk smith of the fire cave, who gives his hammer only to one who can keep up with him. */
export const firecave: Staging = {
  art: ['bg-lava-forge', 'bg-forge', setBackdrop('dragon'), 'cutin-dragon', 'smith3-arms', 'smith3-raised', 'smith3-struck', 'smith3-breath', 'smith3-give'],
  tell(tale) {
    const own: Shot[] = (shots = []);
    tale.tl.at(0, () => tale.bars.set(0));
    tale.tl.span(300, 700, k => tale.bars.set(k), EASE.out);
    const mid = contest(tale, dare(tale, 0));
    const halves = split!;
    const end = storm(tale, mid);
    return {
      end,
      update: dt => {
        halves.update(dt);
        own.forEach(s => s.update(dt));
      },
      destroy: () => {
        halves.destroy();
        own.forEach(s => s.destroy());
      },
    };
  },
};
