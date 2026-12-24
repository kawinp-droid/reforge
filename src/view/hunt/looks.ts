import type { MobId } from '../../core/hunt';
import { ENERGY_FX } from '../art';
import { HUNT_PICS } from '../huntPics';

/** What it spits: a piece of the sheet, and the colour of its light. */
export type ShotPic = 'venom' | 'fire' | 'bog' | 'rune';
export type Fall = ShotPic | 'rock';
export const SHOT_TINT: Record<ShotPic, number> = { venom: 0xb85cff, fire: 0xff7a20, bog: 0x8ce83c, rune: 0x38ccff };

/** How a monster moves and what flies off it; `size` is the part of its picture's size it is shown at. */
export interface MobLook { gait: 'hop' | 'gallop' | 'fly' | 'float' | 'stomp' | 'sway'; size: number; shadow: number; chips: number; shot: ShotPic; falls: Fall }
/** `dim`: a tint that sets a busy ground back behind the figures. */
/** `glow`: the light of the way down. */
interface PlaceLook { pic: string; dust: number; glow: number; dim?: number; mobs: Record<MobId, MobLook> }

const look = (gait: MobLook['gait'], chips: number, o: Partial<MobLook> = {}): MobLook => ({ gait, size: 0.64, shadow: 1, chips, shot: 'venom', falls: 'rock', ...o });

export const HUNT_LOOKS: Record<string, PlaceLook> = {
  meadow: {
    pic: 'hunt-meadow', dust: 0xd9c7a8, glow: 0x9cff60,
    mobs: { a: look('hop', 0xb070f0, { size: 0.6 }), b: look('gallop', 0x9a6a44), boss: look('stomp', 0x7f9a4a, { size: 0.68, falls: 'venom' }) },
  },
  mine: {
    pic: 'hunt-mine', dust: 0xb8b0aa, glow: 0x60ccff,
    mobs: { a: look('fly', 0x8fdcff, { size: 0.6, shadow: 0.8 }), b: look('stomp', 0x9c8f86), boss: look('stomp', 0x7fc8f0, { size: 0.68, shot: 'rune' }) },
  },
  firecave: {
    pic: 'hunt-fire', dust: 0x8a5a48, glow: 0xff7a28,
    mobs: { a: look('gallop', 0xff7a30, { size: 0.62, shot: 'fire', falls: 'fire' }), b: look('fly', 0xffa040, { size: 0.58, shadow: 0.8, shot: 'fire' }), boss: look('stomp', 0xff6a20, { size: 0.68, shot: 'fire', falls: 'fire' }) },
  },
  swamp: {
    pic: 'hunt-swamp', dust: 0x8a8f5a, glow: 0xc8f040, dim: 0xb4bcc4,
    mobs: { a: look('sway', 0x8fcf50, { shot: 'bog' }), b: look('hop', 0x9ab86a), boss: look('sway', 0x5fb89a, { size: 0.68, shot: 'bog' }) },
  },
  ruins: {
    pic: 'hunt-ruins', dust: 0xcfc4a8, glow: 0xc090ff, dim: 0xc4c0cc,
    mobs: { a: look('float', 0xc8c0a8, { size: 0.6, shadow: 0.8, shot: 'rune' }), b: look('fly', 0xa8a8a0, { size: 0.62, shadow: 0.8 }), boss: look('stomp', 0xd8c890, { size: 0.68, shot: 'rune' }) },
  },
};

/** The pictures one hunt needs, loaded on the way in. */
export const huntKeys = (dungeonId: string): string[] =>
  Object.keys(HUNT_PICS).flatMap(k => (k.startsWith('hunt-hero') ? [k, `${k}-fist`] : k.startsWith(`${HUNT_LOOKS[dungeonId].pic}-`) ? [k] : []))
    .concat(`${HUNT_LOOKS[dungeonId].pic}-ground`, 'hunt-fx', ENERGY_FX);
