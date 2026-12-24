import Phaser from 'phaser';
import { BLESSING_CAP, unlocksBetween, type Unlock } from '../core/blessing';
import { t } from '../i18n';
import { art, lazyArt } from './art';
import { Wing, featherTexture } from './fx/feather';
import { LightSweep } from './fx/lightSweep';
import { mix } from './fx/palette';
import { runeRing } from './fx/runeRing';
import { EASE, Timeline } from './fx/Timeline';
import { makeFxTextures, paint } from './fx/textures';
import { sfx } from './sound';
import { DEPTH, INK, calm, fitText, plate, txt } from './ui';

/** What the scene needs that boot did not bring. */
export const BLESSING_ART = ['goddess-bless', 'mat-mercury'];

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp01 = (k: number) => Math.min(1, Math.max(0, k));
const NIGHT_TINT = 0x1a2250;
const NIGHT = 0x131d4f;
const DUSK = 0x24183a;
const GOLD = 0xffd98a;
/** Radius and number of marks, inner first. */
const RINGS = [[134, 12], [194, 18], [256, 24]] as const;
/** When each ring clicks home, inner first. */
const LOCKS = [1350, 1650, 1950];
const DAWN = 2160;
/** A tap this soon after the end is taken for the second half of a double tap. */
const ARM_MS = 450;

/** Top to bottom, as colour stops. */
const gradient = (scene: Phaser.Scene, key: string, stops: [number, string][]): string =>
  paint(scene, key, 6, 500, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    for (const [at, color] of stops) g.addColorStop(at, color);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

/** The painted pieces, once for the page. Painted early so that the scene does not open on a stalled frame. */
export function prepareBlessing(scene: Phaser.Scene): void {
  makeFxTextures(scene);
  featherTexture(scene);
  featherTexture(scene, true);
  for (const [r, marks] of RINGS) runeRing(scene, r, marks);
  gradient(scene, 'bl-night', [[0, '#04061a'], [0.55, '#101a48'], [1, '#1b2760']]);
  gradient(scene, 'bl-dawn', [[0, '#141845'], [0.34, '#3b3470'], [0.58, '#a0607a'], [0.76, '#e99d5e'], [1, '#ffd27a']]);
  gradient(scene, 'bl-veil', [[0, 'rgba(36,24,58,0)'], [0.75, 'rgba(36,24,58,.94)'], [1, 'rgba(36,24,58,1)']]);
  // a shaft of light: a hard core in a soft body
  paint(scene, 'bl-pillar', 256, 8, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    for (const [at, a] of [[0, 0], [0.22, 0.12], [0.4, 0.4], [0.47, 1], [0.53, 1], [0.6, 0.4], [0.78, 0.12], [1, 0]]) g.addColorStop(at, `rgba(255,255,255,${a})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

function card(scene: Phaser.Scene, unlock: Unlock): Phaser.GameObjects.Container {
  const box = scene.add.container(0, 0, [plate(scene, 0, 0, 340, 112, 'dark')]);
  const picture = (key: string, size: number, x = -112, y = 0) => {
    const img = scene.add.image(x, y, art(key));
    box.add(img.setScale(size / Math.max(img.width, img.height)));
  };
  let title: string;
  let sub: string;
  if (unlock.kind === 'weapon') {
    picture(`wpn-${unlock.type}-1`, 104);
    [title, sub] = [t(`type.${unlock.type}`), t('unlock.weapon')];
  } else {
    if (unlock.kind === 'alchemy') picture('mat-mercury', 88);
    else if (unlock.kind === 'wishes') picture('ui-ico-coin', 88);
    else if (unlock.kind === 'mercy') picture('wpn-hammer-2', 100);
    else {
      picture('mat-iron', 68, -130, -12);
      picture('mat-ember', 68, -94, 14);
    }
    [title, sub] = [t(`unlock.${unlock.kind}`), t(`unlock.${unlock.kind}.sub`)];
  }
  box.add([
    fitText(txt(scene, -52, -18, title, 32, INK.gold, { weight: 700, origin: [0, 0.5] }), 210),
    fitText(txt(scene, -52, 24, sub, 22, INK.cream, { origin: [0, 0.5] }), 210),
  ]);
  return box;
}

/**
 * The blessing grows, over whatever screen is up: night, three rings that turn and lock, a shaft of light at
 * dawn, her wings, the number, what it opened. A tap goes to the end; the next closes it. The save has it
 * all already. `onLeft`: the screen went away before it was closed.
 */
export function blessingAct(scene: Phaser.Scene, from: number, to: number, onClose: () => void, onLeft?: () => void): void {
  prepareBlessing(scene);
  const still = calm();
  const { width, height } = scene.scale;
  const cx = width / 2;
  const add = scene.add;
  const show = new Timeline();

  const unlocks = unlocksBetween(from, to);
  const rows = unlocks.length === 1 ? 1 : Math.ceil(unlocks.length / 2);
  const cardsTop = height - 96 - rows * 120;
  // her words only when the cards leave room for them
  const line = rows <= 2 && to - from === 1 && to <= BLESSING_CAP ? t(`level.${to}`) : '';
  const bottom = Math.min(height - 150, cardsTop - (line ? 92 : 0) + 56);
  const tall = Math.min(640, bottom - 300);
  const centre = bottom - tall * 0.5;
  const size = Math.min(1.02, tall / 560);

  // on a tall screen the number comes down to meet the wings
  const numberY = Phaser.Math.Clamp(centre - tall * 0.04 - 330 * size - 80, 196, 430);

  // ---- the sky ----
  const night = add.image(cx, height / 2, 'bl-night').setDisplaySize(width * 1.3, height * 1.1);
  const dawn = add.image(cx, height / 2, 'bl-dawn').setDisplaySize(width * 1.3, height * 1.1).setAlpha(0);
  const stars = Array.from({ length: 36 }, (_, i) =>
    add.image((i * 263 + 40) % width, 30 + ((i * i * 131 + i * 57) % Math.round(height * 0.62)), 'fx-dot').setDisplaySize(5 + (i % 4) * 3, 5 + (i % 4) * 3).setTint(0xbfd0ff).setBlendMode('ADD'));
  const sky = add.container(0, 0, [night, dawn, ...stars]);

  // ---- behind her: rings, shaft, wings ----
  const rings = RINGS.map(([r, marks], i) => {
    const img = add.image(cx, centre, runeRing(scene, r, marks)).setScale(size).setBlendMode('ADD').setTint(0x8ea6e8).setAlpha(0);
    // a spark where the key drops home
    const tick = add.image(cx, centre - r * size, 'fx-glint').setTint(0xfff2cc).setBlendMode('ADD').setVisible(false);
    return { img, tick, dir: i === 1 ? -1 : 1, at: LOCKS[i] };
  });
  const pillar = add.image(cx, -40, 'bl-pillar').setOrigin(0.5, 0).setTint(0xffe9b4).setBlendMode('ADD').setVisible(false);
  const heart = add.image(cx, centre - tall * 0.12, 'fx-dot').setDisplaySize(520 * size, 620 * size).setTint(0xffc870).setBlendMode('ADD').setAlpha(0);
  const wings = ([1, -1] as const).map(side => {
    const wing = new Wing(scene, side);
    wing.root.setPosition(cx + side * 34, centre - tall * 0.04).setScale(size * 0.86).setVisible(false);
    return wing;
  });

  // ---- her ----
  const goddess = add.image(cx, bottom, art('goddess-bless')).setOrigin(0.5, 1).setAlpha(0).setTint(NIGHT_TINT);
  const dress = () => goddess.setTexture(art('goddess-bless')).setScale(tall / goddess.height);
  dress();
  if (!scene.textures.exists('goddess-bless')) {
    goddess.setVisible(false);
    lazyArt(scene, BLESSING_ART);
    scene.load.once('filecomplete-image-goddess-bless', () => {
      if (goddess.scene) dress().setVisible(true);
    });
    scene.load.start();
  }
  const veil = add.image(cx, bottom - 190, 'bl-veil').setOrigin(0.5, 0).setDisplaySize(width * 1.3, 192);
  const ground = add.rectangle(cx, bottom, width * 1.3, height, DUSK).setOrigin(0.5, 0);
  veil.setTintFill(NIGHT);
  ground.setFillStyle(NIGHT);

  // feathers on the air, some far and small, a few near and large
  const drift = Array.from({ length: 11 }, (_, i) => {
    const near = i >= 8;
    const img = add.image(0, 0, 'fx-feather').setScale(near ? 0.62 + (i - 8) * 0.08 : 0.24 + (i % 4) * 0.035).setTint(near ? 0xfff0d0 : 0xdfe6ff);
    return { img, near, x: near ? [46, width - 40, 104][i - 8] : (i * 211 + 70) % width, y: ((i * 367) % height), speed: (near ? 62 : 24) + (i % 3) * 8, phase: i * 1.7 };
  });

  // ---- words ----
  const word = txt(scene, cx, numberY - 100, t('level.word'), 44, '#dfe8ff', { weight: 600, stroke: true }).setAlpha(0);
  const number = (n: number) => txt(scene, cx, numberY, `${n}`, 190, INK.gold, { weight: 700, stroke: true }).setAlpha(0);
  const numbers = Array.from({ length: to - from + 1 }, (_, i) => number(from + i));
  const rim = add.image(cx, numberY, 'fx-dot').setDisplaySize(430, 250).setTint(0x000000).setAlpha(0);
  const speech = txt(scene, cx, cardsTop - 46, line, 28, INK.cream, { wrap: 620, stroke: true }).setAlpha(0);
  const cards = unlocks.map((unlock, i) => {
    const alone = unlocks.length === 1 || (i === unlocks.length - 1 && unlocks.length % 2 === 1);
    const x = alone ? cx : cx + (i % 2 ? 176 : -176);
    return card(scene, unlock).setPosition(x, cardsTop + 58 + Math.floor(i / 2) * 120).setAlpha(0);
  });
  const hint = txt(scene, cx, height - 50, t('level.tap'), 28, INK.cream, { stroke: true }).setAlpha(0);

  const shade = add.rectangle(cx, height / 2, width * 1.3, height * 1.3, 0, 0).setInteractive();
  const all = add.container(0, 0, [
    shade, sky, heart, pillar, ...rings.map(r => r.img), ...wings.map(w => w.root), goddess, veil, ground,
    ...drift.map(d => d.img), ...rings.map(r => r.tick), rim, word, ...numbers, speech, ...cards, hint,
  ]).setDepth(DEPTH.popup);
  let sweep: LightSweep | null = null;

  // ---- what happens ----
  let done = false;
  let armedAt = Infinity;
  let time = 0;
  let wingAt = Infinity;

  if (!still) {
    all.setAlpha(0);
    show.span(0, 420, k => all.setAlpha(k), EASE.soft);
    show.show(100, () => sfx('cast'));
  }
  show.span(150, 700, k => rings.forEach((r, i) => r.img.setAlpha(clamp01(k * 1.6 - i * 0.3) * 0.72)));
  show.span(300, 1000, k => goddess.setAlpha(k * 0.92), EASE.soft);
  show.span(700, 400, k => {
    word.setAlpha(k);
    numbers[0].setAlpha(k * 0.55).setScale(0.8);
  });
  rings.forEach((r, i) => {
    show.at(r.at, () => {
      r.img.setTint(GOLD).setAlpha(1);
    });
    show.show(r.at, () => {
      sfx('loot', i + 2);
      r.tick.setVisible(true);
    });
    show.span(r.at, 150, k => r.tick.setScale(lerp(1.5, 0.45, k)).setAngle(k * 20), EASE.out);
    show.span(r.at, 160, k => r.img.setScale(size * (1 + 0.1 * (1 - k))), EASE.out);
    show.at(r.at + 320, () => r.tick.setVisible(false));
  });

  // the shaft comes down all at once, and it is morning
  show.at(DAWN, () => pillar.setVisible(true));
  show.show(DAWN, () => {
    sfx('impact');
    sfx('levelup');
  });
  show.span(DAWN, 110, k => pillar.setDisplaySize(150, (bottom + 80) * k), EASE.fall);
  show.span(DAWN + 110, 420, k => pillar.setDisplaySize(lerp(560, 340, k), bottom + 80).setAlpha(lerp(1, 0.42, k)), EASE.out);
  show.span(DAWN + 110, 700, k => {
    dawn.setAlpha(k);
    heart.setAlpha(0.3 * k);
    veil.setTintFill(mix(NIGHT, DUSK, k));
    ground.setFillStyle(mix(NIGHT, DUSK, k));
    goddess.setAlpha(1).setTint(mix(NIGHT_TINT, 0xffffff, k));
    stars.forEach(s => s.setAlpha(1 - k * 0.8));
  }, EASE.out);
  show.span(DAWN + 130, 600, k => rings.forEach(r => {
    r.img.setScale(size * (1 + 0.24 * k)).setAlpha(lerp(1, 0.16, k));
  }), EASE.out);
  show.at(DAWN + 150, () => {
    wings.forEach(w => w.root.setVisible(true));
    wingAt = show.clock;
  });
  show.show(DAWN + 170, () => sfx('whoosh'));

  // the number rolls up, one step at a time, and lands hard
  const steps = numbers.length - 1;
  const stepMs = Math.min(230, 480 / steps);
  const ROLL = 2700;
  show.span(ROLL - 200, 200, k => rim.setAlpha(k * 0.5));
  numbers.slice(1).forEach((next, i) => {
    const last = i === steps - 1;
    const at = ROLL + i * stepMs;
    show.span(at, stepMs, k => numbers[i].setY(numberY - 90 * k).setAlpha((i ? 1 : 0.55) * (1 - k)).setScale(1, 1 - 0.6 * k), EASE.fall);
    show.show(at, () => sfx('tap'));
    show.span(at, last ? 300 : stepMs, k => next.setY(numberY + 90 * (1 - k)).setAlpha(clamp01(k * 2)).setScale(1), last ? EASE.back : EASE.out);
  });
  const landed = ROLL + (steps - 1) * stepMs + 300;
  show.show(landed - 80, () => sfx('clang'));
  show.span(landed, 260, k => numbers[steps].setScale(1 + Math.sin(k * Math.PI) * 0.14));

  const cardsAt = landed + 60;
  const gap = Math.min(110, 560 / Math.max(1, cards.length));
  cards.forEach((c, i) => {
    const y = c.y;
    show.span(cardsAt + i * gap, 300, k => c.setY(y + 180 * (1 - k)).setAlpha(clamp01(k * 1.8)), EASE.back);
    show.show(cardsAt + i * gap + 120, () => sfx('coin'));
  });
  const end = cardsAt + cards.length * gap + 300;
  show.span(cardsAt - 200, 300, k => speech.setAlpha(k));
  show.at(end, () => finish());

  function finish(): void {
    if (done) return;
    done = true;
    armedAt = time + ARM_MS;
    show.span(0, 260, k => hint.setAlpha(k));
    // one slow gleam over her once everything stands
    if (!still && scene.textures.exists('goddess-bless')) {
      sweep = new LightSweep(scene, 'bl-sweep', 'goddess-bless');
      all.addAt(sweep.img.setPosition(cx, goddess.y - tall / 2).setScale(goddess.scale).setAlpha(0.5), all.getIndex(goddess) + 1);
      show.span(200, 900, k => sweep!.set(lerp(-0.2, 1.2, k), 0.16, 0.7), EASE.soft);
    }
  }

  function step(_now: number, delta: number): void {
    const dt = Math.min(delta, 100);
    time += dt;
    show.update(dt);
    if (still) return;
    const s = time / 1000;
    goddess.y = bottom - 7 - Math.sin(s * 1.5) * 7;
    if (sweep?.img.active) sweep.img.y = goddess.y - tall / 2;
    wings.forEach(w => w.open(show.clock - wingAt, Math.sin(s * 1.6 - 0.6) * 2.2 * clamp01((show.clock - wingAt - Wing.ms) / 600)));
    for (const r of rings) {
      // turning, then stopped a little short, then home
      const left = r.at - show.clock;
      r.img.angle = left > 220 ? -r.dir * (14 + (left - 220) * 0.075) : left > 90 ? -r.dir * 14 : left > 0 ? -r.dir * 14 * (left / 90) ** 2 : 0;
    }
    for (const d of drift) {
      d.y += (d.speed * dt) / 1000;
      if (d.y > height + 120) d.y = -120;
      const sway = Math.sin(s * 0.9 + d.phase);
      d.img.setPosition(d.x + sway * (d.near ? 46 : 20), d.y).setAngle(150 + sway * 34 + d.phase * 20).setAlpha(clamp01((show.clock - 400) / 900) * (d.near ? 0.5 : 0.65));
    }
  }

  function settle(): void {
    show.skip();
    finish();
    all.setAlpha(1);
    // her wings stand open
    wingAt = show.clock - Wing.ms;
    wings.forEach(w => w.open(Wing.ms));
    rings.forEach(r => {
      r.img.angle = 0;
      r.tick.setVisible(false);
    });
    hint.setAlpha(1);
  }

  const off = () => {
    scene.events.off(Phaser.Scenes.Events.UPDATE, step);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, left);
    show.clear();
    sweep?.destroy();
  };
  const left = () => {
    off();
    onLeft?.();
  };
  const close = () => {
    off();
    all.destroy();
    onClose();
  };

  let pressed = false;
  shade.on('pointerdown', () => (pressed = true));
  shade.on('pointerup', () => {
    if (!pressed) return;
    pressed = false;
    if (!done) {
      settle();
      armedAt = time + ARM_MS;
    } else if (time >= armedAt) close();
  });

  scene.events.on(Phaser.Scenes.Events.UPDATE, step);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, left);
  if (still) {
    drift.forEach(d => d.img.setVisible(false));
    settle();
    all.setAlpha(0);
    show.span(0, 350, k => all.setAlpha(k), EASE.soft);
    sfx('levelup');
  } else step(0, 0);
}
