import { describe, expect, it } from 'vitest';
import { newGame, setTutorial, tick } from '../src/core/game';
import { BAD_KEY, SAVE_KEY, SAVE_VERSION, loadSave, parseSave, writeSave } from '../src/core/save';
import { createStore } from '../src/store';

const g = newGame(1000, 5);

function memory(init: Record<string, string> = {}) {
  const data = new Map(Object.entries(init));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}
const blocked = {
  getItem: (): string => { throw new Error('blocked'); },
  setItem: (): void => { throw new Error('full'); },
};

describe('save', () => {
  it('round trips', () => {
    const st = memory();
    expect(writeSave(st, g)).toBe(true);
    expect(st.data.has(SAVE_KEY)).toBe(true);
    expect(loadSave(st, 9999, 9)).toEqual(g);
    expect(SAVE_VERSION).toBe(4);
  });

  it('fills missing fields from a new game', () => {
    const { settings, pairs, ...old } = g;
    const s = parseSave(JSON.stringify({ ...old, coins: 7, upgrades: { anvil: 3 } }));
    expect(s).toMatchObject({ coins: 7, settings, pairs, upgrades: { furnace: 1, anvil: 3, shelf: 1 } });
    expect(parseSave({ v: 1 })).toMatchObject({ coins: 100, tutorial: 0 });
  });

  it('rejects damaged and newer saves', () => {
    expect(parseSave({ v: 5 })).toBe('newer');
    for (const raw of ['{bad', '', 'null', '5', '[]', {}, { v: 1, town: 'x' }, { v: 1, coins: null }, { v: 1, visitor: 3 }])
      expect(parseSave(raw)).toBeNull();
  });

  it.each(['{bad', '{"v":5,"coins":5}'])('starts over and keeps the text of %s', raw => {
    const st = memory({ [SAVE_KEY]: raw });
    expect(loadSave(st, 9999, 9)).toEqual(newGame(9999, 9));
    expect(st.data.get(BAD_KEY)).toBe(raw);
  });

  it('writes the bad copy only when the text is new', () => {
    const st = memory({ [SAVE_KEY]: '{bad', [BAD_KEY]: '{bad' });
    let writes = 0;
    loadSave({ ...st, setItem: () => void writes++ }, 1, 1);
    expect(writes).toBe(0);
    const newer = memory({ [SAVE_KEY]: '{worse', [BAD_KEY]: '{bad' });
    loadSave(newer, 1, 1);
    expect(newer.data.get(BAD_KEY)).toBe('{worse');
  });

  it('survives blocked storage', () => {
    expect(writeSave(blocked, g)).toBe(false);
    expect(loadSave(blocked, 9999, 9)).toEqual(newGame(9999, 9));
    expect(loadSave({ getItem: () => '{bad', setItem: blocked.setItem }, 9999, 9)).toEqual(newGame(9999, 9));
  });
});

describe('store', () => {
  function setup(storage: ReturnType<typeof memory> | typeof blocked = memory()) {
    let time = 1000;
    const store = createStore({ storage, now: () => time, seed: () => 5 });
    const changes: boolean[] = [];
    const off = store.onChange((_, byPlayer) => changes.push(byPlayer));
    return { store, changes, off, at: (t: number) => (time = t) };
  }

  it('stamps and saves player actions only', () => {
    const st = memory();
    const { store, changes, off, at } = setup(st);
    expect(store.getState()).toEqual(g);

    at(2000);
    store.act(s => setTutorial(s, 6));
    expect(store.getState()).toMatchObject({ tutorial: 6, savedAt: 2000 });

    at(3000);
    store.clock(1000);
    expect(store.getState()).toMatchObject({ lastSeen: 3000, savedAt: 2000 });
    expect(parseSave(st.data.get(SAVE_KEY))).toEqual(store.getState());

    const before = store.getState();
    expect(store.act(s => s)).toBe(before);
    store.clock(0);
    expect(store.getState()).toBe(before);

    store.replaceState(tick(g, 4000, 0));
    expect(store.getState().savedAt).toBe(1000);
    expect(changes).toEqual([true, false, false]);
    off();
    store.act(s => ({ ...s, coins: 1 }));
    expect(changes).toHaveLength(3);
  });

  it('keeps playing when storage is blocked', () => {
    const { store } = setup(blocked);
    expect(store.act(s => ({ ...s, coins: 1 })).coins).toBe(1);
  });
});
