import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHOP_SIZE } from '../src/core/config';
import { SHOP_LOOKS, lookOf } from '../src/view/shopLooks';
import { STAND_PICS } from '../src/view/shopPics';

describe('shop looks', () => {
  const sizes = SHOP_SIZE.costs.length + 1;

  it('has a room of its own, a name and a picture file for every size', () => {
    expect(SHOP_LOOKS).toHaveLength(sizes);
    expect(new Set(SHOP_LOOKS.map(l => l.room)).size).toBe(sizes);
    expect(new Set(SHOP_LOOKS.map(l => l.name)).size).toBe(sizes);
    for (const l of SHOP_LOOKS) expect(existsSync(`public/assets/${l.room}.webp`), l.room).toBe(true);
  });

  it('has a stand with a window for every showcase place', () => {
    expect(STAND_PICS).toHaveLength((sizes - 1) * SHOP_SIZE.places);
    for (const p of STAND_PICS) {
      expect(existsSync(`public/assets/${p.key}.webp`), p.key).toBe(true);
      expect(p.x0).toBeLessThan(p.x1);
      expect(p.y0).toBeLessThan(p.y1);
    }
  });

  it('keeps a size out of range within the table', () => {
    expect(lookOf(0)).toBe(SHOP_LOOKS[0]);
    expect(lookOf(99)).toBe(SHOP_LOOKS[sizes - 1]);
  });
});
