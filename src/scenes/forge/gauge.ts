import Phaser from 'phaser';
import { FORGE } from '../../core/config';
import { setKit, setPart, wearing } from '../../view/forgeSet';
import { mix, type Palette } from '../../view/fx/palette';
import { INK, txt } from '../../view/ui';
import { TONGS, VESSEL, lit, piece } from './forgeArt';
import { heatColor } from './metal';

type Img = Phaser.GameObjects.Image;
const clamp = Phaser.Math.Clamp;
/** The molten pictures repeat after this many pixels. */
const LOOP = 240;
const { tube: W, tall: H } = VESSEL;

/**
 * How hot the fire is: a glass vessel in a gold frame, with molten metal that boils higher and higher. Its place is
 * the upper left corner of the glass; `band` is how much of the height is right.
 */
export class Gauge {
  readonly box: Phaser.GameObjects.Container;
  private inside: Phaser.GameObjects.Container;
  private melt: Img;
  private blaze: Img;
  private lip: Img;
  private bubbles: { img: Img; x: number; at: number; speed: number; size: number }[];
  private zone: Img;
  private danger: Img;
  private clasps: Img[];
  private sign: Img;
  private signGlow: Img;
  private needle: Img;
  private needleGlow: Img;
  private flash: Img;
  private time = 0;
  private flare = 0;
  private wasGood = false;

  constructor(scene: Phaser.Scene, private x: number, private y: number, band: number, private calm: boolean) {
    const mid = W / 2;
    const at = (v: number) => H - v * H;
    const zoneY = at(FORGE.heatTarget);
    this.melt = piece(scene, 'melt').setOrigin(0);
    this.blaze = lit(scene, 'melt').setOrigin(0);
    this.lip = piece(scene, 'melt-top', mid, 0);
    this.bubbles = Array.from({ length: 9 }, (_, i) => ({ img: piece(scene, 'bubble'), x: 12 + ((i * 23) % 37), at: i / 9, speed: 0.7 + ((i * 7) % 5) * 0.14, size: 0.4 + ((i * 5) % 4) * 0.17 }));
    this.zone = lit(scene, 'band', mid, zoneY).setDisplaySize(W, H * band);
    this.danger = lit(scene, 'band', mid, at(FORGE.heatTarget + band / 2) / 2).setDisplaySize(W, at(FORGE.heatTarget + band / 2)).setTint(0xff2a10);
    this.sign = piece(scene, 'sign-heat', mid, zoneY);
    this.signGlow = lit(scene, 'sign-heat', mid, zoneY);
    this.inside = scene.add.container(0, 0, [this.melt, this.blaze, this.lip, ...this.bubbles.map(b => b.img), this.danger, this.zone, this.sign, this.signGlow]);
    const [back, front] = (['vessel-back', 'vessel'] as const).map(n => piece(scene, n, -VESSEL.x, -VESSEL.y).setOrigin(0));
    // the set's own frame: its opening is the glass to the pixel
    const set = wearing();
    if (set) {
      const { x: gx, y: gy } = setKit(set).gauge;
      front.setTexture(setPart(set, 'gauge')).setOrigin(0).setPosition(-gx, -gy);
      back.setVisible(false);
      this.inside.addAt(scene.add.rectangle(0, 0, W, H, 0x120a0c, 0.94).setOrigin(0), 0);
    }
    this.clasps = [1, -1].map(side => piece(scene, 'clasp', mid, at(FORGE.heatTarget + (side * band) / 2)).setFlipY(side < 0));
    this.flash = lit(scene, 'flare', mid, zoneY).setTint(0xffd070);
    this.needleGlow = lit(scene, 'halo', -30, 0).setTint(0xffc050);
    this.needle = piece(scene, 'pointer').setOrigin(86 / 92, 0.5);
    this.box = scene.add.container(x, y, [back, this.inside, front, ...this.clasps, this.flash, this.needleGlow, this.needle]);
    this.update(0, 0, false, false);
  }

  update(dt: number, temp: number, good: boolean, over: boolean): void {
    this.time += dt;
    const { time } = this;
    if (good && !this.wasGood) this.flare = 1;
    this.wasGood = good;
    this.flare *= Math.exp(-dt / 170);
    const boil = this.calm ? 0.35 : 1;
    const slosh = (Math.sin(time / 170) * 2 + Math.sin(time / 97) * 1.4) * (0.5 + temp) * boil;
    const level = clamp(temp, 0, 1) * H;
    const top = H - level + (level > 8 ? slosh : 0);
    const off = (time * (0.03 + temp * 0.09) * boil) % LOOP;
    const shown = Math.max(0, H - top);
    const hue = mix(0x8a2c1c, 0xffffff, clamp(temp / 0.55, 0, 1));
    this.melt.setCrop(0, off, W, shown).setY(top - off).setTint(hue).setVisible(shown > 1);
    this.blaze.setCrop(0, off, W, shown).setY(top - off).setVisible(shown > 1).setTint(over ? 0xff5030 : 0xffb050)
      .setAlpha(clamp((temp - 0.4) * 0.6, 0, 0.3) + (over ? 0.12 + 0.12 * Math.sin(time / 60) : 0) + this.flare * 0.3);
    this.lip.setY(top).setDisplaySize(W + 4, 30 + slosh * 1.5).setTint(hue).setVisible(shown > 3);
    for (const b of this.bubbles) {
      b.at += (dt / 2600) * b.speed * (0.25 + temp * 1.9) * boil;
      if (b.at >= 1) b.at -= 1;
      const y = H - 14 - b.at * (shown - 14);
      const pop = clamp((1 - b.at) * 8, 0, 1);
      b.img.setPosition(b.x + Math.sin(time / 190 + b.x) * 4, y).setScale(b.size * (0.6 + b.at * 0.7) * (2 - pop)).setVisible(shown > 60).setAlpha(clamp(temp * 1.6, 0, 0.95) * pop);
    }
    const pulse = 0.5 + 0.5 * Math.sin(time / 90);
    this.zone.setTint(good ? 0xffd766 : 0xffa53a).setAlpha(good ? 0.62 + 0.2 * pulse : 0.3);
    this.danger.setAlpha(over ? 0.45 + 0.35 * pulse : clamp((temp - FORGE.heatTarget) * 1.5, 0, 0.3));
    this.sign.setAlpha(good ? 1 : 0.8);
    this.signGlow.setAlpha((good ? 0.75 + 0.25 * pulse : 0) + this.flare * 0.3).setScale(1 + this.flare * 1.1 + (good ? 0.05 * pulse : 0));
    this.clasps.forEach((c, i) => c.setScale(1 + this.flare * 0.16).setAngle(this.calm ? 0 : this.flare * (i ? -4 : 4)));
    this.flash.setAlpha(this.flare * 0.9 + (good ? 0.16 : 0)).setScale(0.75 + (1 - this.flare) * 0.4);
    const rattle = over && !this.calm ? 1 : 0;
    this.needle.setPosition(-4 + Math.sin(time / 120) * 1.5, H - level).setAngle(rattle * Math.sin(time / 23) * 5).setTint(over ? 0xffa090 : 0xffffff).setScale(1 + this.flare * 0.18);
    this.needleGlow.setPosition(-46, H - level).setTint(over ? 0xff4020 : 0xffc050).setAlpha(good ? 0.8 : over ? 0.4 + 0.5 * pulse : 0.15).setScale(1.1 + this.flare * 0.5);
    this.box.setPosition(this.x + rattle * Math.sin(time / 19) * 3, this.y + rattle * Math.sin(time / 27) * 2);
  }

  /** Where steam comes out. */
  get mouth(): { x: number; y: number } {
    return { x: this.x + W / 2, y: this.y - 64 };
  }
}

const RUN = { x: 57, w: 606, h: 32 };

/** The heat that has been gathered: molten metal running along a channel. `y` is the channel's upper edge. */
export class Trough {
  readonly box: Phaser.GameObjects.Container;
  private stream: Img;
  private blaze: Img;
  private head: Img;
  private spark: Img;
  private burst: Img;
  private time = 0;
  private shown = 0;

  constructor(private scene: Phaser.Scene, y: number, private palette: Palette) {
    const frame = piece(scene, 'trough', -31, -26).setOrigin(0);
    this.stream = piece(scene, 'stream').setOrigin(0);
    this.blaze = lit(scene, 'stream').setOrigin(0);
    this.head = lit(scene, 'flare', 0, RUN.h / 2).setTint(palette.hot);
    this.spark = lit(scene, 'halo', 0, RUN.h / 2);
    this.burst = lit(scene, 'bar-bloom', RUN.w / 2, RUN.h / 2).setAlpha(0);
    this.box = scene.add.container(RUN.x, y, [frame, this.stream, this.blaze, this.head, this.spark, this.burst]);
    this.update(0, 0, false);
  }

  update(dt: number, progress: number, good: boolean): void {
    this.time += dt;
    this.shown += (progress - this.shown) * (1 - Math.exp(-dt / 60));
    const len = RUN.w * clamp(this.shown, 0, 1);
    const off = LOOP - ((this.time * (good ? 0.16 : 0.05)) % LOOP);
    const on = len > 2;
    this.stream.setCrop(off, 0, len, RUN.h).setX(-off).setVisible(on);
    this.blaze.setCrop(off, 0, len, RUN.h).setX(-off).setVisible(on).setTint(this.palette.mid).setAlpha(good ? 0.3 + 0.12 * Math.sin(this.time / 70) : 0.05);
    const beat = 1 + 0.12 * Math.sin(this.time / 50);
    this.head.setX(len).setVisible(on).setScale((good ? 0.5 : 0.3) * beat).setAlpha(good ? 1 : 0.5);
    this.spark.setX(len).setVisible(on).setScale((good ? 0.42 : 0.28) * beat, (good ? 0.62 : 0.46) * beat).setAlpha(good ? 1 : 0.6);
  }

  /** Full: the whole channel lights up. */
  full(): void {
    this.shown = 1;
    this.update(0, 1, true);
    this.burst.setDisplaySize(RUN.w * 1.25, RUN.h * 3).setAlpha(1);
    this.scene.tweens.add({ targets: this.burst, alpha: 0.25, displayHeight: RUN.h * 5, duration: 330, ease: 'Quad.easeOut' });
    this.scene.tweens.add({ targets: this.head, scale: 1.5, duration: 300, ease: 'Back.easeOut' });
  }
}

/** The time left, on a hung plate. */
export class Badge {
  readonly box: Phaser.GameObjects.Container;
  private text: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.text = txt(scene, 0, 0, '', 28, INK.cream, { weight: 700, stroke: true });
    this.box = scene.add.container(x, y, [piece(scene, 'badge'), this.text]);
  }

  set(words: string, leftMs: number): void {
    const short = leftMs < 5000;
    this.text.setText(words).setColor(short ? INK.red : INK.cream);
    this.box.setScale(short ? 1 + 0.09 * (1 - ((5000 - leftMs) % 1000) / 1000) : 1);
  }
}

/** Tongs that hold the bar at x, y, and take some of its heat. */
export class Tongs {
  private cold: Img;
  private hot: Img;

  constructor(scene: Phaser.Scene, x: number, y: number, depth: number) {
    const put = (it: Img, d: number) => it.setOrigin(TONGS.x / TONGS.w, TONGS.y / TONGS.h).setDepth(d);
    this.cold = put(piece(scene, 'tongs', x, y), depth);
    this.hot = put(lit(scene, 'tongs-hot', x, y), depth + 0.01);
  }

  update(temp: number): void {
    this.hot.setAlpha(clamp((temp - 0.2) * 1.2, 0, 0.9)).setTint(heatColor(clamp(temp * 0.9, 0, 0.8)));
  }

  destroy(): void {
    this.cold.destroy();
    this.hot.destroy();
  }
}
