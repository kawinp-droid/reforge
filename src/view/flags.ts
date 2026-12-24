import type { GameState } from '../core/types';
import { shownBlessing } from './shopLogic';

/** Small things remembered on this device, outside the save. Storage may be blocked: then nothing is kept. */
export function readFlag(key: string): string | null {
  try {
    return localStorage.getItem(`reforge.${key}`);
  } catch {
    return null;
  }
}

export function writeFlag(key: string, value: string): void {
  try {
    localStorage.setItem(`reforge.${key}`, value);
  } catch {
    // blocked or full
  }
}

/** What only a player new to the game is told, once. */
const TOLD_ONCE = [
  'alchemy.seen', 'alchemy.intro', 'blessing.told', 'showcase.told', 'pedlar.told', 'hunt.hinted', 'hunt.place',
  'blow.tap', 'blow.heavy', 'blow.draw', 'blow.rush',
];

/** For a new game: everything is told again. */
export function forgetTold(): void {
  try {
    for (const key of TOLD_ONCE) localStorage.removeItem(`reforge.${key}`);
  } catch {
    // blocked: nothing was kept
  }
}

const SEEN = 'alchemy.seen';

/** The riddles the player has read in the notebook. */
export function seenRiddles(): string[] {
  try {
    const list: unknown = JSON.parse(readFlag(SEEN) ?? '[]');
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const markRiddlesSeen = (ids: string[]): void => writeFlag(SEEN, JSON.stringify(ids));

const TOLD = 'blessing.told';

const CASE_TOLD = 'showcase.told';

/** Whether the first showcase place has been pointed out. */
export const showcaseTold = (): boolean => !!readFlag(CASE_TOLD);
export const markShowcaseTold = (): void => writeFlag(CASE_TOLD, '1');

const PEDLAR_TOLD = 'pedlar.told';

/** Whether the travelling pedlar has been pointed out. */
export const pedlarTold = (): boolean => !!readFlag(PEDLAR_TOLD);
export const markPedlarTold = (): void => writeFlag(PEDLAR_TOLD, '1');

/** `shownBlessing`, remembering what was shown while nothing waited at the door. */
export function blessingShown(s: GameState): number {
  const level = shownBlessing(s, Number(readFlag(TOLD)) || null);
  if (!s.returned.length && readFlag(TOLD) !== String(level)) writeFlag(TOLD, String(level));
  return level;
}

/** The save as the screens may show it before the door is opened. */
export const shownState = (s: GameState): GameState => ({ ...s, blessing: { ...s.blessing, level: blessingShown(s) } });
