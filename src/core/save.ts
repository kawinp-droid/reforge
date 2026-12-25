import { cleanAlchemy } from './alchemy';
import { RESTART_BEFORE, SAVE_VERSION, SHOP } from './config';
import { DUNGEONS } from './data';
import { newGame } from './game';
import { cleanBosses, cleanFloors, cleanHelpers, cleanHunt, cleanOrders, cleanPaths, cleanPedlar, cleanStage, cleanStories, cleanVisitor, soundSave } from './saveShape';
import { ownedSets } from './stories';
import type { GameState } from './types';

export { SAVE_VERSION };
export const SAVE_KEY = 'reforge.save';
export const BAD_KEY = 'reforge.save.bad';
/** The save the player had before everybody started over: kept on the device, never read by the game. */
export const OLD_KEY = 'reforge.save.old';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** The later upgrades are never worth rejecting a save over: a bad level is level 1, one too high is the highest. */
function cleanUpgrades(u: Record<string, unknown>): Record<string, unknown> {
  const out = { ...u };
  for (const k of ['tub', 'cauldron', 'bag'] as const) out[k] = Number.isInteger(u[k]) && (u[k] as number) >= 1 ? Math.min(u[k] as number, SHOP.upgradeMax[k]) : 1;
  return out;
}

const kind = (v: unknown): string => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

/** A save as text or as parsed JSON; null when damaged, 'old' when it is from before the fresh start. Missing fields come from a new game. */
export function parseSave(raw: unknown): GameState | 'newer' | 'old' | null {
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
  if (!Number.isInteger(saved.v) || saved.v < 1) return null;
  if (saved.v < RESTART_BEFORE) return 'old';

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
    // settled below, once `stories` is in
    if (key === 'paths' || key === 'stage' || key === 'finished' || key === 'forgeSet' || key === 'restarted') continue;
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
  out.paths = cleanPaths(saved.paths) ?? [];
  out.stage = cleanStage(saved.stage);
  out.finished = saved.finished === true && (out.paths as string[]).length === DUNGEONS.length - 1;
  // a set that is not the player's (or not known here) is put away
  out.forgeSet = ownedSets({ stories: out.stories as string[] }).find(x => x === saved.forgeSet) ?? '';
  out.restarted = saved.restarted === true;
  out.v = SAVE_VERSION;
  out.visitor = cleanVisitor(out.visitor);
  return soundSave(out) ? (out as unknown as GameState) : null;
}

/** The new game of a player whose save is from before the fresh start: their settings and names stay. */
function startAgain(raw: string, now: number, seed: number): GameState {
  const s: GameState = { ...newGame(now, seed), restarted: true };
  const old = JSON.parse(raw) as Record<string, unknown>;
  const settings = (old.settings ?? {}) as Record<string, unknown>;
  for (const k of ['music', 'sfx'] as const) if (typeof settings[k] === 'boolean') s.settings[k] = settings[k];
  for (const k of ['heroName', 'shopName'] as const) {
    const name = old[k];
    if (typeof name === 'string' && name.trim() && name.length <= 40) s[k] = name;
  }
  return s;
}

/** The device save, or a new game. Text that cannot be used is kept under BAD_KEY, a save from before the fresh start under OLD_KEY. */
export function loadSave(st: Store, now: number, seed: number): GameState {
  try {
    const raw = st.getItem(SAVE_KEY);
    if (raw !== null) {
      const save = parseSave(raw);
      if (save === 'old') {
        try {
          st.setItem(OLD_KEY, raw);
        } catch {
          // full: the fresh start goes on without the copy
        }
        return startAgain(raw, now, seed);
      }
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
