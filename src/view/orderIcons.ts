/** What a client asks for, drawn as tiles that read at a glance: the weapon, the element, the quality. */
import Phaser from 'phaser';
import type { Element, Order, Quality } from '../core/types';
import { t } from '../i18n';
import { ELEMENT_COLOR, art, fit, weaponKey } from './art';
import { INK, fitText, plate, txt } from './ui';

/** A material that shows each element. */
const ELEMENT_PIC: Record<Element, string> = { fire: 'mat-ember', ice: 'mat-frost', holy: 'mat-crystal', poison: 'mat-venom' };
const STARS: Record<Quality, number> = { rough: 0, normal: 1, good: 2, superb: 3, masterpiece: 4 };

export type WishKind = 'type' | 'element' | 'quality';
export const wishKinds = (o: Order): WishKind[] =>
  ['type', ...(o.element ? ['element' as const] : []), ...(o.minQuality ? ['quality' as const] : [])] as WishKind[];

export const wishWord = (o: Order, kind: WishKind): string =>
  kind === 'type' ? t(`type.${o.type}`)
    : kind === 'element' ? t('order.element', { element: t(`trait.${o.element}`) })
      : t('order.quality', { quality: t(`quality.${o.minQuality}`) });

/** The picture of one wish, `size` square, centred on x,y. */
export function wishPic(scene: Phaser.Scene, x: number, y: number, size: number, o: Order, kind: WishKind): Phaser.GameObjects.GameObject[] {
  if (kind === 'type') return [fit(scene.add.image(x, y, art(weaponKey(o))), size)];
  if (kind === 'element') {
    return [
      scene.add.image(x, y, 'fx-dot').setDisplaySize(size * 1.5, size * 1.5).setTint(ELEMENT_COLOR[o.element!]).setAlpha(0.85),
      fit(scene.add.image(x, y, art(ELEMENT_PIC[o.element!])), size * 0.9),
    ];
  }
  const n = STARS[o.minQuality!];
  const r = Math.min(size / 4, size / (n * 2.1));
  return [stars(scene, x, y, r, Array.from({ length: n }, (_, i) => [(i - (n - 1) / 2) * r * 2.1, 0]))];
}

/** The quality wish with no word: its stars alone, as large as a `cell` square allows. */
export function wishStars(scene: Phaser.Scene, x: number, y: number, cell: number, o: Order): Phaser.GameObjects.Graphics {
  const big = cell * 0.43;
  const small = cell * 0.23;
  const at = [[[0, 0]], [[-small, 0], [small, 0]], [[0, -small * 0.9], [-small, small * 0.9], [small, small * 0.9]]];
  const n = Math.min(3, STARS[o.minQuality!]);
  return stars(scene, x, y, n === 1 ? big : small, at[n - 1]);
}

function stars(scene: Phaser.Scene, x: number, y: number, r: number, centres: number[][]): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics({ x, y });
  for (const [cx, cy] of centres) {
    const points = Array.from({ length: 10 }, (_, k) => {
      const a = (k * Math.PI) / 5 - Math.PI / 2;
      const d = k % 2 ? r * 0.46 : r;
      return new Phaser.Math.Vector2(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
    });
    g.fillStyle(0xffd45a).fillPoints(points, true).lineStyle(3, 0x5a3608).strokePoints(points, true);
  }
  return g;
}

/** The wishes side by side, each a framed picture with its word under it, centred on x,y. */
export function wishTiles(scene: Phaser.Scene, x: number, y: number, o: Order, w: number, h: number): Phaser.GameObjects.GameObject[] {
  const kinds = wishKinds(o);
  const gap = 12;
  return kinds.flatMap((kind, i) => {
    const cx = x + (i - (kinds.length - 1) / 2) * (w + gap);
    // in the order they are drawn: the frame first
    const under = [plate(scene, cx, y, w, h, 'slot'), ...wishPic(scene, cx, y - 22, Math.min(w - 40, h - 82), o, kind)];
    return [...under, fitText(txt(scene, cx, y + h / 2 - 28, wishWord(o, kind), Math.min(32, Math.round(w / 5)), INK.cream, { weight: 700, stroke: true }), w - 12)];
  });
}

/** The wishes in one line of words. */
export const wishLine = (o: Order): string => wishKinds(o).map(kind => wishWord(o, kind)).join(' · ');
