import Phaser from 'phaser';
import { pairHints, unlockedTypes } from '../core/blessing';
import { BLESSING, CRAFT, TUTORIAL } from '../core/config';
import { MATERIALS, PAIRS, WEAPON_TYPES, material } from '../core/data';
import { canQuick, forge, setTutorial, shelfFull } from '../core/game';
import { strikePlan } from '../core/minigame';
import type { Element, Recipe, Slot } from '../core/types';
import { t } from '../i18n';
import { act, getState } from '../store';
import { ELEMENT_COLOR, POSE_KEYS, art, fit, lazyArt, matKeys, portraitKey, thumb, weaponKey } from '../view/art';
import { craftSwitch } from '../view/craftSwitch';
import { wishKinds, wishPic, wishStars } from '../view/orderIcons';
import { forgeMatches } from '../view/shopLogic';
import { blessingShown } from '../view/flags';
import { chosenSet, setArt, wearSet } from '../view/forgeSet';
import { Fx, calmMotion } from '../view/fx/Fx';
import { type ScrollList, scrollList } from '../view/list';
import { NAV_HEIGHT, bottomNav } from '../view/nav';
import { previewStats } from '../view/preview';
import { music, sfx } from '../view/sound';
import { C, INK, button, coinBar, fitText, onShutdown, plate, tappable, toast, txt } from '../view/ui';
import { bookPic, openRecipes } from './RecipeSheet';
import { showTutorial } from './TutorialOverlay';
import { drawBlow } from './forge/blowIcon';
import { ForgeDwarf, dwarfLoad } from './forge/dwarf';
import { type Brew, Crucible } from './forge/crucible';
import { type Choice, Gauges, SLOTS, mixStats, toRecipe, usualStat } from './forge/gauges';
import { setMedal } from './forge/setSheet';
import { forgeBackdrop } from './forge/stage';

// kept while the game is open, so forging the same thing again is one tap
const pick: Choice = { type: 'sword', metal: null, core: null, grip: null };

const LAYER = { plank: 4, bench: 5, shelf: 6, fx: 20, dive: 90 };
const POT_X = 282;
const STRIP = 92;
/** The type picker is one strip that slides under a finger: nine do not fit across. The seventh peeks in. */
const TYPE = { y: 252, w: 100, h: 100, pitch: 108, edge: 12 };
/** In the order the blessing opens them, so that what can be made comes first. */
const TYPES = [...WEAPON_TYPES].sort((a, b) => BLESSING.typeLevel[a] - BLESSING.typeLevel[b]);
const SOCKET_X = 76;
const GAUGE = { x: 462, top: 340, w: 226 };

/** The workbench: what is picked from the shelf flies into the pot, and the weapon-to-be shows in the fire. */
export class ForgeScene extends Phaser.Scene {
  private active: Slot = 'metal';
  /** The parts that are drawn anew on every pick. */
  private body!: Phaser.GameObjects.Container;
  private sockets!: Phaser.GameObjects.Container;
  private spell!: Phaser.GameObjects.Container;
  private tune!: Phaser.GameObjects.Container;
  private list: ScrollList | null = null;
  /** Where the picker was scrolled to, and for which slot. */
  private scroll = 0;
  private scrolled: Slot = 'metal';
  private fx!: Fx;
  private pot!: Crucible;
  private gauges!: Gauges;
  private last = 0;
  private leaving = false;
  /** How far the type strip is slid, the strip itself, and where a finger took hold of it. */
  private typeAt = 0;
  private typeStrip: Phaser.GameObjects.Container | null = null;
  private typeArrows: Phaser.GameObjects.Text[] = [];
  private typeHeld: number | null = null;
  /** The pair whose pieces spark at each other, and when they do next. */
  private linked: [Slot, Slot] | null = null;
  private sparkIn = 0;
  private spelled = '';
  private dwarf: ForgeDwarf | null = null;

  constructor() {
    super('Forge');
  }

  /** Diving into the fire: the anvil is the player's own now (`view/hands.ts`). */
  get handsOn(): boolean {
    return this.leaving;
  }

  preload(): void {
    const s = getState();
    dwarfLoad(this);
    lazyArt(this, [...matKeys(MATERIALS.filter(m => s.materials[m.id] > 0).map(m => m.id)), ...setArt(chosenSet())]);
  }

  create(): void {
    wearSet(this);
    this.list = null;
    this.scroll = 0;
    this.leaving = false;
    this.linked = null;
    this.spelled = '';
    this.last = performance.now();
    music('forge');
    act(s => (s.tutorial === 0 ? setTutorial(s, 1) : s));
    this.forgetSpent();
    const { floor, top, bottom } = this.layout();
    this.fx = new Fx(this, LAYER.fx, 0.5);
    forgeBackdrop(this, POT_X + 6, floor - 6, 1.2);
    this.add.rectangle(360, 0, 720, 312, C.ink, 0.5).setOrigin(0.5, 0);
    this.pot = new Crucible(this, this.fx, POT_X, floor + 4, floor - top.stage - 4, this.brew());
    this.add.rectangle(360, floor + 20, 720, this.scale.height, 0x120b09, 0.9).setOrigin(0.5, 0).setDepth(LAYER.plank - 0.5);
    plate(this, 360, floor + 24, 736, 56, 'wood').setDepth(LAYER.plank);
    const level = blessingShown(getState());
    this.gauges = new Gauges(this, GAUGE.x, GAUGE.top, GAUGE.w, this.layout().gaugeH, LAYER.bench, usualStat(level));
    setMedal(this, 398, floor - 56, LAYER.bench, () => !this.leaving);
    this.sockets = this.add.container().setDepth(LAYER.bench);
    this.spell = this.add.container().setDepth(LAYER.bench);
    this.tune = this.add.container().setDepth(LAYER.bench);
    this.addBook();
    coinBar(this, t('title.forge'));
    bottomNav(this, 'forge');
    // flames that leap high stay behind the tabs
    const before = this.children.length;
    craftSwitch(this, 'forge');
    for (const it of this.children.list.slice(before)) (it as Phaser.GameObjects.Container).setDepth(LAYER.bench);
    this.body = this.add.container().setDepth(LAYER.bench);
    this.typeHeld = null;
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.typeHeld !== null && p.isDown) this.slideTypes(this.typeHeld + p.downX - p.x);
    });
    this.input.on('pointerup', () => (this.typeHeld = null));
    this.draw();
    this.brewed(true);
    this.dwarf = null;
    if (getState().helpers.dwarf.level) {
      const top = GAUGE.top + this.layout().gaugeH * 4 + 16;
      this.dwarf = new ForgeDwarf(this, this.fx, GAUGE.x - 4, top, GAUGE.w + 8, floor - top - 4, LAYER.bench, () => {
        this.forgetSpent();
        this.draw();
        this.brewed(true);
      });
    }
    onShutdown(this, () => (this.tweens.timeScale = 1));

    const step = getState().tutorial;
    if (step < TUTORIAL.sell) {
      showTutorial(this, step, new Phaser.Geom.Rectangle(8, top.stage, 704, bottom - top.stage + 8), t('tut.1'), 172);
    }
    // the hero of the next screen comes while the player chooses
    this.time.delayedCall(300, () => {
      lazyArt(this, POSE_KEYS);
      if (!this.load.isLoading()) this.load.start();
    });
  }

  update(): void {
    const now = performance.now();
    const dt = Math.min(100, now - this.last);
    this.last = now;
    const seen = this.fx.update(dt);
    this.pot.update(seen);
    this.dwarf?.update(seen);
    this.gauges.update(seen);
    if (this.linked && (this.sparkIn -= seen) <= 0) {
      this.sparkIn = 1500 + Math.random() * 1400;
      this.link(260, 5);
    }
  }

  private layout() {
    const { height } = this.scale;
    const extra = height - 1280;
    const buttonY = height - NAV_HEIGHT - 62;
    const floor = 688 + Math.round(extra * 0.5);
    // open orders take a strip above the shelf
    const picker = floor + 60 + (getState().orders.length ? STRIP : 0);
    // two rows on a short phone, and part of a third on a tall one
    const tileH = 132 + Math.round(extra * 0.12);
    // the dwarf, once hired, works under the gauges, which close up for him
    const gaugeH = getState().helpers.dwarf.level ? 43 + Math.round(extra * 0.05) : 58 + Math.round(extra * 0.1);
    return { floor, tileH, buttonY, gaugeH, top: { stage: 308, picker }, bottom: buttonY + 54 };
  }

  private socketAt(slot: Slot): { x: number; y: number } {
    const { floor, top } = this.layout();
    const gap = (floor - top.stage) / 3;
    return { x: SOCKET_X, y: top.stage + gap * (SLOTS.indexOf(slot) + 0.5) - 16 };
  }

  private forgetSpent(): void {
    const s = getState();
    for (const slot of SLOTS) if (pick[slot] && !(s.materials[pick[slot]!] > 0)) pick[slot] = null;
    if (!unlockedTypes(blessingShown(s)).includes(pick.type)) pick.type = 'sword';
    this.active = SLOTS.find(slot => !pick[slot]) ?? 'metal';
  }

  private brew(): Brew {
    const ids = SLOTS.flatMap(slot => pick[slot] ?? []);
    const element = ids.flatMap(id => material(id).traits).find(x => x in ELEMENT_COLOR) as Element | undefined;
    return { type: pick.type, metal: pick.metal, count: ids.length, element: element ?? null };
  }

  private draw(): void {
    this.scroll = this.scrolled === this.active ? (this.list?.offset() ?? this.scroll) : 0;
    this.scrolled = this.active;
    this.list?.destroy();
    this.list = null;
    this.body.removeAll(true);
    this.drawTypes();
    this.drawOrders();
    this.drawPicker();
    this.drawButtons();
    this.drawSockets();
  }

  /** The pot, the gauges and the tune take on what is picked now. */
  private brewed(quiet = false): void {
    const s = getState();
    this.pot.show(this.brew());
    this.gauges.set(mixStats(pick, blessingShown(s), s.pairs), quiet);
    this.drawTune(quiet);
    this.drawSpell(quiet);
  }

  private choose(slot: Slot, id: string, from: { x: number; y: number }): void {
    if (this.leaving) return;
    pick[slot] = id;
    this.active = SLOTS.find(it => !pick[it]) ?? slot;
    this.draw();
    sfx('whoosh');
    this.pot.drop(art(`mat-${id}`), from.x, from.y, 96, () => {
      sfx('ignite');
      this.brewed();
    });
  }

  /** The recipe book, on the wall beside the metal's place; not while the first steps are being taught. */
  private addBook(): void {
    if (getState().tutorial < TUTORIAL.sell) return;
    const x = 200;
    const { y } = this.socketAt('metal');
    // its name answers to a finger as well
    const box = this.add.container(x, y + 14, [
      plate(this, 0, -14, 104, 104, 'round'),
      this.add.image(0, -16, bookPic(this)).setDisplaySize(84, 84),
      txt(this, 0, 50, t('recipes.open'), 26, INK.gold, { weight: 700, stroke: true }),
    ]).setDepth(LAYER.bench);
    tappable(box, 108, 136, () => this.openBook(), () => !this.leaving);
  }

  private openBook(): void {
    // the shelf under the sheet must not be dragged along with it
    this.scroll = this.list?.offset() ?? 0;
    this.list?.destroy();
    this.list = null;
    openRecipes(this, recipe => this.use(recipe), () => this.draw());
  }

  /** A recipe from the book goes into the three places, each part flying to the pot. */
  private use(recipe: Recipe): void {
    pick.type = recipe.type;
    for (const slot of SLOTS) pick[slot] = null;
    this.brewed(true);
    for (const slot of SLOTS) this.choose(slot, recipe[slot], this.socketAt(slot));
  }

  /** A tappable framed box. */
  private tile(x: number, y: number, w: number, h: number, selected: boolean, onTap: () => void): Phaser.GameObjects.Container {
    const box = this.add.container(x, y, [plate(this, 0, 0, w, h, selected ? 'slot-on' : 'slot')]);
    tappable(box, w, h, onTap, () => !this.leaving);
    return box;
  }

  private drawTypes(): void {
    const open = unlockedTypes(blessingShown(getState()));
    const strip = (this.typeStrip = this.add.container());
    this.body.add(strip);
    TYPES.forEach((type, i) => {
      const locked = !open.includes(type);
      const x = TYPE.edge + TYPE.w / 2 + i * TYPE.pitch;
      const box = this.tile(x, TYPE.y, TYPE.w, TYPE.h, type === pick.type, () => {
        if (locked) return toast(this, t('forge.locked', { level: BLESSING.typeLevel[type] }));
        if (type === pick.type) return;
        pick.type = type;
        this.draw();
        this.brewed();
        this.pot.jolt();
      });
      box.on('pointerdown', () => (this.typeHeld = this.typeAt));
      strip.add(box);
      const picture = fit(this.add.image(0, -14, art(weaponKey({ type }))), 62).setAlpha(locked ? 0.25 : 1);
      if (locked) picture.setTint(0x555555);
      box.add([picture, fitText(txt(this, 0, 30, locked ? `🔒${BLESSING.typeLevel[type]}` : t(`type.${type}`), 26, locked ? INK.dim : INK.cream, { weight: 600, stroke: true }), TYPE.w - 6)]);
    });
    // there is more that way
    this.typeArrows = [-1, 1].map(side => txt(this, side < 0 ? 9 : 711, TYPE.y - 14, side < 0 ? '‹' : '›', 52, INK.gold, { weight: 700, stroke: true }));
    this.body.add(this.typeArrows);
    // the picked one is never left off the edge (a recipe from the book may pick a far one)
    const left = TYPE.edge + TYPES.indexOf(pick.type) * TYPE.pitch;
    this.slideTypes(Phaser.Math.Clamp(this.typeAt, left + TYPE.w + TYPE.edge - this.scale.width, left - TYPE.edge));
  }

  private slideTypes(to: number): void {
    const max = TYPE.edge * 2 + (TYPES.length - 1) * TYPE.pitch + TYPE.w - this.scale.width;
    this.typeAt = Phaser.Math.Clamp(to, 0, max);
    this.typeStrip?.setX(-this.typeAt);
    this.typeArrows[0]?.setVisible(this.typeAt > 4);
    this.typeArrows[1]?.setVisible(this.typeAt < max - 4);
  }

  /** What the open orders want; the type and the element light up when what is picked has them. */
  private drawOrders(): void {
    const matches = forgeMatches(getState(), pick.type, this.brew().element);
    const y = this.layout().floor + 60 + STRIP / 2 - 6;
    matches.forEach(({ order, type, element }, i) => {
      const kinds = wishKinds(order);
      const w = 92 + kinds.length * 80;
      const x = matches.length > 1 ? 186 + i * 348 : 360;
      const group: Phaser.GameObjects.GameObject[] = [
        plate(this, 0, 0, w, 88, 'parch'),
        plate(this, -w / 2 + 44, 0, 70, 70, 'round'),
        thumb(this, -w / 2 + 44, 0, 56, portraitKey(order.look), true),
      ];
      kinds.forEach((kind, n) => {
        const cx = -w / 2 + 124 + n * 80;
        // the quality is only known once the piece is made
        const lit = kind === 'type' ? type : kind === 'element' ? element : null;
        group.push(plate(this, cx, 0, 74, 74, lit ? 'slot-on' : 'slot'));
        // stars only for the quality: a word would be too small to read here
        const pic = kind === 'quality' ? [wishStars(this, cx, 0, 74, order)] : wishPic(this, cx, 0, 56, order, kind);
        if (lit === false) for (const o of pic as Phaser.GameObjects.Image[]) o.setAlpha(0.35);
        group.push(...pic);
        if (lit) {
          group.push(
            this.add.graphics().lineStyle(5, 0x86e06a).strokeRoundedRect(cx - 37, -37, 74, 74, 14),
            txt(this, cx + 26, -26, '✓', 30, INK.green, { weight: 700, stroke: true }),
          );
        }
      });
      this.body.add(this.add.container(x, y, group));
    });
  }

  private drawSockets(): void {
    this.tweens.killTweensOf(this.sockets.list.flatMap(o => (o as Phaser.GameObjects.Container).list ?? []));
    this.sockets.removeAll(true);
    for (const slot of SLOTS) {
      const id = pick[slot];
      const { x, y } = this.socketAt(slot);
      const on = slot === this.active;
      const box = this.add.container(x, y, [plate(this, 0, 0, 112, 92, on ? 'slot-on' : 'slot')]);
      tappable(box, 132, 122, () => {
        this.active = slot;
        this.draw();
      }, () => !this.leaving);
      // the name stands under the frame, not in it
      box.add(fitText(txt(this, 0, 60, id ? t(`mat.${id}`) : t(`slot.${slot}`), 24, id ? INK.cream : INK.gold, { weight: 600, stroke: true }), 132));
      if (id) box.add(fit(this.add.image(0, 0, art(`mat-${id}`)), 76, 66));
      else {
        const plus = txt(this, 0, -3, '+', 56, on ? INK.gold : INK.dim, { weight: 700 });
        box.add(plus);
        if (on) this.tweens.add({ targets: plus, scale: 1.25, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      }
      this.sockets.add(box);
    }
  }

  /** The blows this mix asks for, carved along the edge of the bench. */
  private drawTune(quiet: boolean): void {
    const { floor } = this.layout();
    this.tune.removeAll(true);
    const recipe = toRecipe(pick);
    const y = floor + 24;
    this.tune.add(txt(this, 40, y, t('forge.tune'), 24, recipe ? INK.gold : INK.dim, { weight: 600, origin: [0, 0.5], stroke: true }));
    const plan = recipe ? strikePlan(recipe, getState().tutorial < TUTORIAL.sell) : [];
    const n = plan.length || 6;
    const gap = Math.min(76, 500 / n);
    for (let i = 0; i < n; i++) {
      const g = this.add.graphics({ x: 190 + gap * i + gap / 2, y });
      this.tune.add(g);
      if (!recipe) {
        g.fillStyle(0x140c09, 0.7).fillCircle(0, 0, 7);
        continue;
      }
      drawBlow(g, 0, 0, plan[i].kind === 'tap' ? 17 : 19, plan[i]);
      if (!quiet && !calmMotion()) {
        g.setScale(0);
        this.tweens.add({ targets: g, scale: 1, delay: i * 38, duration: 240, ease: 'Back.easeOut' });
      }
    }
  }

  /** The two slots a pair is made of. */
  private pairSlots(id: string): [Slot, Slot] | null {
    const pair = PAIRS.find(p => p.id === id);
    const has = (slot: Slot, trait: string) => (material(pick[slot]!).traits as string[]).includes(trait);
    if (pair) for (const a of SLOTS) for (const b of SLOTS) if (a !== b && has(a, pair.a) && has(b, pair.b)) return [a, b];
    return null;
  }

  /** Under the gauges: what is still missing, or the name of the pair. */
  private drawSpell(quiet: boolean): void {
    const s = getState();
    const { floor, gaugeH } = this.layout();
    const recipe = toRecipe(pick);
    this.tweens.killTweensOf(this.spell.list);
    this.spell.removeAll(true);
    this.linked = null;
    // under the gauges, or across the foot of the pot when the dwarf has that place
    const x = s.helpers.dwarf.level ? POT_X : GAUGE.x + GAUGE.w / 2;
    const y = s.helpers.dwarf.level ? floor - 40 : (GAUGE.top + gaugeH * 4 + 14 + floor) / 2;
    if (!recipe) {
      this.spelled = '';
      this.spell.add(txt(this, x, y, t('forge.pick'), 28, INK.cream, { wrap: 250, weight: 600, stroke: true }));
      return;
    }
    const { pair, matching } = previewStats(recipe, blessingShown(s), s.pairs);
    const hinted = matching && pairHints(blessingShown(s));
    const line = pair ? t('forge.pair', { name: t(`pair.${pair}`), mult: CRAFT.pairMult }) : hinted ? t('forge.hint') : '';
    if (!line) return void (this.spelled = '');
    const words = txt(this, x, y, line, 28, INK.gold, { weight: 700, wrap: 250, stroke: true });
    this.spell.add(words);
    if (pair) this.linked = this.pairSlots(pair);
    const news = this.spelled !== line;
    this.spelled = line;
    if (quiet || !news) return;
    // burns in: white hot and large, then cooling into its place
    const hot = this.add.image(x, y, 'fx-dot').setBlendMode('ADD').setTint(this.pot.palette.mid).setDisplaySize(330, 170).setAlpha(0.6);
    this.spell.addAt(hot, 0);
    this.tweens.add({ targets: hot, alpha: 0, duration: 900, ease: 'Quad.easeIn' });
    words.setTintFill(0xffffff).setScale(1.7).setAlpha(0.2);
    this.tweens.add({ targets: words, scale: 1, alpha: 1, duration: 260, ease: 'Back.easeIn', onComplete: () => {
      words.clearTint();
      this.fx.sparks(x, y, 18, this.pot.palette, { speed: 620, size: 0.5 });
    } });
    if (this.linked) {
      sfx('cast');
      this.link(420, 9);
      this.fx.shake(6);
      this.sparkIn = 1600;
    }
  }

  /** Lightning between the two pieces of the pair, and on into the weapon. */
  private link(life: number, width: number): void {
    if (!this.linked) return;
    const [a, b] = this.linked.map(slot => this.socketAt(slot));
    const p = this.pot.palette;
    const { x, y } = this.pot.heart;
    this.fx.lightning(a.x + 40, a.y, b.x + 40, b.y, p, { life, width });
    this.fx.lightning(a.x + 50, a.y, x, y, p, { life, width: width * 0.7 });
    this.fx.lightning(b.x + 50, b.y, x, y, p, { life, width: width * 0.7 });
  }

  private drawPicker(): void {
    const s = getState();
    const { top, tileH, buttonY } = this.layout();
    const owned = MATERIALS.filter(m => m.slot === this.active && s.materials[m.id] > 0);
    if (!owned.length) {
      this.body.add(txt(this, 360, top.picker + tileH, t('forge.empty', { slot: t(`slot.${this.active}`) }), 32, INK.dim));
      return;
    }
    // more than two rows are dragged
    const list = scrollList(this, 12, top.picker - 2, 696, buttonY - 54 - top.picker, LAYER.shelf, 0x120b09);
    this.list = list;
    const rowH = tileH + 8;
    owned.forEach((m, i) => {
      const x = 90 + (i % 4) * 172;
      const y = tileH / 2 + 4 + Math.floor(i / 4) * rowH;
      const chosen = pick[this.active] === m.id;
      const box = this.tile(x, y, 164, tileH, chosen, () => {
        if (!list.inside()) return;
        this.choose(m.slot, m.id, { x: 12 + x, y: top.picker - 2 + y - list.offset() - 20 });
      });
      const half = tileH / 2;
      const picture = fit(this.add.image(-6, -half + 10 + (tileH - 74) / 2, art(`mat-${m.id}`)), 96, tileH - 74);
      box.add([
        picture,
        fitText(txt(this, 0, half - 50, t(`mat.${m.id}`), 26, INK.cream, { weight: 600, stroke: true }), 146),
        fitText(txt(this, 0, half - 23, m.traits.map(trait => t(`trait.${trait}`)).join(' · '), 22, INK.gold, { weight: 600 }), 146),
        txt(this, 70, -half + 24, `${s.materials[m.id]}`, 28, INK.white, { weight: 700, stroke: true, origin: [1, 0.5] }),
      ]);
      // each lands on the shelf with a little weight
      if (!calmMotion() && i < 12) {
        const { scaleX, scaleY, y: rest } = picture;
        picture.setY(rest - 26).setScale(scaleX * 0.9, scaleY * 1.12);
        this.tweens.add({ targets: picture, y: rest, scaleX, scaleY, delay: i * 26, duration: 230, ease: 'Bounce.easeOut' });
      }
      list.content.add(box.setData('h', tileH + 4));
    });
    list.fill(Math.ceil(owned.length / 4) * rowH, this.scroll);
  }

  private drawButtons(): void {
    const s = getState();
    const { buttonY } = this.layout();
    const recipe = toRecipe(pick);
    const quick = !!recipe && canQuick(s, recipe);
    const full = shelfFull(s);
    const go = (fn: (r: Recipe) => void) => () => {
      if (this.leaving) return;
      if (full) return toast(this, t('forge.full'));
      if (recipe) fn(recipe);
    };
    if (quick) {
      this.body.add(button(this, 190, buttonY, 300, t('forge.quick'), go(r => this.quick(r)), { style: 'wood' }));
    }
    this.body.add(button(this, quick ? 526 : 360, buttonY, quick ? 340 : 480, t('forge.start'), go(r => {
      act(state => (state.tutorial === 1 ? setTutorial(state, 2) : state));
      this.dive(() => this.scene.start('Minigame', { recipe: r }));
    }), { enabled: !!recipe, size: 40 }));
  }

  /** The pot bursts and the eye falls into the fire. */
  private dive(then: () => void): void {
    this.leaving = true;
    // nothing else on the screen may be tapped on the way in
    this.add.zone(0, 0, 720, this.scale.height).setOrigin(0).setDepth(2000).setInteractive();
    sfx('explode');
    if (calmMotion()) return then();
    this.pot.show(this.brew());
    this.pot.burst();
    const p = this.pot.palette;
    const { x, rimY } = this.pot;
    const y = rimY - 60;
    const { width, height } = this.scale;
    const light = this.add.image(x, y, 'fx-dot').setTint(p.hot).setBlendMode('ADD').setDepth(LAYER.dive).setScale(0.5).setAlpha(0);
    const fill = this.add.rectangle(width / 2, height / 2, width * 2, height * 2, p.mid).setDepth(LAYER.dive + 1).setAlpha(0);
    const k = { v: 0 };
    this.tweens.add({
      targets: k, v: 1, delay: 110, duration: 430, ease: 'Cubic.easeIn',
      onUpdate: () => {
        this.fx.punch(x, y, 0);
        this.fx.hold = k.v * 3.4;
        light.setAlpha(Math.min(1, k.v * 1.6)).setScale(0.5 + k.v * 14);
        fill.setAlpha(Math.max(0, (k.v - 0.55) / 0.45));
      },
      onComplete: then,
    });
  }

  private quick(recipe: Recipe): void {
    let made: ReturnType<typeof forge> | undefined;
    act(s => (made = forge(s, recipe, 'quick')).state);
    if (!made?.weapon) return toast(this, t('forge.failed'));
    sfx('hammer');
    this.scene.start('ForgeResult', { weapon: made.weapon, levelsGained: made.levelsGained, newPair: made.newPair });
  }
}
