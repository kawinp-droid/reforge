import Phaser from 'phaser';
import type { Adventurer, GameState } from '../../core/types';
import { TUTORIAL } from '../../core/config';
import { t } from '../../i18n';
import { portraitKey, thumb } from '../../view/art';
import { rays } from '../../view/fx/rays';
import { EASE, Timeline } from '../../view/fx/Timeline';
import { sfx } from '../../view/sound';
import { C, INK, calm, fitText, plate, txt } from '../../view/ui';
import type { ShopStage } from './stage';

/** Who at the counter has yet to introduce themself; null for anyone else, and while the tutorial runs. */
export function greetingFor(s: GameState): Adventurer | null {
  const v = s.visitor;
  if (!v || v.kind !== 'adventurer' || v.order || v.haggle || s.tutorial < TUTORIAL.done) return null;
  const a = s.town.find(x => x.id === v.adventurerId);
  return a && !a.met ? a : null;
}

/** When it ends by itself. */
const LASTS = 3400;
const SECOND = 1300;
const BUBBLE_TOP = 326;
const TAIL = 26;
/** Over the shop and its bar, under the questions and notices. */
const OVER = 1400;

/**
 * Someone new at the counter: a ribbon, who they are, and two things they say. Every tap meanwhile is taken
 * here, and one is enough to go on. `done` runs once, when it has been seen through or tapped away; an
 * introduction cut short by `destroy` has not happened.
 */
export class Greeting {
  /** Where the words end, so that the speaker stands clear of them. */
  readonly bottom: number;
  private play = new Timeline();
  private last = performance.now();
  private parts: Phaser.GameObjects.GameObject[] = [];
  private shade: Phaser.GameObjects.Zone;
  private lines: Phaser.GameObjects.Text[];
  private over = false;
  private hintAt: number;

  constructor(private scene: Phaser.Scene, private stage: ShopStage, private who: Adventurer, foot: number, private done: () => void) {
    const { width, height } = scene.scale;
    let down = false;
    this.shade = scene.add.zone(width / 2, height / 2, width, height).setInteractive().setDepth(OVER);
    this.shade.on('pointerdown', () => (down = true));
    // only a tap begun on this: the one that brought the player here does not count
    this.shade.on('pointerup', () => {
      if (down) this.finish();
    });
    this.lines = [
      t(`greet.${who.look}.0`, { name: who.name }),
      t(`greet.${who.look}.1`, { type: t(`type.${who.favourite}`) }),
    ].map((line, i) => txt(scene, 0, 0, line, 32, i ? '#23561a' : INK.dark, { weight: i ? 700 : 600, wrap: 600 }));
    this.bottom = BUBBLE_TOP + this.boxH + TAIL;
    // said only once they have reached the counter
    for (const line of this.lines) line.setVisible(false);
    this.hintAt = Math.min(foot - 46, stage.line + 92);
  }

  private get boxH(): number {
    return this.lines.reduce((sum, l) => sum + l.height, 0) + 40;
  }

  update(): void {
    const now = performance.now();
    this.play.update(Math.min(50, now - this.last));
    this.last = now;
  }

  private keep<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.parts.push(o);
    return o;
  }

  /** They have reached the counter. `top`: as given to the stage. */
  start(top: number): void {
    if (this.over) return;
    const { scene, play, stage, who } = this;
    const { width, height } = scene.scale;
    const still = calm();
    this.last = performance.now();
    const mid = width / 2;

    // the shop dims behind them, and a light turns where they stand
    const dim = this.keep(scene.add.rectangle(mid, height / 2, width, height, C.ink, 0.45).setDepth(1.6).setAlpha(0));
    const face = stage.person!.face();
    const glow = this.keep(rays(scene, mid, face.y + 40, 660, 0xffd35a, 1.7).setAlpha(0));
    play.span(0, 220, k => {
      dim.setAlpha(k);
      glow.setAlpha(0.45 * k);
      if (!still) glow.setAngle(k * 8);
    });
    if (!still) play.span(220, LASTS, k => glow.setAngle(8 + k * 40));

    const tails = scene.add.graphics();
    for (const side of [-1, 1]) {
      const cut = [[side * 170, -18], [side * 248, -18], [side * 226, 12], [side * 248, 42], [side * 170, 42]];
      const shape = cut.map(([x, y]) => new Phaser.Math.Vector2(x, y));
      tails.fillStyle(0x8e2430).fillPoints(shape, true);
      tails.lineStyle(5, C.ink).strokePoints(shape, true);
    }
    const ribbon = this.keep(scene.add.container(mid, 152, [
      tails,
      plate(scene, 0, 0, 420, 68, 'gold'),
      scene.add.image(-176, 0, 'ui-ico-gem').setDisplaySize(36, 36),
      scene.add.image(176, 0, 'ui-ico-gem').setDisplaySize(36, 36),
      fitText(txt(scene, 0, -1, t('greet.new'), 34, INK.gold, { weight: 700, stroke: true }), 300),
    ]).setDepth(61).setScale(0));

    const name = fitText(txt(scene, -106, -18, who.name, 40, INK.gold, { weight: 700, stroke: true, origin: [0, 0.5] }), 350);
    const card = this.keep(scene.add.container(mid, 256, [
      plate(scene, 0, 0, 540, 112, 'wood'),
      plate(scene, -186, 0, 124, 124, 'slot-on'),
      thumb(scene, -186, 0, 104, portraitKey(who.look)),
      name,
      txt(scene, -106, 28, t(`race.${who.look}`), 28, INK.cream, { weight: 600, origin: [0, 0.5] }),
    ]).setDepth(60).setAlpha(0));

    const boxH = this.boxH;
    let y = -TAIL - boxH + 20;
    for (const line of this.lines) {
      line.setY(y + line.height / 2).setVisible(true).setAlpha(0);
      y += line.height;
    }
    const tail = scene.add.graphics();
    tail.fillStyle(C.ink, 0.9).fillTriangle(-28, -TAIL - 8, 28, -TAIL - 8, 0, 0);
    tail.fillStyle(0xcdab74).fillTriangle(-21, -TAIL - 8, 21, -TAIL - 8, 0, -7);
    const bubble = this.keep(scene.add.container(mid, this.bottom, [tail, plate(scene, 0, -TAIL - boxH / 2, width - 60, boxH, 'parch'), ...this.lines]).setDepth(59).setScale(0));

    const hint = this.keep(scene.add.container(mid, this.hintAt, [
      plate(scene, 0, 0, 300, 56, 'dark'),
      txt(scene, 0, -1, t('greet.skip'), 26, INK.cream, { weight: 600 }),
    ]).setDepth(61).setAlpha(0));

    play.span(0, 200, k => ribbon.setScale(k), EASE.back);
    play.span(90, 200, k => card.setAlpha(Math.min(1, k)).setX(mid - 70 * (1 - k)), EASE.out);
    play.span(220, 190, k => bubble.setScale(k), EASE.back);
    play.span(240, 130, k => this.lines[0].setAlpha(k));
    play.show(60, () => {
      sfx('success');
      stage.fx.sparks(mid, 152, 20, { core: 0xffffff, hot: 0xffd35a, mid: 0xe08a20, deep: 0x40200a }, { angle: -90, spread: 220, speed: 560, size: 0.42, gravity: 600, life: 460 });
    });
    play.span(SECOND, 150, k => this.lines[1].setAlpha(k));
    play.span(SECOND, 90, k => bubble.setScale(1 + 0.04 * Math.sin(k * Math.PI)));
    play.show(SECOND, () => {
      sfx('tap');
      stage.person?.kick(0.05, -4);
    });
    play.span(500, 400, k => hint.setAlpha(k));

    // the wave: ready for work, rocking from foot to foot, then asking
    if (!still) {
      stage.strike('ready', top);
      play.span(0, 1000, k => {
        if (stage.person) stage.person.lean = Math.sin(k * Math.PI * 4) * 6 * (1 - k * 0.3);
      });
      play.show(120, () => stage.person?.kick(0.08, 5));
      play.show(620, () => stage.person?.kick(0.06, -5));
      play.at(SECOND, () => {
        stage.strike('ask', top);
        stage.person?.kick(0.06);
      });
    }
    play.at(LASTS, () => this.finish());
  }

  private finish(): void {
    if (this.over) return;
    this.over = true;
    this.play.clear();
    this.wipe();
    // left up a moment, so that the second tap of a double one falls on nothing
    this.scene.time.delayedCall(320, () => this.shade.destroy());
    // still on the way in: they are at the counter at once
    this.stage.skip();
    this.done();
  }

  private wipe(): void {
    for (const o of this.parts) o.destroy();
    this.parts = [];
    for (const line of this.lines) line.destroy();
  }

  destroy(): void {
    if (this.over) return;
    this.over = true;
    this.play.clear();
    this.wipe();
    this.shade.destroy();
  }
}
