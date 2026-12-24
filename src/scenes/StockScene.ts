import { showcasePlaces } from '../core/shop';
import { openShowcase } from './ShowcaseSheet';
import Phaser from 'phaser';
import { CRAFT, SHOP } from '../core/config';
import { basePrice } from '../core/craft';
import { BASE_MATERIALS, MATERIALS, PAIRS, slotOf } from '../core/data';
import { buyMaterial, nameMasterpiece, shelfSize, wholesalePrice } from '../core/game';
import { huntReady } from '../core/hunting';
import type { GameState, Slot, Weapon } from '../core/types';
import { t } from '../i18n';
import { act, getState, onChange } from '../store';
import { stockReagents, stockShows } from '../view/alchemyView';
import { art, fit, lazyArt, matKeys, weaponPic } from '../view/art';
import { shownState } from '../view/flags';
import { Fx } from '../view/fx/Fx';
import { PALETTE } from '../view/fx/palette';
import { createHoldBuy } from '../view/holdBuy';
import { type ScrollList, scrollList, tabs } from '../view/list';
import { askNames } from '../view/nameEntry';
import { NAV_HEIGHT, bottomNav } from '../view/nav';
import { takeData } from '../view/sceneData';
import { loadRoom, shopRoom } from '../view/shopRoom';
import { weaponTitle } from '../view/shopLogic';
import { music, sfx } from '../view/sound';
import { DEPTH, DRAG_PX, INK, button, calm, coinBar, drawPanel, enter, fitText, onShutdown, plate, tappable, toast, txt, unknownTag } from '../view/ui';

const TABS = ['weapons', 'materials', 'recipes', 'masters'] as const;
const SLOTS: Slot[] = ['metal', 'core', 'grip'];

/** How far a finger may slip while it holds a buy button that has started to repeat. */
const HOLD_SLIP = 90;

/** A buy button held down. `tally` is the growing "+12"; it exists once the button has started to repeat. */
interface Hold {
  id: string;
  cost: number;
  pointer: Phaser.Input.Pointer;
  count: ReturnType<typeof createHoldBuy>;
  got: number;
  rang: number;
  tally: Phaser.GameObjects.Text | null;
}

export class StockScene extends Phaser.Scene {
  private tab = 0;
  private key = '';
  private list: ScrollList | null = null;
  private bar: Phaser.GameObjects.Container[] = [];
  private y = 0;
  private fx!: Fx;
  private hold: Hold | null = null;

  constructor() {
    super('Stock');
  }

  init(data: { tab?: number }): void {
    const { tab } = takeData(data);
    if (tab !== undefined) this.tab = tab;
  }

  preload(): void {
    const s = getState();
    loadRoom(this);
    const mixed = MATERIALS.filter(m => stockShows(s, m.id)).map(m => m.id);
    lazyArt(this, matKeys([...mixed, ...stockReagents(shownState(s))]));
  }

  create(): void {
    this.fx = new Fx(this, DEPTH.popup + 5, 0);
    this.list = null;
    this.bar = [];
    this.key = '';
    this.hold = null;
    music('shop');
    shopRoom(this, 0.62);
    coinBar(this, t('title.stock'));
    bottomNav(this, 'stock');
    this.draw();
    onShutdown(this, onChange(() => this.draw()));
    // a call or another app in the middle of a hold: the finger may never be seen to lift
    const stop = () => this.endHold();
    for (const name of [Phaser.Core.Events.BLUR, Phaser.Core.Events.HIDDEN]) {
      this.game.events.on(name, stop);
      onShutdown(this, () => this.game.events.off(name, stop));
    }
  }

  /** Rebuilds the open tab, only when what it shows has changed. */
  private draw(): void {
    // rebuilding the rows would take the held button away from under the finger: endHold draws
    if (this.hold?.tally) return;
    const s = getState();
    const shows = [[s.shelf, s.upgrades.shelf, s.showcase, s.shopSize], [s.materials, s.coins, s.alchemy.found, s.blessing.level], s.pairs, s.masterpieces][this.tab];
    const key = `${JSON.stringify(shows)}${this.tab}`;
    if (key === this.key) return;
    const same = this.key.endsWith(String(this.tab));
    this.key = key;
    const at = same ? this.list?.offset() ?? 0 : 0;
    this.list?.destroy();
    for (const o of this.bar) o.destroy();
    this.bar = tabs(this, 160, TABS.map(x => t(`stock.${x}`)), this.tab, i => {
      this.tab = i;
      this.draw();
    });
    this.list = scrollList(this, 20, 216, 680, this.scale.height - NAV_HEIGHT - 224);
    this.y = 0;
    [() => this.weapons(s), () => this.materials(s), () => this.recipes(s), () => this.masters(s)][this.tab]();
    this.list.fill(this.y + 8, at);
    // a fresh tab slides its rows in from the side (never up or down: the list reads their height)
    if (!same) enter(this, this.list.content.list.slice(0, 9).map(row => [row]), 70, 0);
  }

  update(_time: number, delta: number): void {
    this.fx.update(delta);
    this.holding(delta);
  }

  /** Buys on and on, faster and faster, while a buy button is held. */
  private holding(delta: number): void {
    const h = this.hold;
    if (!h) return;
    if (!h.pointer.isDown || h.pointer.getDistance() > (h.tally ? HOLD_SLIP : DRAG_PX)) return this.endHold();
    const n = Math.min(h.count.advance(delta), Math.floor(getState().coins / h.cost));
    if (getState().coins < h.cost) {
      // out of coins. A press that never got going leaves the word to the tap
      if (!h.tally) return;
      this.endHold();
      return toast(this, t('stock.poor'));
    }
    if (n < 1) return;
    const row = this.rowOf(h.id);
    if (!row) return this.endHold();
    if (!h.tally) {
      this.list!.letGo();
      h.tally = txt(this, 80, -36, '', 30, INK.green, { weight: 700, stroke: true, origin: [1, 0.5] });
      row.add(h.tally);
    }
    h.got += n;
    act(x => buyMaterial(x, h.id, n));
    // the coin rings on for longer than a step
    if (this.time.now - h.rang > 150) {
      h.rang = this.time.now;
      sfx('coin');
    }
    h.tally.setText(`+${h.got}`);
    const owned = row.getData('owned') as Phaser.GameObjects.Text;
    owned.setText(t('forge.owned', { n: getState().materials[h.id] ?? 0 }));
    if (calm()) return;
    const picture = row.getData('picture') as Phaser.GameObjects.Image;
    const size = row.getData('size') as number;
    const p = row.getWorldTransformMatrix().transformPoint(-276, 0);
    this.fx.sparks(p.x, p.y, 7, PALETTE.none, { speed: 460, size: 0.4 });
    this.tweens.killTweensOf([picture, h.tally]);
    this.tweens.add({ targets: picture, scale: { from: size * 1.3, to: size }, duration: 150, ease: 'Quad.easeOut' });
    this.tweens.add({ targets: h.tally, scale: { from: 1.35, to: 1 }, duration: 150, ease: 'Quad.easeOut' });
  }

  private endHold(): void {
    const h = this.hold;
    this.hold = null;
    if (!h?.tally) return;
    this.draw();
    this.bought(h.id, h.got);
  }

  private rowOf(id: string): Phaser.GameObjects.Container | undefined {
    return (this.list?.content.list as Phaser.GameObjects.Container[] | undefined)?.find(x => x.getData('id') === id);
  }

  /** The bought thing jumps into the bag. */
  private bought(id: string, n = 1): void {
    const row = this.rowOf(id);
    if (!row || calm()) return;
    const picture = row.getData('picture') as Phaser.GameObjects.Image;
    const p = row.getWorldTransformMatrix().transformPoint(-276, 0);
    this.fx.sparks(p.x, p.y, 22, PALETTE.none, { speed: 520, size: 0.45 });
    this.fx.shockRing(p.x, p.y, 130, 0xffd080);
    this.tweens.add({ targets: picture, scale: { from: picture.scale * 1.7, to: picture.scale }, angle: { from: -16, to: 0 }, duration: 320, ease: 'Back.easeOut' });
    const one = txt(this, 80, -34, `+${n}`, 34, INK.green, { weight: 700, stroke: true, origin: [1, 0.5] });
    row.add(one);
    this.tweens.add({ targets: one, y: -52, scale: { from: 1.8, to: 1 }, duration: 260, ease: 'Back.easeOut' });
    this.tweens.add({ targets: one, scale: 0, delay: 420, duration: 180, ease: 'Back.easeIn', onComplete: () => one.destroy() });
  }

  private row(h: number, items: Phaser.GameObjects.GameObject[], framed = true): Phaser.GameObjects.Container {
    if (framed) {
      const g = this.add.graphics();
      drawPanel(g, 672, h - 12, 'dark', 20);
      items = [g, ...items];
    }
    const row = this.add.container(340, this.y + h / 2, items).setData('h', h);
    this.list!.content.add(row);
    this.y += h;
    return row;
  }

  private note(line: string, h = 70): void {
    this.row(h, [txt(this, 0, 0, line, 28, INK.gold, { weight: 600 })], false);
  }

  private weaponRow(s: GameState, w: Weapon, extra: Phaser.GameObjects.GameObject[] = []): Phaser.GameObjects.Container {
    const { metal, core, grip } = w.recipe;
    const element = w.element ? t(`trait.${w.element}`) : t('element.none');
    const stat = (key: string, v: number) => `${t(key)} ${Math.round(v)}`;
    return this.row(190, [
      plate(this, -254, 0, 140, 150, 'slot'),
      weaponPic(this, -254, 0, 126, w.recipe, w.quality, w.element),
      txt(this, -174, -58, `${weaponTitle(s, w)} · ${t(`quality.${w.quality}`)}`, 32, INK.cream, { weight: 700, origin: [0, 0.5] }),
      txt(this, -174, -20, `${[metal, core, grip].map(id => t(`mat.${id}`)).join(' · ')} · ${element}`, 24, INK.dim, { origin: [0, 0.5] }),
      fitText(txt(this, -174, 20, [stat('stat.power', w.stats.power), stat('stat.durability', w.stats.durability - w.wear), stat('stat.beauty', w.stats.beauty)].join('  '), 26, INK.cream, { origin: [0, 0.5] }), extra.length ? 318 : 490),
      txt(this, -174, 58, t('ret.price', { n: basePrice(w.stats) }), 28, INK.gold, { weight: 700, origin: [0, 0.5] }),
      ...extra,
    ]);
  }

  /** The way to the showcase, above the shelf it is filled from. */
  private showcaseRow(s: GameState, places: number): void {
    this.row(132, [button(this, 0, 0, 620, t('case.open', { n: s.showcase.length, max: places }), () => {
      if (this.list!.inside()) openShowcase(this);
    }, { h: 100, size: 36 })]);
  }

  private weapons(s: GameState): void {
    const places = showcasePlaces(s);
    if (places > 0) this.showcaseRow(s, places);
    this.note(t('stock.shelf', { n: s.shelf.length, max: shelfSize(s) }));
    for (const w of s.shelf) {
      const take = () => {
        if (this.list!.inside()) this.scene.start('HuntPick', { weaponId: w.id });
      };
      this.weaponRow(s, w, huntReady(s) ? [button(this, 236, 42, 170, t('hunt.take'), take, { h: 88, size: 30, style: 'wood' })] : []);
    }
    // the places still free on the shelf
    if (s.shelf.length) {
      for (let i = s.shelf.length; i < shelfSize(s); i++) this.row(108, [plate(this, 0, 0, 672, 96, 'slot').setAlpha(0.55)], false);
    }
    if (!s.shelf.length) {
      this.row(200, [
        txt(this, 0, -40, t('stock.weapons.none'), 30, INK.dim),
        button(this, 0, 40, 300, t('shop.forge'), () => this.scene.start('Forge')),
      ], false);
    }
  }

  private materials(s: GameState): void {
    this.row(52, [txt(this, 0, 4, t('stock.hold'), 26, INK.dim)], false);
    for (const slot of SLOTS) {
      this.note(t(`slot.${slot}`));
      for (const m of MATERIALS) {
        if (m.slot === slot && stockShows(s, m.id)) this.materialRow(s, m.id);
      }
    }
    const reagents = stockReagents(shownState(s));
    if (reagents.length) this.note(t('stock.reagents'));
    for (const id of reagents) this.materialRow(s, id);
  }

  private materialRow(s: GameState, id: string): void {
    const slot = slotOf(id);
    const m = slot ? MATERIALS.find(x => x.id === id)! : null;
    const items: Phaser.GameObjects.GameObject[] = [
      plate(this, -276, 0, 96, 96, 'slot'),
      fit(this.add.image(-276, 0, art(`mat-${id}`)), 78),
      fitText(txt(this, -218, -22, t(`mat.${id}`), 30, INK.cream, { weight: 700, origin: [0, 0.5] }), 210),
      txt(this, -218, 20, m ? m.traits.map(x => t(`trait.${x}`)).join(' · ') : t('stock.reagent.sub'), 24, m ? INK.gold : INK.dim, { origin: [0, 0.5] }),
      txt(this, 80, 0, t('forge.owned', { n: s.materials[id] ?? 0 }), 30, INK.white, { weight: 700, origin: [1, 0.5] }),
    ];
    const cost = wholesalePrice(id);
    if (cost !== null) {
      const buy = button(this, 214, 0, 220, `${t('stock.buy')} · ${cost}`, () => {
        // letting go of a button that has been buying is not one more tap
        if (this.hold?.tally || !this.list!.inside()) return;
        if (getState().coins < cost) return toast(this, t('stock.poor'));
        sfx('coin');
        act(x => buyMaterial(x, id, 1));
        this.bought(id);
      }, { h: 92, size: 30, style: s.coins < cost ? 'wood' : 'gold' });
      buy.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        if (!this.hold) this.hold = { id, cost, pointer, count: createHoldBuy(), got: 0, rang: 0, tally: null };
      });
      items.push(buy);
    } else {
      // mixed things come from the table, the rest only from adventurers
      const from = BASE_MATERIALS.some(x => x.id === id) && !s.alchemy.found.includes(id) ? 'stock.fromtrips' : 'stock.frommix';
      items.push(txt(this, 214, 0, t(from), 24, INK.dim, { wrap: 200 }));
    }
    this.row(124, items).setData({ id, picture: items[1], size: (items[1] as Phaser.GameObjects.Image).scale, owned: items[4] });
  }

  private recipes(s: GameState): void {
    this.note(t('stock.found', { n: s.pairs.length, max: PAIRS.length }));
    for (const p of PAIRS.filter(x => s.pairs.includes(x.id))) {
      this.row(128, [
        txt(this, -300, -24, t(`pair.${p.id}`), 34, INK.gold, { weight: 700, origin: [0, 0.5] }),
        txt(this, -300, 24, `${t(`trait.${p.a}`)} + ${t(`trait.${p.b}`)}`, 28, INK.cream, { origin: [0, 0.5] }),
        txt(this, 296, 0, `×${CRAFT.pairMult}`, 40, INK.green, { weight: 700, origin: [1, 0.5] }),
      ]);
    }
    // the rest as tags, six to a line
    const hidden = PAIRS.length - s.pairs.length;
    if (hidden > 0) this.note(t('stock.unknown.sub'), 60);
    for (let i = 0; i < hidden; i += 6) {
      this.row(62, Array.from({ length: Math.min(6, hidden - i) }, (_, k) => unknownTag(this, -260 + k * 104, 0)).flat(), false);
    }
  }

  private masters(s: GameState): void {
    if (!s.masterpieces.length) return void this.note(t('stock.masters.none'), 200);
    for (const { name, weapon } of s.masterpieces) {
      const unnamed = !name;
      const row = this.weaponRow(s, weapon, unnamed ? [txt(this, 310, 58, `✎ ${t('stock.masters.name')}`, 24, INK.green, { weight: 600, origin: [1, 0.5] })] : []);
      if (unnamed) {
        tappable(row, 672, 178, () => {
          if (this.list!.inside()) this.askName(weapon);
        });
      }
    }
  }

  private askName(weapon: Weapon): void {
    const hero = getState().heroName;
    askNames(this, {
      title: t('result.name.title'),
      ok: t('result.name.ok'),
      error: t('names.bad', { max: SHOP.nameMax }),
      fields: [{
        label: t('result.name.label'),
        value: [...t('result.name.default', { type: t(`type.${weapon.recipe.type}`), hero })].slice(0, SHOP.nameMax).join(''),
        check: raw => (raw.trim() && [...raw.trim()].length <= SHOP.nameMax ? raw.trim() : null),
      }],
    }, ([name]) => act(s => nameMasterpiece(s, weapon.id, name)));
  }
}
