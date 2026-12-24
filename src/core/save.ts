import { cleanAlchemy } from './alchemy';
import { LEGACY_UNLOCK_CLEARS, SAVE_VERSION, SHOP } from './config';
import { DUNGEONS } from './data';
import { newGame } from './game';
import { cleanBosses, cleanFloors, cleanGuild, cleanHelpers, cleanHunt, cleanOrders, cleanPaths, cleanPedlar, cleanStories, cleanVisitor, soundSave } from './saveShape';
import { ownedSets } from './stories';
import type { GameState } from './types';

export { SAVE_VERSION };
export const SAVE_KEY = 'reforge.save';
export const BAD_KEY = 'reforge.save.bad';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** What was open when trips alone opened the dungeons. */
function legacyPaths(cleared: unknown): string[] {
  const done = (cleared ?? {}) as Record<string, number>;
  const open: string[] = [];
  for (let i = 0; i < LEGACY_UNLOCK_CLEARS.length && done[DUNGEONS[i].id] >= LEGACY_UNLOCK_CLEARS[i]; i++) open.push(DUNGEONS[i + 1].id);
  return open;
}

/** The later upgrades are never worth rejecting a save over: a bad level is level 1, one too high is the highest. */
function cleanUpgrades(u: Record<string, unknown>): Record<string, unknown> {
  const out = { ...u };
  for (const k of ['tub', 'cauldron', 'bag'] as const) out[k] = Number.isInteger(u[k]) && (u[k] as number) >= 1 ? Math.min(u[k] as number, SHOP.upgradeMax[k]) : 1;
  return out;
}

const kind = (v: unknown): string => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

/** A save as text or as parsed JSON; null when damaged. Missing fields come from a new game. */
export function parseSave(raw: unknown): GameState | 'newer' | null {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (kind(data) !== 'object') return null;
  const saved = data as Record<string, unknown>;
  if (typeof saved.v !== 'number') return null;
  if (saved.v > SAVE_VERSION) return 'newer';
  // 1 had no orders, 1 and 2 no hunts, 1 to 3 no bigger shop or pedlar: the defaults below bring them up to date
  if (![1, 2, 3, SAVE_VERSION].includes(saved.v)) return null;

  const fresh: Record<string, unknown> = { ...newGame(0, 1) };
  const out: Record<string, unknown> = { ...fresh };
  for (const key of Object.keys(fresh)) {
    if (!(key in saved)) continue;
    const value = saved[key];
    // never worth losing the rest of the save over
    if (key === 'alchemy') {
      out[key] = cleanAlchemy(value);
      continue;
    }
    if (key === 'orders') {
      out[key] = cleanOrders(value);
      continue;
    }
    if (key === 'hunt') {
      out[key] = cleanHunt(value);
      continue;
    }
    if (key === 'bosses') {
      out[key] = cleanBosses(value);
      continue;
    }
    // settled below, once `bosses` is in
    if (key === 'floors') continue;
    if (key === 'stories') {
      out[key] = cleanStories(value);
      continue;
    }
    // settled below, once `cleared` and `stories` are in
    if (key === 'paths' || key === 'guild' || key === 'forgeSet') continue;
    if (key === 'helpers') {
      out[key] = cleanHelpers(value);
      continue;
    }
    if (key === 'pedlar') {
      out[key] = cleanPedlar(value) ?? fresh[key];
      continue;
    }
    const fits = key === 'visitor' ? ['object', 'null'] : key === 'syncedAt' ? ['number', 'null'] : [kind(fresh[key])];
    if (!fits.includes(kind(value))) return null;
    // one level deeper, so a setting or upgrade added later gets its default
    const merge = ['upgrades', 'settings', 'blessing'].includes(key);
    out[key] = merge ? { ...(fresh[key] as object), ...(value as object) } : value;
  }
  out.upgrades = cleanUpgrades(out.upgrades as Record<string, unknown>);
  out.floors = cleanFloors(saved.floors, out.bosses as string[]);
  // a save from before paths, or a broken list: what its trips had opened stays open
  out.paths = cleanPaths(saved.paths) ?? legacyPaths(out.cleared);
  out.guild = cleanGuild(saved.guild, out.paths as string[]);
  // a set that is not the player's (or not known here) is put away
  out.forgeSet = ownedSets({ stories: out.stories as string[] }).find(x => x === saved.forgeSet) ?? '';
  out.v = SAVE_VERSION;
  out.visitor = cleanVisitor(out.visitor);
  return soundSave(out) ? (out as unknown as GameState) : null;
}

/** The device save, or a new game. Text that cannot be used is kept under BAD_KEY. */
export function loadSave(st: Store, now: number, seed: number): GameState {
  try {
    const raw = st.getItem(SAVE_KEY);
    if (raw !== null) {
      const save = parseSave(raw);
      if (save && save !== 'newer') return save;
      if (raw && st.getItem(BAD_KEY) !== raw) st.setItem(BAD_KEY, raw);
    }
  } catch {
    // storage is blocked or full: play without it
  }
  return newGame(now, seed);
}

export function writeSave(st: Store, s: GameState): boolean {
  try {
    st.setItem(SAVE_KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}
