/** The pictures of the special customers, one row each: cut by `scripts/owner-art.mjs shop`. */
import type { Special } from '../core/types';
import type { FigurePic } from './poses';
import { GUEST_PICS } from './shopPics';

export type SpecialPose = 'waiting' | 'bargaining' | 'delighted';
export type Emblem = 'shield' | 'crown' | 'gem';

export interface SpecialLook {
  /** `cutY` as in `AskPic`: where the counter's edge cuts the waiting picture. */
  waiting: FigurePic & { cutY?: number };
  bargaining: FigurePic;
  delighted: FigurePic;
  /** Stands in for a picture that did not load: a portrait that boot always has. */
  portrait: string;
  /** Light on them from the left and from the right. */
  light: [number, number];
  /** The colour of the glow behind them and of their name. */
  aura: number;
  emblem: Emblem;
}

const LIT: [number, number] = [0xffffff, 0xffffff];

export const SPECIAL_LOOKS: Record<Special, SpecialLook> = {
  knight: { ...GUEST_PICS.knight, portrait: 'adv-6-ok', light: LIT, aura: 0x6fb4ff, emblem: 'shield' },
  noble: { ...GUEST_PICS.noble, portrait: 'adv-7-ok', light: LIT, aura: 0xff7ad0, emblem: 'crown' },
  collector: { ...GUEST_PICS.collector, portrait: 'adv-2-ok', light: LIT, aura: 0x5cf0b0, emblem: 'gem' },
};

export const specialKeys = (kind: Special): string[] => {
  const s = SPECIAL_LOOKS[kind];
  return [s.waiting.key, s.bargaining.key, s.delighted.key];
};
