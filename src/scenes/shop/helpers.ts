/**
 * The helpers as the shop shows them: the cat behind the counter, the rabbit at the door with its load, or small in
 * the trip panel's head while it is away.
 */
import Phaser from 'phaser';
import { takeLoad } from '../../core/helpers';
import type { GameState } from '../../core/types';
import { t } from '../../i18n';
import { act, getState } from '../../store';
import { art, lazyArt, matKeys } from '../../view/art';
import { HELPER_ART } from '../../view/helperArt';
import { sfx } from '../../view/sound';
import { DEPTH, INK, calm, plate, txt } from '../../view/ui';
import { timeLeft } from '../../view/shopLogic';

const CAT = { x: 556, h: 250 };
/** By the left wall, clear of whoever stands at the counter. */
const RABBIT = { x: 150, h: 240 };
/** How far the helper at the counter is tucked behind it. */
const TUCK = 40;
/** No one at the counter for this long, and the cat nods off. */
const DOZE_MS = 8000;

type Image = Phaser.GameObjects.Image;

export const shopHelperKeys = (s: GameState): string[] => [
  ...(s.helpers.cat.level ? HELPER_ART.cat : []),
  ...(s.helpers.rabbit.level ? HELPER_ART.rabbit : []),
];

/** The height above the counter that the helpers take, for what would otherwise hang over them. */
export const helperHeight = (s: GameState): number =>
  // the rabbit's sign stands over its head
  s.helpers.rabbit.level ? RABBIT.h - TUCK + 90 : s.helpers.cat.level ? CAT.h - TUCK : 0;

export class ShopHelpers {
  private cat: { box: Phaser.GameObjects.Container; pic: Image; z: Phaser.GameObjects.Text } | null = null;
  private back: { parts: Phaser.GameObjects.GameObject[]; marker: Phaser.GameObjects.Container; pic: Image; zone: Phaser.GameObjects.Zone } | null = null;
  private away: { box: Phaser.GameObjects.Container; time: Phaser.GameObjects.Text } | null = null;
  /** Until then the cat is busy with a sale. */
  private selling = 0;
  private noted: Phaser.GameObjects.Container | null = null;
  private there = false;
  private quietSince = performance.now();
  /** The load is jumping out of the bag. */
  giving = false;

  constructor(private scene: Phaser.Scene, private line: number, private head: { x: number; y: number }) {
    lazyArt(scene, shopHelperKeys(getState()));
    scene.load.start();
  }

  /** The cat has just sold: she holds it up, then is pleased with herself. */
  sold(): void {
    this.selling = performance.now() + 1900;
    this.pose('cat-sell');
    // out in front of the customer while it is the cat's sale
    this.cat?.box.setDepth(2.5);
    this.scene.time.delayedCall(1900, () => this.cat?.box.setDepth(1.7));
    this.scene.time.delayedCall(520, () => {
      this.pose('cat-happy');
      if (!this.cat || calm()) return;
      this.scene.tweens.add({ targets: this.cat.pic, y: -34, duration: 170, yoyo: true, repeat: 1, ease: 'Quad.easeOut' });
    });
  }

  private pose(key: string): void {
    const pic = this.cat?.pic;
    if (!pic || pic.getData('key') === key || !this.scene.textures.exists(key)) return;
    pic.setData('key', key).setTexture(key);
  }

  /**
   * What the helpers did while the player looked elsewhere: hung over the page's title, the one place where
   * nothing else is ever put (no door, customer, button or sign).
   */
  note(lines: string[]): void {
    const { scene } = this;
    const { width } = scene.scale;
    this.noted?.destroy();
    const words = txt(scene, 0, -1, lines.join('\n'), 26, INK.gold, { weight: 700, stroke: true });
    words.setScale(Math.min(1, 280 / words.width));
    const h = lines.length > 1 ? 96 : 68;
    const box = scene.add.container(width / 2, 50, [plate(scene, 0, 0, 316, h, 'gold'), words]).setDepth(DEPTH.toast);
    this.noted = box;
    if (!calm()) {
      box.setY(-h);
      scene.tweens.add({ targets: box, y: 50, duration: 260, ease: 'Back.easeOut' });
    }
    scene.tweens.add({ targets: box, alpha: 0, delay: 2600, duration: 300, onComplete: () => box.destroy() });
  }

  /**
   * Every frame. `there`: someone is at the counter; `covered`: something lies over the shop; `pointing`: a
   * coach's arrow is up, and only one thing may point at a time.
   */
  update(there: boolean, covered: boolean, pointing: boolean): void {
    const s = getState();
    const now = performance.now();
    if (there) this.quietSince = now;
    this.syncCat(s, now);
    this.there = there;
    this.syncRabbit(s, covered || pointing);
  }

  private syncCat(s: GameState, now: number): void {
    const { cat } = s.helpers;
    if (!cat.level || !this.scene.textures.exists('cat-idle')) return;
    if (!this.cat) {
      const pic = this.scene.add.image(0, 0, 'cat-idle').setOrigin(0.5, 1).setData('key', 'cat-idle');
      pic.setScale(CAT.h / pic.height);
      const z = txt(this.scene, 62, -CAT.h + 40, 'z z', 34, INK.cream, { weight: 700, stroke: true }).setVisible(false);
      this.cat = { box: this.scene.add.container(CAT.x, this.line + TUCK, [pic, z]).setDepth(1.7), pic, z };
      if (!calm()) {
        this.scene.tweens.add({ targets: pic, scaleY: pic.scaleY * 1.02, scaleX: pic.scaleX * 0.99, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      }
    }
    if (now < this.selling) return void this.cat.z.setVisible(false);
    const asleep = !cat.on || now - this.quietSince > DOZE_MS;
    this.pose(asleep ? 'cat-doze' : 'cat-idle');
    this.cat.z.setVisible(asleep).setY(-CAT.h + 40 + (calm() ? 0 : Math.sin(now / 500) * 8));
  }

  private syncRabbit(s: GameState, covered: boolean): void {
    const { rabbit } = s.helpers;
    if (!rabbit.level || this.giving) return;
    const here = !!rabbit.load;
    if (!here && this.back) this.dropBack();
    if (here && !this.back) this.showBack(rabbit.load!);
    this.back?.marker.setVisible(!covered);
    const out = !here && rabbit.on && rabbit.due > 0 && this.scene.textures.exists('rabbit-run');
    if (!out) {
      this.away?.box.destroy();
      this.away = null;
      return;
    }
    if (!this.away) {
      const pic = this.scene.add.image(0, 0, 'rabbit-run').setOrigin(0.3, 0.55);
      pic.setScale(76 / pic.height);
      const time = txt(this.scene, 74, 2, '', 27, INK.cream, { weight: 700, stroke: true });
      const box = this.scene.add.container(this.head.x, this.head.y, [plate(this.scene, 38, 2, 176, 48, 'wood'), pic, time]).setDepth(1.45);
      if (!calm()) this.scene.tweens.add({ targets: pic, y: -7, angle: -4, duration: 260, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      this.away = { box, time };
    }
    const left = timeLeft(rabbit.due - Date.now());
    if (this.away.time.text !== left) this.away.time.setText(left);
  }

  private showBack(load: string[]): void {
    if (!this.scene.textures.exists('rabbit-back')) return;
    lazyArt(this.scene, matKeys(load));
    this.scene.load.start();
    const foot = this.line + TUCK;
    const pic = this.scene.add.image(RABBIT.x, foot, 'rabbit-back').setOrigin(0.5, 1).setDepth(1.75);
    pic.setScale(RABBIT.h / pic.height);
    const glow = this.scene.add.image(RABBIT.x, this.line - 100, 'fx-dot').setDisplaySize(300, 320).setTint(0xffd45a).setBlendMode('ADD').setAlpha(0.25).setDepth(1.65);
    const marker = this.scene.add.container(RABBIT.x, foot - RABBIT.h - 16, [
      this.scene.add.triangle(0, 30, 0, 0, 36, 0, 18, 20, 0xffd45a).setStrokeStyle(3, 0x1a0d07),
      plate(this.scene, 0, 0, 160, 58, 'gold'),
      txt(this.scene, 0, -1, t('rabbit.back'), 26, INK.gold, { weight: 700, stroke: true }),
    ]).setDepth(3.8);
    const zone = this.scene.add.zone(RABBIT.x, this.line - 120, 124, 300).setInteractive({ useHandCursor: true }).setDepth(3.7);
    zone.on('pointerup', () => this.give());
    if (!calm()) {
      this.scene.tweens.add({ targets: marker, y: marker.y - 12, duration: 430, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      this.scene.tweens.add({ targets: glow, alpha: 0.6, duration: 650, yoyo: true, repeat: -1 });
      this.scene.tweens.add({ targets: pic, x: { from: -90, to: RABBIT.x }, duration: 420, ease: 'Back.easeOut' });
      sfx('knock');
    }
    this.back = { parts: [pic, glow, marker, zone], marker, pic, zone };
  }

  private dropBack(): void {
    for (const o of this.back?.parts ?? []) {
      this.scene.tweens.killTweensOf(o);
      o.destroy();
    }
    this.back = null;
  }

  /** The bag is opened: the materials jump out one by one, into the store. */
  private give(): void {
    const load = getState().helpers.rabbit.load;
    const back = this.back;
    if (!load || !back || this.giving) return;
    this.giving = true;
    const { scene, line } = this;
    const { width, height } = scene.scale;
    act(takeLoad);
    back.zone.destroy();
    back.marker.setVisible(false);
    scene.tweens.killTweensOf(back.pic);
    back.pic.setX(RABBIT.x).setDepth(3.75);
    if (scene.textures.exists('rabbit-give')) back.pic.setTexture('rabbit-give');
    const from = { x: RABBIT.x + 30, y: line - 90 };
    const stock = { x: width * 0.625, y: height - 80 };
    // one picture for each kind, with how many there are: a full bag holds more than the shop has room to show
    const kinds = [...new Set(load)];
    // a customer's face and words stay clear: then the pieces hop above the rabbit, one after the other
    const busy = this.there;
    const step = busy ? 480 : 170;
    kinds.forEach((id, i) => {
      scene.time.delayedCall(150 + i * step, () => {
        sfx('coin');
        const pic = scene.add.image(from.x, from.y, art(`mat-${id}`)).setDepth(62);
        const size = (busy ? 84 : 96) / Math.max(pic.width, pic.height);
        pic.setScale(size * 0.4);
        // a fan above the counter, so that each can be seen before it goes
        const up = busy
          ? { x: RABBIT.x - 20, y: line - 290 }
          : { x: 96 + (i % 5) * 132, y: line - 320 - Math.floor(i / 5) * 112 };
        const n = load.filter(x => x === id).length;
        const word = txt(scene, up.x + (busy ? 62 : 0), up.y + (busy ? 0 : 56), busy ? `×${n}` : `${t(`mat.${id}`)} ×${n}`, busy ? 30 : 22, INK.gold, { weight: 700, stroke: true })
          .setDepth(63).setAlpha(0);
        scene.tweens.add({ targets: pic, x: up.x, y: up.y, scale: size, duration: 240, ease: 'Back.easeOut' });
        scene.tweens.add({ targets: word, alpha: 1, duration: 180, delay: busy ? 60 : 160 });
        const rest = busy ? 180 : (kinds.length - 1 - i) * step + 900 + i * 60;
        scene.tweens.add({ targets: word, alpha: 0, delay: 240 + rest, duration: 150, onComplete: () => word.destroy() });
        scene.tweens.add({ targets: pic, x: stock.x, y: stock.y, scale: size * 0.35, delay: 240 + rest, duration: 300, ease: 'Quad.easeIn', onComplete: () => pic.destroy() });
      });
    });
    const all = 150 + kinds.length * step + (busy ? 400 : 1350 + kinds.length * 60);
    scene.time.delayedCall(all, () => {
      sfx('success');
      scene.tweens.add({
        targets: back.pic, x: -140, duration: 320, ease: 'Quad.easeIn',
        onComplete: () => {
          this.dropBack();
          this.giving = false;
        },
      });
    });
  }
}
