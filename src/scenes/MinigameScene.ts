import Phaser from 'phaser';
import { TUTORIAL } from '../core/config';
import { forge, setTutorial } from '../core/game';
import { forgeRules, hammerScore, heatScore, type ForgeRules, type HeatState } from '../core/minigame';
import type { Recipe } from '../core/types';
import { t } from '../i18n';
import { act, getState } from '../store';
import { POSE_KEYS, lazyArt } from '../view/art';
import { chosenSet, setArt, wearSet } from '../view/forgeSet';
import { mix } from '../view/fx/palette';
import { music } from '../view/sound';
import { C, DEPTH, INK, button, drawPanel, onShutdown, panel, popup, toast, txt } from '../view/ui';
import { FORGE_FX, cutForgeArt } from './forge/forgeArt';
import type { ForgeGame, Step } from './forge/game';
import { Hammer } from './forge/hammer';
import { Heat } from './forge/heat';
import { Quench } from './forge/quench';
import { LAYER, Stage } from './forge/stage';

/** The longest step one frame may take, so a stall does not skip a beat of the game. */
const MAX_STEP_MS = 100;

/** Forging: heat, blows, quench (each a `Step`), with one clock, pausing and leaving around them. */
export class MinigameScene extends Phaser.Scene implements ForgeGame {
  recipe!: Recipe;
  rules!: ForgeRules;
  tutorial = false;
  stage!: Stage;
  /** Time the game has actually been running, in ms. */
  clock = 0;
  phase: 'heat' | 'hit' | 'quench' | 'done' = 'heat';
  step: Step | null = null;
  private last = 0;
  private frozen = false;
  private leaving: Phaser.GameObjects.Container | null = null;
  private counting: Phaser.GameObjects.Container | null = null;
  private countFrom = 0;
  private countText: Phaser.GameObjects.Text | null = null;
  private waiting: { at: number; then: () => void }[] = [];
  private line: Phaser.GameObjects.Container | null = null;
  private words = new Set<Phaser.GameObjects.Container>();

  heat!: HeatState;
  hits: number[] = [];
  /** The blade has cooled: the weapon is made, and leaving is no longer on offer. */
  private quenched = false;

  constructor() {
    super('Minigame');
  }

  init(data: { recipe: Recipe }): void {
    this.recipe = data.recipe;
  }

  preload(): void {
    lazyArt(this, [...POSE_KEYS, FORGE_FX, 'up-tub', ...setArt(chosenSet())]);
  }

  create(): void {
    wearSet(this);
    const s = getState();
    this.rules = forgeRules(this.recipe, s.upgrades.furnace, s.blessing.level);
    this.tutorial = s.tutorial < TUTORIAL.sell;
    this.clock = 0;
    this.last = performance.now();
    this.frozen = false;
    this.leaving = this.counting = this.line = null;
    this.countText = null;
    this.waiting = [];
    this.hits = [];
    this.quenched = false;

    music('forge');
    cutForgeArt(this);
    this.stage = new Stage(this, this.recipe);
    this.stage.fx.pin(button(this, 70, 66, 104, '‹', () => this.askLeave(), { style: 'wood', h: 92, size: 54 }).setDepth(LAYER.hud + 1));

    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: unknown[]) => {
      if (!this.frozen && !over.length) this.step?.press(p);
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.frozen) this.step?.move?.(p);
    });
    const release = (p?: Phaser.Input.Pointer) => {
      if (!this.frozen) this.step?.release(p);
    };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
    this.input.on('gameout', () => release());

    const visibility = () => (document.hidden ? this.freeze() : this.countIn());
    document.addEventListener('visibilitychange', visibility);
    // the phone's own back button asks too, and spends nothing
    history.pushState({ reforge: 'mini' }, '');
    const back = () => {
      history.pushState({ reforge: 'mini' }, '');
      this.askLeave();
    };
    window.addEventListener('popstate', back);
    onShutdown(this, () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('popstate', back);
      if (history.state?.reforge === 'mini') history.back();
      this.input.removeAllListeners();
      this.tweens.timeScale = 1;
    });

    this.phase = 'heat';
    const heat = new Heat(this, () => this.startHit());
    this.heat = heat.state;
    this.step = heat;
    if (!this.tutorial) this.tell(t('mini.heat.help'));
    if (document.hidden) this.freeze();
  }

  update(): void {
    const now = performance.now();
    const real = now - this.last;
    const dt = Math.min(MAX_STEP_MS, real);
    this.last = now;
    if (this.counting) this.stepCount(now);
    if (this.frozen) return;
    this.clock += dt;
    this.step?.update(dt);
    if (this.step instanceof Heat) this.heat = this.step.state;
    this.stage.update(dt);
    const due = this.waiting.filter(w => w.at <= this.clock);
    if (due.length) {
      this.waiting = this.waiting.filter(w => w.at > this.clock);
      for (const w of due) w.then();
    }
  }

  now(): number {
    return this.clock + Math.min(MAX_STEP_MS, performance.now() - this.last);
  }

  after(ms: number, then: () => void): void {
    this.waiting.push({ at: this.clock + ms, then });
  }

  shout(message: string, color: string, o: { x?: number; y?: number; size?: number; hold?: number } = {}): void {
    // beside his shoulder, under his face
    const { x = 580, y = this.stage.anvilY - 306, size = 72, hold = 300 } = o;
    const word = txt(this, x, y, message, size, color, { weight: 700, stroke: true }).setScale(1.45).setAngle(-9);
    // pinned to the glass, so the camera's jumps do not push it off
    const glass = this.add.container(0, 0, [word]).setDepth(LAYER.hud + 0.5);
    this.stage.fx.pin(glass);
    this.words.add(glass);
    glass.once('destroy', () => this.words.delete(glass));
    let drift = 0;
    // 24 px at the least, and some for a camera that leans
    const inside = () => {
      const half = (word.width * word.scaleX * Math.cos(word.rotation) + word.height * word.scaleY * Math.abs(Math.sin(word.rotation))) / 2;
      word.x = Math.max(32 + half, Math.min(x + drift, this.scale.width - 32 - half));
    };
    inside();
    this.tweens.chain({
      targets: word,
      tweens: [
        { scale: 0.92, duration: 85, ease: 'Quad.easeIn', onUpdate: inside },
        { scale: 1.06, duration: 60, onUpdate: inside },
        { scale: 1, y: y - 8, duration: hold, onUpdate: () => { drift += 0.3; inside(); } },
        { alpha: 0, y: y - 60, scaleY: 0.5, duration: 130, ease: 'Quad.easeIn', onUpdate: inside, onComplete: () => glass.destroy() },
      ],
    });
  }

  /** Takes every struck word off at once, for the ones that replace them. */
  hush(): void {
    for (const glass of [...this.words]) {
      this.tweens.killTweensOf(glass.list);
      glass.destroy();
    }
  }

  tell(message: string | null, color = C.goldLight): void {
    this.line?.destroy();
    this.line = null;
    if (!message) return;
    const words = txt(this, 0, 0, message, 34, INK.white, { weight: 600 });
    const w = Math.min(690, words.width + 70);
    const g = this.add.graphics();
    const v = (x: number, y: number) => new Phaser.Math.Vector2(x, y);
    const plate = (grow: number) => [v(-w / 2 + 18 - grow, -34 - grow), v(w / 2 + grow, -34 - grow), v(w / 2 - 18 + grow, 34 + grow), v(-w / 2 - grow, 34 + grow)];
    g.fillStyle(0x140805).fillPoints(plate(7), true).fillStyle(color).fillPoints(plate(4), true).fillStyle(mix(color, 0x140805, 0.86)).fillPoints(plate(0), true);
    this.line = this.add.container(this.scale.width / 2, 158, [g, words]).setDepth(LAYER.hud).setScale(0.3, 0);
    this.tweens.add({ targets: this.line, scale: 1, duration: 150, ease: 'Back.easeOut' });
  }

  // ---- the steps ----

  private startHit(): void {
    this.step?.end();
    this.tell(null);
    this.phase = 'hit';
    const hammer = new Hammer(this, () => this.startQuench());
    this.hits = hammer.hits;
    this.step = hammer;
  }

  private startQuench(): void {
    this.step?.end();
    this.phase = 'quench';
    this.step = new Quench(this, () => {
      this.phase = 'done';
      this.quenched = true;
    }, score => this.finish(score));
  }

  /** The only place materials are spent. */
  private finish(quench: number): void {
    const s = getState();
    const score = heatScore(this.heat) + hammerScore(this.hits, s.upgrades.anvil, this.rules.mercy) + quench;
    let made: ReturnType<typeof forge> | undefined;
    act(state => {
      made = forge(state, this.recipe, score);
      return made.weapon ? setTutorial(made.state, TUTORIAL.sell) : state;
    });
    if (!made?.weapon) {
      // on the screen above everything: this one closes at once
      toast(this.scene.get('Account'), t('forge.failed'));
      this.scene.start('Forge');
      return;
    }
    this.scene.start('ForgeResult', { weapon: made.weapon, levelsGained: made.levelsGained, newPair: made.newPair });
  }

  // ---- pause and leave ----

  private freeze(): void {
    this.frozen = true;
    this.step?.freeze();
    // a hit stop must not hold the dialog
    this.tweens.timeScale = 1;
    this.counting?.destroy();
    this.counting = null;
  }

  /** 3, 2, 1, then play on. */
  private countIn(): void {
    if (!this.frozen || this.leaving || document.hidden) return;
    this.freeze();
    const { width, height } = this.scale;
    const layer = popup(this, 0.55);
    const circle = this.add.graphics({ x: width / 2, y: height / 2 });
    drawPanel(circle, 240, 240, 'gold', 120);
    const number = txt(this, width / 2, height / 2, '3', 130, INK.gold, { weight: 700 });
    layer.add([circle, number, txt(this, width / 2, height / 2 - 180, t('mini.paused'), 40, INK.cream, { weight: 700, stroke: true })]);
    this.counting = layer;
    this.countText = number;
    this.countFrom = performance.now();
  }

  private stepCount(now: number): void {
    const left = 3 - Math.floor((now - this.countFrom) / 650);
    if (left > 0) this.countText!.setText(String(left));
    else this.resume();
  }

  private resume(): void {
    this.counting?.destroy();
    this.counting = null;
    this.frozen = false;
    this.last = performance.now();
    this.step?.resume?.();
  }

  private askLeave(): void {
    if (this.leaving || this.quenched) return;
    this.freeze();
    const { width, height } = this.scale;
    const layer = popup(this);
    const y = height / 2;
    layer.add([
      panel(this, width / 2, y, 620, 380, 'wood'),
      txt(this, width / 2, y - 120, t('mini.leave.title'), 44, INK.gold, { weight: 700 }),
      txt(this, width / 2, y - 40, t('mini.leave.body'), 30, INK.cream, { wrap: 540 }),
      button(this, width / 2 - 140, y + 90, 250, t('mini.leave.go'), () => this.scene.start('Forge'), { style: 'red' }),
      button(this, width / 2 + 140, y + 90, 250, t('mini.leave.stay'), () => {
        layer.destroy();
        this.leaving = null;
        this.countIn();
      }),
    ]);
    layer.setDepth(DEPTH.popup);
    this.leaving = layer;
  }
}
