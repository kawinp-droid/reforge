import type { GameState } from './types';

/** What to do with this device's save and the one in the cloud. */
export type SyncAction = 'push' | 'pull' | 'ask' | 'none' | 'update';

/** Something a player would be sad to lose. */
export function hasProgress(s: GameState): boolean {
  return Object.values(s.cleared).some(n => n > 0) || s.masterpieces.length > 0 || s.blessing.level >= 2;
}

/**
 * `syncedAt` is the `savedAt` both sides last agreed on. A side whose `savedAt` moved on has
 * changed since. When both changed, never pick silently unless this device has nothing to lose.
 * A cloud save from a newer version of the game is never touched.
 */
export function resolveSync(local: GameState, cloud: GameState | 'newer' | null): SyncAction {
  if (cloud === 'newer') return 'update';
  if (!cloud) return 'push';
  const localChanged = local.syncedAt === null || local.savedAt !== local.syncedAt;
  const cloudChanged = cloud.savedAt !== local.syncedAt;
  if (!localChanged && !cloudChanged) return 'none';
  if (!cloudChanged) return 'push';
  if (!localChanged) return 'pull';
  return hasProgress(local) ? 'ask' : 'pull';
}

/** The save as just pushed or pulled: both sides now agree on its `savedAt`. */
export const markSynced = (s: GameState): GameState => ({ ...s, syncedAt: s.savedAt });
