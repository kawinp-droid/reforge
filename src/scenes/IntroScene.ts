import Phaser from 'phaser';
import { takeData } from '../view/sceneData';
import { DEFAULT_HERO, DEFAULT_SHOP, t } from '../i18n';
import { act, getState } from '../store';
import { art, cover, fit } from '../view/art';
import { Fx } from '../view/fx/Fx';
import { PALETTE } from '../view/fx/palette';
import { rays } from '../view/fx/rays';
import { askNow } from '../view/install';
import { openInstall } from './InstallSheet';
import { openRestart } from './RestartSheet';
import { askNames } from '../view/nameEntry';
import { validName } from '../view/name';
import { OpeningAct, type Anvil } from '../view/openingAct';
import { duck, hush, music, sfx, speak, type SfxName } from '../view/sound';
import { INK, button, calm, goddessFigure, panel, plate, txt } from '../view/ui';

const NAME_MAX = 12;

/** Sparks of the forge drifting up the whole screen, at two depths so that they pass each other. */
function motes(scene: Phaser.Scene, n: number, color: number, depth: number): { list: Phaser.GameObjects.Image[]; step(dt: number): void } {
  const { width, height } = scene.scale;
  const list = Array.from({ length: calm() ? 0 : n }, (_, i) => scene.add.image(Math.random() * width, Math.random() * height, 'fx-dot')
    .setTint(i % 3 ? color : 0xffe3a0).setBlendMode('ADD').setDepth(depth).setScale(0.1 + (i % 4) * 0.055));
  let clock = 0;
  return {
    list,
    step(dt: number) {
      clock += dt;
      list.forEach((m, i) => {
        m.y -= (dt / 1000) * m.scale * 420;
        m.x += Math.sin(clock / 700 + i) * dt * 0.02;
        if (m.y < -20) m.setPosition(Math.random() * width, height + 20);
        m.setAlpha(0.55 + Math.sin(clock / 160 + i * 1.7) * 0.35);
      });
    },
  };
}

export class TitleScene extends Phaser.Scene {
  private fx!: Fx;
  private each: ((dt: number) => void)[] = [];
  private act: OpeningAct | null = null;

  constructor() {
    super('Title');
  }

  /** `opening`: play the show first. `replay`: asked for from the settings, so it goes on to the story and back. */
  create(data: { opening?: boolean; replay?: boolean; anvil?: Anvil } = {}): void {
    const { width, height } = this.scale;
    this.each = [];
    this.act = null;
    this.fx = new Fx(this, 6, 0);
    cover(this, 'bg-shop', 0.45);
    const air = motes(this, 16, 0xff8a2a, 0);
    // their cut edges are under the screen's edge; she floats, he breathes
    goddessFigure(this, 'smile', width * 0.69, height + 14, { maxW: 560, maxH: height * 0.56, halo: true, delay: 60 });
    const smith = fit(this.add.image(width * 0.29, height + 4, art('hero')).setOrigin(0.5, 1), 540, height * 0.54);
    this.add.graphics().fillGradientStyle(0x140c09, 0x140c09, 0x140c09, 0x140c09, 0, 0, 1, 1).fillRect(0, height - 320, width, 320);
    const front = motes(this, 14, 0xffa040, 1);
    this.each.push(air.step, front.step);

    const top = height * 0.14;
    const glow = this.add.image(width / 2, top + 30, 'fx-dot').setDisplaySize(760, 340).setTint(0xff8a2a).setAlpha(0.4);
    const light = rays(this, width / 2, top + 20, 900, 0xffa84a, 0).setAlpha(0.22);
    const name = txt(this, width / 2, top, t('game.title1'), 128, INK.gold, { weight: 700, stroke: true });
    // the second line on a board that hangs from the first
    const chains = [-1, 1].map(side => this.add.tileSprite(width / 2 + side * 190, top + 68, 32, 34, 'ui-chain'));
    const board = plate(this, width / 2, top + 114, 500, 82, 'wood');
    const rest = txt(this, width / 2, top + 112, t('game.title2'), 42, INK.cream, { weight: 600, stroke: true });

    const start = button(this, width / 2, height - 200, 440, t('title.start'), () => {
      // on a replay the story is already on its way
      if (data.replay) return;
      const go = () => {
        sfx('door');
        this.scene.start(getState().introDone ? 'Shop' : 'Intro');
      };
      if (getState().restarted) openRestart(this, go);
      else go();
    }, { h: 120, size: 48 }).setDepth(7);
    this.fx.pin(start);
    const version = txt(this, width / 2, height - 60, t('title.version', { v: __VERSION__ }), 24, INK.dim, { stroke: true }).setDepth(7);
    this.fx.pin(version);

    let clock = 0;
    const size = smith.scale;
    const x = smith.x;
    this.each.push(dt => {
      clock += dt;
      if (calm()) return;
      light.angle += dt * 0.006;
      glow.setAlpha(0.36 + Math.sin(clock / 90) * 0.03 + Math.sin(clock / 530) * 0.08);
      const breath = Math.sin(clock / 560);
      smith.setScale(size * (1 - breath * 0.004), size * (1 + breath * 0.011)).setAngle(Math.sin(clock / 830) * 0.7);
    });
    const story = () => this.scene.start('Intro', { replay: true });
    if (data.opening) {
      start.setVisible(false);
      version.setVisible(false);
      this.act = new OpeningAct(this, { name, under: [...chains, board, rest], lights: [glow, light] }, data.anvil ?? null, skipped => {
        this.act = null;
        if (data.replay && skipped) return story();
        // watched again: no button, a moment on the finished title, then the story panels
        if (data.replay) return void this.time.delayedCall(1200, story);
        start.setVisible(true);
        version.setVisible(true);
        this.offerInstall();
      });
      return;
    }
    this.offerInstall();
    if (calm()) return;

    // he steps in; the name falls and lands
    smith.x = x - 420;
    this.tweens.add({ targets: smith, x, duration: 320, ease: 'Back.easeOut' });
    const logo = [name, ...chains, board, rest];
    glow.setVisible(false);
    light.setVisible(false);
    for (const [i, part] of logo.entries()) {
      const y = part.y;
      part.y = y - top - 260;
      this.tweens.add({ targets: part, y, delay: 120, duration: 230, ease: 'Quad.easeIn', onComplete: i ? undefined : () => this.land(top, name, [...chains, board, rest], glow, light) });
    }
  }

  /** Once the finished title has been seen for a moment. The phone's own offer may come a little late. */
  private offerInstall(): void {
    let tries = 0;
    const look = this.time.addEvent({
      delay: 900, repeat: 4, callback: () => {
        if (!askNow() && ++tries < 5) return;
        look.remove();
        if (askNow()) openInstall(this);
      },
    });
  }

  private land(top: number, name: Phaser.GameObjects.Text, under: (Phaser.GameObjects.Components.Transform & Phaser.GameObjects.GameObject)[], glow: Phaser.GameObjects.Image, light: Phaser.GameObjects.Image): void {
    const x = this.scale.width / 2;
    sfx('impact');
    glow.setVisible(true);
    light.setVisible(true);
    this.fx.impact(x, top + 60, { power: 1.2, palette: PALETTE.none });
    this.fx.shockRing(x, top + 40, 900, 0xffd080, { squash: 0.45, life: 420 });
    this.fx.speedLines(x, top, 0xffc060, 220);
    this.tweens.add({ targets: name, scaleX: { from: 1.3, to: 1 }, scaleY: { from: 0.62, to: 1 }, duration: 330, ease: 'Back.easeOut', easeParams: [3] });
    // the board swings on its chains
    this.tweens.add({ targets: under, y: '+=18', duration: 90, yoyo: true, ease: 'Quad.easeOut' });
    this.tweens.add({ targets: under.slice(-2), angle: { from: 5, to: 0 }, duration: 800, ease: 'Elastic.easeOut' });
  }

  update(_time: number, delta: number): void {
    const dt = this.fx.update(delta);
    for (const step of this.each) step(dt);
    this.act?.update(delta);
  }
}

interface Still {
  who: string;
  /** The point of the picture the camera closes in on, as parts of its width and height. */
  at: [x: number, y: number];
  /** Size of the picture as the cut lands, as it settles and where it has crept to, over its plain size. */
  zoom: [land: number, sit: number, creep: number];
  /** Shafts of light, where they come from across the picture, and how strong. */
  beam: { x: number; color: number; alpha: number };
  mote: number;
  sound?: SfxName;
  /** What happens in this picture and no other. */
  act?: 'truck' | 'anvil' | 'oops' | 'fall' | 'knock';
}

/** How he came here: `intro-1` to `intro-8`, told by the lines `intro.1` to `intro.8`. */
const STILLS: Still[] = [
  { who: 'who.me', at: [0.5, 0.45], zoom: [1.02, 1.03, 1.14], beam: { x: 0.8, color: 0xffe0a0, alpha: 0.06 }, mote: 0x9ab8ff },
  { who: 'who.me', at: [0.75, 0.42], zoom: [1.5, 1.04, 1.12], beam: { x: 0.35, color: 0xe8f0ff, alpha: 0.05 }, mote: 0xcfe0ff, sound: 'horn', act: 'truck' },
  { who: 'who.me', at: [0.6, 0.3], zoom: [1.1, 1.02, 1.12], beam: { x: 0.25, color: 0xffc850, alpha: 0.16 }, mote: 0xffc040, sound: 'charge', act: 'anvil' },
  { who: 'who.stranger', at: [0.5, 0.33], zoom: [1.3, 1.05, 1.14], beam: { x: 0.5, color: 0xfff0c0, alpha: 0.18 }, mote: 0xffe08a, sound: 'whoosh', act: 'oops' },
  { who: 'who.me', at: [0.5, 0.5], zoom: [1.22, 1.05, 1.16], beam: { x: 0.62, color: 0xfff0c0, alpha: 0.18 }, mote: 0xfff0c0 },
  { who: 'who.goddess', at: [0.5, 0.5], zoom: [1.22, 1.05, 1.16], beam: { x: 0.62, color: 0xfff0c0, alpha: 0.18 }, mote: 0xfff0c0 },
  { who: 'who.goddess', at: [0.5, 0.45], zoom: [1.25, 1.02, 1.07], beam: { x: 0.62, color: 0xfff0c0, alpha: 0.12 }, mote: 0xffffff, sound: 'whoosh', act: 'fall' },
  { who: 'who.stranger', at: [0.6, 0.45], zoom: [1.12, 1.03, 1.15], beam: { x: 0.6, color: 0xffa050, alpha: 0.18 }, mote: 0xff8a2a, sound: 'knock', act: 'knock' },
];

/** The anvil lands between this page and the next. */
const HIT_AFTER = 3;
/** He is hit in the picture before the goddess: the anvil hangs over him there. */
const HIT_PICTURE = 'intro-3';
/** The way there is night and quiet; the music comes back with the white room. */
const NIGHT_MUSIC = 0.3;

export class IntroScene extends Phaser.Scene {
  private page = 0;
  private shown: Phaser.GameObjects.GameObject[] = [];
  private naming = false;
  private turnedAt = 0;
  private fx!: Fx;
  private each: ((dt: number) => void)[] = [];
  private timers: Phaser.Time.TimerEvent[] = [];
  private replay = false;
  private struck = false;

  constructor() {
    super('Intro');
  }

  create(data: { replay?: boolean } = {}): void {
    this.replay = !!takeData(data).replay;
    this.page = 0;
    this.naming = false;
    this.struck = false;
    this.shown = [];
    this.timers = [];
    this.fx = new Fx(this, 5, 0);
    music('shop');
    this.events.once('shutdown', () => {
      duck(1);
      hush();
    });
    const { width } = this.scale;
    this.input.on('pointerup', (_p: unknown, over: unknown[]) => {
      // the skip button is over the picture; a quick second tap must not eat a line
      if (!this.naming && !over.length && performance.now() - this.turnedAt > 250) this.show(this.page + 1);
    });
    this.show(0);
    this.fx.pin(button(this, width - 100, 72, 160, t('intro.skip'), () => this.askName(), { style: 'wood', h: 88, size: 32 }).setDepth(10));
  }

  update(_time: number, delta: number): void {
    const dt = this.fx.update(delta);
    for (const step of this.each) step(dt);
  }

  private clear(): void {
    hush();
    this.tweens.killTweensOf(this.shown);
    for (const o of this.shown) o.destroy();
    for (const timer of this.timers) timer.remove();
    this.shown = [];
    this.timers = [];
    this.each = [];
    this.turnedAt = performance.now();
  }

  private after(ms: number, run: () => void): void {
    this.timers.push(this.time.delayedCall(ms, run));
  }

  /** The anvil lands on him: down it comes, white, one big word, and he wakes up somewhere else. */
  private strike(): void {
    this.struck = true;
    this.clear();
    const { width, height } = this.scale;
    const picture = cover(this, HIT_PICTURE);
    const scale = picture.scale;
    const x = width * 0.5;
    const y = height * 0.42;
    const land = (): void => {
      sfx('clang');
      sfx('impact');
      const paper = this.add.rectangle(width / 2, height / 2, width + 160, height + 160, 0xf08a1c);
      const light = rays(this, x, y, 1700, 0xffe08a, 0).setAlpha(0.8);
      const word = txt(this, x, y, t('intro.hit'), 270, INK.gold, { weight: 700, stroke: true }).setAngle(-9).setDepth(6);
      this.shown.push(paper, light, word);
      this.each.push(dt => { light.angle += dt * 0.03; });
      if (!calm()) {
        this.fx.flash(0xffffff, 0.9, 160);
        this.fx.shake(26);
        this.fx.shockRing(x, y, 900, 0xff9a20, { life: 460 });
        this.fx.sparks(x, y, 34, PALETTE.none);
        this.tweens.add({ targets: word, scale: { from: 2.4, to: 1 }, duration: 210, ease: 'Back.easeOut', easeParams: [3] });
      }
      this.after(950, () => this.show(HIT_AFTER + 1));
    };
    this.shown.push(picture);
    if (calm()) return land();
    sfx('whoosh');
    // the camera drops with the anvil, onto his head
    picture.setOrigin(0.62, 0.42).setPosition(width / 2 + (0.62 - 0.5) * picture.displayWidth, height / 2 + (0.42 - 0.5) * picture.displayHeight);
    this.fx.speedLines(x, y, 0xffd080, 260);
    this.tweens.add({ targets: picture, scale: scale * 2.3, x, y, duration: 230, ease: 'Quad.easeIn' });
    this.after(230, land);
  }

  /** What is special about one picture. */
  private play(act: Still['act'], picture: Phaser.GameObjects.Image): void {
    const { width, height } = this.scale;
    const spot = (px: number, py: number): [number, number] =>
      [picture.x + (px - picture.originX) * picture.displayWidth, picture.y + (py - picture.originY) * picture.displayHeight];
    if (act === 'truck') {
      // both headlights blaze and stay nailed to the truck while the camera moves
      const lamps = [0.16, 0.53].map(px => ({ px, glow: this.add.image(0, 0, 'fx-dot').setTint(0xf4f8ff).setBlendMode('ADD') }));
      this.shown.push(...lamps.map(l => l.glow));
      let clock = 0;
      this.each.push(dt => {
        clock += dt;
        const blaze = Math.max(0, 1 - clock / 520);
        for (const { px, glow } of lamps) {
          const [x, y] = spot(px, 0.36);
          glow.setPosition(x, y).setDisplaySize(230 + blaze * 900, 200 + blaze * 620).setAlpha(0.5 + blaze * 0.5 + Math.sin(clock / 45) * 0.06);
        }
      });
      for (const at of [0, 260, 620, 1050]) {
        this.after(at, () => {
          this.fx.shake(at ? 7 : 20);
          this.fx.speedLines(width * 0.6, height * 0.4, 0xdce8ff, 230);
        });
      }
    } else if (act === 'anvil') {
      // it sinks towards him: the shadow closes in from the top and gold rains out of the hole in the sky
      const shade = this.add.rectangle(width / 2, height / 2, width, height, 0x05060f, 1).setAlpha(0);
      this.shown.push(shade);
      this.tweens.add({ targets: shade, alpha: 0.32, duration: 2600, ease: 'Sine.easeIn' });
      let next = 0;
      this.each.push(dt => {
        next -= dt;
        if (next > 0) return;
        next = 150;
        const [x, y] = spot(0.42, 0.34);
        this.fx.embers(x, y, 3, PALETTE.none, 260, 120);
      });
    } else if (act === 'oops') {
      this.after(0, () => this.fx.shake(9));
      // she cannot keep still either
      const x = picture.x;
      let clock = 0;
      this.each.push(dt => {
        clock += dt;
        picture.setX(x + Math.sin(clock / 28) * 7 * Math.max(0, 1 - clock / 900));
      });
    } else if (act === 'fall') {
      // the wind goes up past him, fast in front and slower behind
      const wind = Array.from({ length: 16 }, (_, i) => this.add.image(Math.random() * width, Math.random() * height, 'fx-dot')
        .setBlendMode('ADD').setAlpha(0.22 + (i % 3) * 0.13).setDisplaySize(5 + (i % 3) * 3, 190 + (i % 4) * 90));
      this.shown.push(...wind);
      let clock = 0;
      this.each.push(dt => {
        clock += dt;
        wind.forEach((w, i) => {
          w.y -= dt * (1.5 + (i % 4) * 0.55);
          if (w.y < -260) w.setPosition(Math.random() * width, height + 260);
        });
        picture.setAngle(Math.sin(clock / 620) * 0.5);
      });
    } else if (act === 'knock') {
      for (const at of [0, 230]) {
        this.after(at, () => {
          this.fx.shake(12);
          this.fx.shockRing(...spot(0.85, 0.5), 420, 0xffe0b0, { life: 360 });
        });
      }
    }
  }

  private show(page: number): void {
    if (this.naming) return;
    if (page >= STILLS.length) return this.askName();
    if (page === HIT_AFTER + 1 && !this.struck) return this.strike();
    this.page = page;
    this.clear();
    const { width, height } = this.scale;
    const { who, at, zoom, beam: shaft, mote, sound, act: special } = STILLS[page];
    duck(page <= HIT_AFTER ? NIGHT_MUSIC : 1);
    if (sound) sfx(sound);

    const picture = cover(this, `intro-${page + 1}`);
    const scale = picture.scale;
    const still = calm();
    // it grows around the point that matters, so that point never leaves the screen
    picture.setPosition(picture.x + (at[0] - 0.5) * picture.displayWidth, picture.y + (at[1] - 0.5) * picture.displayHeight).setOrigin(...at);
    // cuts in close, sits back, then creeps nearer for as long as it is looked at
    if (!still) {
      picture.setScale(scale * zoom[0]);
      this.tweens.chain({
        targets: picture,
        tweens: [
          { scale: scale * zoom[1], duration: 230, ease: 'Back.easeOut' },
          { scale: scale * zoom[2], duration: 7000, ease: 'Sine.easeOut' },
        ],
      });
      if (page) {
        this.fx.speedLines(width / 2, height * 0.45, 0xffffff, 180);
        this.fx.flash(0xfff2d8, 0.55, 160);
      }
    }
    // light before the picture: it wavers like a lamp, and dust passes in front at its own pace
    const beam = rays(this, width * shaft.x, height * 0.2, 1300, shaft.color, 0).setAlpha(shaft.alpha);
    const glow = this.add.image(width * shaft.x, height * 0.35, 'fx-dot').setDisplaySize(900, 900).setTint(shaft.color).setBlendMode('ADD').setAlpha(shaft.alpha * 0.66);
    const air = [motes(this, 14, mote, 0), motes(this, 8, 0xffffff, 0)];
    this.shown = [picture, beam, glow, ...air[0].list, ...air[1].list];
    let clock = 0;
    this.each.push(air[0].step, dt => air[1].step(dt * 1.8), dt => {
      clock += dt;
      if (still) return;
      beam.angle += dt * 0.004;
      const flicker = Math.sin(clock / 70) * Math.sin(clock / 190);
      glow.setAlpha(shaft.alpha * (0.66 + flicker * 0.3));
      beam.setAlpha(shaft.alpha * (0.95 + flicker * 0.22));
    });
    if (!still) this.play(special, picture);

    speak(`intro.${page + 1}`);
    const full = t(`intro.${page + 1}`);
    const line = txt(this, width / 2, 0, full, 34, INK.cream, { wrap: 580 });
    const boxH = Math.max(230, line.height + 130);
    const y = height - boxH / 2 - 40;
    const box = panel(this, width / 2, y, 670, boxH, 'dark');
    line.setY(y - 6).setDepth(1);
    this.shown.push(box, line);
    const tag = panel(this, 170, y - boxH / 2, 250, 66, 'gold');
    const name = txt(this, 170, y - boxH / 2, t(who), 30, INK.gold, { weight: 700 });
    this.shown.push(tag, name);
    if (!still) this.tweens.add({ targets: [tag, name], scale: { from: 1.7, to: 1 }, angle: { from: -9, to: 0 }, delay: 90, duration: 260, ease: 'Back.easeOut' });
    const next = txt(this, width / 2, y + boxH / 2 - 34, `${t('intro.next')}  ▸`, 24, INK.dim);
    this.tweens.add({ targets: next, alpha: 0.35, scale: 1.07, duration: 600, yoyo: true, repeat: -1 });
    this.shown.push(next);
    if (still) return;

    this.tweens.add({ targets: box, scaleY: { from: 0.2, to: 1 }, scaleX: { from: 1.08, to: 1 }, duration: 240, ease: 'Back.easeOut' });
    // the words come as they are spoken: in breaths, with a catch after each mark
    const rows = line.getWrappedText(full).join('\n');
    // a letter and its marks together, so no vowel ever floats alone
    const glyphs = rows.match(/\P{M}\p{M}*|\p{M}+/gu) ?? [];
    let n = 0;
    line.setText(' ');
    const type = (): void => {
      if (!line.scene) return;
      n = Math.min(glyphs.length, n + 2);
      line.setText(n === glyphs.length ? full : glyphs.slice(0, n).join(''));
      if (n < glyphs.length) this.after(/[…!?,]/.test(glyphs[n - 1] + glyphs[n - 2]) ? 130 : 24, type);
    };
    this.after(140, type);
  }

  private askName(): void {
    if (this.naming) return;
    this.naming = true;
    // whatever the story still had coming stays away from the form
    for (const timer of this.timers) timer.remove();
    hush();
    duck(1);
    // watched again: the names are already chosen and nothing is to be written
    if (this.replay) return void this.scene.start('Shop', { settings: true });
    const s = getState();
    const check = (raw: string) => validName(raw, NAME_MAX);
    askNames(this, {
      title: t('names.title'),
      ok: t('names.ok'),
      error: t('names.bad', { max: NAME_MAX }),
      fields: [
        { label: t('names.hero'), value: s.heroName || DEFAULT_HERO, check },
        { label: t('names.shop'), value: s.shopName || DEFAULT_SHOP, check },
      ],
    }, ([heroName, shopName]) => {
      act(state => ({ ...state, heroName, shopName, introDone: true }));
      sfx('door');
      this.scene.start('Shop');
    });
  }
}

