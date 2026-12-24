import Phaser from 'phaser';
import { celebrate } from '../view/levelUp';
import { MATERIALS } from '../core/data';
import type { Smoke } from '../core/types';
import { t } from '../i18n';
import { getState } from '../store';
import { ALCHEMY_POSE_KEYS, ENERGY_FX, SMOKE_FX, GODDESS_POSE_KEYS, art, fit, lazyArt, matKeys } from '../view/art';
import type { Actor } from '../view/fx/Actor';
import { Fx } from '../view/fx/Fx';
import { PALETTE, type Palette, mix } from '../view/fx/palette';
import { rays } from '../view/fx/rays';
import { blessingShown } from '../view/flags';
import { duck, music, sfx } from '../view/sound';
import { INK, button, calm, coinBar, drawPanel, fitText, goddessFigure, goddessPopup, onShutdown, txt } from '../view/ui';
import { SMOKE_COLOR, SMOKE_INK, table, tableRoom, tierColor } from './AlchemyScene';
import { LivingCircle } from './alchemy/circle';
import { paletteFor } from './alchemy/element';
import { alchemyHero, type CasterPose, lids, lunge } from './alchemy/hero';
import { SmokeCloud } from './alchemy/smoke';
import { PalmSeal, Stream, strandColors } from './alchemy/stream';

export interface MixOutcome {
  ids: string[];
  product: string | null;
  count: number;
  newRecipe: boolean;
  smoke: Smoke | null;
  levelsGained: number;
  riddles: string[];
  /** Parts of a failed mix the cauldron gave back. */
  saved?: string[];
}

/** He draws it in at his palm, then lets it go at the table. */
const GATHER_MS = 540;
/** How long before it the arms start out. */
const PUSH_MS = 80;
const SPIRAL_MS = 1300;
/** After the spiral: trembling, the implosion, then silence until the burst. */
const HOLD_MS = 650;
const IMPLODE_MS = 160;
const SILENCE_MS = 340;
const FAST = 5;

/** The save already holds the outcome; nothing here shows which way it went until the stream starts to break up. */
export class AlchemyResultScene extends Phaser.Scene {
  private out!: MixOutcome;
  private cy = 0;
  private hint: Phaser.GameObjects.Text | null = null;
  private done = false;
  private showBar = (): void => {};
  private fx!: Fx;
  private circle!: LivingCircle;
  private hero!: Actor<CasterPose>;
  private palette!: Palette;
  /** 1, or faster after a tap. */
  private speed = 1;
  private clock = 0;
  /** Extra things done every frame, on the picture's time. */
  private live: ((dt: number) => void)[] = [];

  constructor() {
    super('AlchemyResult');
  }

  init(data: MixOutcome): void {
    this.out = data;
  }

  preload(): void {
    lazyArt(this, ['bg-alchemy', ...ALCHEMY_POSE_KEYS, ...GODDESS_POSE_KEYS, ...matKeys([...this.out.ids, ...(this.out.product ? [this.out.product] : [])]), ...(this.out.saved?.length ? ['up-cauldron'] : [])]);
  }

  create(): void {
    const { width, height } = this.scale;
    this.done = false;
    this.speed = 1;
    this.clock = 0;
    this.live = [];
    this.time.timeScale = 1;
    this.tweens.timeScale = 1;
    music('forge');
    duck(0.25, 0.4);
    onShutdown(this, () => {
      this.time.timeScale = 1;
      this.tweens.timeScale = 1;
      this.input.removeAllListeners();
      duck(1);
    });
    this.cy = Math.round(height * 0.4);
    tableRoom(this, this.cy + 10, 0.55);
    this.palette = paletteFor(this.out.ids);
    this.circle = new LivingCircle(this, width / 2, this.cy);
    this.circle.power = this.out.ids.length;
    this.circle.color = this.palette.hot;
    this.fx = new Fx(this, 3.4, 0.5);
    // as tall as the words above leave room for
    const tall = Phaser.Math.Clamp(height - this.cy - 330, 440, 560);
    // far enough in that the light gathering at his hip is on the screen
    this.hero = alchemyHero(this, 'gather', tall, 2, tall * 0.36 + 60, height);
    this.hero.lightColor = this.palette.hot;
    lunge(this, this.hero, -300);
    // the level this mix gained is not on the bar before the burst
    this.showBar = coinBar(this, t('title.alchemy'), () => blessingShown(getState()) - (this.done ? 0 : this.out.levelsGained));
    this.hint = txt(this, width / 2, height - 60, `${t('alch.skip')}  ▸`, 24, INK.dim, { stroke: true }).setDepth(6);
    this.fx.pin(this.hint);
    this.input.on('pointerdown', () => {
      if (this.done) return;
      this.speed = FAST;
      this.time.timeScale = FAST;
    });
    this.gather();
  }

  update(_time: number, delta: number): void {
    const real = delta * this.speed;
    const dt = this.fx.update(real);
    // the effects set the tweens' pace for their hit stops; a tap hurries that too
    this.tweens.timeScale *= this.speed;
    this.clock += dt;
    this.circle.update(dt);
    this.hero.update(dt);
    for (const each of this.live) each(dt);
  }

  private after(ms: number, then: () => void): void {
    this.time.delayedCall(ms, then);
  }

  /**
   * He draws the light in at his palm and pours it into the circle while the ingredients spiral in; then it implodes and
   * the room holds its breath. The same every time, but for the stream breaking up before a failure.
   */
  private gather(): void {
    const { cy, palette: p, fx } = this;
    const x = this.scale.width / 2;
    const eye = { x, y: cy - 30 };
    sfx('cast');
    fx.hold = calm() ? 0 : 0.05;
    const { ids } = this.out;
    const things = ids.map(id => this.add.container(x, cy, [
      this.add.image(0, 0, 'fx-dot').setDisplaySize(200, 200).setTint(tierColor(id)).setAlpha(0.7).setBlendMode('ADD'),
      fit(this.add.image(0, 0, art(`mat-${id}`)), 130),
    ]).setDepth(2.8));
    const orb = this.add.image(eye.x, eye.y, 'fx-dot').setTint(p.hot).setBlendMode('ADD').setScale(0).setDepth(3);
    const core = this.add.image(eye.x, eye.y, 'fx-dot').setTint(p.core).setBlendMode('ADD').setScale(0).setDepth(3.1);
    let size = 0;
    const feed = () => {
      const s = size * (1 + Math.sin(this.clock / 34) * 0.07);
      orb.setScale(s);
      core.setScale(s * 0.45);
    };
    this.live.push(feed);
    const spell = this.spell(eye);

    const last = things.map(() => ({ x, y: cy }));
    this.tweens.addCounter({
      from: 0, to: 1, duration: SPIRAL_MS,
      onUpdate: tween => {
        const k = (tween.getValue() ?? 0) ** 1.6;
        things.forEach((thing, i) => {
          const a = -Math.PI / 2 + (i * Math.PI * 2) / ids.length + k * Math.PI * 3.4;
          const here = { x: eye.x + Math.cos(a) * 280 * (1 - k), y: eye.y + Math.sin(a) * 170 * (1 - k) };
          const from = last[i];
          if (k > 0.04) fx.smear([from.x * 2 - here.x, from.y * 2 - here.y], [from.x, from.y], [here.x, here.y], 50 * (1 - k * 0.5), p, 190);
          last[i] = here;
          thing.setPosition(here.x, here.y).setScale(1 - k * 0.7).setAngle(k * 540);
        });
        size = k * 2.8;
      },
      onComplete: () => {
        for (const thing of things) thing.destroy();
        if (!this.out.product) spell.break(HOLD_MS);
        this.circle.flare(0.8);
        fx.shockRing(eye.x, eye.y, 380, p.hot, { squash: 0.6 });
        fx.punch(eye.x, eye.y, 0.03);
        this.hero.tremble = calm() ? 0 : 4;
        this.tweens.addCounter({
          from: 0, to: 1, duration: HOLD_MS,
          onUpdate: tween => {
            const k = tween.getValue() ?? 0;
            size = 2.8 + k * 2.6 + Math.sin(k * 40) * 0.3 * k;
            if (!calm()) orb.setPosition(eye.x + Math.sin(k * 120) * 9 * k, eye.y);
          },
          onComplete: implode,
        });
      },
    });

    const implode = () => {
      fx.hold = 0;
      // the stream is swallowed into the point
      spell.cut(IMPLODE_MS);
      // his arms follow it through
      this.after(IMPLODE_MS, () => this.hero.set('follow', true));
      // everything is sucked into one point
      this.tweens.addCounter({
        from: size, to: 0.3, duration: IMPLODE_MS, ease: 'Back.easeIn',
        onUpdate: tween => (size = tween.getValue() ?? 0),
      });
      fx.gather(eye.x, eye.y, 40, p, 420);
      const ring = this.add.image(eye.x, eye.y, 'fx-ring').setTint(p.core).setBlendMode('ADD').setScale(6).setDepth(3);
      this.tweens.add({ targets: ring, scale: 0, duration: IMPLODE_MS, ease: 'Quad.easeIn', onComplete: () => ring.destroy() });
      const { width, height } = this.scale;
      const dark = this.add.rectangle(width / 2, height / 2, width * 1.2, height * 1.2, 0x05030a, 0).setDepth(2.9);
      this.tweens.add({ targets: dark, fillAlpha: 0.66, duration: IMPLODE_MS });
      this.after(IMPLODE_MS, () => {
        this.circle.power = 0;
        this.hero.tremble = 0;
      });
      this.after(IMPLODE_MS + SILENCE_MS, () => {
        this.live = this.live.filter(it => it !== feed);
        spell.end();
        for (const gone of [orb, core, dark]) gone.destroy();
        if (this.out.product) this.success();
        else this.explode();
      });
    };
  }

  /** The palm circle, the stream and what he does with his body while it pours. */
  private spell(eye: { x: number; y: number }): { break: (ms: number) => void; cut: (ms: number) => void; end: () => void } {
    const { fx, palette: p, hero } = this;
    const still = calm();
    const colors = strandColors(this.out.ids);
    const element = (Object.keys(PALETTE) as (keyof typeof PALETTE)[]).find(k => PALETTE[k] === p) ?? 'none';
    const seal = new PalmSeal(this, colors, p, 2.97);
    const stream = new Stream(this, colors, p, element, 2.95);
    stream.still = still;
    // where it lands: the table lights up, and the room with it
    const pool = this.add.image(eye.x, eye.y + 40, 'fx-dot').setTint(p.hot).setBlendMode('ADD').setDepth(1.3).setAlpha(0);
    const room = this.add.image(eye.x, eye.y + 200, 'fx-dot').setTint(p.mid).setBlendMode('ADD').setDepth(1.1).setAlpha(0)
      .setDisplaySize(1500, 1900);
    let landed = false;
    let pulse = 0;
    let shed = 0;
    const palm = () => {
      const hand = hero.hand();
      return { x: hand.x + 14, y: hand.y };
    };
    const run = (dt: number) => {
      const at = palm();
      seal.update(dt, at, -0.42);
      stream.update(dt, at, eye);
      const lit = landed ? 1 - stream.tail : 0;
      const beat = still ? 0 : Math.sin(this.clock / 60);
      pool.setAlpha(lit * (0.62 + beat * 0.14)).setDisplaySize(720 + beat * 50, 400 + beat * 30);
      room.setAlpha(lit * (0.22 + beat * 0.05));
      if (!landed || stream.tail > 0.1) return;
      if ((pulse -= dt) <= 0) {
        pulse = 190;
        this.circle.flare(1);
        fx.shockRing(eye.x, eye.y + 10, 430, p.hot, { squash: 0.45, life: 340 });
        fx.sparks(eye.x, eye.y, 10, p, { angle: -90, spread: 200, speed: 900, gravity: 1800, size: 0.45, life: 380 });
        fx.shake(3);
      }
      if ((shed -= dt) <= 0) {
        shed = 55;
        const from = stream.at(Math.random() * 0.9 + 0.05);
        fx.sparks(from.x, from.y, 2, p, { spread: 360, speed: 520, gravity: 900, size: 0.4, life: 320 });
        if (element === 'fire') fx.embers(from.x, from.y, 2, p, 40, 200);
        // crisp bolts that skip round the body of it
        if ((element === 'holy' || element === 'none') && Math.random() < 0.45) {
          const s = Math.random() * 0.7;
          const a = stream.at(s);
          const b = stream.at(s + 0.25);
          const off = Math.random() < 0.5 ? -80 : 80;
          fx.lightning(a.x, a.y, b.x + off, b.y, p, { life: 110, width: 5 });
        }
      }
    };
    this.live.push(run);
    run(0);

    // gather: the circle opens at his palm and he leans back, breathing in
    this.after(130, () => {
      this.tweens.addCounter({
        from: 0, to: 1, duration: 260, ease: 'Back.easeOut',
        onUpdate: tween => (seal.open = tween.getValue() ?? 0),
      });
      seal.draw = still ? 0 : 1;
      this.tweens.add({ targets: hero, lean: still ? 0 : -6, duration: GATHER_MS - 150, ease: 'Quad.easeOut' });
      hero.kick(still ? 0 : -0.05);
    });
    // the arms start out, and reach full stretch with the release
    this.after(GATHER_MS - PUSH_MS, () => hero.set('push', true));
    // release: he throws his weight in behind it and it kicks him back
    this.after(GATHER_MS, () => {
      hero.set('cast', true);
      seal.draw = 0;
      sfx('alchemy');
      fx.shockRing(palm().x, palm().y, 300, p.core, { life: 260 });
      fx.sparks(palm().x, palm().y, 18, p, { angle: -30, spread: 110, speed: 1000, size: 0.55, life: 360 });
      fx.shake(7);
      if (!still) {
        const home = hero.x;
        hero.kick(0.11, 5);
        this.tweens.add({ targets: hero, lean: 6, duration: 110, ease: 'Quad.easeOut' });
        this.tweens.add({ targets: hero, x: home - 26, duration: 90, yoyo: true, ease: 'Quad.easeOut' });
        hero.tremble = 3;
      }
      this.tweens.addCounter({
        from: still ? 1 : 0, to: 1, duration: 170, ease: 'Quad.easeIn',
        onUpdate: tween => (stream.head = tween.getValue() ?? 0),
        onComplete: () => {
          stream.head = 1;
          landed = true;
          this.circle.flare(1.5);
          fx.punch(eye.x, eye.y, 0.04);
          fx.shockRing(eye.x, eye.y, 640, p.core, { squash: 0.5, life: 420 });
        },
      });
    });

    return {
      break: ms => {
        hero.tremble = still ? 0 : 6;
        this.tweens.addCounter({
          from: 0, to: 1, duration: ms * 0.7, ease: 'Quad.easeIn',
          onUpdate: tween => (stream.wild = tween.getValue() ?? 0),
        });
      },
      cut: ms => {
        this.tweens.addCounter({
          from: 0, to: 1, duration: ms, ease: 'Quad.easeIn',
          onUpdate: tween => (stream.tail = tween.getValue() ?? 0),
          onComplete: () => (stream.tail = stream.head),
        });
        this.tweens.addCounter({ from: 1, to: 0, duration: ms, onUpdate: tween => (seal.open = tween.getValue() ?? 0) });
        this.tweens.add({ targets: hero, lean: 0, duration: ms + 120 });
      },
      end: () => {
        this.live = this.live.filter(it => it !== run);
        hero.lean = 0;
        seal.destroy();
        stream.destroy();
        pool.destroy();
        room.destroy();
      },
    };
  }

  /** Words burst in past their size. */
  private line(y: number, s: string, size: number, color: string, delay: number, weight: 400 | 600 | 700 = 600, wrap = 640): Phaser.GameObjects.Text {
    const text = txt(this, this.scale.width / 2, y, s, size, color, { weight, stroke: true, wrap }).setDepth(4);
    if (calm()) return text;
    text.setScale(size > 40 ? 2.1 : 0.4).setAlpha(0);
    this.tweens.add({ targets: text, alpha: 1, delay, duration: 70 });
    this.tweens.add({
      targets: text, scale: 1, delay, duration: 260, ease: 'Back.easeOut', easeParams: [2.6],
      onComplete: () => size > 40 && this.fx.shake(5),
    });
    return text;
  }

  private success(): void {
    const { cy, fx, palette: p } = this;
    const x = this.scale.width / 2;
    const { count, newRecipe } = this.out;
    const id = this.out.product!;
    const color = tierColor(id);
    sfx('alchemy');
    if (newRecipe) this.after(350, () => sfx('success'));
    const picY = cy - 40;
    fx.flash(0xfff6dc, 0.95, 420);
    fx.impact(x, picY, { power: 1.6, palette: p, debris: true });
    fx.frames(ENERGY_FX, x, picY, { size: 520, grow: 0.9, life: 420, color: mix(color, 0xffffff, 0.35), add: true });
    fx.speedLines(x, picY, p.hot, 320);
    fx.shockRing(x, picY, 1100, color, { life: 520 });
    this.circle.power = 3;
    this.circle.color = color;
    this.circle.flare(1.6);
    this.hero.set('joy', true);
    // his raised fist needs more room than the casting arm did
    // a first find brings her in beside him: he makes way, so neither covers the other
    const bulk = this.out.newRecipe ? Math.min(this.hero.size, 460 / 540) : this.hero.size;
    const room = bulk * 540 * 0.485;
    if (calm()) Object.assign(this.hero, { x: room, size: bulk });
    else this.tweens.add({ targets: this.hero, x: room, size: bulk, duration: 240, ease: 'Back.easeOut' });
    this.hero.kick(-0.16, -7);
    this.after(180, () => this.hero.kick(0.1, 4));
    // and he cannot keep still about it
    let hop = 900;
    this.live.push(dt => {
      if ((hop -= dt) > 0) return;
      hop = 780;
      this.hero.kick(0.07, -3);
    });

    const light = [rays(this, x, picY, 1100, color, 1), rays(this, x, picY, 760, mix(color, 0xffffff, 0.6), 1.1)];
    for (const [i, ray] of light.entries()) {
      const full = ray.scale;
      ray.setScale(full * 0.1).setAlpha(i ? 0.55 : 0.75);
      this.tweens.add({ targets: ray, scale: full, duration: 300, ease: 'Back.easeOut' });
      this.live.push(dt => (ray.angle += (dt / 1000) * (i ? -14 : 9)));
    }
    this.add.image(x, picY, 'fx-dot').setDisplaySize(600, 600).setTint(color).setAlpha(0.45).setBlendMode('ADD').setDepth(1.2);

    const size = count > 1 ? 250 : 340;
    for (let i = 0; i < count; i++) {
      const dx = count > 1 ? (i ? 150 : -150) : 0;
      const pic = fit(this.add.image(x, picY + 60, art(`mat-${id}`)), size).setDepth(3);
      const full = pic.scale;
      pic.setScale(full * 0.1, full * 0.1).setVisible(i === 0);
      // flung out of the light: tall and thin, past its size, then it sits
      this.tweens.chain({
        targets: pic,
        tweens: [
          { x: x + dx * 0.8, y: picY - 70, scaleX: full * 1.05, scaleY: full * 1.5, delay: i * 200, duration: 120, ease: 'Quad.easeOut', onStart: () => pic.setVisible(true) },
          {
            x: x + dx, y: picY, scaleX: full * 1.22, scaleY: full * 0.82, duration: 110, ease: 'Quad.easeIn',
            onComplete: () => {
              fx.shockRing(x + dx, picY, 420, color);
              fx.sparks(x + dx, picY, 26, p, { spread: 360, speed: 1100, gravity: 1500 });
              fx.shake(10);
              fx.punch(x + dx, picY, 0.03);
            },
          },
          { scaleX: full, scaleY: full, duration: 260, ease: 'Back.easeOut', easeParams: [3.5] },
        ],
      });
      this.live.push(() => (pic.angle = Math.sin(this.clock / 520 + i) * 2.5));
    }
    let ember = 0;
    this.live.push(dt => {
      if ((ember -= dt) > 0) return;
      ember = 130;
      fx.embers(x, picY + 130, 3, p, 220, 180);
    });

    if (newRecipe) {
      const g = this.add.graphics();
      drawPanel(g, 440, 100, 'gold');
      const banner = this.add.container(x, cy - 260, [g, txt(this, 0, 0, `✦ ${t('alch.new')} ✦`, 46, INK.gold, { weight: 700 })]).setDepth(4).setVisible(false);
      this.after(430, () => {
        banner.setVisible(true).setScale(2.6).setAngle(-7);
        this.tweens.add({
          targets: banner, scale: 1, angle: 0, duration: 150, ease: 'Quad.easeIn',
          onComplete: () => {
            fx.shockRing(x, cy - 260, 620, 0xffe08a, { squash: 0.3 });
            fx.sparks(x, cy - 260, 24, p, { spread: 360, speed: 900 });
            fx.shake(9);
            this.tweens.add({ targets: banner, scaleY: { from: 0.8, to: 1 }, duration: 260, ease: 'Back.easeOut' });
          },
        });
        // she comes to see the first one
        const tall = Phaser.Math.Clamp(this.hero.size * 540 - 40, 350, 390);
        const her = goddessFigure(this, 'cheer', this.scale.width - 170, this.scale.height + 12, { maxW: 332, maxH: tall + 10, halo: true, delay: 80 });
        her.setDepth(2.5);
      });
    }

    let y = cy + 190;
    this.line(y, t(`mat.${id}`), 64, INK.gold, 250, 700);
    const m = MATERIALS.find(x => x.id === id)!;
    y += 70;
    this.line(y, `${t(`slot.${m.slot}`)} · ${m.traits.map(x => t(`trait.${x}`)).join(' · ')}`, 30, INK.cream, 380);
    y += 56;
    if (count > 1) {
      this.line(y, t('alch.bonus'), 34, INK.green, 560, 700);
      y += 52;
    }
    this.line(y, t('alch.have', { n: getState().materials[id] ?? 0 }), 26, INK.dim, 480, 400);
    this.finishUp();
  }

  private explode(): void {
    const { cy, fx } = this;
    const { width, height } = this.scale;
    const x = width / 2;
    const smoke = this.out.smoke!;
    const color = SMOKE_COLOR[smoke];
    sfx('explode');
    const picY = cy - 40;
    const blast: Palette = { core: 0xfff0c0, hot: 0xffa040, mid: color, deep: 0x1c1412 };
    fx.impact(x, picY, { power: 1.7, palette: blast, debris: true, ink: on => this.hero.ink(on) });
    fx.shockRing(x, picY, 1100, 0xffa040, { life: 480 });
    fx.shards(x, picY, 26, 0x2a1d18, 1100);
    this.circle.power = 0;
    // blown black in the blast, hidden while the smoke is thick
    // on a short screen he stands lower, so his hair stays under the lost materials
    this.hero.size = Math.min(this.hero.size, (height - cy - 400) / 540);
    this.hero.set('soot', true);
    this.hero.light = 0.85;
    this.hero.lightColor = 0xffe0b0;
    this.hero.kick(-0.12, -16);
    // thrown back on his heels, then he finds his feet
    if (!calm()) this.tweens.add({ targets: this.hero, x: this.hero.x - 56, duration: 90, hold: 560, yoyo: true, ease: 'Quad.easeOut' });

    // soot on the table
    this.add.ellipse(x, cy + 10, 460, 190, 0x0a0705, 0.8).setDepth(0.8);
    this.add.image(x, picY, 'fx-dot').setDisplaySize(620, 540).setTint(smoke === 'black' ? 0xb9aec4 : color).setAlpha(0.3).setDepth(0.9);
    // a thick burst of smoke over all of it, rolling up and thinning
    const smokes = new SmokeCloud(this);
    this.live.push(dt => smokes.update(dt));
    const thick = smoke === 'black' ? 0x6a5d7a : mix(color, 0x2a2230, 0.18);
    const dim = mix(thick, 0x141018, 0.45);
    const lit = mix(thick, 0xd8cce8, 0.2);
    const still = calm();
    const ring = still ? 0 : 1;
    // the first of it, drawn: it bursts out and breaks up as the softer smoke rolls on
    this.fx.frames(SMOKE_FX, x, picY, { size: 470, grow: 0.75, life: 620, color: thick, depth: 3.26, rise: 70 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const far = 0.7 + ((i * 7) % 5) / 10;
      smokes.puff({
        x: x + Math.cos(a) * 60, y: picY + Math.sin(a) * 40, size: 170 + ((i * 53) % 90), color: i % 3 ? thick : dim,
        vx: Math.cos(a) * 300 * far * ring, vy: (Math.sin(a) * 210 * far - 90) * ring, life: 900 + ((i * 97) % 420), depth: 3.2 + i * 0.001,
      });
    }
    // a few wisps over him while he is blown black, torn apart before the losses are shown
    const feet = height - this.hero.size * 300;
    for (let i = 0; i < 5; i++) {
      const side = i - 2;
      smokes.puff({
        x: this.hero.x + side * 62, y: feet - 40 + ((i * 2) % 3) * 70, size: 96 + ((i * 37) % 80), color: [dim, thick, lit][i % 3],
        vx: side * 260 * ring, vy: (-260 - (i % 2) * 120) * ring, life: 340 + ((i * 3) % 5) * 55, depth: 3.3, under: 3.25,
      });
    }
    // a second roll climbing behind the first
    for (let i = 0; i < 10; i++) {
      smokes.puff({
        x: x + ((i % 5) - 2) * 90, y: picY + 40, size: 150 + (i % 3) * 30, color: i % 2 ? thick : dim,
        vx: ((i % 5) - 2) * 90 * ring, vy: -330 * ring, life: 900, wait: 150 + i * 55, depth: 3.1,
      });
    }
    // the cloud that stays, so the colour is plain to see
    const stay: [number, number, number][] = [[-118, 14, 150], [116, 10, 158], [-52, -66, 182], [60, -56, 170], [-8, 6, 212], [-62, 34, 128], [68, 36, 132]];
    // lit from above and dark underneath, so it reads as one rounded mass
    stay.forEach(([px, py, size], i) => smokes.puff({
      x: x + px, y: picY - 48 + py, size, color: py < -20 ? lit : py > 20 ? mix(thick, 0x141018, 0.18) : thick,
      wait: 120 + i * 30, depth: 3 + (py + 100) * 0.0001,
    }));
    let wisp = 0;
    this.live.push(dt => {
      if ((wisp -= dt) > 0) return;
      wisp = 240;
      smokes.puff({ x: x + Phaser.Math.Between(-90, 90), y: picY - 110, size: Phaser.Math.Between(60, 100), color: thick, vy: -520, life: 1100, depth: 2.99 });
      // and he still smokes a little
      smokes.puff({ x: this.hero.x - 10, y: height - this.hero.size * 500, size: 44, color: dim, vy: -420, life: 800, depth: 2.1, under: 2.09 });
    });

    this.sooty();

    let y = cy + 105;
    this.line(y, t('alch.boom'), 60, '#ffb08a', 150, 700);
    y += 70;
    this.line(y, t(`alch.boom.${smoke}`), 30, SMOKE_INK[smoke], 450, 600);
    y += 110;
    // what was lost; or, when the cauldron caught some of it, that it did
    const caught = this.out.saved?.length ?? 0;
    if (!caught) this.line(y - 46, t('alch.lost'), 26, INK.dim, 700, 400);
    else {
      const word = this.line(y - 46, t('alch.saved', { n: caught }), 30, INK.green, 700, 700);
      const pot = fit(this.add.image(x - word.width / 2 - 42, y - 50, art('up-cauldron')), 72).setDepth(4).setVisible(false);
      this.after(700, () => pot.setVisible(true));
    }
    const { ids } = this.out;
    const back = [...(this.out.saved ?? [])];
    ids.forEach((id, i) => {
      // to the right of him, so none of what was lost is covered
      const px = x + 80 + (i - (ids.length - 1) / 2) * 176;
      const box = this.add.container(px, y + 28, [
        fit(this.add.image(0, 0, art(`mat-${id}`)), 90).setTint(0x8a7a72),
        fitText(txt(this, 0, 62, t(`mat.${id}`), 26, INK.cream, { weight: 600, stroke: true }), 168),
      ]).setDepth(4).setVisible(false);
      this.after(700 + i * 100, () => {
        box.setVisible(true);
        this.tweens.add({ targets: box, scale: { from: 1.7, to: 1 }, angle: { from: i % 2 ? 12 : -12, to: 0 }, duration: 240, ease: 'Back.easeOut' });
        fx.puffs(px, y + 60, 3, 0x2a2230, { width: 34, out: 90, up: 40, size: 0.45, life: 420 });
      });
      const at = back.indexOf(id);
      if (at < 0) return;
      back.splice(at, 1);
      this.after(1300 + i * 140, () => this.givenBack(box, px, y + 28));
    });
    this.finishUp();
  }

  /** A lost part comes back out of the soot: clean, lit, and tagged. */
  private givenBack(box: Phaser.GameObjects.Container, x: number, y: number): void {
    const pic = box.list[0] as Phaser.GameObjects.Image;
    pic.clearTint();
    const glow = this.add.image(0, 0, 'fx-dot').setDisplaySize(170, 170).setTint(0x8dff9a).setAlpha(0.75).setBlendMode('ADD');
    const g = this.add.graphics({ x: 34, y: 30 });
    drawPanel(g, 96, 36, 'gold', 18);
    box.addAt(glow, 0);
    box.add([g, txt(this, 34, 29, t('alch.returned'), 22, INK.gold, { weight: 700 })]);
    this.tweens.add({ targets: box, scale: { from: 1.35, to: 1 }, y: { from: y - 34, to: y }, duration: 340, ease: 'Back.easeOut' });
    this.fx.shockRing(x, y, 200, 0x8dff9a);
    this.fx.sparks(x, y, 14, this.palette, { spread: 360, speed: 600 });
    sfx('hammer', 3);
  }

  /** The smoke clears on him: two blinks, a cough; and she has seen it all. */
  private sooty(): void {
    const { fx, hero } = this;
    const g = this.add.graphics().setDepth(2.05);
    let age = 0;
    this.live.push(dt => {
      age += dt;
      // shut and open again, twice
      const blink = [900, 1120].map(at => (age - at) / 130).find(k => k > 0 && k < 1);
      lids(g, hero, blink === undefined ? 0 : Math.min(1, Math.sin(blink * Math.PI) * 1.4));
    });
    this.after(1450, () => {
      const { width, height } = this.scale;
      const mouth = { x: hero.x + hero.size * 45, y: height - hero.size * 340 };
      const word = txt(this, mouth.x + 75, mouth.y - 30, t('alch.cough'), 40, INK.cream, { weight: 700, stroke: true }).setDepth(4).setScale(0.3).setAngle(-10);
      for (const [i, at] of [0, 190].entries()) {
        this.after(at, () => {
          hero.kick(0.09 - i * 0.02, 9 - i * 3);
          fx.puffs(mouth.x + 20, mouth.y, 3, 0x4a4250, { width: 14, out: 150, up: 30, size: 0.5, life: 480 });
        });
      }
      this.tweens.add({ targets: word, scale: 1, duration: 180, ease: 'Back.easeOut' });
      this.tweens.add({ targets: word, scale: 0, delay: 800, duration: 150, ease: 'Back.easeIn', onComplete: () => word.destroy() });
      // a dud makes her laugh; a near miss gives her a start
      const face = this.out.smoke === 'black' ? 'tease' : 'shock';
      const tall = Phaser.Math.Clamp(height - this.cy - 370, 390, 520);
      goddessFigure(this, face, width - 145, height + 12, { maxW: 360, maxH: tall }).setDepth(2.5);
      fx.punch(width - 145, height - tall / 2, 0.025);
    });
  }

  /** Level up, then any new riddles, then the way on. */
  private finishUp(): void {
    const { levelsGained, riddles, product, smoke } = this.out;
    // a failure is watched to the end of its joke
    this.after(product || !smoke ? 1100 : 1900, () => {
      this.speed = 1;
      this.time.timeScale = 1;
      // nothing left to hurry along
      this.done = true;
      this.showBar();
      this.hint?.destroy();
      const tell = riddles.map(id => (then: () => void) => goddessPopup(this, 'tease', t('alch.riddle.title'), t(`riddle.${id}`), then));
      tell.unshift(then => celebrate(this, levelsGained, then));
      const next = (i: number): void => (i < tell.length ? tell[i](() => next(i + 1)) : this.showButtons(!!product));
      next(0);
    });
  }

  private showButtons(success: boolean): void {
    const { height } = this.scale;
    const y = height - 90;
    let armed = 0;
    const go = (scene: string) => () => {
      if (performance.now() < armed) return;
      // a set that blew up cannot be tried again
      if (!success) table.ids = [];
      this.scene.start(scene);
    };
    const buttons = [
      button(this, 214, y, 340, t('alch.back'), go('Forge'), { h: 104, style: 'wood', size: 32 }),
      button(this, 540, y, 290, t('alch.again'), go('Alchemy'), { h: 104 }),
    ];
    armed = performance.now() + 350;
    for (const [i, b] of buttons.entries()) {
      b.setDepth(8);
      this.fx.pin(b);
      if (!calm()) this.tweens.add({ targets: b, y: { from: y + 170, to: y }, delay: i * 70, duration: 260, ease: 'Back.easeOut' });
    }
  }
}
