import { loadRoom, shopRoom } from '../view/shopRoom';
import Phaser from 'phaser';
import { EXPEDITION, TUTORIAL } from '../core/config';
import { material } from '../core/data';
import { collectReturn, lootOffer, setTutorial } from '../core/game';
import type { Return } from '../core/types';
import { t } from '../i18n';
import { act, getState } from '../store';
import { TIER_COLOR as TIER, art, fit, lazyArt, portraitKey, thumb } from '../view/art';
import { EASE } from '../view/fx/Timeline';
import { scrollList } from '../view/list';
import { ADVENTURERS } from '../view/poses';
import { takeData } from '../view/sceneData';
import { buyAll, discardAll, findReturn, gains, lootTier, mainReturn, weaponTitle } from '../view/shopLogic';
import { duck, music, sfx } from '../view/sound';
import { INK, button, coinBar, drawPanel, fitText, onShutdown, panel, plate, txt, type Button } from '../view/ui';
import { ReturnStage, flying } from './return/stage';

const GRAND_TIER = 4;
const FAST = 12; // how much a tap speeds up the beat that is playing
const ARM_MS = 400; // buttons ignore the finger that was tapping the scene along

/** One moment of the scene: `run` starts it, `ms` is how long it plays, `hold` the pause after. */
interface Beat { ms: number; hold?: number; minTap?: number; run(): void }

interface Loot { id: string; price: number; box: Phaser.GameObjects.Container; price$: Phaser.GameObjects.Text }

/**
 * The reveal. Nothing on screen before it says how the trip went: every return gets the same knock, the same
 * door, the same black shape (drawn from the unhurt picture) for the same second.
 */
export class ReturnScene extends Phaser.Scene {
  private rest = false;
  private entry!: Return;
  private beats: Beat[] = [];
  private beat = 0;
  private began = 0;
  private holding = false;
  private hint: Phaser.GameObjects.Text | null = null;
  private done = false;

  // the stage
  private stage: ReturnStage | null = null;
  private last = 0;
  private rate = 1;
  private left = 0; // of the beat that is playing, in the picture's own time
  private loot: Loot[] = [];
  private buttons: Button[] = [];
  private armedAt = 0;

  constructor() {
    super('Return');
  }

  init(data: { rest?: boolean }): void {
    this.rest = !!takeData(data).rest;
  }

  preload(): void {
    loadRoom(this);
  }

  create(): void {
    this.tweens.timeScale = 1;
    this.beats = [];
    this.beat = -1;
    this.holding = false;
    this.done = false;
    this.hint = null;
    this.stage = null;
    this.loot = [];
    music('shop');
    onShutdown(this, () => {
      this.stage?.clear();
      this.stage = null;
      this.tweens.timeScale = 1;
      this.input.removeAllListeners();
      duck(1);
    });

    const { returned } = getState();
    if (!returned.length) return void this.scene.start('Shop');
    if (this.rest) {
      shopRoom(this, 0.84);
      coinBar(this);
      return this.drawRest(returned.slice());
    }

    this.entry = returned[mainReturn(returned)];
    // the knock and the walk in use what boot loads: time for the pictures to come, and none is waited for
    const look = this.entry.adventurer.look;
    lazyArt(this, [ADVENTURERS[look]!.win.key, ADVENTURERS[look]!.win.fist.key, ADVENTURERS[look]!.hurt.key]);
    this.load.start();
    this.stage = new ReturnStage(this, this.entry);
    coinBar(this);
    this.hint = txt(this, this.scale.width / 2, this.scale.height - 56, `${t('intro.next')}  ▸`, 24, INK.dim).setDepth(5);
    this.tweens.add({ targets: this.hint, alpha: 0.3, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.last = performance.now();
    this.build();
    this.input.on('pointerdown', (_p: unknown, over: unknown[]) => {
      if (!over.length) this.tap();
    });
    this.play(0);
  }

  // ---- the beat runner ----

  update(): void {
    const { stage } = this;
    if (!stage) return;
    const now = performance.now();
    const dt = Math.min(50, now - this.last);
    this.last = now;
    // sped up it runs in small steps, so nothing is jumped over
    const steps = this.rate > 1 ? 4 : 1;
    for (let i = 0; i < steps; i++) {
      const seen = stage.update((dt * this.rate) / steps);
      if (this.beat < 0 || this.beat >= this.beats.length) continue;
      if (this.holding) {
        if (this.beat + 1 < this.beats.length && now - this.began >= (this.beats[this.beat].hold ?? 250)) this.play(this.beat + 1);
      } else if ((this.left -= seen) <= 0) {
        this.rate = 1;
        this.holding = true;
        this.began = now;
        break;
      }
    }
    this.tweens.timeScale *= this.rate;
  }

  private play(i: number): void {
    this.rate = 1;
    this.beat = i;
    this.began = performance.now();
    this.holding = false;
    this.left = this.beats[i].ms;
    this.beats[i].run();
  }

  /** Finishes the beat that is playing; in the pause after it, moves on. Never past anything unplayed. */
  private tap(): void {
    if (this.done || this.beat >= this.beats.length) return;
    const since = performance.now() - this.began;
    if (this.holding) {
      if (this.beat + 1 >= this.beats.length || since < 120) return;
      this.play(this.beat + 1);
    } else if (since >= (this.beats[this.beat].minTap ?? 80)) {
      this.rate = FAST;
    }
  }

  private build(): void {
    const { trip, adventurer: a } = this.entry;
    const stage = this.stage!;
    this.beats.push({ ms: 780, hold: 0, run: () => stage.knock() });
    this.beats.push({
      ms: 980, hold: 0, minTap: 450, run: () => {
        duck(0.06, 0.5);
        stage.approach();
      },
    });
    if (trip.lost) {
      this.beats.push(
        { ms: 2300, hold: 500, run: () => this.revealLost() },
        { ms: 1500, hold: 300, run: () => this.showCarried() },
        { ms: 500, hold: 300, run: () => this.showTrips() },
      );
    } else if (trip.success) {
      const big = lootTier(this.entry) >= GRAND_TIER || a.weapon?.quality === 'masterpiece';
      this.beats.push({ ms: big && !stage.fx.calm ? 1400 : 810, hold: big ? 160 : 300, run: () => this.revealSafe(big) });
      const items = lootOffer(getState(), findReturn(getState(), this.entry)).items;
      if (items.length) {
        this.beats.push({ ms: 320, hold: 40, run: () => stage.dropBag() });
        items.forEach((item, i) => {
          const grand = material(item.id).tier >= GRAND_TIER;
          this.beats.push({ ms: grand ? 1500 : 390, hold: grand ? 200 : 30, run: () => this.popLoot(item, i, items.length) });
        });
      }
      if (gains(this.entry)) this.beats.push({ ms: 760, hold: 150, run: () => this.countGains() });
    } else {
      this.beats.push({ ms: 1750, hold: 350, run: () => this.revealHurt() });
    }
    this.beats.push({ ms: 200, run: () => this.showButtons() });
  }

  // ---- reveals ----

  /** Words on the counter. Good news slams down; the rest settles without a sound. */
  private line(y: number, s: string, size: number, color: string, delay: number, weight: 400 | 600 | 700 = 600, slam = false): Phaser.GameObjects.Text {
    const text = txt(this, this.scale.width / 2, y, s, size, color, { weight, stroke: true, wrap: 660 }).setAlpha(0).setDepth(5.5);
    const { play, fx } = this.stage!;
    if (!slam) {
      play.span(delay, 420, k => text.setAlpha(Math.min(1, k * 1.4)).setPosition(text.x, y + 22 * (1 - k)).setScale(1.05 - 0.05 * k), EASE.out);
      return text;
    }
    play.span(delay, 100, k => text.setAlpha(Math.min(1, k * 2)).setScale(1.9 - 0.98 * k), EASE.fall);
    play.span(delay + 101, 110, k => text.setScale(0.92 + 0.08 * k), EASE.back);
    play.show(delay + 100, () => {
      fx.shake(size / 14);
      fx.puffs(text.x, y + size * 0.4, 3, 0xe0c090, { width: text.width * 0.8, up: 14, out: 200, size: 0.34, life: 300, alpha: 0.4 });
    });
    return text;
  }

  private nameBlock(sentence: string, color: string, delay: number, slam = false): void {
    const { adventurer: a, trip } = this.entry;
    const y = this.stage!.line;
    const gap = slam ? 80 : 160;
    this.line(y + 36, a.name, 50, INK.gold, delay, 700, slam);
    this.line(y + 77, `${t(`race.${a.look}`)} · ${t('ret.level', { n: gains(this.entry)?.from ?? a.level })}`, 26, INK.dim, delay + gap, 400);
    this.line(y + 113, sentence, 32, color, delay + gap * 2, 600, slam);
    if (trip.breaks && !trip.lost) this.line(y + 146, t('ret.broke'), 26, INK.red, delay + gap * 3);
  }

  private revealSafe(big: boolean): void {
    duck(0.35, 0.2);
    this.time.delayedCall(2200, () => duck(1, 1.5));
    const words = this.stage!.win(big, this.entry.adventurer.name);
    this.nameBlock(t('ret.safe', { dungeon: t(`dungeon.${this.entry.trip.dungeon}`) }), INK.green, words, true);
  }

  private revealHurt(): void {
    this.time.delayedCall(2500, () => duck(0.6, 2));
    const stage = this.stage!;
    stage.hurt();
    this.nameBlock(t('ret.hurt', { dungeon: t(`dungeon.${this.entry.trip.dungeon}`) }), '#ffc59a', 760);
    const y = this.scale.height - 310;
    stage.play.at(1180, () => {
      const w = this.entry.adventurer.weapon;
      if (!w) return this.entry.trip.breaks ? stage.pieces(y) : undefined;
      stage.lay(y, false);
      this.line(y + 74, weaponTitle(getState(), w), 28, INK.cream, 220);
    });
  }

  /** No fanfare: the shape comes apart into small lights, and the doorway is empty. */
  private revealLost(): void {
    this.stage!.lost();
    this.nameBlock(t('ret.lost', { dungeon: t(`dungeon.${this.entry.trip.dungeon}`) }), '#c9d6f2', 1300);
  }

  private showCarried(): void {
    const y = this.scale.height - 318;
    const w = this.entry.adventurer.weapon;
    if (!w) return;
    this.stage!.lay(y, true);
    this.stage!.ember(y);
    this.line(y + 74, `${t('ret.carried')} · ${weaponTitle(getState(), w)}`, 30, INK.cream, 260);
  }

  private showTrips(): void {
    const { wins, fails } = this.entry.adventurer;
    this.line(this.scale.height - 196, t('ret.trips', { n: wins + fails + 1 }), 32, '#c9d6f2', 0, 400);
  }

  // ---- loot ----

  private popLoot(item: { id: string; price: number }, i: number, n: number): void {
    const { width, height } = this.scale;
    const tier = material(item.id).tier;
    const color = TIER[tier - 1];
    const plate = this.add.graphics();
    drawPanel(plate, 160, 178, 'dark', 20);
    plate.lineStyle(tier >= 3 ? 6 : 4, color).strokeRoundedRect(-80, -89, 160, 178, 20);
    const glow = this.add.image(0, -30, 'fx-dot').setDisplaySize(170 + tier * 14, 170 + tier * 14).setTint(color).setAlpha(0.3 + tier * 0.08).setBlendMode('ADD');
    const price = txt(this, 0, 68, item.price ? t('ret.price', { n: item.price }) : t('ret.free'), 26, item.price ? INK.gold : INK.green, { weight: 700 });
    const box = this.add.container(width / 2 + (i - (n - 1) / 2) * 172, height - 318, [
      plate, glow, fit(this.add.image(0, -30, art(`mat-${item.id}`)), 100, 92), txt(this, 0, 34, t(`mat.${item.id}`), 26, INK.cream, { weight: 600 }), price,
    ]).setDepth(5).setVisible(false);
    this.loot.push({ id: item.id, price: item.price, box, price$: price });
    const stage = this.stage!;
    const last = i === n - 1;
    if (tier >= GRAND_TIER) stage.tossGrand(flying(this, item.id), box, color, tier, last);
    else stage.toss(flying(this, item.id), box, color, tier, last);
  }

  // ---- what it did to them ----

  /** Bond on the left, level on the right, and under each what this trip added. */
  private countGains(): void {
    const g = gains(this.entry)!;
    const { play, fx } = this.stage!;
    const mid = this.scale.width / 2;
    const top = this.scale.height - 184;
    const y = top - 16;
    const under = top + 22;
    const board = plate(this, mid, top, 692, 82, 'dark').setDepth(5.4).setAlpha(0);
    const gem = this.add.image(mid, top, 'ui-ico-gem').setDisplaySize(44, 44).setDepth(5.45).setAlpha(0);
    play.span(0, 160, k => {
      board.setAlpha(k);
      gem.setAlpha(k);
    });
    const left = 184;
    const right = 536;
    const before = g.heartUp ? g.heart - 1 : g.heart;
    const bond = g.bond ? t('ret.bond', { n: g.bond }) : t(g.heart < EXPEDITION.maxHearts ? 'ret.hearts' : 'ret.hearts.full');
    this.line(under, bond, 22, g.bond ? '#ffb0c0' : INK.dim, 120, 600).setX(left);
    for (let i = 0; i < EXPEDITION.maxHearts; i++) {
      const heart = txt(this, left + (i - (EXPEDITION.maxHearts - 1) / 2) * 44, y, i < before ? '♥' : '♡', 38, i < before ? INK.red : INK.dim, { stroke: true }).setDepth(5.5).setScale(0);
      play.span(i * 28, 130, k => heart.setScale(k), EASE.back);
      if (i !== before || !g.heartUp) continue;
      play.at(250, () => heart.setText('♥').setColor(INK.red).setDepth(5.6));
      play.span(251, 90, k => heart.setScale(3 - 2.25 * k), EASE.fall);
      play.span(342, 190, k => heart.setScale(0.75 + 0.25 * k), EASE.back);
      play.show(340, () => {
        sfx('tap');
        this.stage!.cheer();
        fx.shake(6);
        fx.shockRing(heart.x, heart.y, 110, 0xff6a70, { life: 280 });
        fx.sparks(heart.x, heart.y, 16, { core: 0xffe0e0, hot: 0xff6a70, mid: 0xd83a4a, deep: 0x401018 }, { spread: 360, speed: 480, size: 0.4, gravity: 300, life: 360 });
      });
    }
    // alone on its side, the level stands in the middle of the board's height
    const at = g.xp ? y : top;
    const level = this.line(at, t('ret.level', { n: g.from }), 32, INK.cream, 0, 700).setX(right);
    if (g.xp) this.line(under, t('ret.xp', { n: g.xp }), 22, '#aee8ff', 200, 600).setX(right);
    if (!g.levelUp) return;
    play.at(480, () => level.setText(t('ret.level.up', { from: g.from, to: g.level })).setColor(INK.gold));
    play.span(481, 90, k => level.setScale(2.1 - 1.25 * k), EASE.fall);
    play.span(572, 170, k => level.setScale(0.85 + 0.15 * k), EASE.back);
    play.show(570, () => {
      sfx('levelup');
      this.stage!.cheer();
      fx.shake(9);
      fx.shockRing(right, at, 210, 0xffd35a, { squash: 0.45, life: 340 });
      fx.sparks(right, at, 22, { core: 0xffffff, hot: 0xffd35a, mid: 0xe08a20, deep: 0x40200a }, { angle: -90, spread: 200, speed: 760, size: 0.5, gravity: 700, life: 460 });
    });
  }

  // ---- the decision ----

  private showButtons(): void {
    const { width, height } = this.scale;
    this.hint?.destroy();
    const y = height - 84;
    const { trip } = this.entry;
    const all: Button[] = [];
    if (trip.success && this.loot.length) {
      const offer = lootOffer(getState(), findReturn(getState(), this.entry));
      this.loot.forEach((item, i) => {
        if (i < offer.affordable) return;
        item.box.setAlpha(0.45);
        item.price$.setColor(INK.red);
      });
      const { total, affordable } = offer;
      const count = offer.items.length;
      const label = !affordable ? t('ret.buy.none')
        : affordable < count ? t('ret.buy.part', { n: affordable, all: count, total })
        : total ? t('ret.buy', { total }) : t('ret.buy.free');
      all.push(
        button(this, 252, y, 440, label, () => this.decide(true), { h: 112, size: affordable && affordable < count ? 32 : 36, enabled: affordable > 0 }),
        button(this, 600, y, 208, t('ret.let'), () => this.decide(false), { h: 112, style: 'wood' }),
      );
    } else {
      const label = t(trip.lost ? 'ret.remember' : trip.success ? 'common.ok' : 'ret.rest');
      all.push(button(this, width / 2, y, 440, label, () => this.decide(false), { h: 112, style: trip.lost ? 'wood' : 'gold' }));
    }
    for (const b of all) {
      b.setDepth(8).setScale(trip.lost ? 0.94 : 0.3, trip.lost ? 0.94 : 0);
      this.tweens.add({ targets: b, scaleX: 1, scaleY: 1, duration: trip.lost ? 420 : 200, ease: trip.lost ? 'Sine.easeOut' : 'Back.easeOut' });
    }
    this.buttons = all;
    // armed a moment later, so a finger still tapping the scene along does not buy or refuse
    this.armedAt = performance.now() + ARM_MS;
  }

  private decide(buy: boolean): void {
    if (this.done || performance.now() < this.armedAt) return;
    this.done = true;
    const i = findReturn(getState(), this.entry);
    const bought = buy && i >= 0 ? lootOffer(getState(), i) : null;
    act(s => {
      const next = collectReturn(s, findReturn(s, this.entry), buy);
      return s.tutorial >= TUTORIAL.sell + 1 && s.tutorial < TUTORIAL.done ? setTutorial(next, TUTORIAL.done) : next;
    });
    for (const b of this.buttons) b.setEnabled(false);
    let wait = 120;
    if (bought?.affordable) {
      sfx('coin');
      wait = 480;
      // into the store room
      this.tweens.add({
        targets: this.loot.slice(0, bought.affordable).map(l => l.box), y: this.scale.height + 120, scale: 0.4,
        duration: 340, delay: this.tweens.stagger(50, {}), ease: 'Back.easeIn',
      });
    }
    this.time.delayedCall(wait, () => this.leave());
  }

  private leave(): void {
    if (getState().returned.length && !this.rest) this.scene.restart({ rest: true });
    else this.scene.start('Shop');
  }

  // ---- everyone else ----

  private drawRest(entries: Return[]): void {
    const { width, height } = this.scale;
    this.rest = true;
    // someone lost is told first
    const order = entries.slice().sort((a, b) => Number(b.trip.lost) - Number(a.trip.lost));
    txt(this, width / 2, 152, t('ret.rest.title'), 40, INK.gold, { weight: 700 });
    const footer = height - 92;
    const list = scrollList(this, 20, 196, 680, footer - 80 - 196);
    const ROW = 164;
    order.forEach(({ adventurer: a, trip }, i) => {
      const g = this.add.graphics();
      drawPanel(g, 668, ROW - 14, 'dark', 20);
      const face = thumb(this, -264, 0, 122, portraitKey(a.look, !trip.success && !trip.lost));
      if (trip.lost) face.setTint(0x8c9cbc).setAlpha(0.75);
      const items: Phaser.GameObjects.GameObject[] = [
        g, face,
        txt(this, -188, trip.lost ? -34 : trip.success ? -36 : -28, a.name, 34, INK.cream, { weight: 700, origin: [0, 0.5] }),
      ];
      if (trip.lost) {
        items.push(txt(this, -188, 8, t('ret.row.lost', { n: a.wins + a.fails + 1 }), 26, '#c9d6f2', { origin: [0, 0.5] }));
        if (a.weapon) items.push(txt(this, -188, 44, `${t('ret.carried')} · ${weaponTitle(getState(), a.weapon)}`, 24, INK.dim, { origin: [0, 0.5] }));
      } else {
        const g = gains({ adventurer: a, trip });
        items.push(txt(this, -188, g ? 8 : 22, t(trip.success ? 'ret.row.safe' : 'ret.row.hurt'), 28, trip.success ? INK.green : '#ffc59a', { weight: 600, origin: [0, 0.5] }));
        if (g) {
          const added = [
            g.levelUp ? t('ret.level.up', { from: g.from, to: g.level }) : t('ret.level', { n: g.level }),
            g.xp ? t('ret.xp', { n: g.xp }) : '',
            g.bond ? t('ret.bond', { n: g.bond }) : '',
          ].filter(Boolean).join(' · ');
          items.push(fitText(txt(this, -188, 46, added, 22, g.levelUp ? INK.gold : INK.dim, { weight: g.levelUp ? 700 : 400, origin: [0, 0.5] }), 500));
        }
        trip.loot.forEach((id, k) => {
          const x = 292 - (trip.loot.length - 1 - k) * 72;
          items.push(
            this.add.image(x, 0, 'fx-dot').setDisplaySize(96, 96).setTint(TIER[material(id).tier - 1]).setAlpha(0.55),
            fit(this.add.image(x, 0, art(`mat-${id}`)), 62),
          );
        });
      }
      list.content.add(this.add.container(340, i * ROW + ROW / 2, items).setData('h', ROW));
    });
    list.fill(order.length * ROW);
    if (order.some(e => e.trip.lost)) sfx('farewell');
    else sfx('success');

    const finish = (change: Parameters<typeof act>[0], coins: boolean) => {
      if (this.done) return;
      this.done = true;
      act(change);
      if (coins) sfx('coin');
      this.time.delayedCall(coins ? 350 : 80, () => this.scene.start('Shop'));
    };
    const preview = buyAll(getState(), entries);
    panel(this, width / 2, footer, 700, 144, 'wood');
    if (!preview.count) {
      button(this, width / 2, footer, 420, t('ret.all.none'), () => finish(s => discardAll(s, entries), false), { h: 108 });
      return;
    }
    const label = !preview.bought ? t('ret.buy.none')
      : preview.bought < preview.count ? t('ret.all.part', { n: preview.bought, all: preview.count, total: preview.total })
      : preview.total ? t('ret.all', { total: preview.total }) : t('ret.buy.free');
    button(this, 258, footer, 452, label, () => finish(s => buyAll(s, entries).state, true), { h: 108, size: 32, enabled: preview.bought > 0 });
    button(this, 600, footer, 200, t('ret.all.skip'), () => finish(s => discardAll(s, entries), false), { h: 108, style: 'wood' });
  }
}
