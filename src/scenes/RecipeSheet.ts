/** The recipe book over the forge: the pairs found, and the weapons forged before, to be put in the pot again. */
import Phaser from 'phaser';
import { CRAFT } from '../core/config';
import { weaponElement } from '../core/craft';
import { PAIRS, material } from '../core/data';
import { type Made, carriers, knownMaterials, madeRecipes, shortOf, usable } from '../core/recipes';
import type { Pair, Recipe, Slot } from '../core/types';
import { t } from '../i18n';
import { getState, onChange } from '../store';
import { art, fit, lazyArt, matKeys, weaponPic } from '../view/art';
import { blessingShown } from '../view/flags';
import { paint } from '../view/fx/textures';
import { type ScrollList, scrollList, tabs } from '../view/list';
import { sfx } from '../view/sound';
import { C, DEPTH, INK, button, enter, fitText, onShutdown, panel, plate, toast, txt, unknownTag } from '../view/ui';

type Tab = 'pairs' | 'made';
const SLOTS: Slot[] = ['metal', 'core', 'grip'];
/** How many of a trait's materials a pair's line has room for. */
const CARRIERS = 4;
const ROW = { pair: 200, made: 196, short: 232 };
/** Rows this far beyond the window are kept built, so that dragging never shows a gap. */
const MARGIN = 320;

// the page last looked at, kept while the game is open
let lastTab: Tab | null = null;

/** A shut tome bound in blue leather, with gold corners, a gem and a ribbon. */
export function bookPic(scene: Phaser.Scene): string {
  return paint(scene, 'recipe-book', 128, 128, ctx => {
    const INKC = '#1a0d07';
    const box = (x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient, line = 6) => {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.lineWidth = line;
      ctx.strokeStyle = INKC;
      ctx.stroke();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    const fade = (x0: number, y0: number, x1: number, y1: number, ...stops: string[]) => {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
      return g;
    };
    const shape = (points: [number, number][], fill: string | CanvasGradient, line = 5) => {
      ctx.beginPath();
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.lineWidth = line;
      ctx.strokeStyle = INKC;
      ctx.stroke();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    ctx.translate(64, 64);
    ctx.rotate(-0.09);
    ctx.translate(-64, -64);
    // back board, then the pages showing past the front
    box(26, 16, 84, 104, 10, '#142a55');
    box(26, 18, 78, 96, 6, fade(0, 0, 128, 0, '#fff4cf', '#d9b877'), 4);
    ctx.strokeStyle = 'rgba(120,80,35,0.8)';
    ctx.lineWidth = 2;
    for (const y of [105, 110]) {
      ctx.beginPath();
      ctx.moveTo(30, y);
      ctx.lineTo(101, y);
      ctx.stroke();
    }
    shape([[76, 100], [90, 100], [92, 124], [83, 116], [74, 123]], fade(0, 100, 0, 124, '#e2513a', '#8f2418'), 4);
    // front board and spine
    box(18, 10, 80, 94, 9, fade(18, 10, 98, 104, '#4f83d8', '#2a4f9c', '#1a3168'));
    box(18, 10, 17, 94, 6, fade(18, 0, 35, 0, '#16295a', '#345db0', '#1d3670'), 3);
    for (const y of [24, 82]) box(18, y, 17, 8, 2, fade(0, y, 0, y + 8, '#ffe69a', '#b77f24'), 3);
    ctx.strokeStyle = 'rgba(255,222,140,0.85)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(43, 19, 46, 76);
    // corners of brass
    const gold = fade(30, 10, 100, 104, '#fff0b0', '#e0a93e', '#8f5c17');
    shape([[76, 10], [98, 10], [98, 32]], gold, 4);
    shape([[98, 82], [98, 104], [76, 104]], gold, 4);
    // the gem in its setting
    shape([[66, 34], [88, 57], [66, 80], [44, 57]], gold);
    shape([[66, 43], [79, 57], [66, 71], [53, 57]], fade(53, 43, 79, 71, '#d8fbff', '#47c5f2', '#14589c'), 3);
    shape([[66, 46], [61, 56], [66, 55]], 'rgba(255,255,255,0.9)', 0.1);
    // light along the top of the leather
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(38, 14);
    ctx.lineTo(72, 14);
    ctx.stroke();
  });
}

export function openRecipes(scene: Phaser.Scene, onUse: (r: Recipe) => void, onClose: () => void = () => undefined): { destroy(): void } {
  const { width, height } = scene.scale;
  const depth = DEPTH.popup;
  const tall = Math.min(1180, height - 140);
  const top = (height - tall) / 2 + 20;
  const x = width / 2;
  let parts: Phaser.GameObjects.GameObject[] = [];
  let list: ScrollList | null = null;
  let tab: Tab = lastTab ?? (Object.keys(getState().bestQuality).length ? 'made' : 'pairs');
  let gone = false;
  let first = true;
  let drawn = '';
  /** The rows of the made list that stand now, and what builds them. */
  let lazy: (() => void) | null = null;
  const keep = <T extends Phaser.GameObjects.GameObject>(o: T, d = depth + 1): T => {
    (o as unknown as Phaser.GameObjects.Image).setDepth(d);
    parts.push(o);
    return o;
  };
  const shade = scene.add.rectangle(x, height / 2, width, height, C.ink, 0.82).setInteractive().setDepth(depth);
  const clear = () => {
    lazy = null;
    list?.destroy();
    list = null;
    for (const o of parts) {
      scene.tweens.killTweensOf(o);
      o.destroy();
    }
    parts = [];
  };

  /** What the sheet shows of the save: it is drawn anew only when this changes. */
  const seen = () => {
    const s = getState();
    return JSON.stringify([s.materials, s.pairs, s.bestQuality, blessingShown(s), s.pedlar.stall?.goods, s.alchemy.found]);
  };

  const draw = () => {
    const at = drawn && list ? list.offset() : 0;
    drawn = seen();
    clear();
    keep(panel(scene, x, top + tall / 2, 708, tall, 'wood'));
    keep(plate(scene, x, top + 8, 340, 84, 'gold'));
    const title = keep(fitText(txt(scene, x + 30, top + 7, t('recipes.title'), 42, INK.gold, { weight: 700, stroke: true }), 240));
    keep(scene.add.image(title.x - title.displayWidth / 2 - 36, top + 6, bookPic(scene)).setDisplaySize(68, 68));
    const names: Tab[] = ['pairs', 'made'];
    for (const box of tabs(scene, top + 108, names.map(n => t(`recipes.tab.${n}`)), names.indexOf(tab), i => {
      tab = lastTab = names[i];
      drawn = '';
      draw();
    })) keep(box);
    const bottom = top + tall - 122;
    if (tab === 'pairs') pairsPage(top + 160, bottom, at);
    else madePage(top + 164, bottom, at);
    keep(button(scene, x, top + tall - 64, 300, t('common.close'), close, { h: 92, style: 'wood' }));
    if (first) {
      first = false;
      enter(scene, [parts.slice(0, 4), parts.slice(4)]);
    }
  };

  const windowOf = (from: number, to: number): ScrollList => {
    list = scrollList(scene, 12, from, 696, to - from, depth + 2, C.woodDark);
    return list;
  };

  function pairsPage(from: number, to: number, at: number): void {
    const s = getState();
    keep(txt(scene, x, from + 26, t('recipes.hint', { mult: CRAFT.pairMult }), 26, INK.cream, { wrap: 640, weight: 600 }));
    const rows = windowOf(from + 62, to);
    let y = 0;
    const row = (h: number, items: Phaser.GameObjects.GameObject[]) => {
      rows.content.add(scene.add.container(348, y + h / 2, items).setData('h', h));
      y += h;
    };
    for (const p of PAIRS.filter(it => s.pairs.includes(it.id))) row(ROW.pair, pairCard(p));
    const hidden = PAIRS.length - PAIRS.filter(it => s.pairs.includes(it.id)).length;
    if (hidden > 0) {
      y += 12;
      // four to a line
      for (let i = 0; i < hidden; i += 4) {
        row(64, Array.from({ length: Math.min(4, hidden - i) }, (_, k) => unknownTag(scene, (k - (Math.min(4, hidden - i) - 1) / 2) * 120, 0)).flat());
      }
      row(96, [txt(scene, 0, 0, t('recipes.unknown', { n: hidden }), 26, INK.dim, { wrap: 620 })]);
    }
    rows.fill(y, at);
  }

  function pairCard(p: Pair): Phaser.GameObjects.GameObject[] {
    const s = getState();
    const items: Phaser.GameObjects.GameObject[] = [
      plate(scene, 0, 0, 664, ROW.pair - 8, 'dark'),
      fitText(txt(scene, -306, -62, t(`pair.${p.id}`), 34, INK.gold, { weight: 700, stroke: true, origin: [0, 0.5] }), 460),
      txt(scene, 306, -62, `×${CRAFT.pairMult}`, 40, INK.green, { weight: 700, stroke: true, origin: [1, 0.5] }),
      txt(scene, 0, 36, '+', 48, INK.gold, { weight: 700, stroke: true }),
    ];
    [p.a, p.b].forEach((trait, side) => {
      const cx = side ? 168 : -168;
      items.push(txt(scene, cx, -20, t(`trait.${trait}`), 28, INK.cream, { weight: 700, stroke: true }));
      const ids = carriers(s, trait).slice(0, CARRIERS);
      ids.forEach((id, i) => {
        const px = cx + (i - (ids.length - 1) / 2) * 72;
        const has = s.materials[id] > 0;
        items.push(plate(scene, px, 42, 70, 70, has ? 'slot-on' : 'slot'));
        items.push(fit(scene.add.image(px, 42, art(`mat-${id}`)), 52).setAlpha(has ? 1 : 0.62));
      });
    });
    return items;
  }

  function madePage(from: number, to: number, at: number): void {
    const s = getState();
    const made = madeRecipes(s, blessingShown(s));
    if (!made.length) {
      const mid = (from + to) / 2;
      keep(plate(scene, x, mid, 600, 340, 'dark'));
      keep(scene.add.image(x, mid - 70, bookPic(scene)).setDisplaySize(150, 150));
      keep(txt(scene, x, mid + 82, t('recipes.none'), 30, INK.cream, { wrap: 540, weight: 600 }));
      return;
    }
    const rows = windowOf(from, to);
    const tops: number[] = [];
    let total = 0;
    const heights = made.map(m => (shortOf(s, m.recipe).length ? ROW.short : ROW.made));
    for (const h of heights) {
      tops.push(total);
      total += h;
    }
    // only the rows near the window exist: a long book stays light on a phone
    const built = new Map<number, Phaser.GameObjects.Container>();
    let seenAt = -1;
    lazy = () => {
      const off = rows.offset();
      if (off === seenAt) return;
      seenAt = off;
      const low = off - MARGIN;
      const high = off + (to - from) + MARGIN;
      let added = false;
      made.forEach((m, i) => {
        const near = tops[i] + heights[i] > low && tops[i] < high;
        const row = built.get(i);
        if (near && !row) {
          const card = scene.add.container(348, tops[i] + heights[i] / 2, madeCard(m, heights[i], rows)).setData('h', heights[i]);
          rows.content.add(card);
          built.set(i, card);
          added = true;
        } else if (!near && row) {
          row.destroy();
          built.delete(i);
        }
      });
      // new rows take their taps only inside the window
      if (added) rows.fill(total);
    };
    rows.fill(total, at);
    lazy();
    rows.fill(total);
  }

  function madeCard({ recipe: r, quality, pair }: Made, h: number, rows: ScrollList): Phaser.GameObjects.GameObject[] {
    const s = getState();
    const level = blessingShown(s);
    const y = -h / 2;
    const short = shortOf(s, r);
    const ok = usable(s, r, level);
    const items: Phaser.GameObjects.GameObject[] = [
      plate(scene, 0, 0, 664, h - 8, 'dark'),
      plate(scene, -252, y + 82, 124, 124, pair ? 'slot-on' : 'slot'),
      weaponPic(scene, -252, y + 82, 92, r, quality, weaponElement(r)),
      fitText(txt(scene, -252, y + 165, t('recipes.best', { quality: t(`quality.${quality}`) }), 22,
        quality === 'masterpiece' ? INK.gold : quality === 'superb' || quality === 'good' ? INK.green : INK.cream, { weight: 700, stroke: true }), 148),
      fitText(txt(scene, -168, y + 36, t(`type.${r.type}`), 34, INK.cream, { weight: 700, stroke: true, origin: [0, 0.5] }), 150),
    ];
    if (pair) {
      items.push(fitText(txt(scene, 306, y + 36, `✦ ${t(`pair.${pair}`)} ×${CRAFT.pairMult}`, 28, INK.gold, { weight: 700, stroke: true, origin: [1, 0.5] }), 290));
    }
    SLOTS.forEach((slot, i) => {
      const id = r[slot];
      const px = -114 + i * 112;
      const has = s.materials[id] > 0;
      items.push(plate(scene, px, y + 100, 80, 76, 'slot'));
      items.push(fit(scene.add.image(px, y + 100, art(`mat-${id}`)), 60, 56).setAlpha(has ? 1 : 0.55));
      items.push(fitText(txt(scene, px, y + 158, t(`mat.${material(id).id}`), 22, has ? INK.cream : INK.red, { weight: 600, stroke: true }), 108));
    });
    const words = short.length ? t('recipes.short', { names: short.map(id => t(`mat.${id}`)).join(', ') }) : '';
    const use = button(scene, 238, y + 108, 152, t('recipes.use'), () => {
      if (!rows.inside()) return;
      if (!usable(getState(), r, blessingShown(getState()))) return void (words && toast(scene, words));
      destroy();
      onClose();
      onUse(r);
      sfx('success');
      toast(scene, t('recipes.used'));
    }, { h: 90, size: 32, style: ok ? 'gold' : 'wood' });
    if (!ok) use.setAlpha(0.6);
    items.push(use);
    if (words) items.push(fitText(txt(scene, 0, y + h - 36, words, 26, INK.red, { weight: 700, stroke: true }), 620));
    return items;
  }

  const step = () => lazy?.();
  const off = onChange(() => {
    if (seen() !== drawn) draw();
  });
  scene.events.on(Phaser.Scenes.Events.UPDATE, step);
  function destroy(): void {
    if (gone) return;
    gone = true;
    off();
    scene.events.off(Phaser.Scenes.Events.UPDATE, step);
    scene.load.off('complete', loaded);
    clear();
    shade.destroy();
  }
  function close(): void {
    destroy();
    onClose();
  }
  const loaded = () => {
    drawn = '';
    draw();
  };
  onShutdown(scene, destroy);
  draw();
  // mixed materials are not loaded at boot
  lazyArt(scene, matKeys([...knownMaterials(getState())].filter(id => !id.startsWith('r-'))));
  if (scene.load.list.size || scene.load.isLoading()) {
    scene.load.once('complete', loaded);
    if (!scene.load.isLoading()) scene.load.start();
  }
  return { destroy };
}
