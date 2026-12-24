import Phaser from 'phaser';
import { HUNT } from '../../core/config';
import { onBoss } from '../../core/hunt';
import { FLOORS, wavesOf } from '../../core/hunting';
import type { HuntRun } from '../../core/hunt';
import type { Supply } from '../../core/types';
import { t } from '../../i18n';
import { C, DEPTH, INK, type Button, button, calm, plate, txt } from '../ui';
import { GAUGE } from './atlas';
import { SHOWN, piece } from './pieces';
import { supplyIcon } from './supplyIcons';

const MID = 392;
const LIFE_Y = 66;
const BOSS_Y = 116;
/** Where found things fly to. */
const BAG = { x: 50, y: 146 };
/** Fingers above this line are for the buttons. */
export const HUD_H = 118;
/** How far the thumb moves for full speed. */
const REACH = 74;

/** The buttons and gauges at the top, and the stick under the thumb. */
export class Hud {
  readonly root: Phaser.GameObjects.Container;
  private lost: Phaser.GameObjects.Graphics;
  private lostBoss: Phaser.GameObjects.Graphics;
  private pips: Phaser.GameObjects.Image[] = [];
  /** Where the pips of the floor hang. */
  private rail: Phaser.GameObjects.Image;
  private floorText: Phaser.GameObjects.Text;
  private floor = 0;
  private bossFloor = false;
  private lifeFill: Phaser.GameObjects.Image;
  private lifeTip: Phaser.GameObjects.Image;
  private bossFill: Phaser.GameObjects.Image;
  private bossTip: Phaser.GameObjects.Image;
  private bossParts: Phaser.GameObjects.Container;
  private icon: Phaser.GameObjects.Image;
  private life: Phaser.GameObjects.Text;
  private boss: Phaser.GameObjects.Text;
  private bag: Phaser.GameObjects.Text;
  private ring: Phaser.GameObjects.Image;
  private knob: Phaser.GameObjects.Image;
  private way: Phaser.GameObjects.Image;
  private hint: Phaser.GameObjects.Text;
  private buttons: Button[];
  private potion: Phaser.GameObjects.Image | null = null;
  private shownLife = 1;
  private shownBoss = 1;
  private finger: { id: number; x: number; y: number; toX: number; toY: number } | null = null;
  private bagLeft = 0;
  private time = 0;
  private drawnFor = '';
  private wave = -1;

  constructor(private scene: Phaser.Scene, bossName: string, hint: string, onHome: () => void, onPause: () => void) {
    const { width, height } = scene.scale;
    const shade = scene.add.graphics();
    shade.fillGradientStyle(C.ink, C.ink, C.ink, C.ink, 0.8, 0.8, 0, 0).fillRect(-40, -40, width + 80, 210);
    this.ring = piece(scene, 0, 0, 'stick');
    this.way = piece(scene, 0, 0, 'way').setOrigin(0, 0.5);
    this.knob = piece(scene, 0, 0, 'knob');
    this.lost = scene.add.graphics();
    this.lostBoss = scene.add.graphics();
    const fill = (y: number, name: 'fill-life' | 'fill-boss') => piece(scene, 0, y, name).setOrigin(0, 0.5);
    this.lifeFill = fill(LIFE_Y, 'fill-life');
    this.bossFill = fill(BOSS_Y, 'fill-boss');
    this.lifeTip = piece(scene, 0, LIFE_Y, 'tip').setBlendMode('ADD');
    this.bossTip = piece(scene, 0, BOSS_Y, 'tip').setBlendMode('ADD');
    this.rail = piece(scene, MID, 23, 'rail');
    this.floorText = txt(scene, 92, 206, '', 26, INK.cream, { weight: 700, stroke: true });
    this.life = txt(scene, MID, LIFE_Y, '', 22, INK.white, { weight: 700, stroke: true });
    this.boss = txt(scene, MID, BOSS_Y, bossName, 22, INK.white, { weight: 700, stroke: true });
    this.bag = txt(scene, 0, 0, '0', 28, INK.gold, { weight: 700, origin: [0, 0.5] }).setPosition(84, 146);
    this.icon = scene.add.image(BAG.x, BAG.y - 2, scene.textures.exists('ui-ico-stock') ? 'ui-ico-stock' : 'fx-dot').setDisplaySize(54, 54);
    this.hint = txt(scene, width / 2, height * 0.845, hint, 34, INK.white, { weight: 700, stroke: true, wrap: 620 }).setVisible(!!hint);
    this.buttons = [
      button(scene, 100, 60, 176, t('hunt.home'), onHome, { h: 92, style: 'wood', size: 28 }),
      button(scene, 660, 60, 92, '', onPause, { h: 92, style: 'wood' }),
    ];
    this.buttons[1].add(piece(scene, 0, -3, 'pause'));
    this.bossParts = scene.add.container(0, 0, [piece(scene, MID, BOSS_Y, 'gauge-back'), this.bossFill, this.lostBoss, this.bossTip, piece(scene, MID, BOSS_Y, 'gauge-boss'), piece(scene, MID - GAUGE.half * SHOWN - 16, BOSS_Y - 4, 'skull', 0.62), this.boss]).setVisible(false);
    this.root = scene.add.container(0, 0, [
      shade, this.ring, this.way, this.knob, plate(scene, 92, 146, 150, 58, 'slot'), this.icon, this.bag,
      plate(scene, 92, 206, 150, 46, 'slot'), this.floorText, this.rail, piece(scene, MID, LIFE_Y, 'gauge-back'), this.lifeFill, this.lost, this.lifeTip,
      piece(scene, MID, LIFE_Y, 'gauge'), this.life, this.bossParts, this.hint, ...this.buttons,
    ]).setDepth(DEPTH.bar);

    const { input } = scene;
    input.on('pointerdown', (p: Phaser.Input.Pointer, over: unknown[]) => {
      if (this.finger || over.length || p.y < HUD_H) return;
      this.finger = { id: p.id, x: p.x, y: p.y, toX: p.x, toY: p.y };
    });
    input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const f = this.finger;
      if (!f || f.id !== p.id) return;
      f.toX = p.x;
      f.toY = p.y;
      // the ring follows a thumb that goes further, so turning back answers at once
      const far = Math.hypot(p.x - f.x, p.y - f.y);
      if (far > REACH) {
        f.x = p.x - ((p.x - f.x) / far) * REACH;
        f.y = p.y - ((p.y - f.y) / far) * REACH;
      }
    });
    const up = (p: Phaser.Input.Pointer) => {
      if (this.finger?.id === p.id) this.finger = null;
    };
    input.on('pointerup', up);
    input.on('pointerupoutside', up);
    input.on('gameout', () => (this.finger = null));
  }

  /** What he brought along, under the pause button. */
  carry(supplies: readonly Supply[]): void {
    this.potion = null;
    supplies.forEach((id, i) => {
      const x = 676 - i * 66;
      const back = plate(this.scene, x, 146, 62, 62, 'slot');
      const pic = this.scene.add.image(x, 146, supplyIcon(id)).setDisplaySize(58, 58);
      this.root.add([back, pic]);
      if (id === 'potion') this.potion = pic;
    });
  }

  /** The potion is used up: a flash, and an empty place where it was. */
  drink(): void {
    const pic = this.potion;
    if (!pic) return;
    this.potion = null;
    pic.setTint(0x4a423e).setAlpha(0.55);
    const star = piece(this.scene, pic.x, pic.y, 'star', 0.4).setBlendMode('ADD').setTint(0x9cff8a).setDepth(DEPTH.bar + 1);
    const ghost = this.scene.add.image(pic.x, pic.y, pic.texture.key).setDisplaySize(58, 58).setDepth(DEPTH.bar + 1);
    this.scene.tweens.add({ targets: star, scale: 1.9, alpha: 0, angle: 90, duration: 520, onComplete: () => star.destroy() });
    this.scene.tweens.add({ targets: ghost, scale: ghost.scale * 2.4, alpha: 0, duration: 520, ease: 'Quad.easeOut', onComplete: () => ghost.destroy() });
  }

  /** The stick on the ground: he walks where the thumb points on the screen. */
  steer(out: { dx: number; dy: number }): void {
    const f = this.finger;
    out.dx = out.dy = 0;
    if (!f || !this.scene.input.enabled) return;
    const [x, y] = [f.toX - f.x, f.toY - f.y];
    const far = Math.hypot(x, y);
    if (far < 8) return;
    const push = Math.min(1, far / (REACH * 0.7));
    const [gx, gy] = [x, y / HUNT.tilt];
    const long = Math.hypot(gx, gy);
    out.dx = (gx / long) * push;
    out.dy = (gy / long) * push;
    if (this.hint.visible && far > 30) this.hint.setVisible(false);
  }

  release(): void {
    this.finger = null;
  }

  gained(count: number): void {
    this.bag.setText(String(count));
    this.bagLeft = 0.2;
  }

  /** A found piece flies from x,y into the bag. */
  fly(x: number, y: number, key: string): void {
    if (calm()) return;
    const pic = this.scene.add.image(x, y, key).setDepth(DEPTH.bar + 1);
    const size = 62 / Math.max(pic.width, pic.height);
    pic.setScale(size);
    this.scene.tweens.add({ targets: pic, x: BAG.x, duration: 430, ease: 'Quad.easeIn' });
    this.scene.tweens.add({
      targets: pic, y: BAG.y, scale: size * 0.55, angle: 300, duration: 430, ease: 'Sine.easeInOut',
      onComplete: () => {
        pic.destroy();
        const star = piece(this.scene, BAG.x, BAG.y, 'star', 0.4).setBlendMode('ADD').setDepth(DEPTH.bar + 1);
        this.scene.tweens.add({ targets: star, scale: 1.3, alpha: 0, angle: 60, duration: 230, onComplete: () => star.destroy() });
      },
    });
  }

  setButtons(on: boolean): void {
    for (const b of this.buttons) b.setVisible(on);
  }

  update(run: HuntRun, dt: number): void {
    this.time += dt;
    this.bagLeft = Math.max(0, this.bagLeft - dt);
    this.bag.setScale(1 + this.bagLeft * 2.5);
    this.icon.setAngle(Math.sin(this.time * 50) * this.bagLeft * 60);
    const life = run.hero.hp / HUNT.life;
    const boss = run.mobs.find(m => m.is === 'boss');
    const bossLife = boss ? Math.max(0, boss.hp / boss.max) : 0;
    this.shownLife += (life - this.shownLife) * Math.min(1, dt * 6);
    this.shownBoss = boss ? this.shownBoss + (bossLife - this.shownBoss) * Math.min(1, dt * 6) : 1;
    if (run.floor !== this.floor) this.lay(run.floor);
    if (run.wave !== this.wave) this.count((this.wave = run.wave), onBoss(run));
    const low = life < 0.3;
    this.lifeFill.setFrame(low ? 'fill-low' : 'fill-life');
    this.pour(this.lifeFill, life, this.lifeTip, low ? 90 : 34);
    this.life.setScale(low ? 1.08 + 0.1 * Math.sin(this.time * 14) : 1);
    if (boss) this.pour(this.bossFill, bossLife, this.bossTip, boss.angry ? 120 : 40);
    this.bossParts.setVisible(!!boss);
    // words and the pale part only when they have moved
    const key = [life, this.shownLife.toFixed(3), bossLife.toFixed(4), this.shownBoss.toFixed(3)].join();
    if (key !== this.drawnFor) {
      this.drawnFor = key;
      this.draw(life, boss ? bossLife : -1);
      this.life.setText(`${Math.ceil(run.hero.hp)} / ${HUNT.life}`);
    }
    this.drawStick();
  }

  /** The first `k` of a gauge, its light flowing. */
  private pour(img: Phaser.GameObjects.Image, k: number, tip: Phaser.GameObjects.Image, speed: number): void {
    const wide = GAUGE.half * 2 * k;
    const at = Math.floor((this.time * speed) % GAUGE.half);
    img.setCrop(GAUGE.half - at, 0, wide, GAUGE.high * 2);
    img.x = MID - (GAUGE.half + GAUGE.half - at) * SHOWN;
    tip.setVisible(k > 0.02).setPosition(MID + (wide - GAUGE.half) * SHOWN, img.y).setAlpha(0.75 + 0.25 * Math.sin(this.time * 13));
  }

  private draw(life: number, boss: number): void {
    // what was just lost stays for a moment, pale
    const left = MID - GAUGE.half * SHOWN;
    const gap = (g: Phaser.GameObjects.Graphics, y: number, k: number, slow: number) => {
      g.clear();
      if (slow > k) g.fillStyle(0xfff0d0).fillRect(left + GAUGE.half * 2 * SHOWN * k, y - GAUGE.high * SHOWN, GAUGE.half * 2 * SHOWN * (slow - k), GAUGE.high * 2 * SHOWN);
    };
    gap(this.lost, LIFE_Y, life, this.shownLife);
    if (boss >= 0) gap(this.lostBoss, BOSS_Y, boss, this.shownBoss);
  }

  /** One pip for each wave of the floor, a skull for the boss. */
  private lay(floor: number): void {
    this.floor = floor;
    this.wave = -1;
    this.floorText.setText(t('hunt.floor.of', { n: floor, max: FLOORS }));
    this.bossFloor = !!HUNT.floors[floor - 1].boss;
    for (const pip of this.pips) pip.destroy();
    const n = wavesOf(floor);
    this.pips = Array.from({ length: n }, (_, i) => {
      const skull = this.bossFloor && i + 1 === n;
      return piece(this.scene, MID + (i - (n - 1) / 2) * 46, skull ? 21 : 23, skull ? 'skull' : 'pip');
    });
    const at = this.root.getIndex(this.rail) + 1;
    this.pips.forEach((pip, i) => this.root.addAt(pip, at + i));
  }

  private count(wave: number, boss: boolean): void {
    this.pips.forEach((pip, i) => {
      if (this.bossFloor && i + 1 === this.pips.length) pip.setTint(boss ? 0xffffff : 0x8a7f7a).setScale(boss ? 0.5 : 0.4);
      else pip.setFrame(i + 1 < wave ? 'pip-done' : i + 1 === wave ? 'pip-now' : 'pip').setScale(i + 1 === wave ? 0.74 : 0.56);
    });
  }

  private drawStick(): void {
    const { width, height } = this.scene.scale;
    const f = this.finger;
    const [x, y] = f ? [f.x, f.y] : [width / 2, height * 0.925];
    // with no thumb on it the knob shows what to do, until it has been done
    const sway = !f && this.hint.visible ? Math.sin(this.time * 2.6) * 44 : 0;
    const [kx, ky] = f ? [f.toX, f.toY] : [x + sway, y];
    const a = f ? 1 : this.hint.visible ? 0.9 : 0.5;
    const far = Math.hypot(kx - x, ky - y);
    this.ring.setPosition(x, y).setAlpha(a * 0.92);
    this.knob.setPosition(kx, ky).setAlpha(a).setScale(f ? 0.74 : SHOWN);
    this.way.setVisible(far > 14).setPosition(x, y).setRotation(Math.atan2(ky - y, kx - x)).setAlpha(a * Math.min(1, far / 45));
  }
}
