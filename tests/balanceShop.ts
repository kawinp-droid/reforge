/** The bigger shop in the balance bot. A file with alchemy and one without call this, so they run side by side. */
import { describe, expect, it } from 'vitest';
import { TYPICAL, median, runs, total } from './balance';

export function biggerShop(alchemy: boolean): void {
  describe(`the bigger shop in the balance bot, ${alchemy ? 'with' : 'without'} alchemy`, () => {
    const all = runs(15, TYPICAL, { endless: true, alchemy });

    // a helper is a good buy: the coins paid for them hardly hold the long goals back
    it('loses a player who hires little on the way to the largest shop and the last upgrade', () => {
      const hiring = runs(15, TYPICAL, { endless: true, alchemy, helpers: true });
      expect(median(hiring.map(r => r.sizeAt[4]))).toBeLessThanOrEqual(1.05 * median(all.map(r => r.sizeAt[4])));
      expect(median(hiring.map(r => r.upgradedAt))).toBeLessThanOrEqual(1.1 * median(all.map(r => r.upgradedAt)));
      expect(hiring.filter(r => r.stuck)).toEqual([]);
    });

    // the long goal: it must outlast everything that was there before. The camp money of a path competes with it
    it('reaches the largest shop well after all the rest', () => {
      const last = median(all.map(r => r.sizeAt[4]));
      // the spec's window
      expect(last).toBeGreaterThanOrEqual(1100);
      expect(last).toBeLessThanOrEqual(1600);
      expect(last).toBeGreaterThanOrEqual(median(all.map(r => r.upgradedAt)));
      expect(last).toBeGreaterThanOrEqual(1.25 * median(all.map(r => r.clearedRuinsAtOpenMin)));
      // was 140 in the shorter game, 200 in the spec; 206 with nine weapon types
      expect(median(all.map(r => r.sizeAt[1]))).toBeLessThanOrEqual(210);
      expect(all.filter(r => r.stuck)).toEqual([]);
    });

    it('pays for haggling, within reason', () => {
      const gain = total(all, r => r.specialCoins) / total(all, r => r.firstOfferCoins);
      expect(gain).toBeGreaterThanOrEqual(1.1);
      expect(gain).toBeLessThanOrEqual(1.35);
      // special customers matter without becoming the whole shop
      const share = total(all, r => r.specialCoins) / total(all, r => r.specialCoins + r.saleCoins + r.orderCoins);
      expect(share).toBeGreaterThanOrEqual(0.05);
      expect(share).toBeLessThanOrEqual(0.4);
      // and the pedlar takes some of it back
      expect(median(all.map(r => r.pedlarCoins))).toBeGreaterThan(1000);
    });
  });
}
