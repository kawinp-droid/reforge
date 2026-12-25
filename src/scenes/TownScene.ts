import { loadRoom, shopRoom } from '../view/shopRoom';
import Phaser from 'phaser';
import { storyFirst } from '../view/story';
import { EXPEDITION } from '../core/config';
import { DUNGEONS } from '../core/data';
import { alchemyOpen } from '../core/alchemy';
import { type Upgrade, unlockedDungeons, upgrade } from '../core/game';
import { huntReady } from '../core/hunting';
import { heartsOf } from '../core/expedition';
import { guildRecipe, passStage, stageReward, stageStatus } from '../core/stages';
import type { Adventurer, GameState } from '../core/types';
import { DEFAULT_HERO, DEFAULT_SHOP, t } from '../i18n';
import { act, getState, onChange } from '../store';
import { art, fit, lazyArt, matKeys, portraitKey, thumb, weaponPic } from '../view/art';
import { padlock } from '../view/chains';
import { bossKey, finishedCard, pathCard } from '../view/pathCard';
import { gemKey } from '../view/stageArt';
import { openGuildSheet } from './GuildSheet';
import { livelyPortrait } from '../view/fx/portrait';
import { UPGRADE_KEYS, upgradeCard, upgradeMissing } from '../view/upgradeCard';
import { type ScrollList, scrollList, tabs } from '../view/list';
import { NAV_HEIGHT, bottomNav } from '../view/nav';
import { Fx } from '../view/fx/Fx';
import { PALETTE } from '../view/fx/palette';
import { shownCleared, timeLeft, visibleTown, waitingIds, weaponTitle } from '../view/shopLogic';
import { music, sfx } from '../view/sound';
import { buySize } from '../core/shop';
import { sizeCard, sizeCardHeight } from '../view/shopSizeCard';
import { hammer } from '../view/smithHammer';
import { PEDLAR_KEYS, type PedlarSign, pedlarBanner, pedlarHere, pointAtPedlar, withPedlarArt } from '../view/pedlarSign';
import { openPedlar } from './PedlarSheet';
import { HELPER_IDS, helperOpen, hireCost, hireHelper, switchHelper, trainCost, trainHelper } from '../core/helpers';
import { HELPER_ART } from '../view/helperArt';
import { HELPER_CARD_H, helperCard } from '../view/helperCard';
import { hireAct } from '../view/hireAct';
import { DEPTH, INK, button, calm, coinBar, drawPanel, enter, onShutdown, fitText, plate, toast, txt } from '../view/ui';

const TABS = ['people', 'dungeons', 'upgrades', 'helpers'] as const;
const UPGRADES: Upgrade[] = ['furnace', 'anvil', 'shelf', 'tub', 'cauldron', 'bag'];

export class TownScene extends Phaser.Scene {
  private tab = 0;
  private key = '';
  private list: ScrollList | null = null;
  private bar: Phaser.GameObjects.Container[] = [];
  private y = 0;
  private fx!: Fx;
  private cardTop = 0;

  private pedlar: PedlarSign | null = null;
  private sheet: { destroy(): void } | null = null;
  private untold: (() => void) | null = null;
  /** His banner has popped up once on this visit. */
  private greeted = false;

  constructor() {
    super('Town');
  }

  /** A master's story goes first: this visit makes nothing, and the town opens after it. */
  private told = false;

  preload(): void {
    const size = getState().shopSize;
    loadRoom(this, size);
    loadRoom(this, Math.min(5, size + 1));
    if (pedlarHere(getState())) lazyArt(this, PEDLAR_KEYS);
    lazyArt(this, UPGRADE_KEYS());
    lazyArt(this, HELPER_IDS.flatMap(id => [`${id}-idle`, ...(id === 'cat' ? ['cat-doze'] : [])]));
    // the ones who can be met are fetched whole, for the moment they are hired
    lazyArt(this, HELPER_IDS.filter(id => helperOpen(getState(), id)).flatMap(id => HELPER_ART[id]));
    // the quest's boss, and what the guild's weapon is made of
    const quest = stageStatus(getState());
    if (!quest) return;
    lazyArt(this, [bossKey(quest.dungeon)]);
    if (!quest.weapon) return;
    const { recipe } = guildRecipe(getState(), quest.weapon);
    lazyArt(this, matKeys([recipe.metal, recipe.core, recipe.grip]));
  }

  create(): void {
    this.told = storyFirst(this, 'Town');
    if (this.told) return;
    this.fx = new Fx(this, DEPTH.popup + 5, 0);
    this.list = null;
    this.bar = [];
    this.key = '';
    this.pedlar = null;
    this.sheet = null;
    this.untold = null;
    this.greeted = false;
    music('shop');
    shopRoom(this, 0.62);
    coinBar(this, t('title.town'));
    bottomNav(this, 'town');
    if (huntReady(getState())) this.huntSign();
    this.draw();
    onShutdown(this, onChange(() => this.draw()));
  }

  /** The way out to hunt, above the signs. */
  private huntSign(): void {
    const { width, height } = this.scale;
    const y = height - NAV_HEIGHT - 72;
    const sign = button(this, width / 2, y, 660, '', () => this.scene.start('HuntPick'), { h: 112, shine: true });
    const s = getState();
    const best = s.shelf.reduce<(typeof s.shelf)[number] | null>((a, w) => (!a || w.stats.power > a.stats.power ? w : a), null);
    const arm = best ? weaponPic(this, -262, -6, 100, best.recipe, best.quality) : weaponPic(this, -262, -6, 100, { type: 'sword', metal: 'iron', core: '', grip: '' });
    sign.add([
      arm,
      txt(this, 24, -20, t('hunt.enter'), 42, INK.dark, { weight: 700 }),
      txt(this, 24, 24, t('hunt.enter.sub'), 25, INK.dark, { weight: 600 }),
    ]);
  }

  /** Rebuilds the open tab, only when what it shows has changed. */
  private draw(): void {
    const s = getState();
    const shows = [
      // who is out, resting or waiting; the clock alone changes nothing here
      [s.town.map(a => [a, a.restUntil > Date.now()]), s.returned.map(r => r.adventurer.id)],
      [s.cleared, s.returned.length, s.paths, s.stage, s.finished, s.floors, s.town.map(a => a.level), s.bosses, s.coins, s.shelf, s.tutorial, s.blessing.level],
      [s.upgrades, s.coins, s.materials, s.blessing.level, s.shopSize, s.tutorial],
      // their clocks tick every second: only what a card shows
      [HELPER_IDS.map(id => [s.helpers[id].level, s.helpers[id].on]), s.coins, s.shopSize],
    ][this.tab];
    const here = pedlarHere(s);
    const key = `${JSON.stringify(shows)}${here}${this.tab}`;
    if (key === this.key) return;
    const same = this.key.endsWith(String(this.tab));
    this.key = key;
    const at = same ? this.list?.offset() ?? 0 : 0;
    this.list?.destroy();
    for (const o of this.bar) o.destroy();
    this.bar = tabs(this, 160, TABS.map(x => t(`town.${x}`)), this.tab, i => {
      this.tab = i;
      this.draw();
    });
    // his banner takes its room from the list, so that it covers nothing
    const room = (huntReady(s) ? 124 : 0) + (here ? 148 : 0);
    // the finished smith's title stands under the tabs
    const rank = s.finished ? 96 : 0;
    if (rank) this.bar.push(this.rankSign(s));
    this.list = scrollList(this, 20, 216 + rank, 680, this.scale.height - NAV_HEIGHT - 224 - room - rank);
    this.y = 0;
    this.cardTop = 0;
    [() => this.people(s), () => this.dungeons(s), () => this.upgrades(s), () => this.helpers(s)][this.tab]();
    // the quest is what there is to do here: it comes into view first
    this.list.fill(this.y + 8, same ? at : this.cardTop);
    // a fresh tab slides its rows in from the side (never up or down: the list reads their height)
    if (!same) enter(this, this.list.content.list.slice(0, 9).map(row => [row]), 70, 0);
    this.drawPedlar(s, here);
  }

  /** The smith's highest title, on gold by the shop's name. */
  private rankSign(s: GameState): Phaser.GameObjects.Container {
    const gem = (x: number) => this.add.image(x, 0, gemKey(this, 'now')).setDisplaySize(62, 62);
    const who = `${s.heroName || DEFAULT_HERO} · ${s.shopName || DEFAULT_SHOP}`;
    return this.add.container(this.scale.width / 2, 256, [
      plate(this, 0, 0, 660, 88, 'gold'),
      gem(-282),
      gem(282),
      fitText(txt(this, 0, -15, t('finish.rank'), 34, INK.gold, { weight: 700, stroke: true }), 470),
      fitText(txt(this, 0, 22, who, 23, INK.cream, { weight: 600, stroke: true }), 470),
    ]);
  }

  private helpers(s: GameState): void {
    for (const id of HELPER_IDS) {
      const short = (price: number) => toast(this, t('helper.short', { n: price - getState().coins }));
      const card = helperCard(this, s, id, {
        hire: () => {
          if (!this.list!.inside()) return;
          if (getState().coins < hireCost(id)) return short(hireCost(id));
          // a picture not asked for yet (the shop grew while the town was open) comes first
          const show = () => hireAct(this, id);
          act(g => hireHelper(g, id));
          lazyArt(this, HELPER_ART[id]);
          if (this.load.list.size) this.load.once('complete', show).start();
          else show();
        },
        train: () => {
          if (!this.list!.inside()) return;
          const price = trainCost(id, getState().helpers[id].level);
          if (getState().coins < price) return short(price);
          act(g => trainHelper(g, id));
          sfx('levelup');
        },
        toggle: () => {
          if (!this.list!.inside()) return;
          sfx('tap');
          act(g => switchHelper(g, id, !g.helpers[id].on));
        },
        poke: () => void (this.list!.inside() && toast(this, t(`helper.${id}.say`))),
      });
      this.row(HELPER_CARD_H, card).setName(id);
    }
  }

  private drawPedlar(s: GameState, here: boolean): void {
    this.untold?.();
    this.untold = null;
    this.pedlar?.destroy();
    this.pedlar = null;
    if (!here) return;
    const y = this.scale.height - NAV_HEIGHT - 76 - (huntReady(s) ? 130 : 0);
    const key = this.key;
    withPedlarArt(this, () => {
      // he may have gone, or the tab changed, while his picture was coming
      if (key !== this.key || this.pedlar) return;
      this.pedlar = pedlarBanner(this, y, () => this.openStall(), !this.greeted);
      this.greeted = true;
      if (!this.sheet) this.untold = pointAtPedlar(this, this.pedlar, y - 250);
    });
  }

  private openStall(): void {
    if (this.sheet || !pedlarHere(getState())) return;
    this.untold?.();
    this.untold = null;
    this.sheet = openPedlar(this, () => (this.sheet = null));
  }

  update(_time: number, delta: number): void {
    if (this.told) return;
    this.fx.update(delta);
  }

  /** Where a point of a row is on the screen. */
  private at(row: Phaser.GameObjects.Container, x: number, y: number): { x: number; y: number } {
    return row.getWorldTransformMatrix().transformPoint(x, y);
  }

  /** A hammer comes down on the step just bought. */
  private forged(kind: Upgrade): void {
    const row = this.list?.content.getByName(kind) as Phaser.GameObjects.Container | null | undefined;
    if (!row || calm()) return void sfx('levelup');
    const pip = row.getData('pip') as { x: number; y: number };
    const p = this.at(row, pip.x, pip.y);
    const tool = hammer(this).setPosition(p.x + 165, p.y + 20).setDepth(DEPTH.popup + 4).setAngle(20).setScale(0.4);
    this.fx.pin(tool);
    this.tweens.chain({
      targets: tool,
      tweens: [
        { angle: 45, scale: 1.1, duration: 150, ease: 'Back.easeOut' },
        {
          angle: -92, duration: 80, ease: 'Quad.easeIn', onComplete: () => {
            if (!row.scene) return;
            sfx('hammer', 4);
            sfx('levelup');
            this.fx.impact(p.x, p.y, { power: 1.05, palette: PALETTE.none });
            this.fx.shockRing(p.x, p.y, 260, 0xffb040, { squash: 0.5 });
            this.tweens.add({ targets: row, scaleX: { from: 1.07, to: 1 }, scaleY: { from: 0.72, to: 1 }, duration: 420, ease: 'Back.easeOut', easeParams: [3.2] });
            const stud = this.add.image(pip.x, pip.y, 'fx-dot').setDisplaySize(120, 120).setTint(0xffc050).setBlendMode('ADD');
            row.add(stud);
            this.tweens.add({ targets: stud, scale: 0, duration: 600, ease: 'Back.easeIn', onComplete: () => stud.destroy() });
          },
        },
        { angle: -40, duration: 160, ease: 'Back.easeOut' },
        { angle: 10, scale: 0, delay: 80, duration: 170, ease: 'Back.easeIn', onComplete: () => tool.destroy() },
      ],
    });
  }

  private row(h: number, items: Phaser.GameObjects.GameObject[]): Phaser.GameObjects.Container {
    const g = this.add.graphics();
    drawPanel(g, 672, h - 12, 'dark', 20);
    const row = this.add.container(340, this.y + h / 2, [g, ...items]).setData('h', h);
    this.list!.content.add(row);
    this.y += h;
    return row;
  }

  private people(s: GameState): void {
    const waiting = waitingIds(s);
    // those still behind the door, the lost ones too: a name and nothing that tells how it went
    const lost = s.returned.filter(r => r.trip.lost).map(r => r.adventurer);
    const all = [...visibleTown(s), ...lost].sort((a, b) => a.id - b.id);
    for (const a of all) this.person(s, a, waiting.has(a.id));
  }

  private person(s: GameState, a: Adventurer, atDoor: boolean): void {
    const left = (y: number, line: string, size = 26, color = INK.cream, weight: 400 | 700 = 400) =>
      txt(this, -168, y, line, size, color, { weight, origin: [0, 0.5] });
    const frame = plate(this, -252, 0, 154, 162, 'slot-on');
    const face = thumb(this, -252, 0, 128, portraitKey(a.look));
    livelyPortrait(this, face, [frame, face], () => this.list!.inside());
    const items: Phaser.GameObjects.GameObject[] = [
      frame,
      face,
      left(-58, `${a.name} · ${t(`race.${a.look}`)}`, 32, INK.gold, 700),
    ];
    if (atDoor) {
      items.push(left(0, t('town.door'), 30, INK.green, 700));
    } else {
      const status = a.trip ? t('town.out', { dungeon: t(`dungeon.${a.trip.dungeon}`) })
        : a.restUntil > Date.now() ? t('town.rest') : t('town.idle');
      items.push(
        left(-18, `${t('ret.level', { n: a.level })} · ${t('town.favourite', { type: t(`type.${a.favourite}`) })}`),
        txt(this, 312, -18, '♥'.repeat(heartsOf(a)) + '♡'.repeat(EXPEDITION.maxHearts - heartsOf(a)), 30, INK.red, { origin: [1, 0.5] }),
        left(20, `${t('town.record', { w: a.wins, f: a.fails })} · ${status}`, 26, INK.dim),
        left(58, a.weapon ? t('town.weapon', { name: weaponTitle(s, a.weapon) }) : t('town.noweapon'), 26, a.weapon ? INK.green : INK.dim),
      );
    }
    this.row(194, items);
  }

  private dungeons(s: GameState): void {
    const open = unlockedDungeons(s);
    const quest = stageStatus(s);
    const next = quest?.next;
    DUNGEONS.forEach((d, i) => {
      if (d.id === next) return this.quest(s);
      const isOpen = open.includes(d.id);
      const text = (y: number, line: string, size: number, color: string, weight: 400 | 700 = 400) =>
        txt(this, -146, y, line, size, color, { weight, origin: [0, 0.5], wrap: 476, align: 'left' });
      const picture = fit(this.add.image(-236, 0, art(`dgn-${d.id}`)), 144, 124);
      const frame = plate(this, -236, 0, picture.displayWidth + 28, picture.displayHeight + 28, isOpen ? 'slot-on' : 'slot');
      picture.setDepth(0);
      const items: Phaser.GameObjects.GameObject[] = [frame, picture, text(-46, t(`dungeon.${d.id}`), 34, isOpen ? INK.gold : INK.dim, 700)];
      if (isOpen) {
        items.push(
          text(-4, t('town.power', { n: d.power, element: t(`trait.${d.element}`) }), 26, INK.cream),
          text(30, t('town.time', { time: timeLeft(d.seconds * 1000) }), 26, INK.dim),
          text(62, t('town.cleared', { n: shownCleared(s, d.id) }), 26, INK.green, 700),
        );
      } else {
        // dimmed, but the shape of the place still shows; a padlock says it is shut
        picture.setTint(0x8a8a9c);
        items.push(...padlock(this, -236, 0), text(26, t('path.later', { prev: t(`dungeon.${DUNGEONS[i - 1].id}`) }), 26, INK.dim));
      }
      this.row(194, items);
    });
    // the last dungeon opens nothing: its quest goes under it
    // so does the card that says the climb is over
    if (!next) this.quest(s);
  }

  /** The next dungeon's quest, in its place in the list; once the game is finished, the card that says so. */
  private quest(s: GameState): void {
    const card = stageStatus(s) ? pathCard(this, s, {
      inside: () => this.list!.inside(),
      give: () => void openGuildSheet(this, () => this.scene.start('Forge')),
      open: () => this.passStage(),
      hunt: dungeon => this.scene.start('HuntPick', { dungeon }),
    }) : finishedCard(this);
    const h = card.getData('h') as number;
    card.y = this.y + h / 2;
    this.list!.content.add(card);
    this.cardTop = this.y;
    this.y += h;
  }

  /** Paid and rewarded first, then shown: closing the game in the middle loses nothing. */
  private passStage(): void {
    const before = getState();
    const q = stageStatus(before);
    if (!q) return;
    const reward = stageReward(before);
    const after = act(passStage);
    if (after === before) return;
    const onDone = () => this.scene.restart();
    if (q.n < 3) this.scene.launch('StagePass', { n: q.n, dungeon: q.dungeon, reward, onDone });
    else if (q.next) this.scene.launch('PathOpen', { id: q.next, riddle: after.alchemy.riddles.length > before.alchemy.riddles.length, onDone });
    else this.scene.launch('Finish', { onDone: () => this.scene.start('Shop') });
  }

  /** The shop's next size, first and largest. */
  private grow(s: GameState): void {
    const h = sizeCardHeight(s);
    const card = sizeCard(this, s, cost => {
      if (!this.list!.inside()) return;
      if (getState().coins < cost) return toast(this, t('stock.poor'));
      const size = act(buySize).shopSize;
      // the state has changed; the scene only shows it, over the town, which is drawn anew afterwards
      this.scene.launch('ShopGrow', { size, onDone: () => this.scene.restart() });
    });
    card.y = this.y + h / 2;
    this.list!.content.add(card);
    this.y += h;
  }

  private upgrades(s: GameState): void {
    this.grow(s);
    for (const kind of UPGRADES) {
      // the cauldron means nothing before there is mixing
      if (kind === 'cauldron' && !alchemyOpen(s)) continue;
      const card = upgradeCard(this, s, kind, () => {
        if (!this.list!.inside()) return;
        const missing = upgradeMissing(getState(), kind);
        if (missing) return toast(this, missing);
        act(x => upgrade(x, kind));
        this.forged(kind);
        toast(this, t('town.up.done'));
      });
      this.row(card.h, card.items).setName(kind).setData('pip', card.pip);
    }
  }
}
