import Phaser from 'phaser';
import { art } from './art';
import { letterbox, pushLayers, type Point } from './fx/cinema';
import { LightSweep, ends, rim, underLit, type Spot } from './fx/lightSweep';
import { EASE, Timeline } from './fx/Timeline';
import { makeFxTextures } from './fx/textures';
import { sfx } from './sound';

/** How long the dark lasts; the hit that ends it belongs to the scene. */
export const ACT_MS = 2550;
const WARM = 0xffb052;
const RIM_KEY = 'mp-rim';
const UNDER_KEY = 'mp-under';

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/**
 * The masterpiece before anyone sees it: black, one spark, the outline lit from below, a slow turn while the
 * light climbs the blade and the camera follows it to the point, silence, a glint. Lies over everything.
 */
export class MasterpieceAct {
  private show = new Timeline();
  private all: Phaser.GameObjects.Container;
  private far: Phaser.GameObjects.Container;
  private mid: Phaser.GameObjects.Container;
  private near: Phaser.GameObjects.Container;
  private spin: Phaser.GameObjects.Container;
  private sweep: LightSweep;
  private glint: Phaser.GameObjects.Image;
  private motes: { img: Phaser.GameObjects.Image; up: number }[] = [];
  private centre: Point;
  private tip: Point;
  private push = 0;
  private gone = false;

  constructor(private scene: Phaser.Scene, weapon: string, tint: number, depth: number) {
    makeFxTextures(scene);
    const { width, height } = scene.scale;
    const key = art(weapon);
    const add = scene.add;
    const black = add.rectangle(width / 2, height / 2, width * 1.3, height * 1.3, 0x030203);
    this.far = add.container(0, 0);
    this.mid = add.container(0, 0);
    this.near = add.container(0, 0);
    const edges = add.image(width / 2, height / 2, 'fx-vignette').setDisplaySize(width * 1.15, height * 1.1);

    // the weapon stands upright, its point at the top
    const { tip, tail } = ends(scene, key);
    const source = scene.textures.get(key).getSourceImage() as HTMLImageElement;
    const middle: Spot = { x: (tip.x + tail.x) / 2, y: (tip.y + tail.y) / 2 };
    const long = Math.hypot(tip.x - tail.x, tip.y - tail.y);
    const size = Math.min((height * 0.62) / long, 1.9);
    this.centre = { x: width / 2, y: height * 0.48 };
    const [dx, dy] = [tip.x - middle.x, tip.y - middle.y];
    this.tip = { x: this.centre.x + (dx + dy) * Math.SQRT1_2 * size, y: this.centre.y + (dy - dx) * Math.SQRT1_2 * size };
    const lay = (img: Phaser.GameObjects.Image) => img.setOrigin(middle.x / source.width, middle.y / source.height).setAngle(-45).setScale(size);

    // the one light: a low fire under the point of the grip
    const floor = this.centre.y + (long * size) / 2 + 30;
    // the fallen spark: a hard little heart on the floor, a flat spill round it, a faint breath above
    const spill = add.image(width / 2, floor, 'fx-dot').setDisplaySize(520, 90).setTint(0xb85a1c).setBlendMode('ADD');
    const heart = add.image(width / 2, floor, 'fx-dot').setDisplaySize(130, 44).setTint(0xfff0c0).setBlendMode('ADD');
    const pool = add.container(0, 0, [spill, heart]).setAlpha(0);
    const haze = add.image(width / 2, floor, 'fx-dot').setDisplaySize(900, 1000).setTint(0x54230e).setBlendMode('ADD').setAlpha(0);
    const dark = lay(add.image(0, 0, key)).setTintFill(0x000000);
    const line = lay(add.image(0, 0, rim(scene, RIM_KEY, key, 0xffc070))).setBlendMode('ADD').setAlpha(0);
    const under = lay(add.image(0, 0, underLit(scene, UNDER_KEY, key, 0xff9a48))).setTint(tint).setAlpha(0);
    this.sweep = new LightSweep(scene, 'mp-sweep', key);
    lay(this.sweep.img).setTint(tint);
    this.sweep.set(-0.4);
    this.spin = add.container(this.centre.x, this.centre.y, [dark, under, line, this.sweep.img]).setScale(1);
    this.mid.add([haze, pool, this.spin]);

    // dust in the light, far and small, near and out of focus: what shows that the camera moves
    for (let i = 0; i < 24; i++) {
      const front = i >= 18;
      const x = ((i * 263) % width) + ((i * 7) % 31);
      const y = height * 0.28 + ((i * 397) % Math.round(height * 0.66));
      const d = front ? 34 + ((i * 13) % 40) : 6 + (i % 4) * 2;
      const img = add.image(x, y, 'fx-dot').setDisplaySize(d, d).setTint(WARM).setBlendMode('ADD').setAlpha(0);
      (front ? this.near : this.far).add(img);
      this.motes.push({ img, up: (front ? 34 : 12) + (i % 5) * 3 });
    }

    const spark = add.image(width / 2, -40, 'fx-streak').setOrigin(0.92, 0.5).setAngle(90).setTint(0xffd27a).setBlendMode('ADD').setVisible(false);
    const head = add.image(width / 2, -40, 'fx-dot').setDisplaySize(52, 52).setTint(0xffe2a8).setBlendMode('ADD').setVisible(false);
    const chips = Array.from({ length: 7 }, () => add.image(width / 2, floor, 'fx-streak').setOrigin(0.85, 0.5).setTint(0xffc060).setBlendMode('ADD').setVisible(false));
    this.glint = add.image(0, 0, 'fx-glint').setTint(0xfff2cc).setBlendMode('ADD').setVisible(false);
    const bars = letterbox(scene, depth + 1);
    bars.set(1);
    this.all = add.container(0, 0, [black, this.far, this.mid, this.near, spark, head, ...chips, edges, this.glint]).setDepth(depth);
    this.all.once('destroy', () => bars.destroy());

    const show = this.show;
    // one spark comes down
    show.show(120, () => {
      sfx('whoosh');
      spark.setVisible(true);
      head.setVisible(true);
    });
    show.span(120, 360, k => {
      const y = lerp(-40, floor, k);
      spark.setPosition(width / 2, y).setScale(0.8 + k * 2.4, 0.9);
      head.setPosition(width / 2, y);
    }, EASE.fall);
    show.at(480, () => {
      spark.setVisible(false);
      sfx('ignite');
      chips.forEach(c => c.setVisible(true));
    });
    // it breaks on the floor
    show.span(480, 420, k => {
      chips.forEach((c, i) => {
        const a = -Math.PI * (0.08 + (i / 6) * 0.84);
        const v = 130 + ((i * 71) % 110);
        const at = (t: number): [number, number] => [width / 2 + Math.cos(a) * v * t, floor + Math.sin(a) * v * t + 260 * t * t];
        const [x, y] = at(k);
        const [px, py] = at(Math.max(0, k - 0.06));
        c.setPosition(x, y).setRotation(Math.atan2(y - py, x - px)).setScale(0.45 * (1 - k), 0.35 * (1 - k * k)).setVisible(k < 1);
      });
      head.setScale((52 / 64) * (1 - k)).setVisible(k < 1);
    });
    show.span(480, 160, k => pool.setAlpha(k), EASE.out);
    show.span(480, 900, k => haze.setAlpha(k * 0.6), EASE.soft);
    show.span(500, 420, k => {
      line.setAlpha(k);
      under.setAlpha(k * 0.85);
    }, EASE.soft);
    show.span(600, 800, k => this.motes.forEach((m, i) => m.img.setAlpha(k * (i >= 18 ? 0.13 : 0.38))));
    // the turn: its other face, then edge on, then round to the front
    this.spin.scaleX = Math.cos(2.35);
    show.span(520, 1300, k => (this.spin.scaleX = Math.cos(lerp(2.35, 0, k))), EASE.soft);
    // the light climbs from grip to point, the camera after it
    show.span(820, 1180, k => this.sweep.set(lerp(-0.15, 0.93, k), 0.27, 0.75), EASE.soft);
    show.show(900, () => sfx('charge'));
    show.span(850, 1150, k => (this.push = k), EASE.soft);
    // silence: the fire sinks, only the point keeps its light
    show.span(1960, 240, k => {
      pool.setAlpha(1 - k * 0.65);
      haze.setAlpha(0.6 * (1 - k * 0.7));
      line.setAlpha(1 - k * 0.3);
      under.setAlpha(0.85 * (1 - k * 0.6));
      this.sweep.set(lerp(0.93, 0.97, k), lerp(0.27, 0.22, k), 0.75);
    }, EASE.soft);
    show.show(2220, () => {
      sfx('slash');
      this.glint.setVisible(true);
    });
    show.span(2220, 130, k => this.glint.setScale(k * 1.6).setAngle(-25 * (1 - k)), EASE.back);
    show.span(2350, 200, k => this.glint.setScale(lerp(1.6, 2.1, k)).setAngle(k * 10), EASE.fast);
    this.update(0);
  }

  update(dt: number): void {
    if (this.gone) return;
    this.show.update(dt);
    const { width, height } = this.scene.scale;
    for (const m of this.motes) m.img.y -= (m.up * dt) / 1000;
    const k = this.push;
    const focus = { x: lerp(this.centre.x, this.tip.x, k), y: lerp(this.centre.y, this.tip.y, k) };
    const to = { x: lerp(this.centre.x, width / 2, k), y: lerp(this.centre.y, height * 0.4, k) };
    // a little closer all the time, so that it is never a still picture
    const zoom = 1 + k * 0.6 + Math.min(1, this.show.clock / ACT_MS) * 0.05;
    pushLayers([[this.far, 0.35], [this.mid, 1], [this.near, 1.9]], focus, to, zoom);
    this.glint.setPosition(this.mid.x + this.tip.x * zoom, this.mid.y + this.tip.y * zoom);
  }

  destroy(): void {
    if (this.gone) return;
    this.gone = true;
    this.show.clear();
    this.sweep.destroy();
    this.all.destroy();
    for (const key of [RIM_KEY, UNDER_KEY]) if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
  }
}
