import type Phaser from 'phaser';
import { duck, music, sfx } from '../../audio';
import { art } from '../art';
import { setPalette } from '../forgeSet';
import type { Point } from '../fx/cinema';
import { rays } from '../fx/rays';
import { paint } from '../fx/textures';
import { EASE } from '../fx/Timeline';
import { drift, ingot, lerp, light, vignette } from './kit';
import { Player, Shot } from './Shot';
import type { Staging, Tale } from './tale';
import type { Touch } from './touch';

const WHO = 'story.who.smith4';
/** The great moon over the lake, and where the water begins (720 x 1280). */
const MOON = { x: 360, y: 478, r: 336 };
const SHORE = 818;
/** What he strikes on: low, on the bank. */
const METAL = { x: 502, y: 852 };
const SIZE = 0.62;
/** The rune: a crescent, in one stroke, on the moon's face. */
const RUNE = { x: 474, y: 424, r: 170 };
const STROKE: Point[] = (() => {
  const arc = (cx: number, r: number, from: number, to: number, n: number) => Array.from({ length: n }, (_, i) => {
    const a = ((from + ((to - from) * i) / (n - 1)) * Math.PI) / 180;
    return { x: RUNE.x + (cx + Math.cos(a) * r) * RUNE.r, y: RUNE.y - Math.sin(a) * r * RUNE.r };
  });
  // over the back of the moon from its upper horn to the lower one, and home along the inside
  return [...arc(0, 1, 52, 308, 34), ...arc(0.57, 0.79, 274, 86, 24).slice(1)];
})();

/** The moon of the place's own picture, made great. */
function greatMoon(scene: Phaser.Scene): string {
  return paint(scene, 'fx-great-moon', 700, 700, ctx => {
    const img = scene.textures.get('bg-moon-lake').getSourceImage() as HTMLImageElement;
    const s = img.width / 900;
    ctx.beginPath();
    ctx.arc(350, 350, 338, 0, 7);
    ctx.fillStyle = '#dfe9ff';
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 302 * s, 143 * s, 296 * s, 296 * s, 6, 6, 688, 688);
    const ball = ctx.createRadialGradient(290, 270, 60, 350, 350, 345);
    ball.addColorStop(0, 'rgba(255,255,255,0.38)');
    ball.addColorStop(0.7, 'rgba(214,216,255,0.1)');
    ball.addColorStop(1, 'rgba(92,92,190,0.42)');
    ctx.fillStyle = ball;
    ctx.fillRect(0, 0, 700, 700);
    ctx.restore();
  });
}

/** The near bank, all in black: grass and reeds against the light. */
function bank(scene: Phaser.Scene): string {
  return paint(scene, 'fx-bank', 1000, 560, ctx => {
    ctx.fillStyle = ctx.strokeStyle = '#04050f';
    ctx.lineCap = 'round';
    const top = (x: number) => 150 - 16 * Math.sin((x / 1000) * Math.PI) + 5 * Math.sin(x / 41) + 3 * Math.sin(x / 13);
    ctx.beginPath();
    ctx.moveTo(0, 560);
    for (let x = 0; x <= 1000; x += 8) ctx.lineTo(x, top(x));
    ctx.lineTo(1000, 560);
    ctx.fill();
    for (let i = 0; i < 150; i++) {
      const x = (i * 137) % 1000;
      const side = Math.min(1, Math.abs(x - 500) / 380);
      const tall = 8 + ((i * 31) % 16) + 120 * side ** 3 * (0.4 + ((i * 17) % 10) / 14);
      const lean = (((i * 53) % 20) - 10) * (0.5 + side);
      ctx.lineWidth = 2 + side * 3;
      ctx.beginPath();
      ctx.moveTo(x, top(x) + 6);
      ctx.quadraticCurveTo(x, top(x) - tall * 0.6, x + lean, top(x) - tall);
      ctx.stroke();
      // here and there a bulrush
      if (side > 0.72 && i % 9 === 0) {
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.moveTo(x + lean, top(x) - tall);
        ctx.lineTo(x + lean * 1.15, top(x) - tall - 34);
        ctx.stroke();
      }
    }
  });
}

let shots: Shot[] = [];

function dream(tale: Tale): number {
  const { scene, tl, fx, calm, set } = tale;
  const { width, height } = scene.scale;
  const p = setPalette(set);
  const base = Math.max(width / 720, height / 1280);
  const eye = { x: width / 2, y: height * 0.42 };

  // --- the lake: first its reflection, then what is reflected
  const lake = new Shot(scene, 1);
  shots.push(lake);
  const ground = lake.layer(1);
  const air = lake.layer(1.2);
  ground.add(scene.add.image(360, 640, art('bg-moon-lake')).setDisplaySize(720, 1280));
  // the water goes on below the picture
  ground.add(scene.add.image(360, 1278, art('bg-moon-lake')).setOrigin(0.5, 0).setDisplaySize(720, 1280).setFlipY(true));
  const mirror = light(ground, 360, 1092, 360, 200, 0xbfd2ff, 0.3);
  const halo = light(ground, 360, 233, 620, 620, 0xb8c8ff, 0.3);
  drift(lake, air, 26, { color: 0xc8f0b0, size: 15, fall: -26, sway: 60, alpha: 0.9 });
  vignette(lake);
  const a = { x: 360, y: 1070, zoom: 1.95 };
  let clock = 0;
  lake.each(dt => {
    clock += dt;
    mirror.setAlpha(0.26 + 0.1 * Math.sin(clock / 700));
    halo.setAlpha(0.3 + 0.08 * Math.sin(clock / 900));
    lake.look(a, eye, a.zoom * base);
  });
  const ripple = (x: number, y: number, r: number, alpha = 0.8) => fx.shockRing(x, y, r, 0xdfe8ff, { squash: 0.24, life: 2100, from: 6, alpha });

  tl.at(0, () => {
    music(null);
    duck(0.45, 0);
  });
  tl.span(0, 1900, k => tale.veil(0x03040c, 1 - k), EASE.soft);
  for (const [ms, x, n] of [[1300, 0.5, 1], [1700, 0.5, 0], [3000, 0.34, 2]]) tl.show(ms, () => {
    const g = lake.glass(ground, 720 * x, 1092);
    if (n) sfx('coin', n);
    ripple(g.x, g.y, 300);
  });
  if (calm) Object.assign(a, { x: 360, y: 560, zoom: 1.02 });
  else tl.span(2100, 4300, k => {
    a.y = lerp(1070, 233, k);
    a.zoom = 1.95 - 0.5 * Math.sin(Math.PI * k) + 0.75 * k * k;
  }, EASE.soft);

  // --- the moon, and somebody in front of it
  const shot = new Shot(scene, 2).show(false);
  shots.push(shot);
  const sky = shot.layer(0.7);
  const far = shot.layer(0.9);
  const body = shot.layer(1);
  const near = shot.layer(1);
  const front = shot.layer(1.15);
  sky.add(scene.add.rectangle(360, 640, 2400, 2800, 0x080a22));
  light(sky, MOON.x, MOON.y, 1700, 1700, 0x4a52b8, 0.75);
  for (let i = 0; i < 46; i++) light(sky, (i * 223) % 900 - 90, (i * 149) % 720 - 60, 5 + (i % 4) * 3, 5 + (i % 4) * 3, 0xe8ecff, 0.35 + (i % 5) * 0.12);
  const aura = light(far, MOON.x, MOON.y, 1040, 1040, 0xaab4ff, 0.6);
  const beams = shot.into(far, () => rays(scene, MOON.x, MOON.y, 1900, 0xc8ccff, 0)).setAlpha(0);
  const moon = scene.add.image(MOON.x, MOON.y, greatMoon(scene)).setDisplaySize(MOON.r * 2.07, MOON.r * 2.07);
  const water = scene.add.graphics();
  far.add([moon, water]);
  const mist = [0, 1, 2].map(i => light(far, 200 + i * 180, SHORE + 6, 820, 90, 0xb8c0ff, 0.3));
  const him = new Player(shot, body, ['smith4-calm', 'smith4-raised', 'smith4-struck', 'smith4-reach'], SIZE, 318, 900, 60);
  him.actor.lit = 0;
  him.actor.img.setAlpha(0);
  const bar = scene.add.image(METAL.x, METAL.y - 4, ingot(scene, p, 'moon')).setScale(0.62, 0.5).setAlpha(0);
  const glow = light(near, METAL.x, METAL.y, 420, 260, p.mid, 0);
  near.add(bar);
  near.add(scene.add.image(360, 706, bank(scene)).setOrigin(0.5, 0).setDisplaySize(1000, 700));
  const pillar = light(near, METAL.x, 420, 90, 1200, 0xd8dcff, 0);
  const rune = scene.add.graphics();
  near.add(rune);
  drift(shot, front, 30, { color: 0xd8dcff, size: 13, fall: -34, sway: 50, alpha: 0.85 });
  const face = new Player(shot, front, ['smith4-give'], Math.min(1.05, 1.13 / base), 350, 1092);
  face.actor.img.setVisible(false);
  face.actor.lightColor = 0xf6f6ff;
  face.actor.light = 1.7;
  const glint = light(front, 0, 0, 10, 10, p.hot);
  vignette(shot, 0.7);

  const b = { x: 360, y: 470, zoom: calm ? 1 : 1.28 };
  /** How much of the moon's own light there is; the water shows it too. */
  let shine = 0.55;
  let stir = 0;
  shot.each(dt => {
    clock += shot.on && lake.on ? 0 : dt;
    beams.angle += dt * 0.0035;
    stir *= Math.exp(-dt / 1500);
    aura.setAlpha(0.45 + 0.35 * shine + 0.05 * Math.sin(clock / 800));
    mist.forEach((m, i) => m.setX(200 + i * 180 + Math.sin(clock / 2900 + i * 2) * 70).setAlpha(0.2 + 0.1 * Math.sin(clock / 1700 + i)));
    // a road of light on the water, broken by its waves
    water.clear().fillStyle(0x070a20, 1).fillRect(-400, SHORE, 1520, 500);
    for (let i = 0; i < 20; i++) {
      const y = SHORE + 4 + i * 9 + i * i * 0.35;
      const wide = (MOON.r * 0.92 - i * 7) * (0.62 + 0.3 * Math.sin(clock / (520 + i * 31) + i * 2.1) + 0.5 * stir * Math.sin(clock / 90 + i));
      const x = MOON.x + Math.sin(clock / 640 + i * 1.3) * (6 + i * 1.6);
      water.fillStyle(i % 3 ? 0xaab8f4 : 0xf0f4ff, (0.34 + 0.4 * shine) * (1 - i / 26)).fillEllipse(x, y, Math.max(20, wide * 2), 3.4 + i * 0.28);
    }
    shot.look(b, eye, b.zoom * base);
  });

  const B = calm ? 3200 : 5500;
  tl.at(B, () => shot.show(true));
  tl.span(B, 1500, k => shot.root.setAlpha(k), EASE.soft);
  tl.at(B + 1510, () => lake.show(false));
  if (!calm) tl.span(B, 4200, k => (b.zoom = lerp(1.28, 1, k)), EASE.soft);
  tl.span(B + 1500, 1300, k => him.actor.img.setAlpha(k), EASE.soft);
  const one = tale.say(B + 2900, WHO, 'story.swamp.1');

  // --- one blow, as slow as breath
  const swing = (up: number, hit: number, land: () => void) => {
    tl.at(up, () => {
      him.pose('smith4-raised', 352, 912, 0, 0, 620);
      sfx('whoosh');
    });
    if (!calm) tl.span(up, hit - up - 260, k => (him.actor.lean = -5 * k), EASE.soft);
    // the hammer comes down as a line of light across the moon
    tl.show(hit - 170, () => {
      const at = (x: number, y: number): [number, number] => {
        const g = shot.glass(body, x, y);
        return [g.x, g.y];
      };
      fx.smear(at(110, 420), at(430, 210), at(METAL.x, METAL.y - 20), 46 * base, p, 620);
    });
    tl.at(hit - 40, () => {
      him.actor.lean = 0;
      him.pose('smith4-struck', METAL.x - (754 - 336) * SIZE, METAL.y + 14, 0.03, 1, 240);
    });
    tl.at(hit, land);
  };
  const ring = (n: number) => {
    const g = shot.glass(near, METAL.x, METAL.y - 8);
    if (!calm) fx.slow(0.22, 1500);
    fx.sparks(g.x, g.y, 26 + 14 * n, p, { angle: -90, spread: 130, speed: 760, size: 1.1, gravity: 260, life: 1500 });
    fx.shockRing(g.x, g.y, 420, 0xffffff, { squash: 0.3, life: 900 });
    const w = shot.glass(far, MOON.x, SHORE + 70);
    ripple(w.x, w.y, 460);
    stir = 1;
    bar.setAlpha(1);
  };
  const up1 = one + 250;
  const hit1 = up1 + 2500;
  tale.hold(up1, hit1 + 1300);
  tl.at(hit1 - 700, () => duck(0, 0.6));
  swing(up1, hit1, () => {
    duck(0.6, 0);
    sfx('clang');
    ring(0);
    fx.flash(0xe8ecff, 0.35, 700);
  });
  // everything that was dark a moment ago holds its breath
  tl.span(hit1, 1600, k => {
    shine = 0.55 + 0.45 * k;
    glow.setAlpha(0.6 * k);
    beams.setAlpha(0.3 * k);
  }, EASE.out);
  if (!calm) tl.span(hit1 + 200, 1500, k => {
    b.zoom = lerp(1, 1.16, k);
    b.y = lerp(470, 520, k);
  }, EASE.soft);
  const two = tale.say(hit1 + 1300, WHO, 'story.swamp.2');

  // --- the second is seen from close by; its light goes up to the moon
  const up2 = two + 150;
  const hit2 = up2 + 1900;
  tale.hold(up2, hit2 + 1500);
  if (!calm) tl.span(up2, 1700, k => {
    b.zoom = lerp(1.16, 1.5, k);
    b.x = lerp(360, 440, k);
    b.y = lerp(520, 640, k);
  }, EASE.soft);
  tl.at(hit2 - 600, () => duck(0, 0.5));
  swing(up2, hit2, () => {
    duck(0.6, 0);
    sfx('clang');
    sfx('alchemy');
    ring(1);
  });
  tl.span(hit2 + 60, 1500, k => {
    pillar.setAlpha(Math.sin(Math.PI * k) * 0.95).setDisplaySize(60 + 170 * k, 1500);
    glow.setAlpha(0.6 + 0.4 * Math.sin(Math.PI * k));
  });
  tl.span(hit2 + 700, calm ? 1 : 1900, k => {
    b.zoom = lerp(calm ? 1 : 1.5, 1, k);
    b.x = lerp(calm ? 360 : 440, 360, k);
    b.y = lerp(calm ? 470 : 640, 470, k);
  }, EASE.soft);
  const reach = hit2 + 1700;
  tl.at(reach, () => {
    him.actor.size = 0.53;
    him.pose('smith4-reach', 116, 900, 0, 0, 700);
  });
  const three = tale.say(reach + 500, WHO, 'story.swamp.3');

  // --- the rune, drawn by the player's finger
  let n = 0;
  let drawn = 0;
  let stuck = 0;
  let seen = 0;
  let flare = 0;
  let last = 0;
  const drawRune = () => {
    rune.clear();
    if (seen <= 0) return;
    const trace = (to: number, w: number, color: number, alpha: number) => {
      if (to < 1) return;
      rune.lineStyle(w, color, alpha * seen).beginPath();
      rune.moveTo(STROKE[0].x, STROKE[0].y);
      for (let i = 1; i <= Math.floor(to); i++) rune.lineTo(STROKE[i].x, STROKE[i].y);
      const [i, part] = [Math.floor(to), to % 1];
      if (part && STROKE[i + 1]) rune.lineTo(lerp(STROKE[i].x, STROKE[i + 1].x, part), lerp(STROKE[i].y, STROKE[i + 1].y, part));
      rune.strokePath();
    };
    const all = STROKE.length - 1;
    // the way it will go: a dark groove with pearls in it, plain to see on the bright moon
    trace(all, 40, 0x23205c, 0.5);
    trace(all, 26, 0x3a3690, 0.7);
    for (let i = 0; i < all; i += 3) rune.fillStyle(0xffffff, 0.8 * seen).fillCircle(STROKE[i].x, STROKE[i].y, 4.5);
    trace(drawn, 38 + 34 * flare, 0x8f86f0, 0.55);
    trace(drawn, 24 + 12 * flare, 0xd8d4ff, 1);
    trace(drawn, 12 + 8 * flare, 0xffffff, 1);
    if (n < all) {
      const at = STROKE[n];
      const beat = 0.5 + 0.5 * Math.sin(clock / 170);
      rune.fillStyle(0xffe07a, 0.35 * seen).fillCircle(at.x, at.y, 34 + 10 * beat);
      rune.fillStyle(0xfff4c0, seen).fillCircle(at.x, at.y, 17);
      rune.lineStyle(4, 0x4a2c08, 0.8 * seen).strokeCircle(at.x, at.y, 19);
    }
  };
  shot.each(dt => {
    drawn += (n - drawn) * Math.min(1, dt / 70);
    drawRune();
  });
  const step = () => {
    n++;
    stuck = 0;
    const g = shot.glass(near, STROKE[n].x, STROKE[n].y);
    if (n % 2) fx.sparks(g.x, g.y, 2, p, { speed: 190, size: 0.7, gravity: 120, life: 900 });
    if (n - last >= 8) {
      last = n;
      sfx('coin', Math.min(8, 1 + Math.floor(n / 8)));
      stir = 0.5;
    }
  };
  const follow = (q: Point) => {
    const x = (q.x - near.x) / near.scaleX;
    const y = (q.y - near.y) / near.scaleY;
    // the light runs after the finger as long as it is somewhere near
    for (let i = 0; i < 14 && n < STROKE.length - 1; i++) {
      const next = STROKE[n + 1];
      const now = STROKE[n];
      const d = Math.hypot(next.x - x, next.y - y);
      if (d > 120 || (d > 46 && d > Math.hypot(now.x - x, now.y - y))) break;
      step();
    }
  };
  let alone = 0;
  const tracing: Touch = {
    words: 'story.swamp.tap',
    hand: ms => {
      const run = calm ? 0 : Math.min(1, (ms % 2100) / 1600);
      const at = STROKE[Math.min(STROKE.length - 1, n + Math.round(run * 22))];
      return { ...shot.glass(near, at.x, at.y), down: 1 };
    },
    down: follow,
    move: follow,
    update: (dt, idle) => {
      seen = Math.min(1, seen + dt / 500);
      stuck += dt;
      if ((idle > 3400 || stuck > 6000) && (alone += dt) > 42 && n < STROKE.length - 1) {
        alone = 0;
        const was = stuck;
        step();
        stuck = was;
      }
      return n >= STROKE.length - 1 && drawn > STROKE.length - 1.3;
    },
  };
  const gate = three + 150;
  tl.span(three - 900, 800, k => (seen = k));
  tale.play(gate, tracing);

  // --- it wakes: the first colour in the dream
  const wake = gate + 60;
  tale.hold(gate, wake + 3300);
  tl.at(wake, () => {
    duck(0.8, 0);
    sfx('cast');
    sfx('levelup');
    const g = shot.glass(near, RUNE.x, RUNE.y);
    if (!calm) fx.slow(0.4, 900);
    fx.shockRing(g.x, g.y, 620, 0xffffff, { life: 1300 });
    fx.shockRing(g.x, g.y, 400, p.hot, { life: 900 });
    fx.sparks(g.x, g.y, 54, p, { speed: 620, size: 1.2, gravity: 60, life: 1700 });
    fx.flash(0xe8ecff, 0.5, 600);
    stir = 1;
  });
  tl.span(wake, 1500, k => {
    flare = Math.sin(Math.PI * Math.min(1, k * 1.2));
    beams.setAlpha(0.3 + 0.6 * k);
    shine = 1;
  });
  tl.span(wake + 900, 1000, k => tale.veil(0xe4e6ff, k), EASE.soft);
  tl.at(wake + 1910, () => {
    seen = 0;
    him.actor.img.setVisible(false);
    near.setVisible(false);
    face.actor.img.setVisible(true);
    beams.setAlpha(0.55);
    Object.assign(b, { x: 360, y: 500, zoom: 1.02 });
    if (!calm) face.actor.easeFrom(0, 40);
  });
  tl.span(wake + 1950, 1500, k => tale.veil(0xe4e6ff, 1 - k), EASE.soft);
  // the colour comes into him slowly, from black
  tl.span(wake + 1950, 1900, k => (face.actor.lit = k), EASE.soft);
  if (!calm) tl.span(wake + 1950, 9000, k => (b.zoom = 1.02 + 0.1 * k), EASE.out);
  const four = tale.say(wake + 3500, WHO, 'story.swamp.4');
  shot.each(() => {
    const at = face.at('smith4-give', 517, 366);
    glint.setPosition(face.actor.x + at.x, face.actor.y + at.y);
  });
  tl.at(four, () => sfx('alchemy'));
  tl.span(four, 1000, k => glint.setDisplaySize(240 + 240 * k, 240 + 240 * k).setAlpha(Math.sin(Math.PI * k) * 0.9));
  const five = tale.say(four + 200, WHO, 'story.swamp.5');
  tl.span(five, 1100, k => {
    glint.setDisplaySize(240 + 2300 * k, 240 + 2300 * k).setAlpha(k);
    tale.veil(0xf2f0ff, k);
  }, EASE.soft);
  tl.at(five + 1120, () => shot.show(false));
  return five + 1120;
}

/** The fourth master: the elf smith of the swamp. A dream: black shapes before a great moon, almost without a sound. */
export const swamp: Staging = {
  art: ['bg-moon-lake', 'smith4-calm', 'smith4-raised', 'smith4-struck', 'smith4-reach', 'smith4-give'],
  tell(tale) {
    const own: Shot[] = (shots = []);
    tale.tl.at(0, () => tale.bars.set(1));
    const end = dream(tale);
    return { end, update: dt => own.forEach(s => s.update(dt)), destroy: () => own.forEach(s => s.destroy()) };
  },
};
