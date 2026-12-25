import Phaser from 'phaser';
import { FORGE } from '../../core/config';
import { quenchScore, quenchWindow } from '../../core/minigame';
import { t } from '../../i18n';
import { getState } from '../../store';
import { PALETTE } from '../../view/fx/palette';
import { sfx } from '../../view/sound';
import { INK } from '../../view/ui';
import { goddessHint } from '../TutorialOverlay';
import type { ForgeGame, Step } from './game';
import { QuenchGauge } from './quenchGauge';
import { LAYER } from './stage';

const STEAM = 0xe9e6ee;
const TURNED = 0x38ecff;
/** Soft knocks evenly spaced along the needle's run; the next one would be the moment itself. */
const TICKS = 4;

/** The blade goes into the water. The needle runs in, the steam turns as it reaches the gold: pull it out then. */
export class Quench implements Step {
  changed = false;
  ready = false;
  changeAt = 0;
  private from = 0;
  private over = false;
  private lifted = false;
  private puffIn = 0;
  private ticks = 0;
  private back: Phaser.GameObjects.Graphics;
  private front: Phaser.GameObjects.Graphics;
  private water: Phaser.GameObjects.Image;
  private veil: Phaser.GameObjects.Image;
  private hint: Phaser.GameObjects.Container | null = null;
  private readonly x: number;
  private readonly rim: number;
  /** The water tub's level: a better one gives more time. */
  private readonly tub = getState().upgrades.tub;
  private gauge: QuenchGauge | null = null;

  constructor(private game: ForgeGame, private cooled: () => void, private done: (score: number) => void) {
    const { stage } = game;
    const { width, height } = game.scale;
    const x = (this.x = stage.anvilX);
    const rim = (this.rim = stage.anvilY + 26);
    this.back = game.add.graphics({ x, y: rim }).setDepth(LAYER.anvil + 0.1);
    this.back.fillStyle(0x140805).fillEllipse(0, 0, 584, 138).fillStyle(0x5a3820).fillEllipse(0, 0, 566, 122).fillStyle(0x17303c).fillEllipse(0, 8, 520, 96);
    this.water = game.add.image(x, rim + 8, 'fx-dot').setDisplaySize(560, 110).setTint(0x7fd0f0).setAlpha(0).setDepth(LAYER.anvil + 0.2);
    this.front = game.add.graphics({ x, y: rim }).setDepth(LAYER.metal + 0.6);
    this.barrel(this.front, height - rim + 60);
    this.veil = game.add.image(width / 2, height / 2, 'fx-vignette').setDisplaySize(width * 1.12, height * 1.12).setDepth(LAYER.words - 1).setTintFill(TURNED).setAlpha(0);
    stage.fire.power = 0.35;
    stage.bellows.setDepth(LAYER.metal + 0.7);

    // its shadow opens on the anvil, then the barrel slams down over it; blade and anvil are changed behind its planks
    const drop = -1000;
    const shadow = game.add.image(x, stage.anvilY + 10, 'fx-dot').setTintFill(0x0a0406).setDisplaySize(200, 40).setAlpha(0).setDepth(LAYER.metal + 0.5);
    game.tweens.add({ targets: shadow, displayWidth: 720, displayHeight: 170, alpha: 0.85, duration: 260, ease: 'Quad.easeIn', onComplete: () => shadow.destroy() });
    for (const it of [this.back, this.front]) it.setAngle(-7).y = rim + drop;
    // it falls nearer to us than everything else
    this.back.setDepth(LAYER.metal + 0.55);
    sfx('whoosh');
    game.tweens.add({
      targets: [this.back, this.front], y: rim, angle: 0, duration: 270, ease: 'Quad.easeIn',
      onUpdate: () => { if (!this.lifted && this.front.y > rim - 260) this.lift(); },
      onComplete: () => {
        if (!this.lifted) this.lift();
        this.back.setDepth(LAYER.anvil + 0.1);
        // it gives under its own weight, and stands
        this.front.setScale(1.05, 0.93);
        this.back.setScale(1.05, 0.93);
        game.tweens.add({ targets: [this.back, this.front], scaleX: 1, scaleY: 1, duration: 190, ease: 'Back.easeOut' });
        stage.fx.puffs(x, rim, 14, 0xb7a294, { width: 300, out: 520, up: 160, size: 1.3, life: 460, alpha: 0.8 });
        this.water.setAlpha(0.5);
        stage.anvil?.setVisible(false);
        sfx('impact');
        stage.fx.shake(14);
        stage.fx.hitStop(45);
        stage.fx.puffs(x, height - 60, 8, 0x8f7c70, { width: 300, out: 420, up: 90, size: 1.1, life: 520 });
        stage.fx.sparks(x, rim, 16, PALETTE.ice, { speed: 900, spread: 120, size: 0.5 });
      },
    });
    game.after(440, () => {
      // on a short screen it stands clear of the goddess's line below
      this.gauge = new QuenchGauge(game, width / 2, Math.min(rim + 196, height - 308), this.tub, stage.fx.calm);
      this.dipIn();
    });
    if (game.tutorial) this.hint = goddessHint(game, height - 110, t('tut.quench'));
  }

  private barrel(g: Phaser.GameObjects.Graphics, h: number): void {
    const v = (x: number, y: number) => new Phaser.Math.Vector2(x, y);
    const arc = (rx: number, ry: number, dy: number, back = false) =>
      Array.from({ length: 25 }, (_, i) => v((back ? 1 : -1) * rx * Math.cos((Math.PI * i) / 24), dy + ry * Math.sin((Math.PI * i) / 24)));
    const side = [...arc(290, 68, 0), v(302, h * 0.4), ...arc(270, 50, h).reverse(), v(-302, h * 0.4)];
    g.fillStyle(0x140805).fillPoints(side.map(p => v(p.x * 1.02, p.y + (p.y > 100 ? 0 : -4))), true);
    g.fillStyle(0x7a4c2a).fillPoints(side.map(p => v(p.x * 0.985, p.y)), true);
    // planks, lit from the fire on the left, dark to the right
    for (let i = -4; i < 5; i++) {
      const [a, b] = [i * 62 - 31, i * 62 + 31];
      const y = (px: number) => 68 * Math.sqrt(Math.max(0, 1 - (px / 290) ** 2));
      const low = (px: number) => y(px) * 0.7 - 6;
      const clamp = (px: number) => Phaser.Math.Clamp(px, -283, 283);
      g.fillStyle([0x9a6335, 0x8a5730, 0x82502b, 0x7a4a28, 0x744524, 0x6a3e20, 0x60371c, 0x553018, 0x482814][i + 4]);
      g.fillPoints([v(clamp(a) + 2, y(clamp(a)) + 2), v(clamp(b) - 2, y(clamp(b)) + 2), v(clamp(b) * 0.95 - 2, h + low(b)), v(clamp(a) * 0.95 + 2, h + low(a))], true);
      if (i > -4) g.lineStyle(5, 0x2a170d).lineBetween(clamp(a), y(clamp(a)) + 4, clamp(a) * 0.95, h + low(a));
    }
    for (const dy of [74, h * 0.62]) {
      const top = arc(300, 66, dy);
      const band = [...top, ...arc(301, 66, dy + 46).reverse()];
      g.lineStyle(8, 0x140805).strokePoints(band, true, true).fillStyle(0x4b505c).fillPoints(band, true);
      g.lineStyle(6, 0x8a92a2, 0.9).strokePoints(top.slice(2, 16).map(p => v(p.x, p.y + 8)));
      for (const n of [4, 12, 20]) g.fillStyle(0x1f2128).fillCircle(top[n].x, top[n].y + 24, 9).fillStyle(0xa8b0c0).fillCircle(top[n].x - 2, top[n].y + 21, 5);
    }
    g.lineStyle(22, 0x140805).strokePoints(arc(289, 66, 0)).lineStyle(12, 0xa56d3c).strokePoints(arc(289, 66, 0));
  }

  /** He takes the blade in the tongs and holds it high. */
  private lift(): void {
    this.lifted = true;
    const { stage } = this.game;
    const { hero, metal } = stage;
    hero.setDepth(LAYER.anvil + 0.3);
    stage.wall(stage.anvilX - 288, LAYER.anvil + 0.4);
    hero.lean = 0;
    hero.tremble = 0;
    hero.set('quench', true);
    hero.handTo('quench', this.x - 40, stage.anvilY - 150);
    metal.setDepth(LAYER.metal);
    metal.temp = 0.95;
    this.hold();
  }

  /** The blade hangs from the jaws, point down. */
  private hold(): void {
    const { hero, metal } = this.game.stage;
    const h = hero.hand();
    metal.angle = 78;
    metal.x = h.x + 26;
    metal.y = h.y + 120;
  }

  private dipIn(): void {
    const { stage } = this.game;
    const { hero } = stage;
    const goal = this.rim - 42 - hero.reach('quench').y;
    sfx('whoosh');
    this.game.tweens.add({
      targets: hero, y: goal, duration: 170, ease: 'Quad.easeIn',
      onComplete: () => {
        hero.kick(0.08, 3);
        stage.metal.temp = 0.6;
        stage.fx.impact(this.x, this.rim, { power: 0.8, palette: PALETTE.ice });
        stage.fx.flash(0xffffff, 0.7, 240);
        stage.fx.puffs(this.x, this.rim - 10, 26, STEAM, { width: 260, out: 330, up: 620, size: 2.1, life: 1100, alpha: 0.95 });
        this.arm();
      },
    });
  }

  /** The steam starts; after a wait the needle sets out, and at its end the steam turns. */
  private arm(): void {
    sfx('quench');
    this.ready = true;
    this.changed = false;
    this.veil.setAlpha(0);
    this.gauge?.show(null);
    this.water.setTint(0x7fd0f0).setAlpha(0.6);
    this.from = this.game.clock;
    this.changeAt = this.game.clock + Phaser.Math.Between(FORGE.quenchChangeMinMs, FORGE.quenchChangeMaxMs) + FORGE.quenchRunMs;
    this.ticks = 0;
    this.puffIn = 0;
    this.game.tell(t('mini.quench.help'));
  }

  resume(): void {
    if (this.ready && !this.over) this.arm();
  }

  freeze(): void {}
  release(): void {}

  press(): void {
    if (!this.ready || this.over) return;
    const now = this.game.now();
    if (now < this.from + FORGE.quenchGuardMs) return;
    this.pull(now - this.changeAt);
  }

  update(dt: number): void {
    const { game } = this;
    const { stage } = game;
    if (!this.over && this.lifted) this.hold();
    if (!this.ready || this.over) return;
    stage.metal.temp = Math.max(0.3, stage.metal.temp - dt / 9000);
    // how far the needle has run, 0-1; below 0 it has not set out
    const run = (game.clock - this.changeAt) / FORGE.quenchRunMs + 1;
    const k = this.changed ? 1 : Phaser.Math.Clamp(run, 0, 1);
    stage.hero.tremble = 1.6 + k;
    this.puffIn -= dt;
    if (this.puffIn <= 0) {
      // the steam thickens as the moment comes
      this.puffIn = 75 - 45 * k;
      const n = this.changed || k > 0.66 ? 3 : 2;
      stage.fx.puffs(this.x + (Math.random() - 0.5) * 380, this.rim - 4, n, this.changed ? TURNED : STEAM, {
        width: 70, up: this.changed ? 620 : 380 + 200 * k, out: 70, size: this.changed ? 1.5 : 1.25 + 0.45 * k, life: 900, alpha: 0.8,
      });
    }
    if (!this.changed && run >= 0 && this.ticks < TICKS && run >= this.ticks / TICKS) {
      if (!this.ticks) game.tell(t('mini.quench.run'));
      sfx('tap', 0, 0.45 + 0.18 * this.ticks);
      this.ticks++;
    }
    if (!this.changed && game.clock >= this.changeAt) {
      this.changed = true;
      this.changeAt = game.clock;
      this.water.setTint(TURNED).setAlpha(1);
      this.veil.setAlpha(1);
      sfx('cast');
      stage.fx.shockRing(this.x, this.rim, 520, TURNED, { life: 380 });
      stage.fx.puffs(this.x, this.rim - 10, 22, TURNED, { width: 270, out: 260, up: 760, size: 1.9, life: 900 });
      stage.fx.shake(5);
    }
    if (this.changed || run >= 0) this.gauge?.show(game.clock - this.changeAt);
    if (!this.changed) return;
    const { zero } = quenchWindow(this.tub);
    if (game.clock > this.changeAt + zero + FORGE.quenchLateMs) this.pull(zero);
  }

  private pull(offset: number): void {
    const { game } = this;
    const { stage } = game;
    const { hero, metal, fx } = stage;
    this.over = true;
    this.cooled();
    game.tell(null);
    this.hint?.destroy();
    this.hint = null;
    // the needle stops where it was pulled
    this.gauge?.show(offset < -FORGE.quenchRunMs ? null : offset);
    const score = quenchScore(offset, this.tub);
    const perfect = Math.abs(offset) <= quenchWindow(this.tub).perfect;
    const good = score >= FORGE.quenchMaxScore / 2;
    const word = perfect ? 'mini.perfect' : good ? 'mini.ok' : offset < 0 ? 'mini.early' : 'mini.late';
    game.shout(t(word), good ? INK.gold : INK.red, { y: stage.anvilY - 440, size: perfect ? 84 : 64 });
    this.veil.setAlpha(0);
    this.water.setTint(0x7fd0f0).setAlpha(0.4);
    hero.tremble = 0;
    metal.temp = 0;
    // up out of the water, dripping
    sfx(good ? 'slash' : 'clang');
    const from = { x: metal.x, y: metal.y, angle: metal.angle };
    const to = { x: game.scale.width / 2 + 60, y: stage.anvilY - 260, angle: good ? -405 : 12 };
    fx.hitStop(good ? 70 : 40);
    fx.puffs(this.x, this.rim, 10, good ? 0xffffff : 0x8a8088, { width: 200, out: 420, up: 260, size: 1.5, life: 520 });
    fx.sparks(from.x, this.rim - 20, good ? 40 : 14, PALETTE.ice, { speed: 1500, spread: 90, size: 0.6 });
    if (perfect) fx.punch(from.x, from.y - 100, 0.06);
    hero.kick(-0.12, -8);
    hero.lean = good ? -7 : -2;
    metal.setDepth(LAYER.fx + 1);
    game.tweens.addCounter({
      from: 0, to: 1, duration: 340, ease: 'Back.easeOut',
      onUpdate: tw => {
        const k = tw.getValue() ?? 1;
        metal.x = from.x + (to.x - from.x) * k;
        metal.y = from.y + (to.y - from.y) * k;
        metal.angle = from.angle + (to.angle - from.angle) * k;
      },
    });
    if (good) {
      game.after(300, () => {
        metal.sweep();
        fx.shockRing(metal.x, metal.y, 330, stage.palette.hot, { life: 380 });
        fx.sparks(metal.x, metal.y, 24, stage.palette, { spread: 360, speed: 900, gravity: 300 });
      });
    }
    // and up it goes: it comes down in the next picture
    const rest = { y: 0, angle: 0 };
    game.after(FORGE.quenchSettleMs - 260, () => {
      sfx('whoosh');
      rest.y = metal.y;
      rest.angle = metal.angle;
      hero.kick(-0.1, -6);
      game.tweens.addCounter({
        from: 0, to: 1, duration: 260, ease: 'Back.easeIn',
        onUpdate: tw => {
          const k = tw.getValue() ?? 1;
          metal.y = rest.y - (rest.y + 420) * k;
          metal.angle = rest.angle - 200 * Math.max(0, k);
        },
      });
    });
    game.after(FORGE.quenchSettleMs, () => this.done(score));
  }

  end(): void {
    this.hint?.destroy();
    this.gauge?.destroy();
    for (const it of [this.back, this.front, this.water, this.veil]) it.destroy();
  }
}
