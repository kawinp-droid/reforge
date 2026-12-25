import Phaser from 'phaser';
import { storyFirst } from '../view/story';
import { ShopHelpers, helperHeight, shopHelperKeys } from './shop/helpers';
import { takeData } from '../view/sceneData';
import type { ClockScene } from './ClockScene';
import { celebrate } from '../view/levelUp';
import { heartsOf } from '../core/expedition';
import { EXPEDITION, SHOP, TUTORIAL } from '../core/config';
import { meet, rescueReady, setTutorial, takeRescue } from '../core/game';
import type { GameState, Special } from '../core/types';
import { t } from '../i18n';
import { act, getState, onChange } from '../store';
import { VILLAGER_POSE_KEYS, advPoseKeys, art, fit, lazyArt } from '../view/art';
import type { Look } from '../view/fx/Person';
import { specialKeys } from '../view/specialLooks';
import { EASE } from '../view/fx/Timeline';
import { NAV_HEIGHT, bottomNav } from '../view/nav';
import { wishLine } from '../view/orderIcons';
import { hiddenVisitor, lineOf, mainReturn, noteState } from '../view/shopLogic';
import { music, sfx } from '../view/sound';
import { type TripList, tripList, tripsKey } from '../view/tripList';
import { C, INK, button, coinBar, enter, onShutdown, panel, plate, popup, tappable, txt } from '../view/ui';
import { type HandOver, openOrderBoard } from './OrderBoard';
import { openOrderSheet } from './OrderSheet';
import { type SellSheet, type SheetEnd, openSellSheet } from './SellSheet';
import { openSettings } from './SettingsSheet';
import { type HaggleEnd, openHaggleSheet } from './HaggleSheet';
import { type TutorialHandle, showTutorial } from './TutorialOverlay';
import { ShopStage } from './shop/stage';
import { loadRoom, shopRoom } from '../view/shopRoom';
import { drawShowcase, pointAtShowcase, showcaseKey } from './shop/showcase';
import { Greeting, greetingFor } from './shop/greeting';
import { openShowcase } from './ShowcaseSheet';
import { showcasePlaces } from '../core/shop';
import { showcaseTold } from '../view/flags';
import { PEDLAR_KEYS, type PedlarSign, pedlarHere, pedlarMedallion, pointAtPedlar, withPedlarArt } from '../view/pedlarSign';
import { openPedlar } from './PedlarSheet';

type Objects = Phaser.GameObjects.GameObject[];

/** A villager has no id: which one stands there is drawn once for each visit. */
const villagers = new WeakMap<object, number>();
const villagerOf = (v: object): number => {
  let n = villagers.get(v);
  if (!n) villagers.set(v, (n = 1 + Math.floor(Math.random() * 3)));
  return n;
};

/** Pictures still on their way after this long are done without. */
const PICTURE_WAIT_MS = 1500;

const specialOf = (v: GameState['visitor']): Special | null => (v?.haggle ? (v.kind as Special) : null);

/** Who has already been seen walking in, so that they do not walk in again each time the shop is opened. */
let greeted = '';

export class ShopScene extends Phaser.Scene {
  private dirty = true;
  private keys = { door: '', customer: '', coach: '', note: '', case: '' };
  private cases: Objects = [];
  private helpers!: ShopHelpers;
  /** Sales of the cat's that have been shown, or passed by. */
  private catSeen = { sold: 0, earned: 0 };
  /** The sign that says no one is here, and the showcase's arrow while it is up. */
  private quiet: Phaser.GameObjects.Container | null = null;
  private caseHint: Phaser.GameObjects.GameObject[] = [];
  private door: Objects = [];
  private customer: Objects = [];
  private stage!: ShopStage;
  /** The customer stands at the counter and has spoken. */
  private here = false;
  private trips: TripList | null = null;
  /** Whatever lies over the shop now: the sale sheet, a client's order, or the board. */
  private sheet: SellSheet | { destroy(): void; target?: undefined } | null = null;
  private board = false;
  private note: Objects = [];
  /** An order is being handed over: the counter is theirs until they have left. */
  private handing = false;
  /** Someone new is introducing themself. */
  private greeting: Greeting | null = null;
  /** The haggle sheet is up: it shows the customer itself, and what it did is shown here once it has closed. */
  private haggling = false;
  private coach: TutorialHandle | null = null;
  private gift: Phaser.GameObjects.Container | null = null;
  private nav!: ReturnType<typeof bottomNav>;
  private pedlar: PedlarSign | null = null;
  /** His picture is being fetched for the sign. */
  private pedlarComing = false;
  private untold: (() => void) | null = null;
  /** The name under the customer, narrowed when his sign stands beside it. */
  private nameTag: { tag: Phaser.GameObjects.Container; title: Phaser.GameObjects.Text; special: boolean } | null = null;

  constructor() {
    super('Shop');
  }

  /** The pictures of whoever is at the counter. */
  private poses(s: GameState): string[] {
    const v = s.visitor;
    if (!v) return [];
    const special = specialOf(v);
    if (special) return specialKeys(special);
    if (v.order) return advPoseKeys(v.order.look);
    const a = s.town.find(x => x.id === v.adventurerId);
    return a ? advPoseKeys(a.look) : VILLAGER_POSE_KEYS;
  }

  /** A master's story goes first: this visit makes nothing, and the shop opens after it. */
  private told = false;

  /** Something lies over the shop, or is being shown: the helpers leave the shelf alone (`view/hands.ts`). */
  get handsOn(): boolean {
    return !this.told && (!!this.sheet || !!this.greeting || this.handing || this.haggling || !!this.gift || !!this.stage?.busy);
  }

  preload(): void {
    const s = getState();
    lazyArt(this, shopHelperKeys(s));
    loadRoom(this);
    if (!hiddenVisitor(s)) lazyArt(this, this.poses(s));
    if (pedlarHere(s)) lazyArt(this, PEDLAR_KEYS);
  }

  /** `settings`: the sheet is open again, where a replay of the opening was asked for. */
  create(data: { settings?: boolean } = {}): void {
    this.told = storyFirst(this, 'Shop');
    if (this.told) return;
    this.keys = { door: '', customer: '', coach: '', note: '', case: '' };
    this.cases = [];
    this.note = [];
    this.board = false;
    this.handing = false;
    this.greeting = null;
    this.haggling = false;
    this.door = [];
    this.quiet = null;
    this.caseHint = [];
    this.customer = [];
    this.trips = null;
    this.sheet = null;
    this.coach = null;
    this.gift = null;
    this.here = false;
    this.pedlar = null;
    this.pedlarComing = false;
    this.untold = null;
    this.nameTag = null;
    music('shop');
    shopRoom(this, 0.18, getState().shopSize, 1.05); // room for a shake
    const { tripTop } = this.layout();
    this.stage = new ShopStage(this, tripTop - 180, tripTop);
    this.helpers = new ShopHelpers(this, tripTop - 180, { x: 70, y: tripTop + 28 });
    const { sold, earned } = getState().helpers.cat;
    this.catSeen = { sold, earned };
    // a tap anywhere brings what is being shown to its end
    this.input.on('pointerdown', () => this.stage.skip());
    coinBar(this, t('title.shop'));
    this.nav = bottomNav(this, 'shop');
    this.drawGear();
    this.drawTripPanel();
    this.dirty = true;
    onShutdown(this, onChange(() => (this.dirty = true)));
    this.time.addEvent({ delay: 250, loop: true, callback: () => this.trips?.tick(Date.now()) });
    this.refresh();
    enter(this, [this.door]);
    if (takeData(data).settings) openSettings(this);
  }

  update(): void {
    if (this.told) return;
    this.stage.update();
    this.greeting?.update();
    // the save is ahead of what is being shown: the rest of the shop follows when that is over
    if (this.dirty && !this.stage.busy && !this.handing && !this.haggling) this.refresh();
    this.syncPedlar();
    const pointing = !!this.untold || !!this.coach || this.caseHint.some(o => o.active);
    this.helpers.update(!!this.stage.person, !!this.sheet || !!this.gift || this.haggling, pointing);
    // the load flies over the shop, not over words
    if (this.quiet?.active) this.quiet.setVisible(!this.helpers.giving);
  }

  /** The news of what the helpers did meanwhile (ClockScene). */
  helperNote(lines: string[]): void {
    this.helpers.note(lines);
  }

  /** The cat has sold to whoever was standing here: the sale is shown as the player's own would be. */
  private catSale(s: GameState): boolean {
    const { sold, earned, last } = s.helpers.cat;
    const paid = earned - this.catSeen.earned;
    const fresh = sold > this.catSeen.sold;
    this.catSeen = { sold, earned };
    if (!fresh || !last || !this.stage.person || this.handing) return false;
    this.helpers.sold();
    this.closeDeal({ message: t('helper.sold', { name: t('helper.cat.name'), coins: paid }), sold: { weapon: last, price: paid, chance: null } });
    return true;
  }

  /** His sign beside the counter, for as long as he stays and nothing lies over the shop. */
  private syncPedlar(): void {
    const s = getState();
    if (!pedlarHere(s)) {
      if (this.pedlar) {
        this.untold?.();
        this.untold = null;
        this.pedlar.destroy();
        this.pedlar = null;
        this.fitName();
      }
      return;
    }
    const { tripTop, tripH } = this.layout();
    if (!this.pedlar) {
      if (this.pedlarComing) return;
      this.pedlarComing = true;
      withPedlarArt(this, () => {
        this.pedlarComing = false;
        if (this.pedlar || !pedlarHere(getState())) return;
        this.pedlar = pedlarMedallion(this, 636, tripTop - 76, () => this.openStall(), true);
        this.fitName();
      });
      return;
    }
    const open = !this.sheet && !this.haggling && !this.gift && !this.greeting;
    this.pedlar.setVisible(open);
    // one word from her at a time: the showcase's comes first
    if (open && !this.untold && s.tutorial >= TUTORIAL.done && (!showcasePlaces(s) || showcaseTold())) {
      this.untold = pointAtPedlar(this, this.pedlar, tripTop + tripH / 2);
    } else if (!open && this.untold) {
      this.untold();
      this.untold = null;
    }
  }

  private openStall(): void {
    if (this.sheet || this.stage.busy || this.handing || !pedlarHere(getState())) return;
    this.stage.skip();
    this.untold?.();
    this.untold = null;
    // like the board, it is about no one at the counter: it stays when they change
    this.board = true;
    this.sheet = openPedlar(this, () => {
      this.sheet = null;
      this.board = false;
      this.dirty = true;
    });
  }

  private fitName(): void {
    const name = this.nameTag;
    if (!name?.tag.scene) return;
    const { tag, title, special } = name;
    title.setScale(Math.min(1, (this.pedlar ? 350 : showcasePlaces(getState()) > 0 ? 380 : 600) / title.width));
    tag.list[0]!.destroy();
    tag.addAt(plate(this, 0, 0, title.displayWidth + 60, special ? 56 : 50, special ? 'gold' : 'light'), 0);
  }

  private layout() {
    const { height } = this.scale;
    const tripH = 212 + Math.round((height - 1280) * 0.5);
    const tripTop = height - NAV_HEIGHT - 14 - tripH;
    return { tripH, tripTop, door: new Phaser.Geom.Rectangle(16, 120, 576, 108) };
  }

  private refresh(): void {
    this.dirty = false;
    let s = getState();
    s = this.advanceTutorial(s);

    const doorKey = `${s.returned.length}:${s.shopName}`;
    if (doorKey !== this.keys.door) {
      this.drawDoor(s, doorKey);
      // fetched ahead, so that the door opens on them at once
      if (s.returned.length) {
        lazyArt(this, advPoseKeys(s.returned[mainReturn(s.returned)].adventurer.look));
        this.load.start();
      }
    }

    const v = s.visitor;
    // someone still behind the door is not also at the counter, nor the one who took a lost one's place:
    // either would tell how they fared
    const hidden = hiddenVisitor(s);
    const customerKey = v && !hidden ? `${v.kind}:${v.adventurerId}:${v.dungeon}:${v.order?.id}:${v.haggle?.seed}`
      // the sign moves up out of the way of the note
      : `none:${s.shelf.length > 0}:${s.orders.length > 0}`;
    if (customerKey !== this.keys.customer) {
      // cut short, not met: they greet again another time
      this.dropGreeting();
      // the board is about no one at the counter: it stays
      if (!this.board) {
        this.sheet?.destroy();
        this.sheet = null;
      }
      // what the cat sold is shown first; who is there now comes once that is over
      if (!this.catSale(s)) this.drawCustomer(s, customerKey, hidden);
    } else this.catSale(s);
    this.drawNote(s);
    this.drawCases(s);

    if (this.trips?.key !== tripsKey(s)) this.drawTrips(s);

    if (rescueReady(s) && !this.gift && !this.greeting) this.showGift();
    if (this.greeting) for (const o of this.caseHint) if (o.active) (o as Phaser.GameObjects.Text).setVisible(false);
    this.showCoach(s);
  }

  private dropGreeting(): void {
    const greeting = this.greeting;
    if (!greeting) return;
    this.greeting = null;
    greeting.destroy();
    // the walk in may still be under way: its end finds the greeting gone
    this.stage.skip();
    for (const o of this.customer) o.destroy();
    this.customer = [];
    for (const o of this.caseHint) if (o.active) (o as Phaser.GameObjects.Text).setVisible(true);
  }

  private drawCases(s: GameState): void {
    const key = showcaseKey(s);
    if (key === this.keys.case) return;
    this.keys.case = key;
    for (const o of this.cases) {
      this.tweens.killTweensOf(o);
      o.destroy();
    }
    this.cases = drawShowcase(this, s, this.stage.line, () => this.openCases());
    if (showcasePlaces(s) > 0 && s.tutorial >= TUTORIAL.done && !showcaseTold() && !this.gift) {
      const { tripTop, tripH } = this.layout();
      this.caseHint = pointAtShowcase(this, this.stage.line, tripTop + tripH / 2);
    }
  }

  private openCases(): void {
    if (this.sheet || this.stage.busy || this.handing || getState().tutorial < TUTORIAL.done) return;
    this.stage.skip();
    // like the board, it is about no one at the counter: it stays when they change
    this.board = true;
    this.sheet = openShowcase(this, () => {
      this.sheet = null;
      this.board = false;
      this.dirty = true;
    });
  }

  /** Steps 4 and 5 move on by themselves as the first trip comes home. */
  private advanceTutorial(s: GameState): GameState {
    if (s.tutorial !== TUTORIAL.sell + 1 && s.tutorial !== TUTORIAL.sell + 2) return s;
    if (s.returned.length) return act(x => setTutorial(x, TUTORIAL.sell + 2));
    // nothing on the way either: do not leave the screen locked
    return s.town.some(a => a.trip) ? s : act(x => setTutorial(x, TUTORIAL.done));
  }

  private showCoach(s: GameState): void {
    const step = s.tutorial;
    let target: Phaser.Geom.Rectangle | null = null;
    let line: string | undefined;
    const { tripTop, tripH, door } = this.layout();
    if (step < TUTORIAL.sell) {
      target = this.nav.forge;
      line = t('tut.0');
    } else if (step === TUTORIAL.sell) {
      if (this.sheet) target = this.sheet.target ?? null;
      else if (this.here && s.visitor) target = new Phaser.Geom.Rectangle(160, tripTop - 116, 400, 108);
    } else if (step === TUTORIAL.sell + 1) target = new Phaser.Geom.Rectangle(14, tripTop - 2, 692, tripH + 4);
    else if (step === TUTORIAL.sell + 2) target = door;
    const key = target ? `${step}:${!!this.sheet}` : '';
    if (key === this.keys.coach) return;
    this.keys.coach = key;
    this.coach?.destroy();
    // in the sheet the words go under the row, so that its price and chance stay readable
    this.coach = target ? showTutorial(this, step, target, line, this.sheet ? target.bottom + 150 : undefined) : null;
  }

  private drawGear(): void {
    const g = this.add.graphics();
    const cog = (dy: number, color: number) => {
      g.fillStyle(color);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        g.fillCircle(Math.cos(a) * 21, dy + Math.sin(a) * 21, 7);
      }
      g.fillCircle(0, dy, 20);
    };
    cog(3, C.ink);
    cog(0, C.goldLight);
    g.fillStyle(C.ink).fillCircle(0, 0, 9);
    const gear = this.add.container(656, 174, [plate(this, 0, 0, 92, 92, 'round'), g]);
    tappable(gear, 92, 92, () => openSettings(this));
  }

  /** Who is waiting outside: a number and a door, nothing about how they fared. */
  private drawDoor(s: GameState, key: string): void {
    this.keys.door = key;
    for (const o of this.door) {
      this.tweens.killTweensOf(o);
      o.destroy();
    }
    const { door } = this.layout();
    const { centerX: x, centerY: y, width: w, height: h } = door;
    const n = s.returned.length;
    if (!n) {
      // the shop's own sign, hung under the beam
      const chains = [-1, 1].map(side => this.add.tileSprite(x + side * 200, 112, 32, 36, 'ui-chain'));
      this.door = [...chains, plate(this, x, y, w - 40, 88, 'wood'), txt(this, x, y, s.shopName, 36, INK.gold, { weight: 700, stroke: true })];
      return;
    }
    const glow = this.add.image(x, y, 'fx-dot').setDisplaySize(w + 120, h + 90).setTint(0xffc860).setAlpha(0.2);
    this.tweens.add({ targets: glow, alpha: 0.65, duration: 650, yoyo: true, repeat: -1 });
    const g = this.add.graphics();
    const left = -w / 2 + 62;
    g.fillStyle(C.ink).fillRoundedRect(left - 27, -36, 54, 72, { tl: 27, tr: 27, bl: 4, br: 4 });
    g.fillStyle(0xffe9a8).fillRoundedRect(left - 20, -29, 40, 65, { tl: 20, tr: 20, bl: 0, br: 0 });
    g.fillStyle(C.woodLight).fillTriangle(left - 20, -27, left + 5, -18, left + 5, 36).fillTriangle(left - 20, -27, left - 20, 36, left + 5, 36);
    g.fillStyle(C.goldLight).fillCircle(left, 5, 4);
    const box = this.add.container(x, y, [
      plate(this, 0, 0, w, h, 'light'),
      g,
      txt(this, 40, -19, t('shop.door', { n }), 31, INK.cream, { weight: 700, stroke: true }),
      txt(this, 40, 21, t('shop.door.open'), 24, INK.gold, { weight: 600 }),
    ]);
    tappable(box, w, h, () => {
      this.scene.start('Return');
    });
    this.door = [glow, box];
  }

  private drawCustomer(s: GameState, key: string, hidden: boolean): void {
    this.keys.customer = key;
    this.here = false;
    this.stage.clear();
    for (const o of this.customer) {
      this.tweens.killTweensOf(o);
      o.destroy();
    }
    this.customer = [];
    const v = s.visitor;
    if (!v || hidden) {
      greeted = '';
      return this.drawQuiet(!s.shelf.length, s.orders.length > 0);
    }

    const a = s.town.find(x => x.id === v.adventurerId);
    const special = specialOf(v);
    const newcomer = greetingFor(s);
    // whatever lies over the shop is closed first: the introduction is not made behind it
    if (newcomer && this.sheet) {
      this.keys.customer = '-';
      return;
    }
    const look: Look = special ? { special } : v.order ? { adventurer: v.order.look } : a ? { adventurer: a.look } : { villager: villagerOf(v) - 1 };
    this.fetch(this.poses(s), () => {
      // someone else may have come, or the wait may have been for nothing
      if (this.keys.customer !== key) return;
      const words = this.drawWords(s);
      this.customer = [words.bubble, words.tag, words.sell];
      // someone new walks in even if the shop was left while they were on the way
      const fresh = !!newcomer || greeted !== key;
      const arrived = () => {
        greeted = key;
        this.here = true;
        this.speak(words);
        this.dirty = true;
      };
      if (!newcomer) return void this.stage.greet(look, fresh, words.bottom + 6, arrived);
      const greeting = (this.greeting = new Greeting(this, this.stage, newcomer, this.layout().tripTop, () => {
        this.greeting = null;
        for (const o of this.caseHint) if (o.active) (o as Phaser.GameObjects.Text).setVisible(true);
        this.stage.strike('ask', words.bottom + 6);
        act(x => meet(x, newcomer.id));
        arrived();
      }));
      const top = Math.max(words.bottom, greeting.bottom) + 6;
      this.stage.greet(look, fresh, top, () => greeting.start(top));
      if (special) this.stage.special(special, fresh, t(`special.${special}`), t('special.arrive'));
    });
  }

  /** Pictures first, but never waits long for them: the plain portrait stands in. */
  private fetch(keys: string[], then: () => void): void {
    if (keys.every(k => this.textures.exists(k) || art(k) !== k)) return then();
    let waiting = true;
    const go = () => {
      if (!waiting || !this.sys.isActive()) return;
      waiting = false;
      then();
    };
    lazyArt(this, keys);
    this.load.once('complete', go);
    this.time.delayedCall(PICTURE_WAIT_MS, go);
    this.load.start();
  }

  private drawQuiet(bare: boolean, noted: boolean): void {
    const { width } = this.scale;
    let y = (244 + this.stage.line) / 2 + (bare && noted ? -40 : 20);
    // hung clear of the helpers' heads
    const taken = helperHeight(getState());
    const half = (bare ? 300 : 170) / 2;
    if (taken) y = Math.max(236 + half, Math.min(y, this.stage.line - taken - half));
    const slim = showcasePlaces(getState()) > 0;
    const wide = slim ? 500 : 600;
    const parts: Phaser.GameObjects.GameObject[] = [
      plate(this, 0, 0, wide, bare ? 300 : 170, 'wood'),
      txt(this, 0, bare ? -100 : -32, t('shop.quiet'), 38, INK.cream, { weight: 700 }),
      txt(this, 0, bare ? -48 : 28, t(bare ? 'shop.noweapon' : 'shop.quiet.sub'), 28, INK.dim, { wrap: wide - 40 }),
    ];
    if (bare) parts.push(button(this, 0, 74, Math.min(320, wide - 30), t('shop.forge'), () => this.scene.start('Forge')));
    const sign = this.add.container(width / 2, y, parts).setDepth(4);
    this.quiet = sign;
    this.customer = [sign];
    // hung up: it swings once and hangs still
    if (this.stage.fx.calm) return;
    this.stage.play.span(0, 260, k => sign.setScale(0.7 + 0.3 * k), EASE.back);
    this.stage.play.span(0, 620, k => sign.setAngle(Math.sin(k * Math.PI * 3) * 3.5 * (1 - k)));
  }

  /** What they say, who they are, and the button; each at rest where it belongs, not yet shown. */
  private drawWords(s: GameState) {
    const { width } = this.scale;
    const { tripTop } = this.layout();
    const v = s.visitor!;
    const a = s.town.find(x => x.id === v.adventurerId);
    const says: Phaser.GameObjects.Text[] = [];
    let name: string;
    const special = specialOf(v);
    if (special) {
      name = t(`special.${special}`);
      says.push(
        txt(this, 0, 0, t(`special.say.${special}`), 30, INK.dark, { wrap: 590 }),
        txt(this, 0, 0, t(`special.want.${special}`), 30, '#8a4a00', { weight: 700, wrap: 590 }),
      );
    } else if (v.order) {
      const o = v.order;
      name = `${o.name} · ${t(`race.${o.look}`)} · ${t('order.client')}`;
      says.push(
        txt(this, 0, 0, `“${t(`say.client.${lineOf(o.id, '', 3)}`)}”`, 30, INK.dark, { wrap: 590 }),
        txt(this, 0, 0, wishLine(o), 28, '#8a4a00', { weight: 700, wrap: 590 }),
      );
    } else if (a) {
      const hearts = `${'♥'.repeat(heartsOf(a))}${'♡'.repeat(EXPEDITION.maxHearts - heartsOf(a))}`;
      name = `${a.name} · ${t(`race.${a.look}`)} · ${t('ret.level', { n: a.level })}  ${hearts}`;
      says.push(
        txt(this, 0, 0, `“${t(`say.${a.look}.${lineOf(a.id, v.dungeon!, 3)}`)}”`, 30, INK.dark, { wrap: 590 }),
        txt(this, 0, 0, t('ask.weapon', { dungeon: t(`dungeon.${v.dungeon}`), type: t(`type.${a.favourite}`) }), 28, '#23561a', { weight: 700, wrap: 590 }),
      );
    } else {
      const n = villagerOf(v);
      name = t(`who.villager.${n}`);
      says.push(txt(this, 0, 0, `“${t(`say.villager.${n}`)}”`, 30, INK.dark, { wrap: 590 }));
    }
    // a client's slip is deeper: its mark hangs from the lower edge, under the words
    const boxH = says.reduce((sum, l) => sum + l.height, 0) + 30 + (v.order ? 24 : 0);
    const top = 240;
    const TAIL = 28;
    // around the tip of its tail, so that it grows out of the speaker
    let y = -TAIL - boxH + 15;
    for (const line of says) {
      line.y = y + line.height / 2;
      y += line.height;
    }
    const tail = this.add.graphics();
    tail.fillStyle(C.ink, 0.9).fillTriangle(-28, -TAIL - 8, 28, -TAIL - 8, 0, 0);
    tail.fillStyle(0xcdab74).fillTriangle(-21, -TAIL - 8, 21, -TAIL - 8, 0, -7);
    const bubble = this.add.container(width / 2, top + boxH + TAIL, [tail, plate(this, 0, -TAIL - boxH / 2, width - 60, boxH, 'parch'), ...says]).setDepth(4).setScale(0);
    if (v.order) {
      // the gold mark hung from the slip's lower edge, clear of the sign above and of the tail
      const mark = [plate(this, 0, -TAIL, 176, 54, 'gold'), txt(this, 0, -TAIL, `✦ ${t('order.mark')}`, 28, INK.gold, { weight: 700, stroke: true })];
      bubble.add(mark.map(part => part.setData('dx', -220)));
    }

    const title = txt(this, 0, -1, name, special ? 32 : 27, special ? INK.gold : INK.cream, { weight: 700, stroke: true });
    title.setScale(Math.min(1, (this.pedlar ? 350 : showcasePlaces(s) > 0 ? 380 : 600) / title.width));
    const tag = this.add.container(width / 2, tripTop - 142, [plate(this, 0, 0, title.displayWidth + 60, special ? 56 : 50, special ? 'gold' : 'light'), title]).setDepth(4).setScale(1, 0).setVisible(false);
    this.nameTag = { tag, title, special: !!special };
    const sell = button(this, width / 2, tripTop - 62, 384, t(special ? 'haggle.open' : v.order ? 'order.see' : 'shop.sell'), () => this.openSheet(), { h: 96 }).setDepth(4).setScale(0).setVisible(false);
    return { bubble, tag, sell, bottom: top + boxH + TAIL };
  }

  private speak({ bubble, tag, sell }: ReturnType<ShopScene['drawWords']>): void {
    const { play, person } = this.stage;
    bubble.x = Phaser.Math.Clamp(person?.face().x ?? 360, 250, 470);
    const lean = bubble.x < 360 ? -1 : 1;
    // the slip itself stays in the middle; only its tail follows the speaker
    for (const part of (bubble.list as (Phaser.GameObjects.Image | Phaser.GameObjects.Text)[]).slice(1)) part.x = 360 - bubble.x + (part.getData('dx') ?? 0);
    play.show(0, () => sfx('tap'));
    play.span(0, 210, k => bubble.setScale(k).setAngle((1 - k) * 14 * lean), EASE.back);
    play.span(90, 170, k => tag.setVisible(k > 0).setScale(1, k), EASE.back);
    play.span(150, 200, k => sell.setVisible(k > 0).setScale(k), EASE.back);
    // a touch on the person is a touch on the button
    const p = person!;
    const { line } = this.stage;
    const zone = this.add.zone(p.x, (bubble.y + line) / 2, 420, line - bubble.y).setInteractive({ useHandCursor: true }).setDepth(3.5);
    zone.on('pointerup', () => this.openSheet());
    this.customer.push(zone);
  }

  private openSheet(): void {
    if (this.sheet || this.stage.busy || !this.here || getState().tutorial < TUTORIAL.sell) return;
    this.stage.skip();
    if (getState().visitor?.haggle) {
      this.haggling = true;
      this.sheet = openHaggleSheet(this, end => {
        this.sheet = null;
        this.haggling = false;
        this.dirty = true;
        this.closeHaggle(end);
      });
      return;
    }
    if (getState().visitor?.kind === 'client') {
      this.sheet = openOrderSheet(this, end => {
        this.sheet = null;
        this.dirty = true;
        if (end) this.closeDeal(end);
      });
      this.dirty = true;
      return;
    }
    this.sheet = openSellSheet(this, end => {
      this.sheet = null;
      this.dirty = true;
      if (end) this.closeDeal(end);
    });
    this.dirty = true;
  }

  private closeHaggle(end: HaggleEnd): void {
    if (end === null) return;
    if (end === 'refused') return this.closeDeal('refused');
    if (end === 'left') {
      // the sheet showed them go
      this.stage.vanish();
      this.keys.customer = '-';
      return;
    }
    this.stage.person?.set('win');
    this.closeDeal('paid');
  }

  /** The save has it already; this is how it looked. */
  private closeDeal(end: NonNullable<SheetEnd> | 'accepted' | 'paid'): void {
    this.coach?.destroy();
    this.coach = null;
    this.keys.coach = '';
    this.here = false;
    greeted = '';
    const words = this.customer;
    this.customer = [];
    const done = () => {
      for (const o of words) o.destroy();
      this.keys.customer = '-';
      this.dirty = true;
    };
    if (end === 'refused') this.stage.refuse(done);
    else if (end === 'paid') this.stage.bye(done);
    else if (end === 'accepted') {
      this.say(t('order.accepted'));
      this.stage.bye(done);
    } else {
      this.say(end.message);
      this.stage.sale(end.sold, done);
    }
    this.stage.play.span(0, 110, k => {
      for (const o of words) if (o.active && 'setScale' in o) (o as Phaser.GameObjects.Container).setScale(1 - k);
    }, EASE.fall);
  }

  /** The parchment on the wall: how many orders are open, lit when one can be filled. */
  private drawNote(s: GameState): void {
    const note = noteState(s);
    const cased = showcasePlaces(s) > 0;
    const key = note ? `${note.count}:${note.ready}:${cased}` : '';
    if (key === this.keys.note) return;
    this.keys.note = key;
    for (const o of this.note) {
      this.tweens.killTweensOf(o);
      o.destroy();
    }
    this.note = [];
    if (!note) return;
    const x = 84;
    const y = this.stage.line + (cased ? 92 : -68);
    const parts: Phaser.GameObjects.GameObject[] = [
      plate(this, 0, 0, 136, 124, 'parch'),
      this.add.circle(0, -52, 8, C.red).setStrokeStyle(3, C.ink),
      txt(this, 0, -22, t('order.mark'), 26, INK.dark, { weight: 700 }),
      txt(this, 0, 22, String(note.count), 48, note.ready ? '#23561a' : INK.dark, { weight: 700 }),
    ];
    if (note.ready) parts.push(plate(this, 0, 64, 128, 42, 'gold'), txt(this, 0, 63, t('order.ready'), 22, INK.gold, { weight: 700, stroke: true }));
    const box = this.add.container(x, y, parts).setDepth(3.6).setAngle(-3);
    tappable(box, 136, 140, () => this.openBoard());
    this.note = [box];
    if (!note.ready) return;
    const glow = this.add.image(x, y, 'fx-dot').setDisplaySize(250, 250).setTint(0xffd45a).setBlendMode('ADD').setDepth(3.55).setAlpha(0.3);
    this.tweens.add({ targets: glow, alpha: 0.75, duration: 700, yoyo: true, repeat: -1 });
    this.note.unshift(glow);
  }

  private openBoard(): void {
    if (this.sheet || this.stage.busy || this.handing) return;
    this.stage.skip();
    this.board = true;
    this.sheet = openOrderBoard(this, handed => {
      this.sheet = null;
      this.board = false;
      this.dirty = true;
      if (handed) this.handOver(handed);
    });
    this.dirty = true;
  }

  /** The client comes back in, takes the weapon and pays. The save has it already. */
  private handOver({ order, weapon, pay, gained }: HandOver): void {
    // a level gained with it is told after the sale; left before that, the clock tells it on another screen
    const left = () => (this.scene.get('Clock') as ClockScene).owe(gained);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, left);
    this.handing = true;
    this.here = false;
    for (const o of this.customer) {
      this.tweens.killTweensOf(o);
      o.destroy();
    }
    this.customer = [];
    this.stage.clear();
    // whoever was at the counter is drawn again afterwards, and any picture still coming for them is ignored
    this.keys.customer = '-';
    this.drawNote(getState());
    this.fetch(advPoseKeys(order.look), () => {
      this.stage.greet({ adventurer: order.look }, true, 470, () => {
        this.say(t('order.delivered'));
        this.stage.sale({ weapon, price: pay, chance: null, gift: order.gift }, () => {
          this.handing = false;
          this.dirty = true;
          celebrate(this, gained, () => this.events.off(Phaser.Scenes.Events.SHUTDOWN, left));
        });
      });
    });
  }

  private say(message: string): void {
    const text = txt(this, this.scale.width / 2, 290, message, 36, INK.gold, { weight: 700, stroke: true, wrap: 620 }).setDepth(900).setScale(1.7).setAlpha(0);
    this.tweens.add({ targets: text, scale: 1, alpha: 1, duration: 130, ease: 'Quad.easeIn' });
    this.tweens.add({ targets: text, y: 240, scaleY: 0.2, alpha: 0, delay: 1300, duration: 200, ease: 'Quad.easeIn', onComplete: () => text.destroy() });
  }

  private drawTripPanel(): void {
    const { width } = this.scale;
    const { tripH, tripTop } = this.layout();
    plate(this, width / 2, tripTop + tripH / 2, 688, tripH, 'dark');
    plate(this, width / 2, tripTop + 28, 300, 56, 'light').setDepth(1.4);
    txt(this, width / 2, tripTop + 27, t('shop.trips'), 28, INK.gold, { weight: 700, stroke: true }).setDepth(1.4);
  }

  private drawTrips(s: GameState): void {
    const at = this.trips?.offset() ?? 0;
    this.trips?.destroy();
    const { tripH, tripTop } = this.layout();
    this.trips = tripList(this, s, 24, tripTop + 58, 672, tripH - 68, at);
  }

  /** The wholesaler helps out when there is nothing left to forge or sell. */
  private showGift(): void {
    const { width, height } = this.scale;
    const layer = popup(this);
    const y = height / 2;
    layer.add([
      panel(this, width / 2, y, 640, 520, 'gold'),
      txt(this, width / 2, y - 200, t('gift.title'), 40, INK.gold, { weight: 700 }),
      txt(this, width / 2, y - 110, t('gift.body'), 30, INK.cream, { wrap: 560 }),
    ]);
    SHOP.rescueSet.forEach((id, i) => {
      const x = width / 2 + (i - 1) * 180;
      layer.add([
        plate(this, x, y + 20, 156, 140, 'slot'),
        fit(this.add.image(x, y + 20, art(`mat-${id}`)), 112),
        txt(this, x, y + 100, t(`mat.${id}`), 28),
      ]);
    });
    layer.add(button(this, width / 2, y + 186, 340, t('gift.take'), () => {
      sfx('coin');
      layer.destroy();
      this.gift = null;
      act(takeRescue);
    }));
    this.gift = layer;
  }
}
