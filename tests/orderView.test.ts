import { describe, expect, it } from 'vitest';
import { ORDERS } from '../src/core/config';
import { NAMES } from '../src/core/data';
import { forge, newGame, setTutorial } from '../src/core/game';
import { orderMult, orderPay } from '../src/core/orders';
import type { GameState, Order, Recipe } from '../src/core/types';
import { boardRows, forgeMatches, hiddenVisitor, noteState, sortedShelf, waitingFor } from '../src/view/shopLogic';

const T = 1_000_000;
const recipe: Recipe = { type: 'sword', metal: 'iron', core: 'bone', grip: 'leather' };
const made = forge(setTutorial(newGame(T, 1), 6), recipe, 80).state;
const sword = made.shelf[0];
const order: Order = { id: 50, look: 2, name: NAMES[2][0], type: 'sword', element: null, minQuality: 'normal', gift: 'slime' };
const icy: Order = { ...order, id: 51, element: 'ice', minQuality: null };
const s: GameState = { ...made, shelf: [sword, { ...sword, id: 900, stats: { power: 90, durability: 90, beauty: 90 } }], orders: [order, icy] };

describe('order views', () => {
  it('pays more for each wish', () => {
    expect(orderMult(order)).toBeCloseTo(ORDERS.payBase + ORDERS.payPerWish);
    expect(orderMult({ ...order, element: 'fire' })).toBeCloseTo(ORDERS.payBase + 2 * ORDERS.payPerWish);
  });

  it('lists each order with what fits it, the best pay first', () => {
    const rows = boardRows(s);
    expect(rows.map(r => r.order.id)).toEqual([50, 51]);
    expect(rows[0].fitting.map(f => f.weapon.id)).toEqual([900, sword.id]);
    expect(rows[0].fitting[0].pay).toBe(orderPay(order, rows[0].fitting[0].weapon));
    expect(rows[1].fitting).toEqual([]);
  });

  it('shows the note only with open orders, lit when one can be filled', () => {
    expect(noteState({ ...s, orders: [] })).toBeNull();
    expect(noteState(s)).toEqual({ count: 2, ready: true });
    expect(noteState({ ...s, shelf: [] })).toEqual({ count: 2, ready: false });
  });

  it('tells which order a weapon is wanted for', () => {
    expect(waitingFor(s, sword)).toBe(order);
    expect(waitingFor({ ...s, orders: [icy] }, sword)).toBeNull();
  });

  it('lights the type and element of the current choice', () => {
    expect(forgeMatches(s, 'sword', null)).toEqual([
      { order, type: true, element: false },
      { order: icy, type: true, element: false },
    ]);
    expect(forgeMatches(s, 'axe', 'ice')[1]).toEqual({ order: icy, type: false, element: true });
  });

  it('shows a client at the counter, with nothing to sell them', () => {
    const at: GameState = { ...s, visitor: { kind: 'client', adventurerId: null, dungeon: null, order } };
    expect(hiddenVisitor(at)).toBe(false);
    expect(sortedShelf(at)).toEqual([]);
  });
});
