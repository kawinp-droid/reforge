import type Phaser from 'phaser';
import { duck, music, sfx } from '../../audio';
import { art } from '../art';
import { setBackdrop, setPalette } from '../forgeSet';
import type { Point } from '../fx/cinema';
import { rays } from '../fx/rays';
import { paint } from '../fx/textures';
import { EASE } from '../fx/Timeline';
import { PEOPLE } from '../storyPics';
import { hearth, slabOf, STRIKE } from './hearth';
import { heroIn, heroSwing, swingAt } from './hero';
import { blow, drift, ingot, lerp, light, mirrored, shade, vignette } from './kit';
import { Player, Shot } from './Shot';
import type { Staging, Tale } from './tale';
import type { Touch } from './touch';

const WHO = 'story.who.smith2';
/** Where the block of ice stands in the frozen forge (720 x 1280), and how big. */
const BLOCK = { x: 462, y: 922, size: 0.96 };
const ICE = PEOPLE['smith2-cracking'];
/** Blows until it breaks. */
const BLOWS = 8;

interface Crack { from: Point[]; born: number }

/** The ice, seen as a thing to be broken: cracks run from where it is hit, and light comes out of them. */
class Ice {
  private g: Phaser.GameObjects.Graphics;
  private cracks: Crack[] = [];
  private stars: Point[] = [];
  private clock = 0;
  private glow: Phaser.GameObjects.Image;
  private heart: Phaser.GameObjects.Image;
  hits = 0;
  jolt = 0;
  /** 0-1: how much the light in it wants out. */
  strain = 0;

  constructor(private shot: Shot, layer: Phaser.GameObjects.Container, behind: Phaser.GameObjects.Container) {
    this.glow = light(behind, BLOCK.x, BLOCK.y - 310, 760, 900, 0x58c8ff, 0.18);
    this.g = shot.scene.add.graphics();
    layer.add(this.g);
    this.heart = light(layer, BLOCK.x, BLOCK.y - 330, 200, 200, 0x9fe8ff, 0);
    shot.each(dt => this.update(dt));
  }

  /** A point of the picture, in the place. */
  static at(px: number, py: number): Point {
    return { x: BLOCK.x + (px - ICE.footX) * BLOCK.size, y: BLOCK.y + (py - ICE.footY) * BLOCK.size };
  }

  private solid(x: number, y: number): boolean {
    const px = (x - BLOCK.x) / BLOCK.size + ICE.footX;
    const py = (y - BLOCK.y) / BLOCK.size + ICE.footY;
    return px > 8 && py > 8 && px < ICE.w - 8 && py < ICE.h - 6 && this.shot.scene.textures.getPixelAlpha(Math.round(px), Math.round(py), 'smith2-frozen') > 128;
  }

  /** The nearest place on the ice to where the finger was. */
  near(p: Point): Point {
    const c = Ice.at(262, 330);
    for (let k = 0; k < 1; k += 0.08) {
      const q = { x: lerp(p.x, c.x, k), y: lerp(p.y, c.y, k) };
      if (this.solid(q.x, q.y)) return q;
    }
    return c;
  }

  hit(p: Point): void {
    this.hits++;
    this.jolt = 1;
    const arms = 4 + (this.hits % 3);
    const turn = Math.random() * 6.3;
    const run = (at: Point, a: number, steps: number, step: number, deep: number) => {
      const line = [at];
      for (let i = 0; i < steps; i++) {
        a += (Math.random() - 0.5) * 1.1;
        const next = { x: at.x + Math.cos(a) * step, y: at.y + Math.sin(a) * step };
        if (!this.solid(next.x, next.y)) break;
        line.push(next);
        at = next;
        if (deep && Math.random() < 0.28) run(at, a + (Math.random() < 0.5 ? 0.9 : -0.9), 3, step * 0.8, deep - 1);
      }
      if (line.length > 1) this.cracks.push({ from: line, born: this.clock });
    };
    // hit again near an old place, the old cracks run on; a second star there would only be a white blot
    if (this.stars.some(q => Math.hypot(q.x - p.x, q.y - p.y) < 90)) {
      const ends = this.cracks.map(c => c.from).filter(l => l.length > 2).sort(() => Math.random() - 0.5).slice(0, 4);
      for (const l of ends) {
        const [a, b] = l.slice(-2);
        run(b, Math.atan2(b.y - a.y, b.x - a.x), 4, 38, 1);
      }
      return;
    }
    this.stars.push(p);
    for (let i = 0; i < arms; i++) run(p, turn + (i / arms) * Math.PI * 2, 3 + Math.round(this.hits * 0.5), 38, 1);
  }

  private update(dt: number): void {
    this.clock += dt;
    this.jolt *= Math.exp(-dt / 80);
    const { g } = this;
    g.clear();
    const lines = (width: number, color: number, alpha: number) => {
      g.lineStyle(width, color, alpha);
      for (const c of this.cracks) {
        const n = c.from.length - 1;
        const long = Math.min(n, ((this.clock - c.born) / 150) * n);
        g.beginPath();
        g.moveTo(c.from[0].x, c.from[0].y);
        for (let i = 1; i <= Math.ceil(long); i++) {
          const k = Math.min(1, long - i + 1);
          g.lineTo(lerp(c.from[i - 1].x, c.from[i].x, k), lerp(c.from[i - 1].y, c.from[i].y, k));
        }
        g.strokePath();
      }
    };
    lines(16 + 26 * this.strain, 0x7fdcff, 0.16 + 0.2 * this.strain);
    lines(5 + 9 * this.strain, 0xc8f4ff, 0.8);
    lines(2.5, 0xffffff, 1);
    // two beats and a rest: something in there is alive
    const t = (this.clock % 1300) / 1300;
    const beat = Math.exp(-(((t - 0.1) * 13) ** 2)) + 0.7 * Math.exp(-(((t - 0.32) * 13) ** 2));
    const more = this.hits / BLOWS;
    this.heart.setAlpha(Math.min(1, (0.35 + 0.4 * more) * beat + 0.3 * more + this.strain)).setDisplaySize(230 + 160 * more + 60 * beat + 700 * this.strain, 230 + 160 * more + 60 * beat + 700 * this.strain);
    this.glow.setAlpha(0.16 + 0.12 * beat + 0.4 * more + 0.4 * this.strain);
  }

  hide(): void {
    this.g.setVisible(false);
    this.heart.setVisible(false);
    this.glow.setVisible(false);
  }
}

/** The block's own picture in pieces, which fly at the glass. */
function shatter(shot: Shot, layer: Phaser.GameObjects.Container): (k: number) => void {
  const { scene } = shot;
  const img = scene.textures.get('smith2-cracking').getSourceImage() as HTMLImageElement;
  const [cx, cy] = [ICE.w / 2, 330];
  const N = 11;
  const ring = (r: number, seed: number) => Array.from({ length: N }, (_, i) => {
    const a = ((i + ((i * 7 + seed) % 5) * 0.12) / N) * Math.PI * 2;
    return [cx + Math.cos(a) * r * (0.85 + ((i * 3 + seed) % 4) * 0.1), cy + Math.sin(a) * r * (0.85 + ((i * 5 + seed) % 4) * 0.1)];
  });
  const [r1, r2, r3] = [ring(95, 1), ring(235, 2), ring(620, 3)];
  const cells = r1.flatMap((_, i) => {
    const j = (i + 1) % N;
    return [[[cx, cy], r1[i], r1[j]], [r1[i], r2[i], r2[j], r1[j]], [r2[i], r3[i], r3[j], r2[j]]];
  });
  const bits = cells.flatMap((cell, i) => {
    const l = Math.max(0, Math.floor(Math.min(...cell.map(p => p[0]))));
    const t = Math.max(0, Math.floor(Math.min(...cell.map(p => p[1]))));
    const w = Math.min(ICE.w, Math.ceil(Math.max(...cell.map(p => p[0])))) - l;
    const h = Math.min(ICE.h, Math.ceil(Math.max(...cell.map(p => p[1])))) - t;
    if (w < 6 || h < 6) return [];
    const key = paint(scene, `fx-iceshard-${i}`, w, h, ctx => {
      const shape = new Path2D();
      cell.forEach(([x, y], n) => (n ? shape.lineTo(x - l, y - t) : shape.moveTo(x - l, y - t)));
      shape.closePath();
      ctx.clip(shape);
      ctx.drawImage(img, -l, -t, ICE.w, ICE.h);
      ctx.globalCompositeOperation = 'source-atop';
      // ice through and through: nothing of her is on the pieces
      ctx.fillStyle = i % 3 ? 'rgba(150,226,250,0.86)' : 'rgba(224,250,255,0.9)';
      ctx.fill(shape);
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 5;
      ctx.stroke(shape);
    });
    const at = Ice.at(l + w / 2, t + h / 2);
    const piece = scene.add.image(at.x, at.y, key).setScale(BLOCK.size).setVisible(false);
    layer.add(piece);
    const a = Math.atan2(t + h / 2 - cy, l + w / 2 - cx);
    const far = 520 + ((i * 97) % 420);
    return [{ piece, at, vx: Math.cos(a) * far, vy: Math.sin(a) * far - 260, spin: ((i * 53) % 11 - 5) * 0.5, grow: 0.4 + ((i * 29) % 10) / 6 }];
  });
  shot.own({ destroy: () => scene.textures.getTextureKeys().filter(k => k.startsWith('fx-iceshard-')).forEach(k => scene.textures.remove(k)) });
  return s => {
    for (const b of bits) {
      b.piece.setVisible(s < 1.5).setPosition(b.at.x + b.vx * s * 1.5, b.at.y + b.vy * s * 1.5 + 1100 * s * s).setRotation(b.spin * s * 2.4).setScale(BLOCK.size * (1 + b.grow * s));
      b.piece.setAlpha(Math.min(1, (1.5 - s) * 2.5));
    }
  };
}

/** Snow blown against the lowest part of the picture; hides where the figures end. */
function snowbank(shot: Shot, layer: Phaser.GameObjects.Container, y: number): void {
  const { scene } = shot;
  const key = paint(scene, 'fx-snowbank', 900, 420, ctx => {
    const hump = (base: number, high: number, turn: number, top: string, low: string) => {
      ctx.beginPath();
      ctx.moveTo(0, 420);
      for (let x = 0; x <= 900; x += 12) ctx.lineTo(x, base - high * (0.55 * Math.sin(x / 118 + turn) + 0.3 * Math.sin(x / 47 + turn * 2) + 0.1 * Math.sin(x / 17)));
      ctx.lineTo(900, 420);
      ctx.closePath();
      const fill = ctx.createLinearGradient(0, base - high, 0, 420);
      fill.addColorStop(0, top);
      fill.addColorStop(0.35, low);
      fill.addColorStop(1, '#0e2036');
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(24,58,88,0.8)';
      ctx.stroke();
      // soft hollows, and grains that catch the light
      ctx.save();
      ctx.clip();
      for (let i = 0; i < 16; i++) {
        const [x, y] = [(i * 173) % 900, base + 60 + ((i * 71) % 220)];
        const soft = ctx.createRadialGradient(x, y, 4, x, y, 90);
        soft.addColorStop(0, i % 2 ? 'rgba(20,56,92,0.3)' : 'rgba(210,240,255,0.2)');
        soft.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = soft;
        ctx.fillRect(x - 90, y - 90, 180, 180);
      }
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.25 + ((i * 7) % 10) / 16})`;
        ctx.fillRect((i * 211) % 900, base - 20 + ((i * 89) % 240), 2 + (i % 3), 2 + (i % 3));
      }
      ctx.restore();
    };
    hump(56, 30, 0.6, '#a9d6ee', '#4f86ad');
    hump(128, 34, 2.9, '#d8f1fc', '#5d95ba');
  });
  layer.add(scene.add.image(360, y, key).setOrigin(0.5, 0));
}

let shots: Shot[] = [];

/** The frozen forge, and somebody in the ice. */
function rescue(tale: Tale, from: number): number {
  const { scene, tl, fx, calm, set } = tale;
  const { width, height } = scene.scale;
  const p = setPalette(set);
  const base = Math.max(width / 720, height / 1280);
  const shot = new Shot(scene, 1);
  shots.push(shot);
  const far = shot.layer(0.8);
  const back = shot.layer(1);
  const body = shot.layer(1);
  const front = shot.layer(1);
  const near = shot.layer(1.25);
  far.add(scene.add.image(360, 640, art('bg-ice-forge')).setDisplaySize(960, 1707));
  const beams = shot.into(far, () => rays(scene, 330, -60, 1900, 0xbfeaff, 0)).setAlpha(0.2);
  const shaft = light(far, 340, 120, 760, 1100, 0xa8e0ff, 0.35);
  const ice = new Ice(shot, front, back);
  const burst = shot.into(back, () => rays(scene, BLOCK.x, BLOCK.y - 320, 1700, p.hot, 0)).setAlpha(0);
  const her = new Player(shot, body, ['smith2-frozen', 'smith2-cracking', 'smith2-raised'], BLOCK.size, BLOCK.x, BLOCK.y, 60);
  her.actor.lightColor = 0xe8f8ff;
  her.actor.light = 0.9;
  const fly = shatter(shot, near);
  const hero = heroIn(shot, front, null, 104, 962, 0.86, 90);
  hero.lightColor = 0xcdeaff;
  hero.light = 0.55;
  snowbank(shot, front, 876);
  drift(shot, near, 46, { color: 0xffffff, size: 13, fall: 120, sway: 34, alpha: 0.75 });
  const dark = shade(shot, back);
  vignette(shot);

  const cam = { x: 340, y: 120, zoom: 1.35 };
  shot.each(dt => {
    beams.angle += dt * 0.0025;
    burst.angle += dt * 0.02;
    // the block is too heavy to move: it only shivers
    her.actor.x = BLOCK.x + (calm ? 0 : Math.sin(tick * 1.7) * 9 * ice.jolt + Math.sin(tick * 2.3) * 5 * ice.strain);
    tick++;
    shot.look(cam, { x: width / 2, y: height * 0.42 }, cam.zoom * base);
  });
  let tick = 0;

  tl.at(from, () => {
    music(null);
    her.actor.lit = 0.5;
  });
  tl.span(from, 1600, k => tale.veil(0x02060e, 1 - k), EASE.soft);
  tl.at(from + 300, () => sfx('whoosh'));
  // down the shaft of light to what it falls on
  if (calm) Object.assign(cam, { x: 360, y: 610, zoom: 1.02 });
  else {
    hero.x = -260;
    tl.span(from + 200, 3000, k => {
      cam.x = lerp(340, 372, k);
      cam.y = lerp(120, 590, k);
      cam.zoom = lerp(1.35, 1.08, k);
      shaft.setAlpha(0.35 + 0.25 * k);
    }, EASE.soft);
    tl.span(from + 2300, 1500, k => {
      hero.x = lerp(-260, 104, k);
      hero.y = 962 - Math.abs(Math.sin(k * Math.PI * 3)) * 12;
    }, EASE.out);
  }
  for (const ms of [2500, 3000, 3450]) tl.show(from + ms, () => {
    const g = shot.glass(front, hero.x, 940);
    fx.puffs(g.x, g.y, 3, 0xdff4ff, { width: 90, up: 30, out: 90, size: 0.6, life: 600, alpha: 0.5 });
  });
  tl.span(from + 2600, 1500, k => (her.actor.lit = 0.5 + 0.5 * k), EASE.soft);
  const one = tale.say(from + 3700, 'story.who.ice', 'story.mine.1');
  if (!calm) tl.span(from + 3700, one - from - 3700, k => (cam.zoom = 1.08 + 0.03 * k), EASE.soft);
  const two = tale.say(one + 100, 'story.who.ice', 'story.mine.2');
  tl.at(two, () => void hero.set('windup', true).kick(-0.04, -3));

  // --- the player breaks it
  const hit = (at: Point) => {
    if (ice.hits >= BLOWS) return;
    const g = shot.glass(front, at.x, at.y);
    ice.hit(at);
    const n = ice.hits;
    hero.set('half', true).kick(0.05, 4);
    since = 0;
    sfx('hammer', n);
    if (n > 4) sfx('clang');
    if (!calm) {
      fx.hitStop(34 + n * 9);
      fx.shake(6 + n * 2.4, n > 5 ? 0.008 : 0);
      fx.punch(g.x, g.y, 0.012 + n * 0.005);
    }
    fx.shards(g.x, g.y, 5 + n, 0xc4f1ff, 520 + n * 50);
    fx.sparks(g.x, g.y, 8 + n * 2, p, { speed: 620 + n * 50, life: 520, size: 0.8 });
    fx.shockRing(g.x, g.y, 120 + n * 26, p.hot, { life: 300 });
    dark.setAlpha(0.05 * n);
    if (n === 4) {
      her.pose('smith2-cracking', BLOCK.x, BLOCK.y, -0.02);
      sfx('charge');
      fx.flash(0xbfeaff, 0.45, 220);
    }
    if (n === BLOWS) {
      sfx('explode');
      fx.flash(0xe8faff, 0.7, 260);
    }
  };
  let since = 0;
  let alone = 0;
  const spots = [[262, 300], [150, 210], [380, 420], [300, 520], [120, 430], [390, 180], [262, 330], [262, 330]];
  const target = () => {
    const [x, y] = spots[Math.min(ice.hits, BLOWS - 1)];
    return Ice.at(x, y);
  };
  const breaking: Touch = {
    words: 'story.mine.tap',
    hand: clock => {
      const at = Ice.at(300, 330);
      const g = shot.glass(front, at.x, at.y);
      return { ...g, down: Math.max(0, Math.sin(clock / 95)) };
    },
    down: q => hit(ice.near({ x: (q.x - front.x) / front.scaleX, y: (q.y - front.y) / front.scaleY })),
    update: (dt, idle) => {
      since += dt;
      if (since > 130 && hero.pose === 'half' && ice.hits < BLOWS) hero.set('windup', true);
      // nobody there: he does it by himself
      if (idle > 3200 && (alone += dt) > 520) {
        alone = 0;
        hit(target());
      }
      return ice.hits >= BLOWS && since > 260;
    },
  };
  const gate = two + 120;
  tale.play(gate, breaking);

  // --- and she is out
  const OUT = gate + 950;
  tale.hold(gate, OUT + 1900);
  tl.at(gate + 10, () => {
    sfx('charge');
    void hero.set('idle', true);
  });
  tl.span(gate + 10, 900, k => {
    ice.strain = k * k;
    dark.setAlpha(0.4 + 0.3 * k);
    burst.setAlpha(0.8 * k);
    if (!calm) {
      cam.zoom = 1.11 + 0.16 * k;
      cam.x = lerp(372, 430, k);
      hero.x = lerp(104, 40, k);
    }
  });
  if (!calm) for (const ms of [100, 260, 400, 520, 620, 710, 790]) tl.show(gate + ms, () => fx.shake(5 + ms / 70));
  tl.at(OUT, () => {
    Object.assign(cam, calm ? { x: 372, y: 590, zoom: 1.02 } : { x: 400, y: 560, zoom: 1.02 });
    shot.look(cam, { x: width / 2, y: height * 0.42 }, cam.zoom * base);
    const g = shot.glass(body, BLOCK.x, BLOCK.y - 320);
    ice.hide();
    ice.strain = 0;
    her.actor.set('smith2-raised');
    her.actor.y = BLOCK.y + 40;
    her.actor.kick(-0.16, -5);
    dark.setAlpha(0.2);
    sfx('explode');
    sfx('impact');
    sfx('clang');
    if (!calm) {
      fx.impactFrame(g.x, g.y, on => {
        her.actor.ink(on);
        hero.ink(on);
        far.setVisible(!on);
        front.list.forEach(o => (o as Phaser.GameObjects.Image).texture?.key === 'fx-snowbank' && (o as Phaser.GameObjects.Image).setVisible(!on));
      }, 80);
      fx.hitStop(210);
      fx.shake(30, 1.2);
      fx.punch(g.x, g.y, 0.08);
      fx.speedLines(g.x, g.y, 0xd8f6ff, 420);
    }
    fx.flash(0xe8faff, 0.8, 300);
    fx.shards(g.x, g.y, 26, 0xc4f1ff, 1100);
    fx.sparks(g.x, g.y, 50, p, { speed: 1400, size: 1.4, life: 1000, gravity: 900 });
    fx.shockRing(g.x, g.y, 700, p.hot, { life: 640 });
    fx.shockRing(g.x, g.y, 420, 0xffffff, { life: 400 });
    fx.puffs(g.x, g.y + 200, 14, 0xdff4ff, { width: 420, up: 80, out: 520, size: 1.6, life: 1100, alpha: 0.5 });
  });
  tl.span(OUT, 1500, k => fly(k * 1.5));
  tl.span(OUT, 1700, k => burst.setAlpha(0.8 - 0.55 * k));
  // her howl shakes the snow down
  tl.at(OUT + 700, () => {
    her.actor.kick(-0.07, -6);
    sfx('levelup');
  });
  for (const ms of [720, 960, 1200]) tl.show(OUT + ms, () => {
    const g = shot.glass(body, her.actor.x - 0.04 * 700, her.actor.y - 430);
    if (!calm) fx.shake(8);
    fx.shockRing(g.x, g.y, 520, 0xc8f0ff, { life: 520, alpha: 0.7 });
    fx.puffs(Math.random() * width, 60, 5, 0xeaf8ff, { width: 500, up: -260, out: 40, size: 0.9, life: 1300, alpha: 0.5 });
  });
  if (!calm) tl.span(OUT + 620, 1200, k => {
    cam.zoom = 1.02 + 0.34 * k;
    cam.x = lerp(400, 440, k);
    cam.y = lerp(560, 440, k);
  }, EASE.out);
  const three = tale.say(OUT + 1900, WHO, 'story.mine.3');
  const four = tale.say(three + 100, WHO, 'story.mine.4');
  tl.at(four, () => sfx('whoosh'));
  tl.span(four, 420, k => {
    if (!calm) cam.x = lerp(440, 900, k);
    tale.veil(0x061224, k);
  }, EASE.fall);
  tl.at(four + 430, () => shot.show(false));
  return four + 430;
}

/** The dead furnace is woken by two hammers that strike in turn. */
function together(tale: Tale, from: number): number {
  const { scene, tl, fx, calm, set } = tale;
  const { width, height } = scene.scale;
  const p = setPalette(set);
  const base = Math.max(width / 720, height / 1280);
  const shot = new Shot(scene, 2).show(false);
  shots.push(shot);
  const back = shot.layer(1);
  const men = shot.layer(1);
  const front = shot.layer(1);
  const top = shot.layer(1);
  const near = shot.layer(1);
  const flame = hearth(shot, set, back, front, STRIKE.y + 6);
  flame.setVisible(false);
  flame.power = 0;
  const right = mirrored(men, 360);
  const SIZE = 0.76;
  const HIT = { x: STRIKE.x - 6, y: STRIKE.y - 14 };
  const foot = { x: 720 - HIT.x - (836 - 347) * SIZE, y: HIT.y + 8 * SIZE };
  const hero = heroIn(shot, men, top, 130, 650);
  const take = swingAt(hero, { x: HIT.x + 34, y: HIT.y }, 20);
  // both at once: each on his own end of the metal
  const APART = 46;
  const both = swingAt(hero, { x: HIT.x - APART, y: HIT.y }, 50);
  const her = new Player(shot, right, ['smith2-raised', 'smith2-struck'], SIZE, foot.x + 36, foot.y + 30, 160);
  // her side of the anvil has its wall too
  const wall = mirrored(front, 360);
  wall.add(slabOf(scene, STRIKE.y + 6));
  front.sendToBack(wall);
  const bar = scene.add.image(HIT.x + 6, STRIKE.y - 8, ingot(scene, p, 'ice')).setScale(0.92, 0.8);
  const heat = light(front, HIT.x, STRIKE.y - 14, 420, 200, p.mid, 0.4);
  front.addAt(bar, front.getIndex(heat));
  const close = new Player(shot, near, ['smith2-give'], 1.3, 640, 1180);
  close.actor.img.setVisible(false);
  close.actor.lightColor = her.actor.lightColor = hero.lightColor = 0xd4eeff;
  drift(shot, near, 26, { color: 0xe8f8ff, size: 10, fall: 90, sway: 30, alpha: 0.6 });
  const dark = shade(shot, back, 0x030a18);
  dark.setAlpha(0.5);
  vignette(shot);
  const glint = light(near, 0, 0, 10, 10, p.hot);

  const cam = { x: 360, y: 470, zoom: 1 };
  let ember = 0;
  shot.each(dt => {
    shot.look(cam, { x: width / 2, y: height * 0.42 }, cam.zoom * base);
    const lit = 0.25 + flame.light * 0.55;
    hero.light = her.actor.light = Math.min(1, lit);
    const g = shot.glass(back, 362, 600);
    if (flame.power > 0.2 && (ember -= dt) < 0) {
      ember = 150 / flame.power;
      fx.embers(g.x, g.y, 1, p, 280, 460);
    }
  });

  tl.at(from, () => {
    shot.show(true);
    hero.lit = her.actor.lit = 0.6;
  });
  tl.span(from, 500, k => tale.veil(0x061224, 1 - k), EASE.out);
  // the first blow is slow; each comes sooner than the one before
  const gaps = [760, 640, 540, 460, 390, 330, 280, 240, 210, 190];
  let at = from + 1150;
  const first = at - 600;
  const n = gaps.length;
  gaps.forEach((gap, i) => {
    const mine = i % 2 === 0;
    const power = 0.4 + 0.075 * i;
    const hit = () => {
      const g = shot.glass(front, HIT.x + (mine ? 34 : -4), HIT.y);
      blow(tale, g.x, g.y, p, power);
      flame.setVisible(true);
      flame.power = 0.12 + 0.1 * i;
      flame.surge(0.25 + 0.06 * i);
      dark.setAlpha(0.5 * (1 - (i + 1) / n));
      hero.lit = her.actor.lit = Math.min(1, 0.66 + i * 0.06);
      heat.setAlpha(0.45 + 0.05 * i);
      if (i === 0) sfx('ignite');
      if (!calm) {
        cam.x = 360 + (mine ? -9 : 9);
        cam.zoom = 1 + 0.014 * i;
        cam.y = 470 + 5 * i;
      }
    };
    if (mine) heroSwing(tl, take, at, gap * 1.7, hit);
    else {
      tl.at(at - gap * 0.9, () => void her.pose('smith2-raised', foot.x + 36, foot.y + 30, -0.05, -3));
      tl.at(at, () => {
        her.actor.x = foot.x;
        her.actor.y = foot.y;
        her.actor.set('smith2-struck').kick(0.09, 4);
        hit();
      });
    }
    at += gaps[i + 1] ?? 0;
  });
  // both at once
  const BOTH = at + 1150;
  tale.hold(first, BOTH + 900);
  tl.at(at + 260, () => {
    both('windup');
    her.pose('smith2-raised', foot.x + 36, foot.y + 30, -0.08, -4);
    duck(0, 0.4);
    sfx('charge');
  });
  tl.at(at + 620, () => both('top'));
  tl.at(BOTH - 50, () => both('half'));
  tl.span(at + 260, 850, k => {
    dark.setAlpha(0.5 * k);
    hero.tremble = her.actor.tremble = 3 * k * k;
    if (!calm) {
      cam.zoom = 1.13 - 0.1 * k;
      cam.y = 515 - 70 * k;
    }
  }, EASE.soft);
  tl.at(BOTH, () => {
    hero.tremble = her.actor.tremble = 0;
    if (!calm) Object.assign(cam, { x: 360, y: 520, zoom: 1.2 });
    shot.look(cam, { x: width / 2, y: height * 0.42 }, cam.zoom * base);
    both('strike', 1);
    her.actor.x = foot.x - APART;
    her.actor.y = foot.y;
    her.actor.set('smith2-struck').kick(0.11, 5);
    dark.setAlpha(0);
    flame.power = 1.15;
    flame.surge(1.3);
    const g = shot.glass(front, HIT.x + 8, HIT.y);
    sfx('explode');
    sfx('impact');
    sfx('clang');
    if (!calm) {
      fx.impactFrame(g.x, g.y, on => {
        hero.ink(on);
        her.actor.ink(on);
        back.setVisible(!on);
      }, 80);
      fx.hitStop(230);
      fx.shake(28, 1.2);
      fx.punch(g.x, g.y, 0.07);
    }
    fx.flash(0xdff6ff, 0.75, 280);
    fx.sparks(g.x, g.y, 60, p, { angle: -90, spread: 175, speed: 1350, size: 1.5, gravity: 1300, life: 1100 });
    fx.shockRing(g.x, g.y, 640, p.hot, { squash: 0.34, life: 640 });
    fx.shockRing(g.x, g.y, 400, 0xffffff, { squash: 0.34, life: 400 });
    // the ice on the arch comes down
    for (let i = 0; i < 4; i++) fx.shards(width * (0.14 + 0.24 * i), 150, 6, 0xc4f1ff, 260);
  });
  tl.at(BOTH + 700, () => {
    music('forge');
    duck(1, 1.2);
  });
  if (!calm) tl.span(BOTH + 300, 1400, k => {
    cam.zoom = lerp(1.2, 1.04, k);
    cam.y = lerp(520, 470, k);
  }, EASE.soft);
  const five = tale.say(BOTH + 1100, WHO, 'story.mine.5');

  // she holds it out
  tl.span(five, 180, k => tale.veil(0x061224, k));
  tl.at(five + 190, () => {
    men.setVisible(false);
    top.setVisible(false);
    close.actor.img.setVisible(true);
    Object.assign(cam, { x: 360, y: 470, zoom: 1.06 });
    if (!calm) close.actor.easeFrom(90, 20);
    flame.power = 0.8;
    dark.setAlpha(0.25);
  });
  tl.span(five + 200, 300, k => tale.veil(0x061224, 1 - k));
  const six = tale.say(five + 550, WHO, 'story.mine.6');
  tl.at(six, () => {
    close.actor.kick(-0.05, -3);
    sfx('cutin');
  });
  const give = PEOPLE['smith2-give'];
  /** The hammer's head in her hand stays on the glass while she comes nearer. */
  const stand = (size: number) => {
    close.actor.size = size;
    close.actor.x = 360 - (135 - give.footX) * size - 130;
    close.actor.y = 1150 + (size - 1.3) * 400;
  };
  stand(1.3);
  tl.span(six, calm ? 1 : 520, k => stand(1.3 + 0.12 * k), EASE.out);
  shot.each(() => {
    const at2 = close.at('smith2-give', 85, 130);
    glint.setPosition(close.actor.x + at2.x, close.actor.y + at2.y);
  });
  tl.span(six + 100, 700, k => glint.setDisplaySize(240 + 200 * k, 240 + 200 * k).setAlpha(Math.sin(Math.PI * k) * 0.8));
  const seven = tale.say(six + 150, WHO, 'story.mine.7');
  tl.at(seven, () => sfx('ignite'));
  tl.span(seven, 700, k => {
    glint.setDisplaySize(240 + 2300 * k, 240 + 2300 * k).setAlpha(k);
    tale.veil(p.core, k);
  }, EASE.fall);
  tl.at(seven + 720, () => shot.show(false));
  return seven + 720;
}

/** The second master: the wolf-folk smith of the mine, who is freed from the ice and wakes her forge with the hero. */
export const mine: Staging = {
  art: ['bg-ice-forge', setBackdrop('ice'), 'smith2-frozen', 'smith2-cracking', 'smith2-raised', 'smith2-struck', 'smith2-give'],
  tell(tale) {
    const own: Shot[] = (shots = []);
    tale.tl.at(0, () => tale.bars.set(0));
    tale.tl.span(300, 700, k => tale.bars.set(k), EASE.out);
    const end = together(tale, rescue(tale, 0));
    return { end, update: dt => own.forEach(s => s.update(dt)), destroy: () => own.forEach(s => s.destroy()) };
  },
};
