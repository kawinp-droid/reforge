import { describe, expect, it } from 'vitest';
import { newGame, setTutorial } from '../src/core/game';
import { SAVE_KEY, parseSave } from '../src/core/save';
import type { GameState } from '../src/core/types';
import { createStore } from '../src/store';

const old = (): GameState => ({
  ...setTutorial(newGame(1000, 5), 6), introDone: true, coins: 9999, shopSize: 3, bosses: ['meadow'], stories: ['meadow'], forgeSet: 'village',
  settings: { music: false, sfx: true }, savedAt: 5000, syncedAt: 4000,
});

function device(save: unknown = old(), time = 9000) {
  const data = new Map([[SAVE_KEY, JSON.stringify(save)]]);
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  const open = () => {
    const store = createStore({ storage, now: () => time, seed: () => 8 });
    store.getState();
    return store;
  };
  return { data, open, stored: () => parseSave(data.get(SAVE_KEY)) as GameState };
}

describe('starting a new game', () => {
  it('is a brand-new game, saved at once and stamped; only the settings stay', () => {
    const d = device();
    const store = d.open();
    const heard: boolean[] = [];
    store.onChange((_, byPlayer) => heard.push(byPlayer));
    expect(store.startOver(false)).toBe(true);
    expect(store.getState()).toEqual({ ...newGame(9000, 8), settings: { music: false, sfx: true }, savedAt: 9000, syncedAt: null });
    expect(d.stored()).toEqual(store.getState());
    expect(heard).toEqual([true]);
  });

  it('keeps the mark of the last cloud save when asked', () => {
    const store = device().open();
    store.startOver(true);
    expect(store.getState().syncedAt).toBe(4000);
  });

  it('is later than the old save even when the clock went back', () => {
    const store = device(old(), 3000).open();
    store.startOver(true);
    expect(store.getState().savedAt).toBe(5001);
  });

  it('is not undone by a second tab: its ticks and actions go on from the new game', () => {
    const d = device();
    const [a, b] = [d.open(), d.open()];
    a.startOver(false);
    b.clock(1000);
    expect(b.getState().introDone).toBe(false);
    b.act(s => ({ ...s, coins: s.coins + 1 }));
    expect(d.stored()).toMatchObject({ coins: newGame(0, 1).coins + 1, introDone: false, bosses: [], stories: [], shopSize: 1 });
  });

  it('takes nothing from a newer version of the game', () => {
    const d = device();
    const store = d.open();
    const newer = JSON.stringify({ ...old(), v: 99 });
    d.data.set(SAVE_KEY, newer);
    expect(store.startOver(true)).toBe(false);
    expect(d.data.get(SAVE_KEY)).toBe(newer);
    expect(store.getState().coins).toBe(9999);
  });
});

describe('a save from a newer version already there at launch', () => {
  it('is never written over by play', () => {
    const newer = JSON.stringify({ ...old(), v: 99 });
    const d = device({ ...old(), v: 99 });
    const store = d.open();
    store.act(s => ({ ...s, coins: s.coins + 1 }));
    store.clock(60000);
    expect(d.data.get(SAVE_KEY)).toBe(newer);
  });
});
