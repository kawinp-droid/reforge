import Phaser from 'phaser';
import { TUTORIAL } from '../core/config';
import { declineVisitor, offerFor, sell, setTutorial } from '../core/game';
import { dungeon } from '../core/data';
import type { Weapon } from '../core/types';
import { t } from '../i18n';
import { act, getState, onChange } from '../store';
import { portraitKey, thumb, weaponPic } from '../view/art';
import { type ScrollList, scrollList } from '../view/list';
import { type Offer, riskWord, sortedShelf, waitingFor, weaponTitle } from '../view/shopLogic';
import { C, INK, button, drawPanel, enter, fitText, onShutdown, panel, plate, popup, toast, txt } from '../view/ui';

export interface SellSheet {
  /** The first sale button, for the tutorial to point at. */
  target: Phaser.Geom.Rectangle;
  destroy(): void;
}

const DEPTH = 900; // under the tutorial, over the shop
const ROW = 230;
const RISK_INK = { safe: INK.green, risky: INK.gold, deadly: INK.red };

/** How the sheet was closed. The save already holds it: what is shown after is only a show. */
export type SheetEnd = { sold: { weapon: Weapon; price: number; chance: number | null }; message: string } | 'refused' | null;

/** The shelf, offered to whoever is at the counter. */
export function openSellSheet(scene: Phaser.Scene, onClose: (end: SheetEnd) => void): SellSheet {
  const { width, height } = scene.scale;
  const top = 114;
  const listTop = top + 196;
  const footer = height - 76;
  const parts: Phaser.GameObjects.GameObject[] = [];
  let rows: Phaser.GameObjects.GameObject[] = [];
  let list: ScrollList | null = null;
  let shown = '';
  let gone = false;
  /** The question asked before a sale that is very likely to cost a life. */
  let question: Phaser.GameObjects.Container | null = null;

  const keep = <T extends Phaser.GameObjects.GameObject & { setDepth(d: number): unknown }>(o: T, depth = DEPTH + 1): T => {
    o.setDepth(depth);
    parts.push(o);
    return o;
  };
  keep(scene.add.rectangle(width / 2, (top + height) / 2, width, height - top, C.ink, 0.8).setInteractive(), DEPTH);
  keep(panel(scene, width / 2, (top + height - 8) / 2, 704, height - top - 16, 'wood'));

  const s = getState();
  const a = s.town.find(x => x.id === s.visitor?.adventurerId);
  if (a) {
    const d = dungeon(s.visitor!.dungeon!);
    keep(plate(scene, 108, top + 100, 160, 164, 'slot-on'));
    keep(thumb(scene, 108, top + 100, 134, portraitKey(a.look)));
    keep(txt(scene, 210, top + 52, `${a.name} · ${t(`race.${a.look}`)}`, 34, INK.gold, { weight: 700, origin: [0, 0.5] }));
    keep(txt(scene, 210, top + 102, t('sell.going', { dungeon: t(`dungeon.${d.id}`), element: t(`trait.${d.element}`) }), 28, INK.cream, { origin: [0, 0.5] }));
    keep(txt(scene, 210, top + 146, `${t('ret.level', { n: a.level })} · ${t('sell.likes', { type: t(`type.${a.favourite}`) })}`, 28, INK.green, { origin: [0, 0.5] }));
  } else {
    keep(txt(scene, width / 2, top + 72, t('sell.title'), 40, INK.gold, { weight: 700 }));
    keep(txt(scene, width / 2, top + 130, t('sell.villager'), 28, INK.cream));
  }

  const tutorial = s.tutorial <= TUTORIAL.sell;
  if (!tutorial) {
    keep(button(scene, 190, footer, 300, t('sell.refuse'), () => {
      destroy();
      act(declineVisitor);
      onClose('refused');
    }, { style: 'red' }));
  }
  keep(button(scene, tutorial ? width / 2 : 530, footer, 300, t('common.close'), () => {
    destroy();
    onClose(null);
  }, { style: 'wood' }));

  const trySell = (weapon: Weapon, offer: Offer) => {
    // the numbers may have moved since they were drawn: never sell on ones the player did not see
    if (JSON.stringify(offerFor(getState(), weapon.id)) !== JSON.stringify(offer)) {
      draw();
      return toast(scene, t('sell.changed'));
    }
    const where = getState().visitor?.dungeon;
    destroy();
    act(state => {
      const next = sell(state, weapon.id, Date.now());
      // one change: closing the game in between must not leave the tutorial on "sell" with no customer
      return next !== state && state.tutorial === TUTORIAL.sell ? setTutorial(next, TUTORIAL.sell + 1) : next;
    });
    onClose({
      sold: { weapon, price: offer.price, chance: offer.chance },
      message: where ? t('shop.sold', { dungeon: t(`dungeon.${where}`) }) : t('shop.sold.villager'),
    });
  };

  const row = (weapon: Weapon, offer: Offer, y: number, inside: () => boolean) => {
    const g = scene.add.graphics();
    drawPanel(g, 660, ROW - 14, 'dark', 20);
    const quality = t(`quality.${weapon.quality}`);
    const { metal, core, grip } = weapon.recipe;
    const items: Phaser.GameObjects.GameObject[] = [
      g,
      plate(scene, -258, 0, 134, 148, 'slot'),
      weaponPic(scene, -258, 0, 124, weapon.recipe, weapon.quality, weapon.element),
      txt(scene, -184, -74, `${weaponTitle(getState(), weapon)} · ${quality}`, 30, INK.cream, { weight: 700, origin: [0, 0.5] }),
      txt(scene, -184, -38, [metal, core, grip].map(id => t(`mat.${id}`)).join(' · '), 24, INK.dim, { origin: [0, 0.5] }),
      txt(scene, -184, 0, t('ret.price', { n: offer.price }), 34, INK.gold, { weight: 700, origin: [0, 0.5] }),
    ];
    if (offer.chance !== null) {
      const color = offer.chance >= 0.7 ? INK.green : offer.chance >= 0.45 ? INK.gold : INK.red;
      items.push(txt(scene, -184, 40, t('sell.chance', { n: Math.round(offer.chance * 100) }), 28, color, { weight: 600, origin: [0, 0.5] }));
    }
    // a villager takes it home: nothing to risk
    if (offer.lossRisk !== null) {
      const { word, percent } = riskWord(offer.lossRisk);
      const line = fitText(txt(scene, -172, 77, t(`sell.risk.${word}`, { n: percent }), 24, RISK_INK[word], { weight: 700, origin: [0, 0.5] }), 318);
      // sunk into the panel, so that it is read before the button is pressed
      items.push(plate(scene, -184 + (line.displayWidth + 24) / 2, 76, line.displayWidth + 24, 44, 'slot'), line);
    }
    // wanted for an order: it should not go by mistake
    if (waitingFor(getState(), weapon)) {
      // the name and the materials give way to the mark
      for (const line of [items[3], items[4]]) fitText(line as Phaser.GameObjects.Text, 276);
      items.push(plate(scene, 210, -56, 216, 56, 'gold'), fitText(txt(scene, 210, -56, t('order.fits'), 21, INK.gold, { weight: 700, stroke: true }), 164));
    }
    // low enough to clear a long line of materials
    const ok = button(scene, 244, 40, 144, t('sell.do'), () => {
      if (!inside()) return;
      if (offer.lossRisk !== null && riskWord(offer.lossRisk).word === 'deadly') ask(weapon, offer);
      else trySell(weapon, offer);
    }, { h: 104 });
    items.push(ok);
    return scene.add.container(336, y, items).setData('h', ROW);
  };

  const closeQuestion = () => {
    question?.destroy();
    question = null;
  };

  /** "Really?", naming who would go: the sale goes on only from here, on the numbers the player saw. */
  function ask(weapon: Weapon, offer: Offer): void {
    const s = getState();
    const who = s.town.find(x => x.id === s.visitor?.adventurerId);
    if (!who || offer.lossRisk === null) return trySell(weapon, offer);
    closeQuestion();
    const { percent } = riskWord(offer.lossRisk);
    const x = width / 2;
    const y = height / 2 + 20;
    const layer = (question = popup(scene, 0.8));
    const title = txt(scene, x, y - 112, t('sell.sure.title', { name: who.name }), 40, INK.gold, { weight: 700, stroke: true, wrap: 560 });
    layer.add([
      panel(scene, x, y, 640, 700, 'wood'),
      plate(scene, x, y - 252, 188, 188, 'slot-on'),
      thumb(scene, x, y - 252, 156, portraitKey(who.look)),
      title,
      // the weapon in question, and the chance in the same words as on the shelf
      plate(scene, x - 200, y + 8, 132, 132, 'slot'),
      weaponPic(scene, x - 200, y + 8, 116, weapon.recipe, weapon.quality, weapon.element),
      txt(scene, x + 80, y + 8, t('sell.sure.text', { n: percent, name: who.name }), 30, INK.red, { weight: 700, wrap: 400 }),
      button(scene, x, y + 148, 440, t('sell.sure.no'), closeQuestion, { h: 108 }),
      button(scene, x, y + 270, 440, t('sell.sure.yes'), () => {
        closeQuestion();
        trySell(weapon, offer);
      }, { h: 100, style: 'red' }),
    ]);
  }

  function draw(): void {
    const offers = sortedShelf(getState());
    const signature = JSON.stringify(offers.map(o => [o.weapon.id, o.weapon.name, o.offer, waitingFor(getState(), o.weapon)?.id]));
    if (signature === shown) return;
    shown = signature;
    const at = list?.offset() ?? 0;
    list?.destroy();
    for (const o of rows) o.destroy();
    rows = [];
    list = scrollList(scene, 24, listTop, 672, footer - 62 - listTop, DEPTH + 2);
    offers.forEach(({ weapon, offer }, i) => list!.content.add(row(weapon, offer, i * ROW + ROW / 2, list!.inside)));
    if (!offers.length) {
      rows.push(txt(scene, width / 2, listTop + 200, t('sell.empty'), 32, INK.dim).setDepth(DEPTH + 2));
      rows.push(button(scene, width / 2, listTop + 310, 320, t('shop.forge'), () => scene.scene.start('Forge')).setDepth(DEPTH + 2));
    }
    // the bare hooks below what is on the shelf
    for (let y = listTop + offers.length * ROW; offers.length && y + ROW <= footer - 62; y += ROW) {
      rows.push(plate(scene, width / 2, y + ROW / 2, 660, ROW - 14, 'slot').setDepth(DEPTH + 1).setAlpha(0.4));
    }
    list.fill(offers.length * ROW, at);
  }

  function destroy(): void {
    if (gone) return;
    gone = true;
    off();
    closeQuestion();
    list?.destroy();
    for (const o of [...parts, ...rows]) o.destroy();
  }

  const off = onChange(draw);
  onShutdown(scene, off);
  draw();
  if (list) enter(scene, (list as ScrollList).content.list.slice(0, 6).map(r => [r]), 70, 0);
  return { target: new Phaser.Geom.Rectangle(24 + 336 + 244 - 80, listTop + ROW / 2 + 40 - 60, 160, 120), destroy };
}
