import Phaser from 'phaser';
import { RECIPES } from '../core/data';
import type { AlchemyRecipe } from '../core/types';
import { t } from '../i18n';
import { getState } from '../store';
import { failedSets, foundRecipes, missingFor, openRiddles, unseenRiddles } from '../view/alchemyView';
import { art, fit, lazyArt, matKeys } from '../view/art';
import { markRiddlesSeen, seenRiddles } from '../view/flags';
import { type ScrollList, scrollList, tabs } from '../view/list';
import { music } from '../view/sound';
import { C, INK, button, coinBar, drawPanel, enter, fitText, tappable, toast, txt, unknownTag } from '../view/ui';
import { SMOKE_COLOR, SMOKE_INK, table, tableRoom, tierColor } from './AlchemyScene';

const TABS = ['recipes', 'riddles', 'fails'] as const;

export class NotebookScene extends Phaser.Scene {
  private tab = 0;
  private list: ScrollList | null = null;
  private bar: Phaser.GameObjects.Container[] = [];
  private fresh: string[] = [];
  private y = 0;

  constructor() {
    super('Notebook');
  }

  preload(): void {
    const s = getState();
    const ids = [...foundRecipes(s).flatMap(r => [r.out, ...r.in]), ...failedSets(s).flatMap(f => f.ids)];
    lazyArt(this, ['bg-alchemy', ...matKeys([...new Set(ids)])]);
  }

  create(): void {
    const { width, height } = this.scale;
    this.list = null;
    this.bar = [];
    this.fresh = unseenRiddles(getState(), seenRiddles());
    // something new to read is shown first
    if (this.fresh.length) this.tab = 1;
    music('forge');
    tableRoom(this, height * 0.6, 0.8);
    coinBar(this, t('alch.notebook'));
    button(this, width / 2, height - 76, 440, t('alch.note.back'), () => this.scene.start('Alchemy'), { style: 'wood' });
    this.draw();
  }

  private draw(): void {
    const s = getState();
    this.list?.destroy();
    for (const o of this.bar) o.destroy();
    this.bar = tabs(this, 160, TABS.map(x => t(`alch.note.${x}`)), this.tab, i => {
      this.tab = i;
      this.draw();
    });
    this.list = scrollList(this, 20, 216, 680, this.scale.height - 216 - 144);
    this.y = 0;
    [() => this.recipes(), () => this.riddles(), () => this.fails()][this.tab]();
    this.list.fill(this.y + 8);
    enter(this, this.list.content.list.slice(0, 12).map(row => [row]), 70, 0);
    if (this.tab === 1) markRiddlesSeen(openRiddles(s));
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

  private note(line: string): void {
    const text = txt(this, 0, 0, line, 28, INK.gold, { weight: 600, wrap: 620 });
    this.row(Math.max(64, text.height + 20), [text], false);
  }

  private recipes(): void {
    const s = getState();
    const found = foundRecipes(s);
    this.note(t('alch.found', { n: found.length, max: RECIPES.length }));
    for (const r of found) this.recipeRow(r);
    const hidden = RECIPES.length - found.length;
    // small tags, six to a line: what has been found is what stands out
    if (hidden > 0) this.note(t('stock.unknown.sub'));
    for (let i = 0; i < hidden; i += 6) {
      this.row(62, Array.from({ length: Math.min(6, hidden - i) }, (_, k) => unknownTag(this, -260 + k * 104, 0)).flat(), false);
    }
  }

  private recipeRow(r: AlchemyRecipe): void {
    const s = getState();
    const missing = missingFor(s, r.in);
    const items: Phaser.GameObjects.GameObject[] = [
      this.add.image(-264, -12, 'fx-dot').setDisplaySize(150, 150).setTint(tierColor(r.out)).setAlpha(0.45),
      fit(this.add.image(-264, -12, art(`mat-${r.out}`)), 104),
      txt(this, -264, 62, `${t('forge.owned', { n: s.materials[r.out] ?? 0 })}`, 24, INK.dim),
      txt(this, -192, -68, t(`mat.${r.out}`), 34, INK.gold, { weight: 700, origin: [0, 0.5] }),
    ];
    r.in.forEach((id, i) => {
      const x = -130 + i * 172;
      const have = !missing.includes(id);
      items.push(
        fit(this.add.image(x, -10, art(`mat-${id}`)), 66).setAlpha(have ? 1 : 0.4),
        fitText(txt(this, x, 40, t(`mat.${id}`), 24, have ? INK.cream : INK.red), 140),
      );
      if (i) items.push(txt(this, x - 86, -10, '+', 34, INK.dim));
    });
    const state = missing.length
      ? t('alch.note.missing', { names: missing.map(id => t(`mat.${id}`)).join(' · ') })
      : t('alch.note.load');
    items.push(fitText(txt(this, 64, 78, state, 24, missing.length ? INK.red : INK.green, { weight: 600 }), 500));
    const row = this.row(216, items);
    tappable(row, 672, 204, () => {
      if (!this.list!.inside()) return;
      table.ids = [...r.in];
      if (missing.length) toast(this, t('alch.note.missing', { names: missing.map(id => t(`mat.${id}`)).join(' · ') }));
      this.scene.start('Alchemy');
    });
  }

  private riddles(): void {
    const open = openRiddles(getState());
    if (!open.length) return this.note(t('alch.note.noriddles'));
    open.forEach((id, i) => {
      const fresh = this.fresh.includes(id);
      const body = txt(this, 0, 18, t(`riddle.${id}`), 30, INK.cream, { wrap: 600 });
      const h = body.height + 96;
      body.y = 20;
      this.row(h, [
        txt(this, -308, -h / 2 + 38, t('alch.note.riddle', { n: i + 1 }), 26, INK.gold, { weight: 700, origin: [0, 0.5] }),
        ...(fresh ? [txt(this, 308, -h / 2 + 38, t('alch.note.fresh'), 24, INK.green, { weight: 700, origin: [1, 0.5] })] : []),
        body,
      ]);
    });
  }

  private fails(): void {
    const failed = failedSets(getState());
    if (!failed.length) return this.note(t('alch.note.nofails'));
    this.note(t('alch.note.legend'));
    for (const { ids, smoke } of failed) {
      const puff = this.add.graphics({ x: 252, y: -14 });
      puff.fillStyle(SMOKE_COLOR[smoke]).fillCircle(-18, 8, 24).fillCircle(20, 8, 22).fillCircle(0, -10, 28);
      puff.lineStyle(3, smoke === 'black' ? 0xcfc4da : C.goldLight, 0.7).strokeCircle(0, -10, 28);
      const items: Phaser.GameObjects.GameObject[] = [
        puff,
        txt(this, 252, 44, t(`alch.smoke.${smoke}`), 24, SMOKE_INK[smoke], { weight: 700 }),
      ];
      ids.forEach((id, i) => {
        const x = -250 + i * 162;
        items.push(
          fit(this.add.image(x, -16, art(`mat-${id}`)), 76),
          fitText(txt(this, x, 44, t(`mat.${id}`), 24, INK.cream), 130),
        );
        if (i) items.push(txt(this, x - 81, -16, '+', 34, INK.dim));
      });
      this.row(160, items);
    }
  }
}
