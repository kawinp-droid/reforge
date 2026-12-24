import type { Element } from '../../core/types';

/** The colours of one element's light: the hottest part, the flame, its edge, and the deep shade behind it. */
export interface Palette { core: number; hot: number; mid: number; deep: number }

export const PALETTE: Record<Element | 'none', Palette> = {
  none: { core: 0xfffbe0, hot: 0xffc83d, mid: 0xff7a1a, deep: 0x7a2408 },
  fire: { core: 0xfff2b0, hot: 0xffb02e, mid: 0xf5301a, deep: 0x6e0a16 },
  ice: { core: 0xf4ffff, hot: 0x8cf0ff, mid: 0x2aa8ff, deep: 0x0d2f78 },
  holy: { core: 0xffffff, hot: 0xfff0a8, mid: 0xffc94a, deep: 0x7a5312 },
  poison: { core: 0xf0ffc0, hot: 0xa8f03c, mid: 0x9a3df0, deep: 0x33105e },
};

/** What a failed blow throws off. */
export const DULL: Palette = { core: 0xb8a898, hot: 0x8a7868, mid: 0x5a4a40, deep: 0x1c1412 };

export const paletteOf = (element: Element | null): Palette => PALETTE[element ?? 'none'];

export const css = (color: number, alpha = 1): string => `rgba(${color >> 16}, ${(color >> 8) & 255}, ${color & 255}, ${alpha})`;

/** Between two colours, `k` 0-1. */
export function mix(a: number, b: number, k: number): number {
  const at = (shift: number) => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * k) << shift;
  return at(16) | at(8) | at(0);
}

/** Along a row of colours, `k` 0-1. */
export function ramp(colors: number[], k: number): number {
  const at = Math.min(1, Math.max(0, k)) * (colors.length - 1);
  const i = Math.min(colors.length - 2, Math.floor(at));
  return mix(colors[i], colors[i + 1], at - i);
}
