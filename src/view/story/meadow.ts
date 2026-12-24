import { duck, music, sfx } from '../../audio';
import { art } from '../art';
import { PEOPLE } from '../storyPics';
import { setBackdrop, setPalette } from '../forgeSet';
import { EASE } from '../fx/Timeline';
import { rays } from '../fx/rays';
import { shopRoom } from '../shopRoom';
import { hearth, STRIKE } from './hearth';
import { Player, Shot } from './Shot';
import { Street } from './street';
import type { Staging, Tale } from './tale';

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const SMITH = 0.86;
/** The old smith's feet at the anvil: from there the hammer meets the blade. */
const FOOT = { x: STRIKE.x + 44 - 353 * SMITH, y: STRIKE.y - 6 + 22 * SMITH };
const DOOR = { x: 510, y: 655 };

/** The chief comes in at the door, and asks the hero along. */
function shop(tale: Tale, from: number): number {
  const { scene, tl, calm } = tale;
  const { width, height } = scene.scale;
  const shot = new Shot(scene, 1);
  shots.push(shot);
  const far = shot.layer(0.55);
  const mid = shot.layer(1);
  const room = shot.into(far, () => shopRoom(scene, 0.12, undefined, 1.06));
  const { back } = room;
  const door = { x: back.x + (110 / 720 - 0.5) * back.displayWidth, y: back.y + (500 / 1280 - 0.5) * back.displayHeight };
  const beams = shot.into(far, () => rays(scene, door.x, door.y, 1500, 0xffe6b0, 0)).setAlpha(0);
  const glow = scene.add.image(door.x, door.y, 'fx-dot').setDisplaySize(700, 1100).setTint(0xffe9c0).setBlendMode('ADD').setAlpha(0);
  far.add(glow);
  const chief = new Player(shot, mid, ['chief-talk', 'chief-ask', 'chief-glad'], 1.28, -330, height + 150);
  chief.actor.lightColor = 0xfff0d8;
  chief.actor.light = 0.9;
  const cam = { zoom: 1, x: width / 2, y: height * 0.42 };
  shot.each(dt => {
    beams.angle += dt * 0.004;
    shot.look({ x: cam.x, y: cam.y }, { x: width / 2, y: height * 0.42 }, cam.zoom);
  });

  tl.at(from, () => music('shop'));
  tl.at(from + 250, () => sfx('knock'));
  tl.at(from + 1250, () => sfx('door'));
  tl.span(from + 1300, 750, k => {
    tale.veil(0x000000, 1 - k);
    glow.setAlpha(1 - 0.6 * k);
    beams.setAlpha(0.45 - 0.34 * k);
  }, EASE.out);
  const walk = from + 1700;
  const WALK = calm ? 1 : 1500;
  // three heavy, unhurried steps
  tl.span(walk, WALK, k => {
    chief.actor.x = lerp(-330, width * 0.47, EASE.soft(k));
    chief.actor.y = height + 150 - Math.abs(Math.sin(k * Math.PI * 3)) * 20 * (1 - k * 0.5);
    chief.actor.lean = Math.sin(k * Math.PI * 3) * 2.2 * (1 - k);
  });
  const one = tale.say(walk + 1450, 'story.who.chief', 'story.meadow.1');
  if (!calm) tl.span(walk + 900, one - walk + 2200, k => (cam.zoom = 1 + 0.1 * k), EASE.soft);
  tl.at(one, () => void chief.pose('chief-ask', width * 0.45, height + 150, -0.035, -2));
  const two = tale.say(one + 120, 'story.who.chief', 'story.meadow.2');
  // out through the light of the door
  tl.at(two, () => sfx('whoosh'));
  tl.span(two, 650, k => {
    if (!calm) {
      cam.zoom = 1.1 + 1.5 * k;
      cam.x = lerp(width / 2, door.x, Math.min(1, k * 1.6));
      chief.actor.x = width * 0.45 + 700 * k;
    }
    tale.veil(0xffe9c4, k);
  }, EASE.fall);
  tl.at(two + 660, () => shot.show(false));
  return two + 660;
}

/** Down the village street in the evening light, to the one forge that never goes out. */
function village(tale: Tale, from: number): number {
  const { scene, tl, fx, calm } = tale;
  const { width, height } = scene.scale;
  const shot = new Shot(scene, 2).show(false);
  shots.push(shot);
  const air = shot.layer(1);
  const street = new Street(scene, 'bg-village', air);
  const spot = (color: number, alpha: number) => {
    const img = scene.add.image(0, 0, 'fx-dot').setTint(color).setBlendMode('ADD').setAlpha(alpha);
    air.add(img);
    return img;
  };
  const beams = shot.into(air, () => rays(scene, 0, 0, 1900, 0xffd890, 0)).setAlpha(0.13);
  const sun = spot(0xffc060, 0.55);
  const smoke = Array.from({ length: 9 }, () => {
    const img = scene.add.image(0, 0, 'fx-dot').setTint(0x6d5a62);
    air.add(img);
    return img;
  });
  const fire = spot(0xff8a30, 0.8);
  const lamps = [[153, 590], [632, 575]].map(([x, y]) => ({ x, y, img: spot(0xffb050, 0.6) }));
  // chaff of the harvest in the light, at every distance
  const motes = Array.from({ length: 34 }, (_, i) => ({ x: (i * 197) % 720, y: 420 + ((i * 131) % 640), d: 0.5 + ((i * 37) % 30) / 9, at: i * 0.7, img: spot(0xffe2a0, 0.8) }));
  const chief = new Player(shot, shot.layer(1), ['chief-ask'], 1.02, width * 0.2, height + 170);
  chief.actor.lightColor = 0xffd9a0;
  chief.actor.light = 0.8;
  const cam = { go: 0, x: 352, y: 330, zoom: 1.2, k: 0, step: 0 };
  const look = () => street.look(cam.go, { x: cam.x, y: cam.y + (calm ? 0 : Math.abs(Math.sin(cam.go * 5.2)) * 7 * cam.step) }, cam.zoom, DOOR, cam.k);
  let clock = 0;
  shot.each(dt => {
    clock += dt / 1000;
    look();
    const s = street.glass(345, 430);
    sun.setPosition(s.x, s.y).setDisplaySize(620 + 20 * Math.sin(clock * 1.3), 520);
    beams.setPosition(s.x, s.y).setAngle(clock * 3);
    smoke.forEach((img, i) => {
      const k = (clock * 0.16 + i / smoke.length) % 1;
      const c = street.glass(467, 288);
      img.setPosition(c.x + (Math.sin(k * 5 + i) * 10 + k * 46) * c.size, c.y - k * 190 * c.size);
      img.setScale(((18 + k * 66) * c.size) / img.width).setAlpha(0.42 * Math.sin(Math.PI * Math.min(1, k * 1.05)));
    });
    const f = street.glass(498, 640);
    const flick = 1 + 0.08 * Math.sin(clock * 13) + 0.06 * Math.sin(clock * 22.7);
    fire.setPosition(f.x, f.y).setScale((170 * f.size * flick) / fire.width);
    for (const l of lamps) {
      const p = street.glass(l.x, l.y);
      l.img.setPosition(p.x, p.y).setScale((84 * p.size * (2 - flick)) / l.img.width);
    }
    for (const m of motes) {
      const p = street.glass(m.x + Math.sin(clock * 0.7 + m.at) * 26, m.y + Math.cos(clock * 0.5 + m.at * 2) * 20, m.d);
      const seen = m.d - cam.go > 0.12;
      m.img.setPosition(p.x, p.y).setVisible(seen).setScale(Math.min(46, 7 * p.size) / m.img.width).setAlpha(0.45 + 0.4 * Math.sin(clock * 2 + m.at));
    }
  });
  look();

  tl.at(from, () => void shot.show(true));
  tl.span(from, 700, k => tale.veil(0xffe9c4, 1 - k), EASE.out);
  if (calm) Object.assign(cam, { y: 590, zoom: 1.06 });
  else {
    // down from the sky, and off down the road
    tl.span(from, 2500, k => {
      cam.y = lerp(300, 590, k);
      cam.zoom = lerp(1.32, 1.08, k);
    }, EASE.soft);
    tl.span(from + 700, 1300, k => (cam.step = k));
    chief.actor.x = -420;
    tl.span(from + 1300, 700, k => (chief.actor.x = lerp(-420, width * 0.2, k)), EASE.out);
  }
  // somebody is at work down there
  for (const ms of [900, 2300, 3700]) tl.show(from + ms, () => sfx('hammer', 0));
  const one = tale.say(from + 1900, 'story.who.chief', 'story.meadow.3');
  const two = tale.say(one + 80, 'story.who.chief', 'story.meadow.4');
  const DIVE = 1250;
  if (!calm) {
    tl.span(from + 900, two - from - 900, k => (cam.go = 1.55 * k), EASE.soft);
    tl.span(one, two - one, k => (cam.k = 0.42 * k), EASE.soft);
    // past him and in at the door
    tl.span(two - 250, 600, k => (chief.actor.x = lerp(width * 0.2, -520, k)), EASE.fall);
    tl.span(two, DIVE, k => {
      cam.go = 1.55 + 1.62 * k;
      cam.k = 0.42 + 0.58 * Math.min(1, k * 1.5);
    }, EASE.fall);
  }
  tl.at(two + DIVE * 0.35, () => sfx('whoosh'));
  tl.span(two + DIVE * 0.55, DIVE * 0.45, k => tale.veil(0x0a0405, k), EASE.fall);
  tl.at(two + DIVE, () => shot.show(false));
  void fx;
  return two + DIVE;
}

/** The old smith at his fire: few words, and one blow. */
function smithy(tale: Tale, from: number): number {
  const { scene, tl, fx, calm, set } = tale;
  const { width, height } = scene.scale;
  const p = setPalette(set);
  const base = Math.max(width / 720, height / 1280);
  const shot = new Shot(scene, 3).show(false);
  shots.push(shot);
  const back = shot.layer(1);
  const him = shot.layer(1);
  const front = shot.layer(1);
  const near = shot.layer(1);
  const flame = hearth(shot, set, back, front, STRIKE.y - 20);
  const smith = new Player(shot, him, ['smith1-tongs', 'smith1-raised', 'smith1-struck'], SMITH, -420, FOOT.y, 150);
  const close = new Player(shot, near, ['smith1-back', 'smith1-give'], 1.24, 370, 1150);
  smith.actor.lightColor = close.actor.lightColor = 0xffdcae;
  close.actor.lit = 0.06;
  close.actor.light = 0.5;

  const tongs = PEOPLE['smith1-tongs'];
  // where his feet are while the blade lies on the anvil
  const lay = { x: STRIKE.x + 44 - (505 - tongs.footX) * SMITH, y: STRIKE.y - 8 - (497 - tongs.footY) * SMITH };
  // the sword of the picture with the tongs, alone on a canvas of the same size
  const blade = scene.add.image(lay.x - tongs.footX * SMITH, lay.y - tongs.footY * SMITH, art('smith1-blade')).setOrigin(0).setScale(SMITH).setVisible(false);
  const heat = scene.add.image(STRIKE.x + 50, STRIKE.y - 14, 'fx-dot').setDisplaySize(330, 150).setTint(p.mid).setBlendMode('ADD').setAlpha(0);
  front.add([blade, heat]);
  const glint = scene.add.image(0, 0, 'fx-dot').setTint(p.hot).setBlendMode('ADD').setAlpha(0);
  near.add(glint);
  const dark = scene.add.rectangle(width / 2, height / 2, width * 1.4, height * 1.4, 0x080305).setAlpha(0);
  shot.root.addAt(dark, 1);
  const vignette = scene.add.image(width / 2, height / 2, 'fx-vignette').setDisplaySize(width * 1.14, height * 1.14).setAlpha(0.9);
  shot.root.add(vignette);

  const cam = { x: 360, y: 470, zoom: 1.12 };
  /** How far the glass reaches to each side of its middle, in the picture's measure. */
  const half = (zoom: number) => width / 2 / (zoom * base);
  /** He holds the hammer up over the anvil, all of it in the picture. */
  const raise = { x: half(1.08) + 2, y: 345 };
  let ember = 0;
  shot.each(dt => {
    shot.look({ x: cam.x, y: cam.y }, { x: width / 2, y: height * 0.42 }, cam.zoom * base);
    const lit = 0.5 + flame.light * 0.4;
    smith.actor.light = lit;
    if ((ember -= dt) < 0) {
      ember = 170;
      const g = shot.glass(back, 362, 600);
      fx.embers(g.x, g.y, 1, p, 260, 380);
    }
  });

  tl.at(from, () => {
    shot.show(true);
    music('forge');
  });
  tl.span(from, 800, k => tale.veil(0x0a0405, 1 - k), EASE.soft);
  // a black figure before the fire, and slowly a man
  tl.span(from + 300, 2600, k => (close.actor.lit = 0.06 + 0.72 * k), EASE.soft);
  const one = tale.say(from + 1000, 'story.who.smith1', 'story.meadow.5');
  const two = tale.say(one + 80, 'story.who.smith1', 'story.meadow.6');
  if (!calm) tl.span(from, two - from, k => (cam.zoom = lerp(1.3, 1.12, k)), EASE.soft);

  // to his place behind the anvil, with the iron out of the fire
  tl.span(two, calm ? 1 : 520, k => {
    close.actor.x = lerp(370, -470, k);
    close.actor.lean = -4 * k;
    cam.x = lerp(360, 322, k);
    cam.y = lerp(470, 510, k);
  }, EASE.fall);
  tl.span(two + 420, calm ? 1 : 560, k => {
    smith.actor.x = lerp(-420, lay.x, k);
    smith.actor.y = lay.y - 34 * (1 - k);
    heat.setAlpha(0.5 * k);
  }, EASE.out);
  const laid = two + 1000;
  tl.at(laid, () => {
    blade.setVisible(true);
    smith.actor.kick(0.05, 2);
    sfx('tap');
    const g = shot.glass(front, STRIKE.x + 60, STRIKE.y - 14);
    fx.sparks(g.x, g.y, 10, p, { speed: 330, life: 420 });
  });

  // the hammer goes up, and the room holds its breath
  const up = laid + 420;
  const BLOW = up + 1750;
  tale.mark(up);
  tale.hold(up, BLOW + 1500);
  tl.at(up, () => {
    smith.pose('smith1-raised', FOOT.x + 78, FOOT.y + 24, -0.09, -5);
    sfx('whoosh');
    duck(0, 0.5);
    flame.power = 0.28;
    if (calm) Object.assign(cam, { x: raise.x, y: raise.y, zoom: 1.08 });
  });
  tl.at(up + 260, () => sfx('charge'));
  for (let i = 0; i < 4; i++) {
    tl.show(up + 260 + i * 230, () => {
      const at = smith.at('smith1-raised', 53, 78);
      const g = shot.glass(him, smith.actor.x + at.x, smith.actor.y + at.y);
      fx.gather(g.x, g.y, 8, p, 200);
    });
  }
  tl.span(up, 1350, k => {
    dark.setAlpha(0.62 * k);
    if (calm) return;
    cam.zoom = lerp(1.12, 1.08, k);
    cam.x = lerp(322, raise.x, k);
    cam.y = lerp(510, raise.y, k);
    smith.actor.tremble = 3.5 * k * k;
  }, EASE.soft);
  tl.span(up + 1350, 380, k => {
    smith.actor.tremble = 0;
    smith.actor.lean = -5 * k;
  }, EASE.out);

  tl.at(BLOW, () => {
    const at = smith.at('smith1-raised', 53, 78);
    const head = shot.glass(him, smith.actor.x + at.x, smith.actor.y + at.y);
    if (!calm) Object.assign(cam, { x: 322, y: 520, zoom: 1.3 });
    else Object.assign(cam, { x: 322, y: 510, zoom: 1.12 });
    shot.look(cam, { x: width / 2, y: height * 0.42 }, cam.zoom * base);
    const hit = shot.glass(front, STRIKE.x + 44, STRIKE.y - 10);
    smith.actor.lean = 0;
    smith.actor.x = FOOT.x;
    smith.actor.y = FOOT.y;
    smith.actor.set('smith1-struck');
    smith.actor.kick(0.11, 5);
    dark.setAlpha(0);
    flame.power = 0.8;
    flame.surge(1.1);
    heat.setAlpha(1);
    sfx('explode');
    sfx('impact');
    sfx('clang');
    fx.smear([head.x, head.y], [hit.x + 40, head.y - 60], [hit.x, hit.y], 150, p, 190);
    if (!calm) {
      fx.impactFrame(hit.x, hit.y, on => {
        smith.actor.ink(on);
        back.setVisible(!on);
        vignette.setVisible(!on);
      }, 80);
      fx.hitStop(240);
      fx.shake(28, 1.2);
      fx.punch(hit.x, hit.y, 0.07);
    }
    fx.flash(0xfff0c8, 0.75, 260);
    fx.sparks(hit.x, hit.y, 46, p, { angle: -90, spread: 170, speed: 1250, size: 1.5, gravity: 1500, life: 1000 });
    fx.shards(hit.x, hit.y, 14, p.hot, 800);
    fx.shockRing(hit.x, hit.y, 620, p.hot, { squash: 0.34, life: 620 });
    fx.shockRing(hit.x, hit.y, 380, 0xffffff, { squash: 0.34, life: 380 });
    fx.puffs(hit.x, hit.y + 60, 12, 0xc8a890, { width: 300, up: 90, out: 420, size: 1.2, life: 900, alpha: 0.22 });
  });
  // dust comes down from the old beams; nobody says a word
  tl.show(BLOW + 500, () => fx.puffs(width / 2, 130, 9, 0xb89a80, { width: 620, up: -160, out: 20, size: 1.1, life: 1800, alpha: 0.3 }));
  tl.span(BLOW + 250, 2600, k => {
    heat.setAlpha(1 - 0.5 * k);
    flame.power = lerp(0.8, 0.5, k);
    if (!calm) {
      cam.zoom = lerp(1.3, 1.12, k);
      cam.y = lerp(520, 460, k);
      cam.x = lerp(322, Math.max(half(1.12), 300), k);
    }
  }, EASE.soft);
  const three = tale.say(BLOW + 2100, 'story.who.smith1', 'story.meadow.7');

  // he turns to us with the hammer
  tl.at(three, () => duck(1, 1.6));
  tl.span(three, 200, k => tale.veil(0x0a0405, k));
  tl.at(three + 210, () => {
    smith.actor.img.setVisible(false);
    Object.assign(cam, { x: 360, y: 470, zoom: 1.08 });
    close.actor.lean = 0;
    close.actor.x = 360 + half(1.08) - 265 * 1.34 - 14;
    close.actor.y = 1160;
    close.actor.lit = 1;
    close.actor.light = 0.75;
    close.actor.size = 1.34;
    close.actor.set('smith1-give');
    if (!calm) close.actor.easeFrom(-90, 20);
    flame.power = 0.7;
  });
  tl.span(three + 220, 320, k => tale.veil(0x0a0405, 1 - k));
  const four = tale.say(three + 650, 'story.who.smith1', 'story.meadow.8');
  // and holds it out
  tl.at(four, () => {
    close.actor.kick(-0.05, 3);
    sfx('cutin');
  });
  tl.span(four, calm ? 1 : 520, k => {
    close.actor.size = lerp(1.34, 1.44, k);
    close.actor.y = lerp(1160, 1200, k);
    close.actor.x = 360 + half(1.08) - 265 * close.actor.size - 14 * (1 - k);
  }, EASE.out);
  shot.each(() => {
    const at = close.at('smith1-give', 461, 326);
    glint.setPosition(close.actor.x + at.x, close.actor.y + at.y);
  });
  tl.span(four + 100, 700, k => glint.setDisplaySize(240 + 200 * k, 240 + 200 * k).setAlpha(Math.sin(Math.PI * k) * 0.8));
  const five = tale.say(four + 150, 'story.who.smith1', 'story.meadow.9');
  tl.at(five, () => sfx('ignite'));
  tl.span(five, 700, k => {
    glint.setDisplaySize(240 + 2300 * k, 240 + 2300 * k).setAlpha(k);
    tale.veil(p.core, k);
  }, EASE.fall);
  tl.at(five + 720, () => shot.show(false));
  return five + 720;
}

let shots: Shot[] = [];

/** The first master: the old smith of the village by the wheat. Calm and warm, with one blow in it. */
export const meadow: Staging = {
  art: ['bg-village', setBackdrop('village'), 'chief-talk', 'chief-ask', 'chief-glad', 'smith1-back', 'smith1-raised', 'smith1-struck', 'smith1-tongs', 'smith1-blade', 'smith1-give'],
  tell(tale) {
    const mine: Shot[] = (shots = []);
    tale.tl.at(0, () => tale.bars.set(0));
    tale.tl.span(1300, 700, k => tale.bars.set(k), EASE.out);
    const end = smithy(tale, village(tale, shop(tale, 0)));
    return { end, update: dt => mine.forEach(s => s.update(dt)), destroy: () => mine.forEach(s => s.destroy()) };
  },
};
