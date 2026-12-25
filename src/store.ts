import type { Hold } from './core/helpers';
import { newGame, tick } from './core/game';
import { BAD_KEY, SAVE_KEY, loadSave, parseSave, writeSave } from './core/save';
import type { GameState } from './core/types';

export interface Env { storage: Pick<Storage, 'getItem' | 'setItem'>; now(): number; seed(): number }
/** `byPlayer` is false for clock ticks and replaced saves. */
type Listener = (s: GameState, byPlayer: boolean) => void;

export function createStore(env: Env) {
  let state: GameState | null = null;
  const listeners = new Set<Listener>();
  /** The stored text as this page last read or wrote it. */
  let seen: string | null = null;

  /** Undefined when storage is blocked. */
  const peek = (): string | null | undefined => {
    try {
      return env.storage.getItem(SAVE_KEY);
    } catch {
      return undefined;
    }
  };

  const getState = (): GameState => {
    if (!state) {
      const raw = peek() ?? null;
      // a newer version's save counts as not seen, so `set` goes on leaving it alone
      seen = parseSave(raw) === 'newer' ? null : raw;
      state = loadSave(env.storage, env.now(), env.seed());
    }
    return state;
  };

  const tell = (s: GameState, byPlayer: boolean): void => {
    for (const fn of listeners) fn(s, byPlayer);
  };

  /**
   * Takes up what another tab (or the installed app) saved since this page last looked, so that nothing
   * here is written over it. Only reads the save: two open tabs cannot set each other off.
   */
  function refresh(): void {
    if (!state) return;
    const raw = peek();
    if (!raw || raw === seen) return;
    const other = parseSave(raw);
    // `set` leaves a newer version's save alone; one from before the fresh start is written over
    if (other === 'newer' || other === 'old') return;
    if (!other) {
      try {
        env.storage.setItem(BAD_KEY, raw);
      } catch {
        // full
      }
      return;
    }
    seen = raw;
    state = other;
    tell(other, false);
  }

  function set(next: GameState, byPlayer: boolean): GameState {
    state = next;
    const raw = peek();
    // a newer version of the game is using this device: never write over it
    if (!(raw && raw !== seen && parseSave(raw) === 'newer') && writeSave(env.storage, next)) seen = peek() ?? seen;
    tell(next, byPlayer);
    return next;
  }

  return {
    getState,
    refresh,
    /** A player action: stamps `savedAt`, which is what cloud sync looks at. */
    act(fn: (s: GameState) => GameState): GameState {
      refresh();
      const prev = getState();
      const next = fn(prev);
      return next === prev ? prev : set({ ...next, savedAt: env.now() }, true);
    },
    /** Time passing: saved, but not a change of the player's. */
    clock(openMs: number, hold?: Hold): GameState {
      refresh();
      const prev = getState();
      const next = tick(prev, env.now(), openMs, hold);
      return next === prev ? prev : set(next, false);
    },
    replaceState(s: GameState): void {
      set(s, false);
    },
    /**
     * The player starts a new game: everything goes but the device settings. `keepSync` leaves the mark of the
     * last cloud save, so that this counts as a later change to that save. False when a newer version of the
     * game owns the save: then nothing is changed.
     */
    startOver(keepSync: boolean): boolean {
      refresh();
      const prev = getState();
      const raw = peek();
      if (raw && parseSave(raw) === 'newer') return false;
      const now = env.now();
      // later than the old save whatever the clock says, or the cloud could not tell them apart
      const savedAt = Math.max(now, prev.savedAt + 1);
      set({ ...newGame(now, env.seed()), settings: prev.settings, restarted: prev.restarted, savedAt, syncedAt: keepSync ? prev.syncedAt : null }, true);
      return true;
    },
    onChange(fn: Listener): () => void {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
  };
}

export const { getState, refresh, act, clock, replaceState, startOver, onChange } = createStore({
  // looked up on each use: merely touching localStorage throws when the browser blocks it
  storage: {
    getItem: key => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
  },
  now: () => Date.now(),
  seed: () => Math.floor(Math.random() * 2 ** 32),
});

// another tab saved: take it up at once, not only at the next tick or action
if (typeof window !== 'undefined') {
  window.addEventListener('storage', e => {
    if (e.key === SAVE_KEY) refresh();
  });
}
