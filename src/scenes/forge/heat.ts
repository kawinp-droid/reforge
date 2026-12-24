import Phaser from 'phaser';
import { FORGE } from '../../core/config';
import { heatDone, stepHeat, type HeatState } from '../../core/minigame';
import { t } from '../../i18n';
import { getState } from '../../store';
import { sfx } from '../../view/sound';
import { BELLOWS } from '../../view/poses';
import { INK, pressPlate, txt } from '../../view/ui';
import { showTutorial, type TutorialHandle } from '../TutorialOverlay';
import type { ForgeGame, Step } from './game';
import { Badge, Gauge, Tongs, Trough } from './gauge';
import { LAYER, METAL_DX } from './stage';

const PUMP_MS = 400;
const GAUGE = { x: 612, h: 540 };

/** Hold to pump: the fire answers every stroke. Keep the needle in the band. */
export class Heat implements Step {
  state: HeatState = { temp: 0, progress: 0, inBandMs: 0, totalMs: 0 };
  private begun = false;
  private holder: number | null = null;
  private over = false;
  private beat = 0;
  private strokes = 0;
  private gauge: Gauge;
  private trough: Trough;
  private word: Phaser.GameObjects.Text;
  private left: Badge;
  private pump: Phaser.GameObjects.Container;
  private tongs: Tongs;
  private cord: Phaser.GameObjects.Graphics;
  private all: Phaser.GameObjects.Container;
  private coach: TutorialHandle | null = null;
  private good = false;
  private readonly fireY: number;

  constructor(private game: ForgeGame, private done: () => void) {
    const { stage } = game;
    const { width, height } = game.scale;
    const y = stage.anvilY;
    stage.bellows.y = y + 128;
    this.fireY = y - 128;
    stage.metal.x = stage.anvilX - 26;
    stage.metal.y = this.fireY;
    // long tongs from the right hold the bar in the flames
    this.tongs = new Tongs(game, stage.metal.x + 70, this.fireY, LAYER.metal + 0.1);
    this.cord = game.add.graphics().setDepth(LAYER.bellows + 0.1);
    this.gauge = new Gauge(game, GAUGE.x, y + 160 - GAUGE.h, game.rules.heatBand, stage.fx.calm);
    this.trough = new Trough(game, y + 260, stage.palette);
    this.word = txt(game, 330, y + 216, '', 44, INK.cream, { weight: 700, stroke: true });
    this.left = new Badge(game, 632, y + 206);
    const { face: g, ink } = pressPlate(game, 280, 120);
    this.pump = game.add.container(width / 2, height - 104, [g, txt(game, 0, 0, t('mini.pump'), 44, ink, { weight: 700 })]);
    this.all = game.add.container(0, 0, [this.gauge.box, this.trough.box, this.word, this.left.box, this.pump]).setDepth(LAYER.hud);
    stage.hero.x = 200;
    stage.hero.set('pump-1');
    stage.squeeze(false);
    stage.fire.power = 0.42;
    this.draw(0);
    if (game.tutorial) this.coach = showTutorial(game, getState().tutorial, new Phaser.Geom.Rectangle(width / 2 - 140, height - 174, 280, 140), t('tut.2'));
  }

  press(pointer: Phaser.Input.Pointer): void {
    if (this.over || this.holder !== null) return;
    this.holder = pointer.id;
    this.begun = true;
    this.coach?.destroy();
    this.pump.setScale(0.93);
    this.beat = 0;
    this.stroke(true);
  }

  release(pointer?: Phaser.Input.Pointer): void {
    if (this.holder === null || (pointer && pointer.id !== this.holder)) return;
    this.holder = null;
    this.pump.setScale(1);
    if (!this.over) this.stroke(false);
  }

  freeze(): void {
    this.release();
  }

  /** The bar goes down, the bellows close, the fire leaps. Or all of it comes up again. */
  private stroke(down: boolean): void {
    const { hero, fire, fx, anvilY } = this.game.stage;
    hero.set(down ? 'pump-2' : 'pump-1', true);
    hero.kick(down ? 0.05 : -0.035, down ? 2 : -1);
    this.game.stage.squeeze(down);
    if (!down) return;
    fire.surge(0.38);
    fx.embers(this.game.stage.anvilX, anvilY - 40, 12, fire.colors, 130, 520);
    fx.shake(2.5);
    if (this.strokes++ % 2 === 0) sfx('bellows');
  }

  /** From the end of his bar to the lever of the bellows. */
  private tie(): void {
    const { hero, bellows } = this.game.stage;
    const down = hero.pose === 'pump-2';
    const g = this.cord.clear();
    if (this.over) return;
    const b = BELLOWS[down ? 1 : 0];
    const lever = { x: bellows.x + b.gripX * bellows.displayWidth + 26, y: bellows.y - (1 - b.gripY) * bellows.displayHeight };
    const bar = { x: lever.x + 14, y: hero.img.y - hero.img.displayHeight * (down ? 0.2 : 0.475) };
    for (const [w, color] of [[16, 0x1a0d07], [8, 0xb98a50]] as const) g.lineStyle(w, color).lineBetween(bar.x, bar.y, lever.x, lever.y);
  }

  update(dt: number): void {
    this.tie();
    // the clock waits for the first press, so reading the screen costs nothing
    if (!this.begun || this.over) {
      if (!this.over) this.draw(dt);
      return;
    }
    const { stage } = this.game;
    const holding = this.holder !== null;
    if (holding) {
      const was = this.beat;
      this.beat = (this.beat + dt) % PUMP_MS;
      if (was < PUMP_MS * 0.55 && this.beat >= PUMP_MS * 0.55) this.stroke(false);
      if (this.beat < was) this.stroke(true);
    }
    this.state = stepHeat(this.state, holding, dt, this.game.rules);
    const { temp } = this.state;
    stage.metal.temp = temp;
    stage.fire.power = 0.4 + temp * 0.95;
    this.draw(dt);
    const good = Math.abs(temp - FORGE.heatTarget) <= this.game.rules.heatBand / 2;
    if (good && !this.good) stage.fx.shockRing(stage.metal.x, stage.metal.y, 250, stage.palette.hot, { squash: 0.5, life: 420, alpha: 0.8 });
    this.good = good;
    if (good && Math.random() < dt / 90) stage.fx.gather(stage.metal.x, stage.metal.y, 1, stage.palette, 190);
    const over = temp > FORGE.heatTarget + this.game.rules.heatBand / 2;
    if (over && Math.random() < dt / 110) stage.fx.puffs(this.gauge.mouth.x, this.gauge.mouth.y, 1, 0xe8dcd0, { width: 30, up: 210, out: 40, size: 0.42, life: 520, alpha: 0.6 });
    if (over && Math.random() < dt / 60) stage.fx.sparks(stage.metal.x, stage.metal.y, 1, stage.palette, { speed: 520, life: 420 });
    if (heatDone(this.state)) this.finish();
  }

  private draw(dt: number): void {
    const { temp, progress } = this.state;
    const half = this.game.rules.heatBand / 2;
    const good = Math.abs(temp - FORGE.heatTarget) <= half;
    this.gauge.update(dt, temp, good, temp > FORGE.heatTarget + half);
    this.trough.update(dt, progress, good);
    this.tongs.update(temp);
    const state = good ? 'just' : temp > FORGE.heatTarget ? 'hot' : 'cold';
    this.word.setText(this.begun ? t(`mini.${state}`) : t('mini.progress')).setColor(!this.begun ? INK.cream : good ? INK.gold : state === 'hot' ? INK.red : INK.cream);
    const left = FORGE.heatLimitMs - this.state.totalMs;
    this.left.set(t('mini.time', { s: Math.ceil(left / 1000) }), this.begun ? left : Infinity);
  }

  private finish(): void {
    const { game } = this;
    const { stage } = game;
    this.over = true;
    this.holder = null;
    if (this.state.progress >= 1) this.trough.full();
    sfx('ignite');
    stage.fire.surge(1);
    stage.fx.flash(stage.palette.hot, 0.55, 260);
    stage.fx.punch(stage.metal.x, stage.metal.y, 0.06);
    stage.fx.embers(stage.anvilX, stage.anvilY - 60, 34, stage.palette, 190, 820);
    stage.fx.shockRing(stage.metal.x, stage.metal.y, 420, stage.palette.hot, { life: 480 });
    game.shout(t(this.state.progress >= 1 ? 'mini.perfect' : 'mini.ok'), INK.gold, { x: 400 });
    stage.hero.set('idle', true);
    stage.squeeze(true);
    stage.metal.temp = 1;
    game.after(330, () => {
      // up out of the fire, over, and down on the anvil
      this.tongs.destroy();
      this.all.setVisible(false);
      sfx('whoosh');
      const from = { x: stage.metal.x, y: stage.metal.y };
      const to = { x: stage.anvilX + METAL_DX, y: stage.anvilY - 14 };
      game.tweens.addCounter({
        from: 0, to: 1, duration: 300, ease: 'Sine.easeIn',
        onUpdate: tw => {
          const k = tw.getValue() ?? 1;
          stage.metal.x = from.x + (to.x - from.x) * k;
          stage.metal.y = from.y + (to.y - from.y) * k - Math.sin(k * Math.PI) * 170;
          stage.metal.angle = 360 * k;
        },
        onComplete: () => {
          stage.metal.angle = 0;
          stage.metal.x = to.x;
          stage.metal.y = to.y;
          stage.fx.impact(to.x, to.y, { power: 0.6, palette: stage.palette });
          sfx('clang');
          this.done();
        },
      });
    });
  }

  end(): void {
    this.coach?.destroy();
    this.tongs.destroy();
    this.cord.destroy();
    this.all.destroy();
    const { bellows, anvilY } = this.game.stage;
    this.game.tweens.add({ targets: bellows, y: anvilY + 228, duration: 200, ease: 'Quad.easeOut' });
  }
}
