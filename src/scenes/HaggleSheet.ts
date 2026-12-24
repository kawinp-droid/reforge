/**
 * Haggling with a special customer, over the shop: first which weapon, then the price. The save holds the offers
 * and the patience; everything here is read from it, so closing and coming back finds the same deal.
 */
import Phaser from 'phaser';
import { HAGGLE } from '../core/config';
import { declineVisitor } from '../core/game';
import { type HaggleView, haggleAsk, haggleFor, haggleTake } from '../core/shop';
import type { Special, Weapon } from '../core/types';
import { t } from '../i18n';
import { act, getState, onChange } from '../store';
import { weaponPic } from '../view/art';
import { Fx } from '../view/fx/Fx';
import { paletteOf } from '../view/fx/palette';
import { Person, type PersonPose, standBehind } from '../view/fx/Person';
import { rays } from '../view/fx/rays';
import { EASE, Timeline } from '../view/fx/Timeline';
import { MOODS, badge, faceKey, priceCoin, sealKey } from '../view/haggleArt';
import { type ScrollList, scrollList } from '../view/list';
import { weaponTitle } from '../view/shopLogic';
import { sfx } from '../view/sound';
import { SPECIAL_LOOKS } from '../view/specialLooks';
import { C, INK, type Button, button, fitText, onShutdown, panel, plate, tappable, txt } from '../view/ui';
import { counter } from './shop/counter';
import { coinTexture } from './shop/stage';

/** How it ended. The save has it already. */
export type HaggleEnd = { sold: number } | 'left' | 'refused' | null;

const D = 900; // as the sell sheet
const WHO = D + 3;
const COUNTER = D + 6;
const UI = D + 8;
const FX = D + 20;
const TOP = 114;

const money = (n: number): string => n.toLocaleString('en-US');

type Step = keyof typeof HAGGLE.ask;

export function openHaggleSheet(scene: Phaser.Scene, onClose: (end: HaggleEnd) => void): { destroy(): void } {
  const { width, height } = scene.scale;
  const kind = getState().visitor!.kind as Special;
  const seed = getState().visitor!.haggle!.seed;
  const look = SPECIAL_LOOKS[kind];
  const play = new Timeline();
  const before = new Set(scene.children.list);
  const fx = new Fx(scene, FX, D + 0.5);
  const fxParts = scene.children.list.filter(o => !before.has(o));
  let parts: Phaser.GameObjects.GameObject[] = [];
  let list: ScrollList | null = null;
  let person: Person | null = null;
  let spin: Phaser.GameObjects.Image | null = null;
  /** The store is being changed from here: not news. */
  let mine = false;
  /** How to leave once what is being shown is over, when there is nothing left to choose. */
  let ending: HaggleEnd | undefined;
  /** This touch was used up bringing the show to its end. */
  let eaten = false;
  let gone = false;
  let last = performance.now();

  const keep = <T extends Phaser.GameObjects.GameObject>(o: T, depth = UI): T => {
    (o as unknown as Phaser.GameObjects.Image).setDepth(depth);
    parts.push(o);
    return o;
  };

  const step = () => {
    const now = performance.now();
    const seen = fx.update(Math.min(50, now - last));
    last = now;
    play.update(seen);
    person?.update(seen);
    if (spin && !fx.calm) spin.angle += seen / 260;
  };
  const down = () => {
    eaten = !play.done;
    if (eaten) play.skip();
  };

  const clear = () => {
    play.clear();
    list?.destroy();
    list = null;
    for (const o of parts) {
      scene.tweens.killTweensOf(o);
      o.destroy();
    }
    parts = [];
    person?.destroy();
    person = null;
    spin = null;
  };

  function destroy(): void {
    if (gone) return;
    gone = true;
    off();
    clear();
    for (const o of fxParts) o.destroy();
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, step);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, destroy);
    scene.input.off('pointerdown', down);
    scene.cameras.main.setScroll(0, 0).setZoom(1).setRotation(0).setOrigin(0.5);
    scene.tweens.timeScale = 1;
  }

  const close = (end: HaggleEnd) => {
    if (gone) return;
    destroy();
    onClose(end);
  };

  /** A tap that only hurried the show does nothing else. */
  const tap = (fn: () => void) => () => {
    if (!eaten && ending === undefined) fn();
  };

  const stand = (pose: PersonPose, top: number, line: number, most: number, x?: number) => {
    const to = standBehind(scene, { special: kind }, pose, { top, line, foot: line + 150, most });
    person = new Person(scene, { special: kind }, pose, WHO, x ?? to.x, to.y, to.size);
    [person.left, person.right] = look.light;
    return to;
  };

  /** The room they stand in: the dark, their colour behind them and the counter. */
  const room = (line: number) => {
    keep(scene.add.rectangle(width / 2, (TOP + height) / 2, width, height - TOP, C.ink, 0.94).setInteractive(), D);
    keep(panel(scene, width / 2, (TOP + height - 8) / 2, 704, height - TOP - 16, 'wood'), D + 1);
    keep(scene.add.image(360, line - 170, 'fx-dot').setDisplaySize(720, 640).setTint(look.aura).setAlpha(0.5).setBlendMode('ADD'), D + 1.5);
    spin = keep(rays(scene, 360, line - 190, 760, look.aura, D + 2).setAlpha(0.3), D + 2);
    // the rays stay inside the panel
    const inside = scene.make.graphics({}, false).fillStyle(0xffffff).fillRect(18, TOP + 8, width - 36, line - TOP);
    parts.push(inside);
    spin.setMask(inside.createGeometryMask());
  };

  const nameRow = (x: number, y: number, w: number) => {
    keep(plate(scene, x, y, w, 76, 'gold'));
    keep(badge(scene, x - w / 2 + 14, y, 88, look.emblem), UI + 0.2);
    keep(fitText(txt(scene, x + 30, y - 1, t(`special.${kind}`), 34, INK.gold, { weight: 700, stroke: true }), w - 100), UI + 0.1);
  };

  // ---- which weapon ----

  function pickView(): void {
    clear();
    const line = 500 + Math.round((height - 1280) * 0.35);
    const shelf = getState().shelf.map(w => ({ w, view: haggleFor(getState(), w.id) }));
    shelf.sort((a, b) => (b.view?.offer ?? -1) - (a.view?.offer ?? -1));
    const none = !shelf.some(o => o.view);
    room(line);
    stand('ask', 236, line, 0.82);
    // the counter reaches down to the shelf, so that no legs show under the card
    keep(counter(scene, line, 148, COUNTER), COUNTER);
    nameRow(360, 168, 500);
    // their terms, on the counter's edge
    keep(plate(scene, 360, line + 36, 660, 76, 'parch'));
    keep(fitText(txt(scene, 360, line + 35, t(`special.want.${kind}`), 34, INK.dark, { weight: 700 }), 610));

    const headY = line + 112;
    keep(txt(scene, 360, headY, none ? t('haggle.none') : t('haggle.pick'), 36, none ? INK.red : INK.gold, { weight: 700, stroke: true }));
    const footer = height - 76;
    const listTop = headY + 36;
    const listH = footer - 62 - listTop;
    list = scrollList(scene, 24, listTop, 672, listH, UI);
    const H = 262;
    const cards: Phaser.GameObjects.Container[] = [];
    shelf.forEach(({ w, view }, i) => {
      const card = weaponCard(w, view);
      card.setPosition(118 + (i % 3) * 218, H / 2 + Math.floor(i / 3) * H);
      list!.content.add(card);
      cards.push(card);
    });
    list.fill(Math.ceil(shelf.length / 3) * H, 0);
    if (!shelf.length) keep(txt(scene, 360, listTop + listH / 2, t('sell.empty'), 34, INK.dim));

    keep(button(scene, 190, footer, 300, t('haggle.send'), tap(() => {
      mine = true;
      act(declineVisitor);
      close('refused');
    }), { style: 'red' }));
    keep(button(scene, 530, footer, 300, t('common.close'), tap(() => close(null)), { style: 'wood' }));
    for (const [i, card] of cards.slice(0, 6).entries()) {
      const y = card.y;
      card.y += 40;
      card.setAlpha(0.02);
      play.span(i * 35, 190, k => card.setY(y + 40 * (1 - k)).setAlpha((card.getData('alpha') as number) * Math.max(0.02, Math.min(1, k))), EASE.back);
    }
  }

  function weaponCard(w: Weapon, view: HaggleView | null): Phaser.GameObjects.Container {
    const wanted = !!view;
    const pic = weaponPic(scene, 0, -44, 132, w.recipe, w.quality, wanted ? w.element : null);
    const name = fitText(txt(scene, 0, 34, `${weaponTitle(getState(), w)} · ${t(`quality.${w.quality}`)}`, 25, wanted ? INK.cream : INK.dim, { weight: 700 }), 190);
    const card = scene.add.container(0, 0, [plate(scene, 0, 0, 212, 250, wanted ? 'slot-on' : 'slot'), pic, name]);
    if (view) {
      card.add([plate(scene, 0, 88, 190, 60, 'gold'), priceCoin(scene, -60, 87, 40)]);
      card.add(fitText(txt(scene, 20, 85, money(view.offer), 38, INK.gold, { weight: 700, stroke: true }), 118));
      if (kind === 'noble') card.add(txt(scene, 0, -98, t('haggle.beauty', { n: Math.round(w.stats.beauty) }), 24, INK.gold, { weight: 700, stroke: true }));
    } else {
      (pic.list[pic.list.length - 1] as Phaser.GameObjects.Image).setTint(0x5a4c46);
      card.add([plate(scene, 0, 82, 150, 58, 'dark'), txt(scene, 0, 80, `✕ ${t('haggle.no')}`, 28, INK.red, { weight: 700 })]);
      card.setAlpha(0.72);
    }
    card.setData('alpha', card.alpha).setData('h', 262);
    if (view) {
      const inside = list!.inside;
      tappable(card, 212, 250, tap(() => {
        if (inside()) bargain(w.id);
      }));
    }
    return card;
  }

  // ---- the price ----

  function bargain(id: number): void {
    const w = getState().shelf.find(x => x.id === id);
    const start = haggleFor(getState(), id);
    if (!w || !start) return pickView();
    clear();
    sfx('whoosh');

    // from the bottom up, so that a tall phone gives the room to the customer
    const takeY = height - 88;
    const askY = takeY - 144;
    const compareY = askY - 112;
    const offerY = compareY - 100;
    const moodY = offerY - 128;
    const line = moodY - 64;
    room(line);
    const to = stand('ready', 222, line, 1, 330);
    keep(counter(scene, line, height - line - 14, COUNTER), COUNTER);

    const ways = [
      keep(button(scene, 138, 168, 216, t('haggle.other'), tap(pickView), { style: 'wood', size: 30, h: 88 })),
      keep(button(scene, 636, 168, 132, t('common.close'), tap(() => close(null)), { style: 'wood', size: 30, h: 88 })),
    ];
    nameRow(408, 168, 290);

    // patience, stacked at their side
    const seals: Phaser.GameObjects.Image[] = [];
    const sealY = (i: number) => line - 256 + i * 92;
    const column = [
      keep(plate(scene, 82, line - 176, 124, 350, 'dark')),
      keep(txt(scene, 82, line - 320, t('haggle.patience'), 28, INK.gold, { weight: 700, stroke: true })),
    ];
    for (let i = 0; i < HAGGLE.patience; i++) {
      seals.push(keep(scene.add.image(82, sealY(i), sealKey(scene, i < start.patience)).setDisplaySize(86, 86), UI + 0.1));
    }

    // the weapon on the table
    const card = keep(scene.add.container(616, line - 112, [
      plate(scene, 0, 0, 164, 214, 'slot-on'),
      weaponPic(scene, 0, -24, 136, w.recipe, w.quality, w.element),
      fitText(txt(scene, 0, 52, weaponTitle(getState(), w), 26, INK.cream, { weight: 700 }), 146),
      fitText(txt(scene, 0, 84, t(`quality.${w.quality}`), 24, INK.gold, { weight: 600 }), 146),
    ]));

    // their face, three steps
    const moodBoard = keep(plate(scene, 360, moodY, 672, 112, 'dark'));
    const faces = MOODS.map((mood, i) => keep(scene.add.image(86 + i * 92, moodY, faceKey(scene, mood)), UI + 0.1));
    const ring = keep(scene.add.image(0, moodY, 'fx-dot').setBlendMode('ADD').setDisplaySize(150, 150), UI + 0.05);
    const mood = keep(txt(scene, 500, moodY - 20, '', 36, INK.cream, { weight: 700, stroke: true }), UI + 0.1);
    const moodSub = keep(txt(scene, 500, moodY + 26, '', 26, INK.dim, { weight: 600 }), UI + 0.1);

    // the offer: the biggest thing on the screen
    const glow = keep(scene.add.image(360, offerY, 'fx-dot').setDisplaySize(760, 260).setTint(0xffc14a).setAlpha(0.3).setBlendMode('ADD'), UI - 0.5);
    const board = keep(plate(scene, 360, offerY, 672, 158, 'gold'));
    const caption = keep(txt(scene, 360, offerY - 47, t('haggle.offer'), 25, INK.cream, { weight: 600, stroke: true }), UI + 0.1);
    const price = keep(txt(scene, 392, offerY + 18, '', 104, INK.gold, { weight: 700, stroke: true }), UI + 0.2);
    const coin = keep(priceCoin(scene, 0, offerY + 18, 84), UI + 0.2);
    const showPrice = (n: number) => {
      price.setText(money(Math.round(n)));
      coin.x = price.x - price.displayWidth / 2 - 50;
    };

    const compareBoard = keep(plate(scene, 360, compareY, 672, 62, 'dark'));
    const ordinary = keep(txt(scene, 200, compareY - 1, t('haggle.ordinary', { n: money(start.ordinary) }), 30, INK.dim, { weight: 600 }), UI + 0.1);
    fitText(ordinary, 300);
    const gain = keep(txt(scene, 524, compareY - 1, '', 36, INK.green, { weight: 700, stroke: true }), UI + 0.2);

    const show = (v: HaggleView) => {
      const percent = Math.round((v.offer / v.ordinary - 1) * 100);
      gain.setText(t(percent > 0 ? 'haggle.better' : percent < 0 ? 'haggle.worse' : 'haggle.same', { n: Math.abs(percent) }));
      gain.setColor(percent >= 0 ? INK.green : INK.red);
      const at = MOODS.indexOf(v.nearness);
      faces.forEach((f, i) => f.setDisplaySize(i === at ? 100 : 62, i === at ? 100 : 62).setAlpha(i === at ? 1 : 0.34).setTint(i === at ? 0xffffff : 0x9a8a80));
      ring.setX(faces[at]!.x).setTint([0x8fdc5e, 0xffc23c, 0xff5038][at]!).setAlpha(0.55);
      mood.setText(t(`haggle.mood.${v.nearness}`)).setColor([INK.green, INK.gold, INK.red][at]!);
      moodSub.setText(t(`haggle.mood.${v.nearness}.sub`));
      if (person) {
        // the face darkens as the limit comes near
        person.left = at === 2 ? mixDown(look.light[0], 0xffbcae) : look.light[0];
        person.right = at === 2 ? mixDown(look.light[1], 0xffbcae) : look.light[1];
        person.tremble = at === 2 && !fx.calm ? 1.6 : 0;
        person.breath = 1 + at * 0.5;
      }
    };
    showPrice(start.offer);
    show(start);

    /** A short word from them or about them, over their chest. */
    const word = (text: string, color: string, size = 40) => {
      const box = keep(scene.add.container(360, line - 46), FX + 2);
      const label = txt(scene, 0, 0, text, size, color, { weight: 700, stroke: true });
      label.setScale(Math.min(1, 620 / label.width));
      box.add([plate(scene, 0, 0, Math.min(680, label.displayWidth + 70), 84, 'dark'), label]);
      box.setScale(0);
      play.span(0, 160, k => box.setScale(k), EASE.back);
      play.span(850, 160, k => box.setAlpha(1 - k));
      play.at(1011, () => box.destroy());
    };

    const count = (from: number, to: number, ms: number) => play.span(0, ms, k => {
      showPrice(from + (to - from) * k);
      price.setScale(1 + Math.sin(k * Math.PI) * 0.18);
    }, EASE.out);

    // ---- the reactions ----

    const accepted = (was: HaggleView, now: HaggleView, step: Step) => {
      sfx('coin');
      count(was.offer, now.offer, 380);
      play.at(381, () => {
        showPrice(now.offer);
        show(now);
        fx.shockRing(360, offerY, 320, 0xffd45a, { life: 260, squash: 0.4 });
      });
      fx.sparks(360, offerY, step === 'lot' ? 40 : 22, paletteOf(null), { spread: 360, speed: 900, size: 0.5, gravity: 500 });
      // a nod
      const y = person!.y;
      person!.kick(-0.08);
      play.span(0, 320, k => (person!.y = y + Math.sin(k * Math.PI * 2) * 14));
      word(t(`haggle.yes.${step}`), INK.green);
    };

    const refused = (was: HaggleView, now: HaggleView) => {
      sfx('clang');
      fx.shake(13);
      fx.flash(0xff3020, 0.35, 220);
      for (let i = now.patience; i < was.patience; i++) crack(i);
      const who = person!;
      who.kick(0.12, -6);
      const x = who.x;
      play.span(0, 420, k => (who.x = x + Math.sin(k * Math.PI * 7) * 22 * (1 - k)));
      who.left = 0x8a4a58;
      who.right = 0xc87064;
      play.at(440, () => show(now));
      if (now.offer !== was.offer) count(was.offer, now.offer, 300);
      board.setTint(0xff9a8a);
      play.at(300, () => {
        board.clearTint();
        showPrice(now.offer);
        price.setScale(1);
      });
      word(t(now.offer > was.offer ? 'haggle.no.raise' : 'haggle.no.flat'), INK.red, 36);
    };

    const crack = (i: number) => {
      const seal = seals[i];
      if (!seal) return;
      seal.setTexture(sealKey(scene, false));
      fx.shards(seal.x, seal.y, 14, 0xe2b65c, 520);
      fx.sparks(seal.x, seal.y, 16, paletteOf('fire'), { spread: 360, speed: 600, size: 0.45 });
      fx.shockRing(seal.x, seal.y, 110, 0xff6a4a, { life: 260 });
      play.span(0, 300, k => seal.setDisplaySize(86 + 34 * (1 - k), 86 + 34 * (1 - k)).setAngle(Math.sin(k * Math.PI * 5) * 18 * (1 - k)), EASE.out);
    };

    const lost = (had: number) => {
      ending = 'left';
      for (const b of [...actions, ...ways]) b.setVisible(false);
      sfx('clang');
      fx.shake(14);
      for (let i = 0; i < had; i++) crack(i);
      const who = person!;
      who.left = 0x55404e;
      who.right = 0x7a5a60;
      who.tremble = 0;
      who.flip = -1;
      const x = who.x;
      play.span(260, 120, k => (who.lean = -6 * k));
      play.show(330, () => sfx('farewell'));
      // off they go, out of the light
      play.span(380, 620, k => {
        who.x = x - 620 * k;
        who.y = to.y - Math.abs(Math.sin(k * Math.PI * 4)) * 22;
        who.box.setAlpha(1 - k * k);
      }, EASE.soft);
      // the faces and the numbers go with them: there is no offer any more
      play.span(200, 300, k => {
        for (const o of [moodBoard, ...faces, ring, mood, moodSub, board, caption, price, coin, compareBoard, ordinary, gain, glow]) o.setAlpha(1 - k);
      });
      // the cracked marks and the weapon go once the cracking has been seen
      play.span(520, 200, k => {
        for (const o of [...column, ...seals, card]) o.setAlpha(1 - k);
      });
      const note = keep(scene.add.container(360, offerY, [
        plate(scene, 0, 0, 640, 170, 'dark'),
        txt(scene, 0, -30, t('haggle.left'), 44, INK.red, { weight: 700, stroke: true }),
        txt(scene, 0, 38, t('haggle.left.sub'), 30, INK.cream, { weight: 600 }),
      ]), FX + 2).setScale(0);
      play.span(520, 200, k => note.setScale(k), EASE.back);
      play.at(2100, () => close('left'));
    };

    const sold = (pay: number) => {
      ending = { sold: pay };
      // nothing left to choose or to read but what was made
      for (const o of [...actions, ...ways, ...column, ...seals, card, moodBoard, ...faces, ring, mood, moodSub,
        board, caption, glow, price, coin, compareBoard, ordinary, gain]) o.setVisible(false);
      sfx('coin');
      const top = 222;
      const win = standBehind(scene, { special: kind }, 'win', { top, line, foot: line + 150, most: 1.05 });
      const who = person!;
      who.set('win');
      Object.assign(who, win, { lean: 0, tremble: 0, breath: 1 });
      [who.left, who.right] = look.light;
      who.kick(-0.14, 6);
      fx.flash(0xffe9a8, 0.6, 300);
      fx.shake(8);
      spin!.clearMask(true).setTint(0xffd45a).setAlpha(0.8).setDisplaySize(1300, 1300);
      fx.embers(360, line, 40, paletteOf(null), 340, 520);
      // coins out of their hands and into ours
      const key = coinTexture(scene);
      for (let i = 0; i < 26; i++) {
        const c = keep(scene.add.image(360, line - 60, key).setVisible(false), FX + 1);
        const out = { x: 60 + Math.random() * 600, y: line - 420 + Math.random() * 380 };
        const at = i * 14;
        const turn = Math.random() * 6;
        play.span(at, 260, k => c.setVisible(true).setPosition(360 + (out.x - 360) * k, line - 60 + (out.y - line + 60) * k).setScale(0.75 * Math.cos(turn + k * 8), 0.75), EASE.out);
        play.span(at + 300, 340, k => c.setPosition(out.x + (46 - out.x) * k, out.y + (48 - out.y) * k).setScale(0.6 * Math.cos(turn + k * 9), 0.6), EASE.fast);
        play.at(at + 641, () => {
          c.setVisible(false);
          if (i % 5 === 0) {
            sfx('coin');
            fx.shockRing(46, 48, 80, 0xffd45a, { life: 200, from: 10 });
          }
        });
      }
      // the total takes the place of the choices
      const total = keep(scene.add.container(360, Math.round((offerY + compareY) / 2), [
        plate(scene, 0, 0, 672, 250, 'gold'),
        txt(scene, 0, -62, t('haggle.sold'), 56, INK.cream, { weight: 700, stroke: true }),
      ]), FX + 2).setScale(0);
      const sum = txt(scene, 34, 50, `+${money(pay)}`, 110, INK.gold, { weight: 700, stroke: true });
      total.add([sum, priceCoin(scene, 34 - sum.width / 2 - 52, 50, 86)]);
      play.span(120, 260, k => total.setScale(k), EASE.back);
      play.show(130, () => sfx('success'));
      play.at(1900, () => close({ sold: pay }));
    };

    const ask = (which: Step) => {
      const was = haggleFor(getState(), id);
      if (!was) return;
      mine = true;
      act(s => haggleAsk(s, id, which));
      mine = false;
      const now = haggleFor(getState(), id);
      if (!now) lost(was.patience);
      else if (now.patience < was.patience) refused(was, now);
      else accepted(was, now, which);
    };

    const askButton = (x: number, which: Step, cost: number, style: 'wood' | 'red') => {
      const b = keep(button(scene, x, askY, 328, '', tap(() => ask(which)), { style, h: 136 }));
      b.add(fitText(txt(scene, 0, -31, t(`haggle.ask.${which}`, { n: Math.round(HAGGLE.ask[which] * 100) }), 34, INK.cream, { weight: 700, stroke: true }), 290));
      // what a refusal costs, drawn as the marks that would break
      const risk = txt(scene, 0, 24, t('haggle.risk'), 26, INK.gold, { weight: 600, stroke: true });
      const wide = risk.width + 8 + cost * 46;
      risk.x = -wide / 2 + risk.width / 2;
      b.add(risk);
      for (let i = 0; i < cost; i++) b.add(scene.add.image(-wide / 2 + risk.width + 31 + i * 46, 24, sealKey(scene, false)).setDisplaySize(44, 44));
      return b;
    };
    const actions: Button[] = [
      askButton(192, 'little', HAGGLE.refuse.little.patience, 'wood'),
      askButton(528, 'lot', HAGGLE.refuse.lot.patience, 'red'),
      keep(button(scene, 360, takeY, 672, t('haggle.take'), tap(() => {
        const now = haggleFor(getState(), id);
        if (!now) return;
        mine = true;
        act(s => haggleTake(s, id));
        mine = false;
        if (getState().visitor) return;
        sold(now.offer);
      }), { h: 128, size: 52 })),
    ];

    // they step up to the table
    const x = person!.x;
    play.span(0, 220, k => {
      person!.x = x + 60 * (1 - k);
      card.setScale(0.4 + 0.6 * k);
      board.setScale(0.9 + 0.1 * k, 1);
    }, EASE.back);
  }

  const off = onChange(() => {
    if (mine || ending !== undefined) return;
    // they are gone, or someone else stands there now
    if (getState().visitor?.haggle?.seed !== seed) close(null);
  });
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, step);
  scene.input.on('pointerdown', down);
  onShutdown(scene, destroy);
  pickView();
  return { destroy };
}

/** Two tints laid over each other. */
function mixDown(a: number, b: number): number {
  const part = (shift: number) => (Math.round((((a >> shift) & 255) * ((b >> shift) & 255)) / 255) << shift);
  return part(16) | part(8) | part(0);
}
