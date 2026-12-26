import Phaser from 'phaser';
import { EXPEDITION, HUNT, SUPPLIES } from '../core/config';
import { DUNGEONS, HUNTS, dungeon } from '../core/data';
import { BEATS } from '../core/expedition';
import { FLOORS, floorLimit, floorsCleared, huntBreaks, huntReady, huntWear, openFloor, openHunts } from '../core/hunting';
import { supplyCost } from '../core/supplies';
import type { Supply, Weapon } from '../core/types';
import { t } from '../i18n';
import { closedFloorHint } from '../view/stageHint';
import { getState, onChange } from '../store';
import { art, cover, lazyArt, weaponPic } from '../view/art';
import { readFlag, writeFlag } from '../view/flags';
import { type ScrollList, scrollList } from '../view/list';
import { NAV_HEIGHT, bottomNav } from '../view/nav';
import { floorMap, mapKeys } from '../view/hunt/floorMap';
import { HUNT_LOOKS } from '../view/hunt/looks';
import { cutPieces, loadPieces, piece } from '../view/hunt/pieces';
import { SUPPLY_PICS, supplyGlow, supplyIcon, tickIcon } from '../view/hunt/supplyIcons';
import { shownPath } from '../view/pathLogic';
import { takeData } from '../view/sceneData';
import { weaponTitle } from '../view/shopLogic';
import { music, sfx } from '../view/sound';
import { INK, button, calm, coinBar, enter, fitText, onShutdown, panel, plate, popup, tappable, toast, txt } from '../view/ui';

const PLACE = 'hunt.place';
const ROW = 146;
const SHELF: Supply[] = ['potion', 'salve', 'whetstone', 'charm'];

/** Before a hunt: which dungeon and floor on its map, then which weapon off the shelf. */
export class HuntPickScene extends Phaser.Scene {
  private place = '';
  private weaponId: number | null = null;
  private list: ScrollList | null = null;
  private parts: Phaser.GameObjects.GameObject[] = [];
  private key = '';
  private picks: Supply[] = [];
  private view: 'map' | 'gear' = 'map';
  private floor = 1;

  constructor() {
    super('HuntPick');
  }

  preload(): void {
    loadPieces(this);
    lazyArt(this, Object.values(SUPPLY_PICS));
    if (huntReady(getState())) lazyArt(this, mapKeys(openHunts(getState())));
  }

  create(data: { weaponId?: number; dungeon?: string }): void {
    const { weaponId, dungeon: wanted } = takeData(data);
    if (!huntReady(getState())) return void this.scene.start('Town');
    music('shop');
    cutPieces(this);
    cover(this, 'bg-shop', 0.68);
    coinBar(this, t('title.hunt'));
    bottomNav(this, 'town');
    const open = openHunts(getState());
    const last = wanted ?? readFlag(PLACE) ?? '';
    this.place = open.includes(last) ? last : open[open.length - 1];
    this.weaponId = weaponId ?? null;
    this.list = null;
    this.parts = [];
    this.key = '';
    this.picks = [];
    this.view = 'map';
    this.floor = openFloor(getState(), this.place);
    this.draw(true);
    // the clock alone changes nothing here
    onShutdown(this, onChange(() => this.draw()));
  }

  private draw(first = false): void {
    const s = getState();
    const open = openHunts(s);
    // the strongest is chosen for him until he picks another
    if (!s.shelf.some(w => w.id === this.weaponId)) {
      this.weaponId = s.shelf.reduce<Weapon | null>((a, w) => (!a || w.stats.power > a.stats.power ? w : a), null)?.id ?? null;
    }
    // a dearer dungeon may be more than he can pay for
    while (this.picks.length && this.cost() > s.coins) this.picks.pop();
    const key = JSON.stringify([this.view, this.floor, this.place, this.weaponId, open, s.shelf, s.floors, this.picks, s.coins]);
    if (key === this.key) return;
    this.key = key;
    const at = this.list?.offset() ?? 0;
    this.list?.destroy();
    this.list = null;
    for (const o of this.parts) o.destroy();
    this.parts = [];
    const { height } = this.scale;
    // a save replaced under us may hold less
    this.floor = Math.min(this.floor, openFloor(s, this.place));
    if (this.view === 'map') return this.map(open, first);

    const d = dungeon(this.place);
    this.header();

    const tiers = d.drops.map(([tier]) => tier);
    const info = t('hunt.info', { power: d.power, element: t(`trait.${d.element}`), from: Math.min(...tiers), to: Math.max(...tiers) });
    this.band(360, 320, txt(this, 360, 320, info, 27, INK.cream, { weight: 600 }));
    const pick = txt(this, 44, 367, t('hunt.pick'), 28, INK.gold, { weight: 700, origin: [0, 0.5] });
    this.band(28 + (pick.width + 32) / 2, 367, pick);

    // from the bottom up: the button, what a run costs the weapon, the supplies
    const go = height - NAV_HEIGHT - 68;
    const note = go - 78;
    const cards = note - 24 - 216;
    const chosen = s.shelf.find(w => w.id === this.weaponId);
    const end = chosen ? cards - 48 : go - 90;

    this.list = scrollList(this, 20, 394, 680, end - 394);
    let y = 0;
    let shown = 0;
    // the ones that do best here first
    const fit = (w: Weapon) => w.stats.power * this.edge(w);
    for (const w of [...s.shelf].sort((a, b) => fit(b) - fit(a))) {
      if (w.id === this.weaponId) shown = y;
      this.row(w, y + ROW / 2);
      y += ROW + 8;
    }
    this.list.fill(y, first ? Math.max(0, shown + ROW - (end - 394)) : at);

    if (!chosen) {
      this.band(360, 560, txt(this, 360, 560, t('hunt.empty'), 32, INK.cream, { align: 'center' }), 130);
      this.parts.push(button(this, 360, go, 480, t('shop.forge'), () => this.scene.start('Forge'), { h: 104, size: 42 }));
    } else {
      const title = txt(this, 360, cards - 22, t('hunt.supply.title', { max: SUPPLIES.max }), 26, INK.gold, { weight: 700 });
      this.band(360, cards - 22, title, 40);
      SHELF.forEach((id, i) => this.card(id, i % 2 ? 534 : 186, cards + 52 + Math.floor(i / 2) * 112));
      const breaks = huntBreaks(chosen, this.place, this.picks);
      const line = breaks ? t('hunt.cost.break') : t('hunt.cost', { n: this.wear() });
      this.band(360, note, fitText(txt(this, 360, note, line, 25, breaks ? INK.red : INK.cream, { weight: 600 }), 650), 42);
      this.parts.push(this.depart(chosen, go));
    }
    if (first) enter(this, this.parts.map(o => [o]));
  }

  /** The dungeons, the way down the chosen one, and the button that goes on to the weapons. */
  private map(open: string[], first: boolean): void {
    const s = getState();
    const d = dungeon(this.place);
    const all = DUNGEONS.filter(x => x.id in HUNTS);
    const wide = 700 / Math.max(3, all.length);
    all.forEach((x, i) => this.tile(x.id, 360 + (i - (all.length - 1) / 2) * wide, 206, wide - 8, open.includes(x.id)));

    const cleared = floorsCleared(s, this.place);
    const tiers = d.drops.map(([tier]) => tier);
    const info = t('hunt.info', { power: d.power, element: t(`trait.${d.element}`), from: Math.min(...tiers), to: Math.max(...tiers) });
    this.band(360, 320, fitText(txt(this, 360, 320, info, 27, INK.cream, { weight: 600 }), 650));
    const floor = t('hunt.map.floor', { n: this.floor, max: FLOORS, twist: t(`hunt.twist.${HUNT.floors[this.floor - 1].twist}`) });
    this.band(360, 368, fitText(txt(this, 360, 368, floor, 28, INK.gold, { weight: 700 }), 650));

    const go = this.scale.height - NAV_HEIGHT - 66;
    // a beaten boss gives its best only to a descent from high enough up
    const late = s.bosses.includes(this.place) && this.floor > HUNT.prizeFrom;
    const bottom = go - (late ? 110 : 66);
    const map = floorMap(this, 396, bottom, { dungeon: this.place, cleared, chosen: this.floor }, n => this.pickFloor(n));
    this.shutFloor(map, cleared);
    this.parts.push(...map);
    if (late) this.band(360, go - 82, fitText(txt(this, 360, go - 82, t('hunt.map.late', { n: HUNT.prizeFrom }), 24, INK.red, { weight: 600 }), 660), 40);
    this.parts.push(button(this, 360, go, 520, t('hunt.map.go', { n: this.floor }), () => this.turn('gear'), { h: 100, size: 42 }));
    if (first) enter(this, this.parts.slice(0, all.length).map(o => [o]));
  }

  /** The next floor down stays dark and locked while the stage has not opened it; the map only knows what is cleared. */
  private shutFloor(map: Phaser.GameObjects.GameObject[], cleared: number): void {
    const floor = cleared + 1;
    if (floor > FLOORS || floor <= floorLimit(getState(), this.place)) return;
    const stop = map.filter(o => o instanceof Phaser.GameObjects.Container).slice(0, FLOORS)[floor - 1] as Phaser.GameObjects.Container;
    const r = 46;
    const dark = this.add.graphics();
    dark.fillStyle(0x2c2426).fillCircle(0, 0, r + 3);
    dark.lineStyle(4, 0x55484a).strokeCircle(0, 0, r);
    stop.add([dark, txt(this, 0, -2, String(floor), 38, INK.dim, { weight: 700, stroke: true }), piece(this, r - 12, -r + 14, 'lock', 0.3)]);
  }

  private pickFloor(floor: number): void {
    if (floor > openFloor(getState(), this.place)) {
      const shut = floor > floorLimit(getState(), this.place);
      const words = shut ? closedFloorHint(getState(), this.place) ?? t(floor > 5 ? 'hunt.map.stage.3' : 'hunt.map.stage.2') : t('hunt.map.locked', { n: floor - 1 });
      return toast(this, words);
    }
    if (floor === this.floor) return;
    sfx('tap');
    this.floor = floor;
    this.draw();
  }

  private turn(view: 'map' | 'gear'): void {
    sfx(view === 'gear' ? 'door' : 'tap');
    this.view = view;
    this.draw(true);
  }

  /** Where he is going, and the way back to the map. */
  private header(): void {
    const glow = this.add.image(440, 204, 'fx-dot').setTint(HUNT_LOOKS[this.place].glow).setBlendMode('ADD').setDisplaySize(560, 220).setAlpha(0.4);
    this.parts.push(
      glow,
      plate(this, 446, 204, 500, 140, 'slot-on'),
      this.add.image(272, 204, art(`dgn-${this.place}`)).setDisplaySize(112, 112),
      fitText(txt(this, 344, 180, t(`dungeon.${this.place}`), 34, INK.cream, { weight: 700, origin: [0, 0.5] }), 330),
      fitText(txt(this, 344, 228, t('hunt.map.floor', { n: this.floor, max: FLOORS, twist: t(`hunt.twist.${HUNT.floors[this.floor - 1].twist}`) }), 28, INK.gold, { weight: 700, origin: [0, 0.5] }), 340),
      button(this, 104, 204, 166, t('hunt.map.back'), () => this.turn('map'), { style: 'wood', h: 120, size: 30 }),
    );
  }

  /** Words on the dim background lie on a plate of their own. */
  private band(x: number, y: number, words: Phaser.GameObjects.Text, h = 46): void {
    this.parts.push(plate(this, x, y, Math.min(696, words.width + 48), h, 'slot'), words.setDepth(1));
  }

  private cost(picks: Supply[] = this.picks): number {
    return supplyCost(this.place, picks) ?? 0;
  }

  /** The button to leave, with what the supplies will take from the purse. */
  private depart(w: Weapon, y: number): Phaser.GameObjects.Container {
    const go = button(this, 360, y, 520, t('hunt.go'), () => this.go(w), { h: 104, size: 46 });
    const total = this.cost();
    if (total) {
      (go.list[1] as Phaser.GameObjects.Text).x = -88;
      go.add([
        plate(this, 108, -3, 196, 66, 'slot'),
        this.add.image(52, -4, art('ui-ico-coin')).setDisplaySize(52, 52),
        fitText(txt(this, 84, -4, total.toLocaleString('en-US'), 34, INK.gold, { weight: 700, origin: [0, 0.5] }), 108),
      ]);
    }
    return go;
  }

  /** One supply on the shelf: tap to take it, tap again to put it back. */
  private card(id: Supply, x: number, y: number): void {
    const on = this.picks.includes(id);
    const price = this.cost([id]);
    const poor = !on && this.cost() + price > getState().coins;
    const box = this.add.container(x, y, [plate(this, 0, 0, 340, 106, on ? 'slot-on' : 'dark')]);
    if (on) {
      const glow = this.add.image(-116, 0, supplyGlow(this)).setDisplaySize(150, 150).setBlendMode('ADD');
      if (!calm()) this.tweens.add({ targets: glow, alpha: 0.5, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      box.add(glow);
    }
    const pic = this.add.image(-116, 0, supplyIcon(id)).setDisplaySize(96, 96);
    const words = [
      fitText(txt(this, -62, -30, t(`supply.${id}`), 27, on ? INK.gold : INK.cream, { weight: 700, origin: [0, 0.5] }), 196),
      fitText(txt(this, -62, 2, t(`supply.${id}.line`), 22, INK.dim, { origin: [0, 0.5] }), 220),
      this.add.image(-48, 34, art('ui-ico-coin')).setDisplaySize(32, 32),
      txt(this, -26, 34, price.toLocaleString('en-US'), 26, poor ? INK.red : INK.gold, { weight: 700, origin: [0, 0.5] }),
    ];
    box.add([pic, ...words]);
    if (poor) {
      pic.setTint(0x6e625a);
      (words[2] as Phaser.GameObjects.Image).setTint(0x8d8078);
    }
    if (on) box.add(this.add.image(144, -30, tickIcon(this)).setDisplaySize(46, 46));
    tappable(box, 340, 106, () => {
      if (!on && this.picks.length >= SUPPLIES.max) return toast(this, t('hunt.supply.full', { max: SUPPLIES.max }));
      if (poor) return toast(this, t('hunt.supply.poor'));
      sfx('tap');
      this.picks = on ? this.picks.filter(p => p !== id) : [...this.picks, id];
      this.draw();
    });
    this.parts.push(box);
  }

  private wear = (): number => Math.round(huntWear(this.place, this.picks));

  private edge(w: Weapon): number {
    const d = dungeon(this.place);
    if (!w.element) return 1;
    return BEATS[w.element] === d.element ? EXPEDITION.elementWin : BEATS[d.element] === w.element ? EXPEDITION.elementLose : 1;
  }

  private tile(id: string, x: number, y: number, w: number, open: boolean): void {
    const on = id === this.place;
    const h = 170;
    const box = this.add.container(x, y, [plate(this, 0, 0, w, h, on ? 'slot-on' : 'slot')]);
    const pic = this.add.image(0, -18, art(`dgn-${id}`));
    // a window of the picture that fits the tile
    const [pw, ph] = [w - 18, h - 54];
    const scale = Math.max(pw / pic.width, ph / pic.height);
    pic.setCrop((pic.width - pw / scale) / 2, (pic.height - ph / scale) / 2, pw / scale, ph / scale).setScale(scale);
    if (!open) pic.setTint(0x54483f);
    box.add(pic);
    box.add(fitText(txt(this, 0, h / 2 - 25, t(`dungeon.${id}`), 26, on ? INK.gold : open ? INK.cream : INK.dim, { weight: 700 }), w - 14));
    if (!open) {
      box.add(piece(this, 0, -16, 'lock', 0.62));
    }
    tappable(box, w, h, () => {
      if (!open) {
        sfx('tap');
        return toast(this, this.missing(id));
      }
      if (on) return;
      sfx('tap');
      this.place = id;
      this.floor = openFloor(getState(), id);
      writeFlag(PLACE, id);
      this.draw();
    });
    this.parts.push(box);
  }

  /** What a closed dungeon still waits for; one further on waits for the path before it. */
  private missing(id: string): string {
    const q = shownPath(getState());
    const name = t(`dungeon.${id}`);
    if (!q || q.next !== id) return t('path.later', { prev: t(`dungeon.${DUNGEONS[DUNGEONS.findIndex(d => d.id === id) - 1].id}`) });
    const prev = t(`dungeon.${q.dungeon}`);
    const left = [
      !q.trips || q.trips.done ? '' : t('hunt.need.clears', { prev, n: q.trips.need - q.trips.have }),
      !q.levels || q.levels.done ? '' : t('path.levels', { n: q.levels.level }),
      !q.floor || q.floor.done ? '' : q.n === 3 ? t('hunt.need.boss', { prev }) : t('path.floor', { n: q.floor.need }),
      !q.weapon || q.weapon.done ? '' : t('hunt.need.weapon'),
      !q.coins || q.coins.done ? '' : t('hunt.need.coins', { n: q.coins.need }),
      // the stages still to come are waited for too
      ...[1, 2, 3].filter(n => n > q.n).map(n => t(`path.stage.${n}`)),
    ].filter(Boolean);
    return left.length ? t('hunt.locked', { name, left: left.join(' · ') }) : t('hunt.locked.ready', { name });
  }

  private row(w: Weapon, y: number): void {
    const s = getState();
    const on = w.id === this.weaponId;
    const edge = this.edge(w);
    const left = Math.round(w.stats.durability - w.wear);
    const breaks = huntBreaks(w, this.place, this.picks);
    const weak = w.stats.power * edge < dungeon(this.place).power * 0.6;
    const row = this.add.container(340, y, [
      plate(this, 0, 0, 672, ROW - 4, on ? 'slot-on' : 'dark'),
      plate(this, -262, 0, 118, 118, 'slot'),
      weaponPic(this, -262, 0, 104, w.recipe, w.quality, w.element),
      fitText(txt(this, -188, -40, `${weaponTitle(s, w)} · ${t(`quality.${w.quality}`)}`, 30, INK.cream, { weight: 700, origin: [0, 0.5] }), 500),
      txt(this, -188, 2, t('hunt.power', { n: Math.round(w.stats.power) }), 30, weak ? INK.red : INK.gold, { weight: 700, origin: [0, 0.5] }),
      txt(this, -30, 2, edge === 1 ? t('hunt.even') : t(edge > 1 ? 'hunt.win' : 'hunt.lose', { n: edge }), 26, edge > 1 ? INK.green : edge < 1 ? INK.red : INK.dim, { weight: 600, origin: [0, 0.5] }),
      txt(this, -188, 42, breaks ? t('hunt.willbreak', { from: left }) : t('hunt.wear', { from: left, to: Math.round(left - huntWear(this.place, this.picks)) }), 26, breaks ? INK.red : INK.cream, { origin: [0, 0.5] }),
    ]);
    row.setData('h', ROW);
    tappable(row, 672, ROW, () => {
      if (!this.list!.inside() || on) return;
      sfx('tap');
      this.weaponId = w.id;
      this.draw();
    });
    this.list!.content.add(row);
  }

  private go(w: Weapon): void {
    const start = (): void => void this.scene.start('Hunt', { weaponId: w.id, dungeon: this.place, supplies: [...this.picks], floor: this.floor });
    if (!huntBreaks(w, this.place, this.picks)) return start();
    const mid = this.scale.height / 2;
    const layer = popup(this);
    const text = t('hunt.break.text', { name: weaponTitle(getState(), w), from: Math.round(w.stats.durability - w.wear), n: this.wear() });
    layer.add([
      panel(this, 360, mid, 620, 560),
      piece(this, 360, mid - 272, 'rays', 1.5).setBlendMode('ADD').setTint(0xff5030).setAlpha(0.55),
      piece(this, 360, mid - 272, 'plaque-red', 0.78),
      fitText(txt(this, 360, mid - 272, t('hunt.break.title'), 46, INK.white, { weight: 700, stroke: true }), 480),
      weaponPic(this, 360, mid - 130, 170, w.recipe, w.quality, w.element),
      txt(this, 360, mid + 44, text, 30, INK.cream, { wrap: 540 }),
      button(this, 214, mid + 192, 256, t('hunt.break.no'), () => layer.destroy(), { style: 'wood' }),
      button(this, 506, mid + 192, 256, t('hunt.break.ok'), start, { style: 'red' }),
    ]);
  }
}
