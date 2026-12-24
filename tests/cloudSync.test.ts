import { describe, expect, it } from 'vitest';
import { hasProgress, markSynced, resolveSync } from '../src/core/cloudSync';
import { newGame } from '../src/core/game';
import type { GameState } from '../src/core/types';

const fresh = newGame(100, 1);
const played: GameState = { ...fresh, cleared: { meadow: 1 } };
const synced = markSynced(fresh);

describe('cloud sync', () => {
  it('counts a clear, a masterpiece or a blessing level as progress', () => {
    expect(hasProgress(fresh)).toBe(false);
    expect(hasProgress(played)).toBe(true);
    expect(hasProgress({ ...fresh, masterpieces: [{ name: 'a', weapon: null as never }] })).toBe(true);
    expect(hasProgress({ ...fresh, blessing: { level: 2, xp: 0 } })).toBe(true);
  });

  it('decides what to do', () => {
    expect(synced.syncedAt).toBe(100);
    expect(resolveSync(fresh, null)).toBe('push');
    expect(resolveSync(synced, synced)).toBe('none');
    expect(resolveSync({ ...synced, savedAt: 200 }, synced)).toBe('push');
    expect(resolveSync(synced, { ...synced, savedAt: 300 })).toBe('pull');
    expect(resolveSync({ ...played, syncedAt: 100, savedAt: 200 }, { ...synced, savedAt: 300 })).toBe('ask');
    expect(resolveSync({ ...synced, savedAt: 200 }, { ...synced, savedAt: 300 })).toBe('pull');
    expect(resolveSync(played, 'newer')).toBe('update');
  });
});
