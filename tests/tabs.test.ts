import { describe, expect, it } from 'vitest';
import { newGame, setTutorial } from '../src/core/game';
import { SAVE_VERSION } from '../src/core/config';
import { BAD_KEY, SAVE_KEY, parseSave } from '../src/core/save';
import type { GameState } from '../src/core/types';
import { createStore } from '../src/store';

function shared() {
  const data = new Map<string, string>([[SAVE_KEY, JSON.stringify(setTutorial(newGame(1000, 5), 6))]]);
  let writes = 0;
  return {
    data,
    writes: () => writes,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { writes++; data.set(k, v); },
  };
}
const stored = (st: ReturnType<typeof shared>) => parseSave(st.data.get(SAVE_KEY)) as GameState;

function two() {
  const st = shared();
  let time = 1000;
  const open = () => createStore({ storage: st, now: () => time, seed: () => 5 });
  const [a, b] = [open(), open()];
  a.getState();
  b.getState();
  return { st, a, b, pass: (ms: number) => (time += ms) };
}

describe('the game open twice', () => {
  it('a tick of the old tab keeps what the other did', () => {
    const { st, a, b, pass } = two();
    b.act(s => ({ ...s, coins: 9999 }));
    pass(1000);
    a.clock(1000);
    expect(a.getState().coins).toBe(9999);
    expect(stored(st).coins).toBe(9999);
  });

  it('an action of the old tab is applied on top of the newer save', () => {
    const { st, a, b } = two();
    b.act(s => ({ ...s, coins: 9999 }));
    a.act(s => ({ ...s, coins: s.coins + 1 }));
    expect(stored(st).coins).toBe(10000);
  });

  it('refresh takes it up, tells the screens, and writes nothing', () => {
    const { st, a, b } = two();
    const heard: boolean[] = [];
    a.onChange((_, byPlayer) => heard.push(byPlayer));
    b.act(s => ({ ...s, coins: 9999 }));
    const writes = st.writes();
    a.refresh();
    a.refresh();
    expect(a.getState().coins).toBe(9999);
    expect(heard).toEqual([false]);
    expect(st.writes()).toBe(writes);
  });

  it('two ticking tabs do not undo each other', () => {
    const { st, a, b, pass } = two();
    b.act(s => ({ ...s, coins: 500 }));
    for (let i = 0; i < 5; i++) {
      pass(1000);
      a.clock(1000);
      b.clock(1000);
    }
    expect(stored(st)).toEqual(b.getState());
    expect(stored(st).coins).toBe(500);
  });

  it('never writes over a save from a newer version', () => {
    const { st, a } = two();
    const newer = JSON.stringify({ v: SAVE_VERSION + 1, coins: 5 });
    st.data.set(SAVE_KEY, newer);
    a.act(s => ({ ...s, coins: 1 }));
    a.clock(1000);
    a.replaceState(newGame(1, 1));
    expect(st.data.get(SAVE_KEY)).toBe(newer);
  });

  it('keeps damaged text written by someone else before writing over it', () => {
    const { st, a } = two();
    st.data.set(SAVE_KEY, '{bad');
    a.act(s => ({ ...s, coins: 1 }));
    expect(st.data.get(BAD_KEY)).toBe('{bad');
    expect(stored(st).coins).toBe(1);
  });

  it('carries on when only writing is blocked', () => {
    const st = shared();
    const a = createStore({ storage: { getItem: st.getItem, setItem: () => { throw new Error('full'); } }, now: () => 2000, seed: () => 5 });
    a.act(s => ({ ...s, coins: 1 }));
    a.act(s => ({ ...s, coins: s.coins + 1 }));
    expect(a.getState().coins).toBe(2);
  });
});
