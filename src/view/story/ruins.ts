import type Phaser from 'phaser';
import { duck, music, sfx } from '../../audio';
import { t } from '../../i18n';
import { art } from '../art';
import { setBackdrop, setPalette } from '../forgeSet';
import { css, mix, type Palette } from '../fx/palette';
import { rays } from '../fx/rays';
import { paint } from '../fx/textures';
import { EASE } from '../fx/Timeline';
import { PEOPLE } from '../storyPics';
import { txt } from '../ui';
import { anvilOf, hearth, slabOf, STRIKE } from './hearth';
import { blow, drift, ingot, lerp, light, mirrored, shade, vignette } from './kit';
import { Player, Shot, type Who } from './Shot';
import type { Staging, Tale } from './tale';
import type { Touch } from './touch';

const WHO = 'story.who.smith5';
const SIZE = 0.8;
/** Where his hammer comes down in the painted forge, and the low end of it in the picture of his blow, from the foot. */
const HIT = { x: STRIKE.x + 26, y: STRIKE.y - 10 };
const BLOW = { x: 669 - 290, y: 631 - 646 };
/** The rhythm of the war drum: the time before each blow, and where it is seen from. */
const BEATS: [ms: number, view: 'wide' | 'low' | 'metal'][] = [
  [1000, 'wide'], [900, 'wide'], [820, 'low'], [700, 'low'], [600, 'metal'], [520, 'wide'], [450, 'low'], [390, 'metal'],
  [340, 'wide'], [300, 'low'], [265, 'metal'], [240, 'wide'], [220, 'low'], [205, 'metal'], [195, 'wide'], [190, 'low'],
];
const VIEW = { wide: { x: 360, y: 470, zoom: 1.02, tilt: 0 }, low: { x: 330, y: 330, zoom: 1.5, tilt: -5 }, metal: { x: 392, y: 590, zoom: 1.95, tilt: 4 } };

let shots: Shot[] = [];

/** The whole picture leans, around the middle of the glass. */
function tilt(shot: Shot, deg: number): void {
  const { width, height } = shot.scene.scale;
  const a = (deg * Math.PI) / 180;
  const [cx, cy] = [width / 2, height * 0.42];
  shot.root.setAngle(deg).setPosition(cx - cx * Math.cos(a) + cy * Math.sin(a), cy - cx * Math.sin(a) - cy * Math.cos(a));
}

/** The sound of a blow, written across the picture. */
function shout(tale: Tale, words: string, x: number, y: number, size: number, ms: number, color: string): void {
  const { scene, calm } = tale;
  const it = txt(scene, x, y, t(words), size, color, { weight: 700, stroke: true }).setDepth(22).setAngle(-9);
  it.setStroke('#2a0f06', size * 0.24);
  if (!calm) scene.tweens.add({ targets: it, scale: { from: size > 120 ? 1.25 : 1.7, to: 1 }, duration: 90, ease: 'Cubic.easeIn' });
  scene.tweens.add({ targets: it, alpha: 0, y: calm ? y : y - 34, delay: ms * 0.6, duration: ms * 0.4, onComplete: () => it.destroy() });
}

/** Black, a low fire, and a broad back. */
function silence(tale: Tale, from: number): number {
  const { scene, tl, fx, calm, set } = tale;
  const { width, height } = scene.scale;
  const p = setPalette(set);
  const base = Math.max(width / 720, height / 1280);
  const shot = new Shot(scene, 1);
  shots.push(shot);
  const back = shot.layer(0.85);
  const front = shot.layer(0.85);
  const body = shot.layer(1);
  const near = shot.layer(1.25);
  const fire = hearth(shot, set, back, front);
  const dark = shade(shot, front, 0x090305).setAlpha(0.62);
  const ember = light(front, 400, 560, 900, 1000, 0xff7a24, 0.3);
  const him = new Player(shot, body, ['smith5-back'], 0.94, 262, 1262, 260);
  him.actor.lit = 0.06;
  him.actor.light = 1;
  him.actor.lightColor = 0xffa860;
  drift(shot, near, 24, { color: 0xffa040, size: 12, fall: -70, sway: 40, alpha: 0.8 });
  vignette(shot);
  const cam = { x: 360, y: 720, zoom: calm ? 1.04 : 1.3 };
  let breath = 0;
  let clock = 0;
  shot.each(dt => {
    clock += dt;
    fire.power = 0.32 + 0.7 * breath;
    ember.setAlpha(0.3 + 0.5 * breath + 0.04 * Math.sin(clock / 90));
    dark.setAlpha(0.62 - 0.4 * breath);
    him.actor.lit = 0.06 + 0.42 * breath;
    shot.look(cam, { x: width / 2, y: height * 0.42 }, cam.zoom * base);
  });
  tl.at(from, () => music(null));
  tl.span(from + 300, 1500, k => tale.veil(0x000000, 1 - k), EASE.soft);
  if (!calm) tl.span(from + 300, 9000, k => (cam.zoom = lerp(1.3, 1.04, k)), EASE.soft);
  // he breathes in, and the furnace breathes with him
  const breathe = (at: number, depth: number) => {
    tl.at(at, () => sfx('bellows'));
    tl.span(at, 1100, k => {
      breath = depth * k;
      if (!calm) him.actor.y = 1262 - 16 * k;
    }, EASE.soft);
    tl.at(at + 1200, () => {
      sfx('fire');
      if (!calm) fx.shake(4 + depth * 6);
      for (let i = 0; i < 8; i++) fx.embers(width * 0.6, height * (0.3 + 0.03 * i), 2, p, 300, 700);
    });
    tl.span(at + 1200, 1000, k => {
      breath = depth * (1 - 0.7 * k);
      if (!calm) him.actor.y = 1246 + 16 * k;
    }, EASE.soft);
  };
  breathe(from + 1300, 0.45);
  const one = tale.say(from + 3300, WHO, 'story.ruins.1');
  breathe(one + 50, 0.75);
  const two = tale.say(one + 700, WHO, 'story.ruins.2');
  // the word wakes the fire
  const wake = two + 100;
  tale.hold(two, wake + 1000);
  tl.at(wake, () => {
    sfx('ignite');
    sfx('impact');
    fire.surge(1);
    if (!calm) fx.shake(20);
    fx.flash(0xffa040, 0.5, 260);
    for (let i = 0; i < 20; i++) fx.embers(width / 2, height * (0.3 + 0.03 * i), 2, p, 620, 1000);
  });
  tl.span(wake, 240, k => (breath = lerp(0.25, 1.25, k)), EASE.out);
  if (!calm) tl.span(wake + 200, 640, k => (cam.zoom = 1.04 + 1.6 * k * k));
  tl.at(wake + 860, () => shot.show(false));
  return wake + 860;
}

/** Into his eye, where the fire already burns. */
function eyes(tale: Tale, from: number): number {
  const { scene, tl, fx, calm, set } = tale;
  const { width, height } = scene.scale;
  const p = setPalette(set);
  const base = Math.max(width / 720, height / 1280);
  const shot = new Shot(scene, 1).show(false);
  shots.push(shot);
  const far = shot.layer(0.6);
  const body = shot.layer(1);
  far.add(scene.add.rectangle(360, 640, 2600, 3000, 0x120807));
  const wheel = shot.into(far, () => rays(scene, 360, 540, 2300, 0x9a5a1c, 0)).setAlpha(0.55);
  // 1100 x 391 pixels, shown 1.75 times as big: a face as wide as the glass
  body.add(scene.add.image(360, 540, art('cutin-dwarf')).setDisplaySize(1650, 586));
  const edge = scene.add.graphics();
  for (const s of [-1, 1]) {
    edge.fillStyle(0x1a0b06).fillRect(-600, 540 + s * 293 - 9, 1920, 18);
    edge.fillStyle(p.mid).fillRect(-600, 540 + s * 293 - 4, 1920, 8);
  }
  body.add(edge);
  // the right eye of the picture
  const EYE = { x: 360 + (588 - 550) * 1.5 + 100, y: 540 + (215 - 195.5) * 1.5 };
  const spark = light(body, EYE.x, EYE.y, 10, 10, p.hot);
  vignette(shot, 0.8);
  const cam = { x: 360, y: 540, zoom: 0.94 };
  shot.each(dt => {
    wheel.angle += dt * 0.03;
    shot.look(cam, { x: width / 2, y: height * 0.42 }, cam.zoom * base);
  });
  tl.at(from, () => {
    shot.show(true);
    sfx('cutin');
    fx.flash(0xffffff, 0.7, 140);
    if (!calm) fx.shake(16);
  });
  tl.span(from, 1050, k => (cam.zoom = 0.94 + (calm ? 0 : 0.08 * k)), EASE.out);
  tl.at(from + 520, () => sfx('charge'));
  tl.span(from + 520, 560, k => spark.setDisplaySize(520 * k + 40, 90 * k + 20).setAlpha(k));
  if (!calm) tl.span(from + 1050, 420, k => {
    cam.x = lerp(360, EYE.x, k);
    cam.y = lerp(540, EYE.y, k);
    cam.zoom = 1.02 + 4 * k * k;
  }, EASE.fall);
  tl.span(from + 1150, 320, k => tale.veil(p.hot, k), EASE.fall);
  const end = from + 1480;
  tale.hold(from, end);
  tl.at(end, () => shot.show(false));
  return end;
}

/** The war drum: blow after blow, faster and faster, until the blade outshines the room. */
function fury(tale: Tale, from: number): number {
  const { scene, tl, fx, calm, set } = tale;
  const { width, height } = scene.scale;
  const p = setPalette(set);
  const base = Math.max(width / 720, height / 1280);
  const shot = new Shot(scene, 1).show(false);
  shots.push(shot);
  const back = shot.layer(1);
  const men = shot.layer(1);
  const front = shot.layer(1);
  const near = shot.layer(1.3);
  const fire = hearth(shot, set, back, front, STRIKE.y + 8);
  const wheel = shot.into(back, () => rays(scene, HIT.x, HIT.y, 1700, p.hot, 0)).setAlpha(0);
  const him = new Player(shot, men, ['smith5-raised', 'smith5-struck'], SIZE, 0, 0, 160);
  him.actor.lightColor = 0xffcc88;
  const FOOT = { x: HIT.x - BLOW.x * SIZE, y: HIT.y + 4 - BLOW.y * SIZE };
  const RAISED = { x: 268, y: 694 };
  front.add(scene.add.image(HIT.x, STRIKE.y - 8, ingot(scene, p, 'dwarf')).setScale(1, 0.85));
  const glow = light(front, HIT.x, HIT.y, 420, 240, p.mid, 0.4);
  const core = light(front, HIT.x, HIT.y, 300, 120, 0xffffff, 0);
  drift(shot, near, 40, { color: 0xffb050, size: 15, fall: -330, sway: 70, alpha: 1 });
  vignette(shot, 0.7);
  const cam = { ...VIEW.wide };
  let heat = 0;
  let kick = 0;
  let flare = 0;
  shot.each(dt => {
    kick *= Math.exp(-dt / 150);
    flare *= Math.exp(-dt / 210);
    wheel.angle += dt * (0.01 + 0.06 * heat);
    wheel.setAlpha(0.75 * heat * heat);
    fire.power = 0.45 + 0.75 * heat;
    glow.setDisplaySize(420 + 900 * heat + 300 * flare, 240 + 700 * heat + 240 * flare).setAlpha(0.35 + 0.45 * heat + 0.2 * flare);
    core.setDisplaySize(300 + 260 * heat + 200 * flare, 110 + 150 * heat + 90 * flare).setAlpha(0.25 + 0.6 * heat);
    him.actor.light = Math.min(1.2, 0.5 + 0.5 * heat + 0.4 * flare);
    shot.look(cam, { x: width / 2, y: height * 0.42 }, (cam.zoom + kick) * base);
    tilt(shot, calm ? 0 : cam.tilt);
  });
  const raise = () => {
    him.pose('smith5-raised', RAISED.x, RAISED.y, -0.05, -4);
  };
  tl.at(from, () => {
    shot.show(true);
    him.actor.x = RAISED.x;
    him.actor.y = RAISED.y;
    him.actor.set('smith5-raised').kick(-0.08, -6);
    sfx('whoosh');
  });
  tl.span(from, 260, k => tale.veil(p.hot, 1 - k), EASE.out);
  let at = from;
  BEATS.forEach(([gap, view], i) => {
    const start = at;
    const hit = (at += gap);
    const k = (i + 1) / BEATS.length;
    if (i) tl.at(start + Math.min(170, gap * 0.4), raise);
    // the camera jumps between the blows, never in one
    if (!calm) tl.at(start + Math.min(170, gap * 0.4), () => Object.assign(cam, VIEW[view]));
    if (gap > 480) tl.span(start + gap * 0.4, gap * 0.5, q => (him.actor.tremble = 3 * q));
    tl.show(hit - 60, () => {
      const g = (x: number, y: number): [number, number] => {
        const a = shot.glass(men, x, y);
        return [a.x, a.y];
      };
      if (!calm && gap > 230) fx.smear(g(60, 200), g(330, 60), g(HIT.x, HIT.y - 60), 80 * base * cam.zoom, p, 150);
    });
    tl.at(hit, () => {
      him.actor.tremble = 0;
      him.actor.x = FOOT.x;
      him.actor.y = FOOT.y;
      him.actor.set('smith5-struck').kick(0.1, 5);
      heat = k;
      flare = 1;
      fire.surge(0.4 + 0.5 * k);
      const g = shot.glass(front, HIT.x, HIT.y);
      const power = 0.8 + 0.55 * k;
      blow(tale, g.x, g.y, p, power);
      if (!calm) {
        fx.hitStop(gap > 280 ? 70 : 34);
        kick = 0.07;
      }
      for (const side of [-1, 1]) fx.puffs(g.x + side * (70 + Math.random() * 90), g.y - 20 - Math.random() * 50, 2, 0xffd9a0, { width: 90, up: 330, out: 150, size: 1.5, life: 800, alpha: 0.32 });
      if (i % 4 === 3) fx.shockRing(g.x, g.y, 620, 0xffffff, { squash: 0.36, life: 420 });
      if (i < 3 || i === 5 || i === 8 || i === 11) shout(tale, 'story.ruins.clang', width * (i % 2 ? 0.3 : 0.72), height * (i % 2 ? 0.7 : 0.66), 74 + 34 * k, Math.max(360, gap * 0.8), '#ffd873');
    });
  });
  tale.hold(from, at + 1000);
  tl.at(from, () => duck(1, 0));
  // the light takes the room
  tl.span(at + 90, 460, k => tale.veil(0xfff0c0, k), EASE.fall);
  tl.at(at + 560, () => shot.show(false));
  return at + 560;
}

/** One of the earlier masters, made of light. `low`: how high up the pillar of light his hammer comes down; `hit`: how far from his foot. */
interface Spirit { who: 1 | 2 | 3 | 4; x: number; y: number; low: number; size: number; flip: boolean; color: number; hit: number }
const SPIRITS: Spirit[] = [
  { who: 1, x: 64, y: 640, low: 420, size: 0.6, flip: false, color: 0xffd36a, hit: 549 - 193 },
  { who: 2, x: 692, y: 640, low: 640, size: 0.58, flip: true, color: 0x7fdcff, hit: 847 - 347 },
  { who: 3, x: 566, y: 350, low: 390, size: 0.6, flip: true, color: 0xff7a48, hit: 637 - 288 },
  { who: 4, x: 176, y: 350, low: 200, size: 0.66, flip: false, color: 0xc6a8ff, hit: 754 - 336 },
];

/** The circle of runes he works in, one mark for every master. */
function circle(scene: Phaser.Scene, p: Palette): string {
  return paint(scene, 'fx-rune-circle', 900, 900, ctx => {
    ctx.translate(450, 450);
    ctx.strokeStyle = css(p.hot);
    ctx.shadowColor = css(p.mid);
    ctx.shadowBlur = 14;
    ctx.lineJoin = ctx.lineCap = 'round';
    for (const [r, w] of [[432, 7], [414, 3], [338, 5]]) {
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, 7);
      ctx.stroke();
    }
    const runes = ['M-12 24 L-12 -24 L14 -8 L-12 6', 'M0 -26 L16 0 L0 26 L-16 0 Z M0 26 L0 -26', 'M-14 24 L-14 -24 L14 4 M14 24 L14 -24', 'M-14 -24 L14 24 M14 -24 L-14 24', 'M0 26 L0 -26 M-16 -12 L0 -26 L16 -12', 'M-14 -24 L12 -4 L-12 8 L14 24'];
    ctx.lineWidth = 7;
    for (let i = 0; i < 18; i++) {
      ctx.save();
      ctx.rotate((i / 18) * Math.PI * 2);
      ctx.translate(0, -376);
      ctx.stroke(new Path2D(runes[i % runes.length]));
      ctx.restore();
    }
    ctx.lineWidth = 4;
    for (const turn of [0, Math.PI / 4]) {
      ctx.save();
      ctx.rotate(turn);
      ctx.strokeRect(-239, -239, 478, 478);
      ctx.restore();
    }
  });
}

/** The last blow, held and let go by the player; four masters of light strike with him. */
function last(tale: Tale, from: number): number {
  const { scene, tl, fx, calm, set } = tale;
  const { width, height } = scene.scale;
  const p = setPalette(set);
  const base = Math.max(width / 720, height / 1280);
  const shot = new Shot(scene, 1).show(false);
  shots.push(shot);
  const far = shot.layer(0.8);
  const back = shot.layer(0.9);
  const men = shot.layer(1);
  const front = shot.layer(1);
  const near = shot.layer(1.25);
  // the hall behind the light: the forge itself, almost gone
  far.add([scene.add.rectangle(360, 640, 3000, 3400, 0x0b0508), scene.add.image(360, 600, art(setBackdrop(set))).setDisplaySize(1120, 1991).setAlpha(0.2)]);
  const wheels = [rays, rays].map((make, i) => shot.into(back, () => make(scene, 360, 440, i ? 1500 : 2300, i ? 0xffffff : p.hot, 0)).setAlpha(0));
  const wheel = scene.add.image(360, 400, circle(scene, p)).setBlendMode('ADD').setAlpha(0);
  const pillar = light(back, 372, 100, 300, 2600, p.hot, 0);
  back.add(wheel);
  const S = 0.66;
  const mid = STRIKE.x;
  const ghosts = SPIRITS.map(s => {
    const pic = (pose: 'raised' | 'struck') => PEOPLE[`smith${s.who}-${pose}`];
    const halo = light(men, s.x, s.y - 260, 520, 640, s.color, 0);
    const body = scene.add.image(0, 0, '__DEFAULT');
    const shine = scene.add.image(0, 0, '__DEFAULT').setBlendMode('ADD');
    men.add([body, shine]);
    const wear = (pose: 'raised' | 'struck') => {
      const q = pic(pose);
      for (const img of [body, shine]) img.setTexture(q.key).setOrigin(q.footX / q.w, q.footY / q.h).setScale(s.size * (s.flip ? -1 : 1), s.size);
    };
    wear('raised');
    return { ...s, halo, body, shine, wear, seen: 0, down: false, flash: 0 };
  });
  const him = new Player(shot, men, ['smith5-raised', 'smith5-struck'], S, 392, 700, 200);
  him.actor.lightColor = 0xffd9a0;
  him.actor.light = 0.8;
  const other = mirrored(front, 360);
  for (const side of [front, other]) side.add([-516, -258, 0].map(x => slabOf(scene, STRIKE.y + 8).setX(x)));
  const anvil = anvilOf(scene, set);
  if (anvil) front.add(anvil);
  // the floor before it lies in the dark
  const floor = scene.add.graphics();
  floor.fillGradientStyle(0x0b0508, 0x0b0508, 0x0b0508, 0x0b0508, 0, 0, 1, 1).fillRect(-500, 860, 1720, 260);
  floor.fillStyle(0x0b0508).fillRect(-500, 1120, 1720, 900);
  front.add(floor);
  front.add(scene.add.image(mid, STRIKE.y - 8, ingot(scene, p, 'dwarf')).setScale(1.05, 0.9));
  const hot = light(front, mid, STRIKE.y - 14, 460, 220, p.hot, 0.7);
  drift(shot, near, 50, { color: 0xffd080, size: 13, fall: -210, sway: 60, alpha: 1 });
  vignette(shot, 0.8);
  const dial = scene.add.graphics().setDepth(21);
  shot.own(dial);

  const cam = { x: 372, y: 430, zoom: 0.76 };
  let charge = 0;
  let clock = 0;
  let after = 0;
  let dialSeen = 0;
  shot.each(dt => {
    clock += dt;
    wheels.forEach((w, i) => {
      w.angle += dt * (i ? -0.02 : 0.012) * (1 + 3 * charge);
      w.setAlpha((i ? 0.12 : 0.4) * charge + 0.12 * after);
    });
    wheel.setAngle(wheel.angle + dt * (0.004 + 0.03 * charge)).setAlpha(0.25 + 0.65 * charge);
    hot.setDisplaySize(460 + 260 * charge + 40 * Math.sin(clock / 70), 220 + 200 * charge).setAlpha(0.6 + 0.3 * charge);
    him.actor.light = 0.8 + 0.4 * charge;
    him.actor.tremble = calm || after ? 0 : 5 * charge;
    for (const g of ghosts) {
      g.flash *= Math.exp(-dt / 260);
      const sway = calm ? 0 : 6 * Math.sin(clock / 520 + g.who * 1.7);
      const [x, y] = g.down ? [mid + (g.flip ? 1 : -1) * g.hit * g.size, g.low] : [g.x, g.y + sway + 50 * (1 - g.seen)];
      g.halo.setPosition(x, y - 230).setAlpha(g.seen * (0.5 + 0.3 * g.flash)).setDisplaySize(560 + 300 * g.flash, 700 + 300 * g.flash);
      // they end in light, not in legs
      const a = g.seen * 0.95;
      g.body.setPosition(x, y).setTint(mix(0xffffff, g.color, 0.45), mix(0xffffff, g.color, 0.45), g.color, g.color).setAlpha(a, a, a * 0.2, a * 0.2);
      const b = g.seen * (0.42 + 0.45 * g.flash);
      g.shine.setPosition(x, y).setTintFill(g.color).setAlpha(b, b, 0, 0);
    }
    shot.look(cam, { x: width / 2, y: height * 0.42 }, cam.zoom * base);
    // the ring around the blade fills while it is held, one stone for each master
    dial.clear();
    if (dialSeen <= 0) return;
    const c = shot.glass(front, mid, STRIKE.y - 14);
    const r = 128 * base;
    const full = charge >= 1;
    const beat = full ? 0.5 + 0.5 * Math.sin(clock / 60) : 0;
    const start = -Math.PI / 2;
    dial.lineStyle(34, 0x160a06, 0.8 * dialSeen).strokeCircle(c.x, c.y, r);
    dial.lineStyle(18, 0x5a3a1c, dialSeen).strokeCircle(c.x, c.y, r);
    if (charge > 0) dial.lineStyle(20 + 8 * beat, full ? 0xffffff : 0xffc83a, dialSeen).beginPath().arc(c.x, c.y, r, start, start + Math.PI * 2 * Math.min(0.9999, charge)).strokePath();
    ghosts.forEach((g, i) => {
      const a = start + ((i + 1) / 4) * Math.PI * 2;
      const on = charge >= (i + 1) / 4 - 0.02;
      const [x, y] = [c.x + Math.cos(a) * r, c.y + Math.sin(a) * r];
      dial.fillStyle(0x160a06, dialSeen).fillCircle(x, y, 25);
      dial.fillStyle(on ? g.color : 0x6a5a50, dialSeen).fillCircle(x, y, 17 + (on ? 3 * beat : 0));
      if (on) dial.fillStyle(0xffffff, 0.85 * dialSeen).fillCircle(x - 5, y - 6, 5);
    });
  });

  tl.at(from, () => {
    shot.show(true);
    him.actor.set('smith5-raised').kick(-0.05, -3);
    music(null);
    duck(0.5, 0);
  });
  tl.span(from, 900, k => tale.veil(0xfff0c0, 1 - k), EASE.soft);
  if (!calm) tl.span(from, 2400, k => (cam.zoom = lerp(1.08, 0.76, k)), EASE.soft);
  const line = tale.say(from + 900, WHO, 'story.ruins.3');

  // --- the player holds, and lets go
  let held = false;
  let freed = false;
  let ready = 0;
  let come = 0;
  let sign: Phaser.GameObjects.Text | null = null;
  const holding: Touch = {
    words: 'story.ruins.tap',
    hand: ms => {
      const k = (ms % 2600) / 2600;
      return { x: width / 2 + 40, y: shot.glass(front, mid, STRIKE.y + 60).y, down: k < 0.12 ? k / 0.12 : k > 0.86 ? (1 - k) / 0.14 : 1 };
    },
    down: () => {
      held = true;
      sfx('charge');
    },
    up: () => {
      held = false;
      if (charge >= 1) freed = true;
    },
    update: (dt, idle) => {
      dialSeen = Math.min(1, dialSeen + dt / 260);
      if (held || idle > 3200) charge = Math.min(1, charge + dt / 2900);
      const n = Math.min(4, Math.floor(charge * 4 + 0.02));
      while (come < n) {
        const g = ghosts[come++];
        g.flash = 1;
        const at = shot.glass(men, g.x, g.y - 260);
        rising.push(g);
        sfx('coin', come * 2);
        sfx('cast');
        fx.shockRing(at.x, at.y, 330, g.color, { life: 600 });
        fx.sparks(at.x, at.y, 26, p, { speed: 520, size: 1, gravity: -160, life: 900 });
        if (!calm) fx.shake(5 + come * 3);
      }
      const c = shot.glass(front, mid, STRIKE.y - 14);
      if (charge > 0 && charge < 1 && Math.random() < dt / 60) fx.gather(c.x, c.y, 3, p, 330 * base);
      if (!calm && charge > 0.5 && Math.random() < dt / 260) fx.lightning(c.x, c.y, c.x + (Math.random() - 0.5) * width, c.y - height * (0.2 + 0.3 * Math.random()), p, { life: 130, width: 8 });
      if (charge < 1) return false;
      if (!sign) {
        sign = txt(scene, width / 2, height * 0.735, t('story.ruins.now'), 104, '#ffe28a', { weight: 700, stroke: true }).setStroke('#2a0f06', 24).setDepth(52);
        sfx('levelup');
        fx.flash(0xffffff, 0.3, 160);
      }
      ready += dt;
      sign.setScale(1 + (calm ? 0 : 0.07 * Math.sin(ready / 70)));
      // it is let go in any case
      if (!freed && !(ready > (held ? 1800 : 450))) return false;
      sign.destroy();
      return true;
    },
  };
  const rising: (typeof ghosts)[number][] = [];
  shot.each(dt => rising.forEach(g => (g.seen = Math.min(1, g.seen + dt / 420))));
  const gate = line + 100;
  tale.play(gate, holding);

  // --- all five hammers
  const hit = gate + 330;
  tale.hold(gate, hit + 4400);
  tl.at(gate + 10, () => {
    dialSeen = 0;
    duck(0, 0.1);
    sfx('whoosh');
    him.actor.kick(-0.12, -8);
    ghosts.forEach(g => (g.seen = 1));
  });
  if (!calm) tl.span(gate + 10, 280, k => (cam.zoom = 0.76 - 0.03 * k), EASE.out);
  tl.at(hit, () => {
    after = 1;
    him.actor.x = mid + 6 - BLOW.x * S;
    him.actor.y = STRIKE.y - 8 - BLOW.y * S;
    him.actor.set('smith5-struck').kick(0.14, 6);
    ghosts.forEach(g => {
      g.down = true;
      g.flash = 1;
      g.wear('struck');
    });
    const g = shot.glass(front, mid, STRIKE.y - 12);
    for (const s of ['explode', 'impact', 'clang', 'hammer'] as const) sfx(s);
    if (!calm) {
      cam.zoom = 0.8;
      fx.impactFrame(g.x, g.y, on => {
        him.actor.ink(on);
        far.setVisible(!on);
        back.setVisible(!on);
      }, 130);
      fx.hitStop(380);
      fx.shake(44, 1.8);
      fx.punch(g.x, g.y, 0.13);
      fx.speedLines(g.x, g.y, 0xfff0c0, 700);
      for (const x of [-0.1, 0.2, 0.8, 1.1]) fx.lightning(g.x, g.y, width * x, height * (0.02 + 0.12 * Math.abs(x - 0.5)), p, { life: 520, width: 16 });
    }
    fx.flash(0xffffff, 0.85, 340);
    fx.sparks(g.x, g.y, 110, p, { angle: -90, spread: 190, speed: 1900, size: 2, gravity: 1000, life: 1600 });
    SPIRITS.forEach((s, i) => fx.shockRing(g.x, g.y, 420 + i * 190, s.color, { squash: 0.42, life: 620 + i * 170 }));
    shout(tale, 'story.ruins.crash', width * 0.5, height * 0.74, 150, 1700, '#fff0b0');
  });
  tl.show(hit + 60, () => {
    if (!calm) fx.slow(0.32, 1300);
  });
  tl.span(hit + 40, 1100, k => pillar.setDisplaySize(120 + 300 * k, 2800).setAlpha(0.8 * Math.sin(Math.PI * Math.min(1, k * 1.3 + 0.1))), EASE.out);
  if (!calm) for (let ms = 150; ms < 1500; ms += 150) tl.show(hit + ms, () => {
    fx.shake(16 - ms / 110);
    // dust and stones of the old hall
    fx.puffs(Math.random() * width, height * 0.1, 3, 0x8a7060, { width: 260, up: -260, out: 60, size: 1.2, life: 1100, alpha: 0.4 });
  });
  // the masters look on for one more breath, then they go into the blade
  tl.at(hit + 1500, () => sfx('alchemy'));
  ghosts.forEach((g, i) => {
    const go = hit + 1550 + i * 170;
    tl.at(go, () => {
      rising.length = 0;
      const a = shot.glass(men, mid + (g.flip ? 170 : -170), 430);
      fx.sparks(a.x, a.y, 22, p, { speed: 420, size: 1.1, gravity: 340, life: 900 });
      sfx('coin', 8 - i);
    });
    tl.span(go, 620, k => (g.seen = 1 - k), EASE.soft);
  });
  const end = hit + 2900;
  tl.span(end - 420, 420, k => tale.veil(0xfff4d8, k), EASE.fall);
  tl.at(end, () => shot.show(false));
  return end;
}

/** A tub of iron-bound stone, and the water in it. */
function tub(scene: Phaser.Scene): string {
  return paint(scene, 'fx-dwarf-tub', 640, 520, ctx => {
    ctx.lineJoin = 'round';
    const side = new Path2D('M20 60 L620 60 L574 520 L66 520 Z');
    const fill = ctx.createLinearGradient(20, 0, 620, 0);
    fill.addColorStop(0, '#5a5560');
    fill.addColorStop(0.35, '#3b3742');
    fill.addColorStop(1, '#1c1a22');
    ctx.fillStyle = fill;
    ctx.fill(side);
    ctx.save();
    ctx.clip(side);
    ctx.strokeStyle = '#141118';
    ctx.lineWidth = 6;
    for (const x of [130, 240, 360, 480]) ctx.stroke(new Path2D(`M${x} 60 L${320 + (x - 320) * 0.86} 520`));
    for (const y of [130, 390]) {
      const gold = ctx.createLinearGradient(0, y, 0, y + 56);
      gold.addColorStop(0, '#ffe29a');
      gold.addColorStop(0.45, '#c98a2c');
      gold.addColorStop(1, '#6a3c12');
      ctx.fillStyle = gold;
      ctx.fillRect(0, y, 640, 56);
      ctx.strokeRect(-10, y, 660, 56);
    }
    ctx.strokeStyle = '#ffc24a';
    ctx.lineWidth = 9;
    ctx.stroke(new Path2D('M150 350 L150 230 L190 270 L150 300 M260 350 L260 230 L310 350 L310 230 M380 230 L420 290 L380 350 L340 290 Z M480 350 L480 230 M450 262 L480 230 L510 262'));
    ctx.restore();
    ctx.strokeStyle = '#120e14';
    ctx.lineWidth = 9;
    ctx.stroke(side);
    // the rim, seen a little from above
    ctx.fillStyle = '#6d6774';
    ctx.beginPath();
    ctx.ellipse(320, 60, 304, 50, 0, 0, 7);
    ctx.fill();
    ctx.stroke();
    const water = ctx.createLinearGradient(0, 24, 0, 96);
    water.addColorStop(0, '#123a56');
    water.addColorStop(1, '#4fb4d8');
    ctx.fillStyle = water;
    ctx.beginPath();
    ctx.ellipse(320, 62, 268, 36, 0, 0, 7);
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.stroke();
  });
}

/** The quench, and what lies on the anvil when the steam has gone. */
function steam(tale: Tale, from: number): number {
  const { scene, tl, fx, calm, set } = tale;
  const { width, height } = scene.scale;
  const p = setPalette(set);
  const base = Math.max(width / 720, height / 1280);
  const shot = new Shot(scene, 1).show(false);
  shots.push(shot);
  const back = shot.layer(0.8);
  const men = shot.layer(1);
  const front = shot.layer(1);
  const near = shot.layer(1.2);
  back.add(scene.add.image(360, 560, art(setBackdrop(set))).setDisplaySize(1000, 1778).setTint(0x7a6a78));
  const him = new Player(shot, men, ['smith5-quench'], 0.98, 190, 1050, 500);
  him.actor.lightColor = 0xffb060;
  him.actor.light = 1;
  const TUB = { x: 452, y: 1006 };
  const steel = light(men, 0, 0, 420, 220, p.hot, 0.7);
  // only its front hides the blade
  front.add(scene.add.image(TUB.x, TUB.y - 60, tub(scene)).setOrigin(0.5, 0).setScale(0.8, 1));
  const floor = scene.add.graphics();
  floor.fillGradientStyle(0x0b0508, 0x0b0508, 0x0b0508, 0x0b0508, 0, 0, 1, 1).fillRect(-500, 960, 1720, 190);
  floor.fillStyle(0x0b0508).fillRect(-500, 1150, 1720, 900);
  men.add(floor);
  drift(shot, near, 24, { color: 0xffb050, size: 13, fall: -150, sway: 50, alpha: 0.9 });
  vignette(shot, 0.8);
  const cam = { x: 372, y: 740, zoom: calm ? 1 : 1.16 };
  const dip = { x: 0, y: 0, turn: 0 };
  shot.each(() => {
    him.actor.x = 190 + dip.x;
    him.actor.y = 1050 + dip.y;
    him.actor.lean = dip.turn;
    const at = him.at('smith5-quench', 550, 508);
    steel.setPosition(him.actor.x + at.x, him.actor.y + at.y);
    shot.look(cam, { x: width / 2, y: height * 0.42 }, cam.zoom * base);
  });
  tl.at(from, () => {
    shot.show(true);
    duck(1, 0);
  });
  tl.span(from, 420, k => tale.veil(0xfff4d8, 1 - k), EASE.out);
  if (!calm) tl.span(from, 1500, k => (cam.zoom = lerp(1.16, 1, k)), EASE.soft);
  // lifted once, then down without a doubt
  tl.span(from + 500, 620, k => Object.assign(dip, { x: 14 * k, y: -66 * k, turn: -5 * k }), EASE.out);
  const into = from + 1420;
  tl.span(into - 190, 190, k => Object.assign(dip, { x: 14 + 20 * k, y: lerp(-66, 84, k), turn: lerp(-5, 13, k) }), EASE.fall);
  tale.hold(from, into + 2500);
  const mouth = () => shot.glass(front, TUB.x, TUB.y - 6);
  tl.at(into, () => {
    sfx('quench');
    sfx('impact');
    const g = mouth();
    if (!calm) {
      fx.hitStop(90);
      fx.shake(22);
    }
    steel.setTint(0xffffff);
    fx.sparks(g.x, g.y, 50, { ...p, core: 0xffffff, hot: 0xc8f0ff, mid: 0x6cc4e8 }, { angle: -90, spread: 110, speed: 1200, size: 1.4, gravity: 1700, life: 900 });
    fx.shockRing(g.x, g.y, 420, 0xffffff, { squash: 0.3, life: 500 });
    shout(tale, 'story.ruins.hiss', width * 0.36, height * 0.2, 112, 2000, '#ffffff');
  });
  for (let ms = 0; ms < 1700; ms += 70) tl.show(into + ms, () => {
    const g = mouth();
    fx.puffs(g.x + (Math.random() - 0.5) * 200, g.y, 3, 0xffffff, { width: 300 + ms * 0.4, up: 700 + ms * 0.3, out: 340, size: 2 + ms / 800, life: 1500, alpha: 0.7 });
  });
  for (const ms of [500, 1050]) tl.show(into + ms, () => sfx('quench'));
  tl.span(into, 1100, k => steel.setAlpha(0.8 * (1 - k)));
  tl.span(into + 500, 1200, k => tale.veil(0xf4f7fa, k), EASE.soft);
  const clear = into + 1950;
  tl.at(clear, () => shot.show(false));
  return clear;
}

/** Out of the steam: the finished blade; then he turns round. */
function torch(tale: Tale, from: number): number {
  const { scene, tl, fx, calm, set } = tale;
  const { width, height } = scene.scale;
  const p = setPalette(set);
  const base = Math.max(width / 720, height / 1280);
  const shot = new Shot(scene, 1).show(false);
  shots.push(shot);
  const back = shot.layer(0.9);
  const front = shot.layer(0.9);
  const body = shot.layer(1);
  const near = shot.layer(1.2);
  const fire = hearth(shot, set, back, front);
  fire.power = 0.5;
  const halo = light(front, 366, 610, 620, 260, p.hot, 0.6);
  const sword = scene.add.image(360, STRIKE.y - 10, art('wpn-sword-3'));
  sword.setScale(470 / Math.hypot(sword.width, sword.height)).setAngle(43);
  front.add(sword);
  const glint = light(front, 0, 0, 10, 10, 0xffffff);
  const dim = shade(shot, front, 0x120709);
  const wheel = shot.into(body, () => rays(scene, 360, 560, 1700, p.hot, 0)).setAlpha(0);
  // as big as fits between the sides of a tall screen
  const WIDE = Math.min(0.86, 0.9 / base);
  const him = new Player(shot, body, ['smith5-back', 'smith5-give'], WIDE, 360, 1700, 260);
  him.actor.img.setVisible(false);
  him.actor.lightColor = 0xffd9a8;
  him.actor.light = 1;
  const star = light(near, 0, 0, 10, 10, p.hot);
  drift(shot, near, 26, { color: 0xffd080, size: 12, fall: -80, sway: 50, alpha: 0.9 });
  vignette(shot, 0.8);
  const cam = { x: calm ? 366 : 250, y: 640, zoom: calm ? 1.3 : 1.75 };
  let ms = 0;
  shot.each(dt => {
    if ((ms -= dt) < 0) {
      ms = 170;
      // the metal still breathes
      const a = shot.glass(front, 230 + Math.random() * 280, STRIKE.y - 10);
      if (!him.actor.img.visible) fx.puffs(a.x, a.y, 1, 0xffffff, { width: 60, up: 260, out: 20, size: 1.1, life: 1500, alpha: 0.26 });
    }
    shot.look(cam, { x: width / 2, y: height * 0.42 }, cam.zoom * base);
  });
  tl.at(from, () => shot.show(true));
  tl.span(from + 100, 1700, k => tale.veil(0xf4f7fa, 1 - k), EASE.soft);
  if (!calm) tl.span(from, 3300, k => (cam.x = lerp(250, 440, k)), EASE.soft);
  tl.at(from + 1900, () => {
    sfx('coin', 8);
    music('forge');
  });
  tl.span(from + 1900, 900, k => glint.setPosition(200 + 340 * k, STRIKE.y - 16).setDisplaySize(260, 130).setAlpha(Math.sin(Math.PI * k)));
  // his back first, then the face
  const comes = from + 3300;
  tale.hold(from, comes + 1500);
  tl.at(comes, () => {
    him.actor.img.setVisible(true);
    him.actor.lit = 0.55;
    him.actor.set('smith5-back');
    him.actor.x = 360 - 40 * WIDE;
  });
  tl.span(comes, 1000, k => {
    cam.zoom = lerp(calm ? 1.3 : 1.75, 1.02, k);
    cam.x = lerp(calm ? 366 : 440, 360, k);
    cam.y = lerp(640, 560, k);
    dim.setAlpha(0.5 * k);
    him.actor.y = calm ? 1130 : lerp(1900, 1130, k);
  }, EASE.soft);
  const turn = comes + 1300;
  tl.at(turn, () => {
    him.pose('smith5-give', 360 - 78 * WIDE, 1036, -0.05, 4, 160);
    if (!calm) him.actor.easeFrom(-46, 0);
    sfx('whoosh');
  });
  tl.span(turn, 700, k => {
    him.actor.lit = 0.55 + 0.45 * k;
    wheel.setAlpha(0.3 * k);
    halo.setAlpha(0.6 * (1 - k));
  });
  shot.each(dt => (wheel.angle += dt * 0.008));
  const four = tale.say(turn + 700, WHO, 'story.ruins.4');
  const five = tale.say(four + 100, WHO, 'story.ruins.5');
  tl.at(five, () => {
    him.actor.kick(-0.05, -2);
    sfx('cutin');
    if (!calm) fx.shake(6);
  });
  tl.span(five, 420, k => {
    // held out: nearer
    him.actor.size = WIDE * (1 + (calm ? 0 : 0.07 * k));
    him.actor.x = 360 - 78 * him.actor.size;
    him.actor.y = 1036 + 40 * k;
  }, EASE.out);
  shot.each(() => {
    const at = him.at('smith5-give', 672, 275);
    star.setPosition(him.actor.x + at.x, him.actor.y + at.y);
  });
  tl.span(five + 60, 800, k => star.setDisplaySize(320 + 260 * k, 320 + 260 * k).setAlpha(Math.sin(Math.PI * k) * 0.8));
  const six = tale.say(five + 150, WHO, 'story.ruins.6');
  tl.at(six, () => {
    sfx('levelup');
    sfx('clang');
  });
  tl.span(six, 800, k => {
    star.setDisplaySize(300 + 2600 * k, 300 + 2600 * k).setAlpha(k);
    wheel.setAlpha(0.3 + 0.7 * k);
    tale.veil(p.core, k);
  }, EASE.fall);
  tl.at(six + 820, () => shot.show(false));
  return six + 820;
}

const SPIRIT_ART = SPIRITS.flatMap(s => [`smith${s.who}-raised`, `smith${s.who}-struck`] as Who[]);

/** The last master: the grandmaster dwarf of the ruins. He shows his whole craft once, and the player strikes the last blow. */
export const ruins: Staging = {
  art: ['bg-forge', setBackdrop('dwarf'), 'cutin-dwarf', 'wpn-sword-3', 'smith5-back', 'smith5-raised', 'smith5-struck', 'smith5-quench', 'smith5-give', ...SPIRIT_ART],
  tell(tale) {
    const own: Shot[] = (shots = []);
    tale.tl.at(0, () => tale.bars.set(1));
    const end = torch(tale, steam(tale, last(tale, fury(tale, eyes(tale, silence(tale, 0))))));
    return { end, update: dt => own.forEach(s => s.update(dt)), destroy: () => own.forEach(s => s.destroy()) };
  },
};
