import { describe, expect, it } from 'vitest';
import { nextRiddle } from '../src/core/alchemy';
import { PEDLAR, SHOP } from '../src/core/config';
import { material } from '../src/core/data';
import { newGame, setTutorial, tick } from '../src/core/game';
import { buyFromPedlar, buyPedlarRiddle, pedlarPrice, riddlePrice } from '../src/core/pedlar';
import { parseSave } from '../src/core/save';
import type { GameState } from '../src/core/types';

const T = 1_000_000;
const done: GameState = { ...setTutorial(newGame(T, 1), 6), visitor: null };
const late: GameState = { ...done, coins: 100_000, blessing: { level: 3, xp: 0 }, paths: ['mine', 'firecave'] };
const arrive = (s: GameState) => tick(s, s.lastSeen, s.pedlar.ms);
const here = arrive(late);

describe('pedlar', () => {
  it('comes on open time only, stays a while and goes', () => {
    expect(tick(late, T + 1e8, 0).pedlar).toEqual(late.pedlar);
    expect(tick(late, T, late.pedlar.ms - 1).pedlar.stall).toBeNull();
    expect(here.pedlar.stall).not.toBeNull();
    expect(here.pedlar.ms).toBe(PEDLAR.stayMs);
    const gone = tick(here, T, PEDLAR.stayMs);
    expect(gone.pedlar.stall).toBeNull();
    expect(gone.pedlar.ms).toBeGreaterThanOrEqual(PEDLAR.everyMinMs - PEDLAR.stayMs);
    expect(gone.pedlar.ms).toBeLessThanOrEqual(PEDLAR.everyMaxMs - PEDLAR.stayMs);
  });

  it('stays away in the tutorial and until a tier 3 dungeon is open', () => {
    const learning = { ...late, tutorial: 3 };
    expect(tick(learning, T, 1e9).pedlar).toEqual(late.pedlar);
    expect(arrive(done).pedlar.stall).toBeNull();
  });

  it('brings 4 materials no better than what drops, the same after a reload', () => {
    for (let seed = 1; seed <= 100; seed++) {
      for (const [paths, top] of [[['mine', 'firecave'], 3], [['mine', 'firecave', 'swamp', 'ruins'], 5]] as const) {
        const goods = arrive({ ...late, seed, paths: [...paths] }).pedlar.stall!.goods;
        expect(new Set(goods.map(g => g.id)).size).toBe(PEDLAR.kinds);
        for (const g of goods) {
          expect(material(g.id).tier).toBeGreaterThanOrEqual(3);
          expect(material(g.id).tier).toBeLessThanOrEqual(top);
          expect(g.left).toBeGreaterThanOrEqual(PEDLAR.stockMin);
          expect(g.left).toBeLessThanOrEqual(PEDLAR.stockMax);
        }
      }
    }
    expect(arrive(parseSave(JSON.stringify(late)) as GameState).pedlar).toEqual(here.pedlar);
  });

  it('sells n at a time from what he has, for coins in hand', () => {
    const { id, left } = here.pedlar.stall!.goods[0];
    const price = Math.round(SHOP.wholesale[material(id).tier] * PEDLAR.priceMult);
    expect(pedlarPrice(id)).toBe(price);
    const s = buyFromPedlar(here, id, left);
    expect(s.coins).toBe(here.coins - left * price);
    expect(s.materials[id]).toBe(left);
    expect(s.pedlar.stall!.goods[0].left).toBe(0);
    expect(buyFromPedlar(s, id, 1)).toBe(s);
    for (const n of [0, -1, 1.5, left + 1]) expect(buyFromPedlar(here, id, n)).toBe(here);
    const poor = { ...here, coins: price - 1 };
    expect(buyFromPedlar(poor, id, 1)).toBe(poor);
    expect(buyFromPedlar(here, 'iron', 1)).toBe(here);
    expect(buyFromPedlar(late, id, 1)).toBe(late);
  });

  it('sells one riddle a visit, dearer each time', () => {
    expect(riddlePrice(here)).toBe(PEDLAR.riddlePrice);
    const s = buyPedlarRiddle(here);
    expect(s.coins).toBe(here.coins - PEDLAR.riddlePrice);
    expect(s.alchemy.riddles).toEqual([nextRiddle(here)]);
    expect(riddlePrice(s)).toBeNull();
    const again = arrive(tick(s, T, PEDLAR.stayMs));
    expect(riddlePrice(again)).toBe(PEDLAR.riddlePrice * PEDLAR.riddleGrowth);
  });

  it('offers no riddle before alchemy opens or when none is left', () => {
    expect(riddlePrice(arrive({ ...late, blessing: { level: 1, xp: 0 } }))).toBeNull();
    let all = here;
    while (nextRiddle(all)) all = { ...all, alchemy: { ...all.alchemy, riddles: [...all.alchemy.riddles, nextRiddle(all)!] } };
    expect(riddlePrice(all)).toBeNull();
    expect(buyPedlarRiddle(all)).toBe(all);
  });

  it('is kept in the save, and starts over when damaged', () => {
    const load = (s: unknown) => parseSave(JSON.stringify(s)) as GameState;
    expect(load(here)).toEqual(here);
    for (const pedlar of [5, {}, { ms: 'x', stall: null, riddles: 0 }, { ms: 1, stall: { goods: [{ id: 'cheese', left: 1 }], riddle: true }, riddles: 0 }])
      expect(load({ ...here, pedlar }).pedlar).toEqual(newGame(0, 1).pedlar);
  });
});
