/** The travelling seller: better materials in small stock, and a riddle, for a short while. Numbers: `PEDLAR`. */
import { alchemyOpen, grantRiddles, nextRiddle } from './alchemy';
import { PEDLAR, SHOP, TUTORIAL } from './config';
import { BASE_MATERIALS, dungeon, material } from './data';
import { unlockedDungeons } from './game';
import { rngFrom } from './rng';
import type { GameState, Rng } from './types';

const between = (min: number, max: number, rng: Rng): number => min + Math.floor(rng.next() * (max - min + 1));

/**
 * Moves him on by `openMs` of open time. His rolls come from a side stream of the save's seed, which leaves the
 * main sequence (visitors, trips) as it is.
 */
export function tickPedlar(s: GameState, openMs: number): GameState {
  if (s.tutorial < TUTORIAL.done || openMs <= 0) return s;
  const p = s.pedlar;
  const ms = p.ms - openMs;
  if (ms > 0) return { ...s, pedlar: { ...p, ms } };
  const rng = rngFrom(s.seed ^ 0x5eed1a7e);
  if (p.stall) return { ...s, pedlar: { ...p, stall: null, ms: between(PEDLAR.everyMinMs, PEDLAR.everyMaxMs, rng) - PEDLAR.stayMs } };
  const top = Math.max(...unlockedDungeons(s).flatMap(id => dungeon(id).drops.map(([tier]) => tier)));
  // nothing of his is worth bringing yet: he waits at the edge of town
  if (top < PEDLAR.tierMin) return p.ms ? { ...s, pedlar: { ...p, ms: 0 } } : s;
  const pool = BASE_MATERIALS.filter(m => m.tier >= PEDLAR.tierMin && m.tier <= top).map(m => m.id);
  const goods = Array.from({ length: Math.min(PEDLAR.kinds, pool.length) }, () => {
    const [id] = pool.splice(Math.floor(rng.next() * pool.length), 1);
    return { id, left: between(PEDLAR.stockMin, PEDLAR.stockMax, rng) };
  });
  return { ...s, pedlar: { ...p, stall: { goods, riddle: true }, ms: PEDLAR.stayMs } };
}

export const pedlarPrice = (id: string): number => Math.round(SHOP.wholesale[material(id).tier] * PEDLAR.priceMult);

export function buyFromPedlar(s: GameState, id: string, n: number): GameState {
  const stall = s.pedlar.stall;
  const item = stall?.goods.find(g => g.id === id);
  if (!stall || !item || !Number.isInteger(n) || n < 1 || n > item.left) return s;
  const cost = pedlarPrice(id) * n;
  if (cost > s.coins) return s;
  return {
    ...s,
    coins: s.coins - cost,
    materials: { ...s.materials, [id]: (s.materials[id] ?? 0) + n },
    pedlar: { ...s.pedlar, stall: { ...stall, goods: stall.goods.map(g => (g === item ? { id, left: g.left - n } : g)) } },
  };
}

/** What his riddle costs now; null when he has none to sell. */
export function riddlePrice(s: GameState): number | null {
  if (!s.pedlar.stall?.riddle || !alchemyOpen(s) || !nextRiddle(s)) return null;
  return Math.round(PEDLAR.riddlePrice * PEDLAR.riddleGrowth ** s.pedlar.riddles);
}

export function buyPedlarRiddle(s: GameState): GameState {
  const price = riddlePrice(s);
  if (price === null || price > s.coins) return s;
  const pedlar = { ...s.pedlar, riddles: s.pedlar.riddles + 1, stall: { ...s.pedlar.stall!, riddle: false } };
  return grantRiddles({ ...s, coins: s.coins - price, pedlar }, 1);
}
