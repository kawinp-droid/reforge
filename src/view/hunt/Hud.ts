import Phaser from 'phaser';
import { HUNT } from '../../core/config';
import { onBoss } from '../../core/hunt';
import { FLOORS } from '../../core/hunting';
import type { HuntRun } from '../../core/hunt';
import type { Supply } from '../../core/types';
import { t } from '../../i18n';
import { C, DEPTH, INK, type Button, button, calm, plate, txt } from '../ui';
import { paint } from '../fx/textures';
import { GAUGE } from './atlas';
import { MiniMap } from './MiniMap';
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
/** The roll button's radius. */
const ROLL = 66;
/** Seconds a wish to roll still counts: a tap a little early is not lost. */
const WISH = 0.3;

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
  private packs = '';
  private map: MiniMap;
  private roll: Phaser.GameObjects.Container;
  private rollFace: Phaser.GameObjects.Image;
  private rollLoad: Phaser.GameObjects.Graphics;
  private rollCool = 0;
  private wish = 0;
  private guide: Phaser.GameObjects.Container;
  private guideWay: Phaser.GameObjects.Image;
  private guideSkull: Phaser.GameObjects.Image;
  /** What he has been shown: first the walk, then the roll. */
  private lesson: 'walk' | 'wait' | 'roll' | 'done';
  private lessonFor = 0;
  /** All but the pause button, which stays through the scene of the lair. */
  private glass: Phaser.GameObjects.Container;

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
    this.hint = txt(scene, width / 2, height * 0.72, hint, 34, INK.white, { weight: 700, stroke: true, wrap: 620 }).setVisible(!!hint);
    this.buttons = [
      button(scene, 100, 60, 176, t('hunt.home'), onHome, { h: 92, style: 'wood', size: 28 }),
      button(scene, 660, 60, 92, '', onPause, { h: 92, style: 'wood' }),
    ];
    this.buttons[1].add(piece(scene, 0, -3, 'pause'));
    this.bossParts = scene.add.container(0, 0, [piece(scene, MID, BOSS_Y, 'gauge-back'), this.bossFill, this.lostBoss, this.bossTip, piece(scene, MID, BOSS_Y, 'gauge-boss'), piece(scene, MID - GAUGE.half * SHOWN - 16, BOSS_Y - 4, 'skull', 0.62), this.boss]).setVisible(false);
    this.lesson = hint ? 'walk' : 'done';
    this.map = new MiniMap(scene, 632, 266);
    const face = scene.add.graphics();
    face.fillStyle(C.ink, 0.9).fillCircle(0, 4, ROLL + 6).fillStyle(0x5a3418).fillCircle(0, 0, ROLL + 2).fillStyle(0xe0a040).fillCircle(0, 0, ROLL - 3).fillStyle(0x3a2030).fillCircle(0, 0, ROLL - 9);
    this.rollFace = scene.add.image(0, -8, rollPic(scene)).setScale(0.5);
    this.rollLoad = scene.add.graphics();
    const area = scene.add.zone(0, 0, ROLL * 2 + 24, ROLL * 2 + 24).setInteractive();
    area.on('pointerdown', () => {
      this.wish = WISH;
      if (!calm()) scene.tweens.add({ targets: this.roll, scale: { from: 0.88, to: 1 }, duration: 160, ease: 'Back.easeOut' });
    });
    this.roll = scene.add.container(width - 100, height - 250, [face, this.rollFace, this.rollLoad, txt(scene, 0, ROLL - 14, t('hunt.roll'), 26, INK.white, { weight: 700, stroke: true }), area]);
    this.guideWay = scene.add.image(0, 0, guidePic(scene)).setScale(0.62);
    this.guideSkull = piece(scene, 0, 0, 'skull', 0.6);
    this.guide = scene.add.container(0, 0, [this.guideWay, this.guideSkull]).setVisible(false);
    this.glass = scene.add.container(0, 0, [
      shade, this.guide, this.ring, this.way, this.knob, plate(scene, 92, 146, 150, 58, 'slot'), this.icon, this.bag,
      plate(scene, 92, 206, 150, 46, 'slot'), this.floorText, this.rail, piece(scene, MID, LIFE_Y, 'gauge-back'), this.lifeFill, this.lost, this.lifeTip,
      piece(scene, MID, LIFE_Y, 'gauge'), this.life, this.bossParts, ...this.map.parts, this.hint, this.roll, this.buttons[0],
    ]);
    this.root = scene.add.container(0, 0, [this.glass, this.buttons[1]]).setDepth(DEPTH.bar);

    const { input } = scene;
    // a thumb on the stick, another on the roll
    if (input.manager.pointersTotal < 4) input.addPointer(4 - input.manager.pointersTotal);
    input.on('pointerdown', (p: Phaser.Input.Pointer, over: unknown[]) => {
      if (over.length || p.y < HUD_H) return;
      // a tap of a second finger anywhere rolls
      if (this.finger) {
        if (this.finger.id !== p.id) this.wish = WISH;
        return;
      }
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
      this.glass.add([back, pic]);
      if (id === 'potion') this.potion = pic;
    });
  }

  /** The potion is used up: a flash, and an empty place where it was. */
  drink(): void {
    const pic = this.potion;
    if (!pic) return;
    this.potion = null;
    pic.setTint(0x4a423e).setAlpha(0.55);
    const star = piece(this.scene, pic.x, pic.y, 'star', 0.4).setBlendMode('ADD').setTint(0x9cff8a).setScrollFactor(0).setDepth(DEPTH.bar + 1);
    const ghost = this.scene.add.image(pic.x, pic.y, pic.texture.key).setDisplaySize(58, 58).setScrollFactor(0).setDepth(DEPTH.bar + 1);
    this.scene.tweens.add({ targets: star, scale: 1.9, alpha: 0, angle: 90, duration: 520, onComplete: () => star.destroy() });
    this.scene.tweens.add({ targets: ghost, scale: ghost.scale * 2.4, alpha: 0, duration: 520, ease: 'Quad.easeOut', onComplete: () => ghost.destroy() });
  }

  /** The stick on the ground: he walks where the thumb points on the screen. */
  steer(out: { dx: number; dy: number; roll?: boolean }): void {
    const f = this.finger;
    out.dx = out.dy = 0;
    out.roll = this.wish > 0 && this.rollCool <= 0;
    if (out.roll) {
      this.wish = 0;
      if (this.lesson !== 'walk') this.teach('done');
    }
    if (!f || !this.scene.input.enabled) return;
    const [x, y] = [f.toX - f.x, f.toY - f.y];
    const far = Math.hypot(x, y);
    if (far < 8) return;
    const push = Math.min(1, far / (REACH * 0.7));
    const [gx, gy] = [x, y / HUNT.tilt];
    const long = Math.hypot(gx, gy);
    out.dx = (gx / long) * push;
    out.dy = (gy / long) * push;
    if (this.lesson === 'walk' && far > 30) this.teach('wait');
  }

  release(): void {
    this.finger = null;
    this.wish = 0;
  }

  private teach(next: 'wait' | 'roll' | 'done'): void {
    this.lesson = next;
    this.lessonFor = 0;
    this.hint.setVisible(next === 'roll');
    if (next === 'roll') this.hint.setText(t('hunt.hint.roll'));
  }

  /** The scene of the lair: only the pause button stays. */
  cinema(on: boolean): void {
    this.glass.setVisible(!on);
    this.wish = 0;
  }

  /** The arrow at the edge of the screen: which way to go (an angle on the screen), or none. */
  lead(aim: number | null, lair: boolean): void {
    this.guide.setVisible(aim !== null);
    if (aim === null) return;
    const { width, height } = this.scene.scale;
    const [w, h] = [width / 2 - 110, height * 0.26];
    const [c, s] = [Math.cos(aim), Math.sin(aim)];
    const k = Math.min(w / Math.max(0.001, Math.abs(c)), h / Math.max(0.001, Math.abs(s))) + (calm() ? 0 : 8 * Math.sin(this.time * 6));
    this.guide.setPosition(width / 2 + c * k, height * 0.52 + s * k);
    const off = lair ? 58 : 0;
    this.guideWay.setRotation(aim).setPosition(c * off, s * off).setTint(lair ? 0xff7a48 : 0xffd23c);
    this.guideSkull.setVisible(lair);
  }

  gained(count: number): void {
    this.bag.setText(String(count));
    this.bagLeft = 0.2;
  }

  /** A found piece flies from x,y into the bag. */
  fly(x: number, y: number, key: string): void {
    if (calm()) return;
    const pic = this.scene.add.image(x, y, key).setScrollFactor(0).setDepth(DEPTH.bar + 1);
    const size = 62 / Math.max(pic.width, pic.height);
    pic.setScale(size);
    this.scene.tweens.add({ targets: pic, x: BAG.x, duration: 430, ease: 'Quad.easeIn' });
    this.scene.tweens.add({
      targets: pic, y: BAG.y, scale: size * 0.55, angle: 300, duration: 430, ease: 'Sine.easeInOut',
      onComplete: () => {
        pic.destroy();
        const star = piece(this.scene, BAG.x, BAG.y, 'star', 0.4).setBlendMode('ADD').setScrollFactor(0).setDepth(DEPTH.bar + 1);
        this.scene.tweens.add({ targets: star, scale: 1.3, alpha: 0, angle: 60, duration: 230, onComplete: () => star.destroy() });
      },
    });
  }

  setButtons(on: boolean): void {
    for (const b of [...this.buttons, this.roll]) b.setVisible(on);
  }

  update(run: HuntRun, dt: number): void {
    this.time += dt;
    this.bagLeft = Math.max(0, this.bagLeft - dt);
    this.bag.setScale(1 + this.bagLeft * 2.5);
    this.icon.setAngle(Math.sin(this.time * 50) * this.bagLeft * 60);
    const life = run.hero.hp / HUNT.life;
    // it stands in its lair from the start; its gauge comes when they meet
    const boss = onBoss(run) ? run.mobs.find(m => m.is === 'boss') : undefined;
    const bossLife = boss ? Math.max(0, boss.hp / boss.max) : 0;
    this.shownLife += (life - this.shownLife) * Math.min(1, dt * 6);
    this.shownBoss = boss ? this.shownBoss + (bossLife - this.shownBoss) * Math.min(1, dt * 6) : 1;
    if (run.floor !== this.floor) this.lay(run);
    const packs = [run.floor, run.cleared, run.sealed].join();
    if (packs !== this.packs) {
      this.packs = packs;
      this.count(run);
    }
    this.map.update(run, dt);
    this.wish = Math.max(0, this.wish - dt);
    this.load(run.hero.roll.cool);
    this.lessonFor += dt;
    if (this.lesson === 'wait' && this.lessonFor > 2.5) this.teach('roll');
    else if (this.lesson === 'roll' && this.lessonFor > 9) this.teach('done');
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

  /** One pip for each pack that opens the lair, and a skull for the lair. */
  private lay(run: HuntRun): void {
    this.floor = run.floor;
    this.packs = '';
    this.floorText.setText(t('hunt.floor.of', { n: run.floor, max: FLOORS }));
    for (const pip of this.pips) pip.destroy();
    const n = run.need + 1;
    this.pips = Array.from({ length: n }, (_, i) => piece(this.scene, MID + (i - (n - 1) / 2) * 46, i + 1 === n ? 21 : 23, i + 1 === n ? 'skull' : 'pip'));
    const at = this.glass.getIndex(this.rail) + 1;
    this.pips.forEach((pip, i) => this.glass.addAt(pip, at + i));
  }

  private count(run: HuntRun): void {
    this.pips.forEach((pip, i) => {
      if (i + 1 === this.pips.length) return void pip.setTint(run.sealed ? 0x8a7f7a : 0xffffff).setScale(run.sealed ? 0.4 : 0.52);
      const next = i === run.cleared;
      pip.setFrame(i < run.cleared ? 'pip-done' : next ? 'pip-now' : 'pip').setScale(next ? 0.74 : 0.56);
    });
  }

  /** The shade over the roll button runs out like a clock. */
  private load(cool: number): void {
    if (cool === this.rollCool) return;
    if (cool <= 0 && !calm()) this.scene.tweens.add({ targets: this.roll, scale: { from: 1.14, to: 1 }, duration: 220, ease: 'Back.easeOut' });
    this.rollCool = cool;
    const g = this.rollLoad.clear();
    this.rollFace.setAlpha(cool > 0 ? 0.55 : 1);
    if (cool <= 0) return;
    const [top, to] = [-Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - Math.min(1, cool / HUNT.roll.every))];
    g.fillStyle(0x0c0508, 0.66).slice(0, 0, ROLL - 9, to, top + Math.PI * 2, false).fillPath();
    g.lineStyle(6, 0xfff0b0, 0.95).beginPath().arc(0, 0, ROLL - 6, top, to, false).strokePath();
  }

  private drawStick(): void {
    const { width, height } = this.scene.scale;
    const f = this.finger;
    const [x, y] = f ? [f.x, f.y] : [width / 2, height * 0.925];
    // with no thumb on it the knob shows what to do, until it has been done
    const sway = !f && this.lesson === 'walk' ? Math.sin(this.time * 2.6) * 44 : 0;
    const [kx, ky] = f ? [f.toX, f.toY] : [x + sway, y];
    const a = f ? 1 : this.lesson === 'walk' ? 0.9 : 0.5;
    const far = Math.hypot(kx - x, ky - y);
    this.ring.setPosition(x, y).setAlpha(a * 0.92);
    this.knob.setPosition(kx, ky).setAlpha(a).setScale(f ? 0.74 : SHOWN);
    this.way.setVisible(far > 14).setPosition(x, y).setRotation(Math.atan2(ky - y, kx - x)).setAlpha(a * Math.min(1, far / 45));
  }
}

/** The sign for a roll: he dives through a whirl. */
function rollPic(scene: Phaser.Scene): string {
  return paint(scene, 'hunt-roll', 176, 176, (ctx, w, h) => {
    const [x, y] = [w / 2, h / 2];
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [wide, color] of [[24, '#1a0c10'], [13, '#ffe08a']] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = wide;
      for (const [from, to] of [[-2.6, 0.3], [1.15, 2.75]] as const) {
        ctx.beginPath();
        ctx.arc(x, y, 58, from, to);
        ctx.stroke();
      }
    }
    // the head of the whirl
    const [px, py] = [x + Math.cos(0.42) * 58, y + Math.sin(0.42) * 58];
    ctx.beginPath();
    ctx.moveTo(px - 26, py - 6);
    ctx.lineTo(px + 26, py - 10);
    ctx.lineTo(px - 2, py + 28);
    ctx.closePath();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#1a0c10';
    ctx.stroke();
    ctx.fillStyle = '#ffe08a';
    ctx.fill();
    // him, leaning into it, with a light rim
    const img = scene.textures.get('hunt-hero-run3').getSourceImage() as HTMLImageElement;
    const k = 128 / Math.max(img.width, img.height);
    const him = document.createElement('canvas');
    him.width = him.height = w;
    const hc = him.getContext('2d')!;
    hc.translate(x, y);
    hc.rotate(0.45);
    hc.drawImage(img, (-img.width * k) / 2, (-img.height * k) / 2, img.width * k, img.height * k);
    ctx.shadowColor = '#fff4d0';
    ctx.shadowBlur = 5;
    for (let i = 0; i < 3; i++) ctx.drawImage(him, 0, 0);
  });
}

/** A thick arrow head that reads on any ground: ink, a pale rim, its colour from the tint. */
function guidePic(scene: Phaser.Scene): string {
  return paint(scene, 'hunt-guide', 128, 128, (ctx, w, h) => {
    const [x, y] = [w / 2, h / 2];
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 44, y);
    ctx.lineTo(x - 26, y - 42);
    ctx.lineTo(x - 10, y);
    ctx.lineTo(x - 26, y + 42);
    ctx.closePath();
    ctx.lineWidth = 26;
    ctx.strokeStyle = '#1a0c08';
    ctx.stroke();
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    const g = ctx.createLinearGradient(0, y - 42, 0, y + 42);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#c08a50');
    ctx.fillStyle = g;
    ctx.fill();
  });
}
