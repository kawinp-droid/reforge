import { describe, expect, it } from 'vitest';
import { BASE_MATERIALS, DUNGEONS, MATERIALS, PAIRS, dungeon, material } from '../src/core/data';

describe('game data', () => {
  it('has every material and pair', () => {
    expect(BASE_MATERIALS.filter(m => m.slot === 'metal')).toHaveLength(8);
    expect(BASE_MATERIALS.filter(m => m.slot === 'core')).toHaveLength(6);
    expect(BASE_MATERIALS.filter(m => m.slot === 'grip')).toHaveLength(4);
    expect(PAIRS).toHaveLength(8);
  });

  it('shares average 1', () => {
    for (const m of BASE_MATERIALS) expect((m.share.power + m.share.durability + m.share.beauty) / 3).toBeCloseTo(1);
  });

  it('dungeons drop only tiers that exist', () => {
    for (const d of DUNGEONS) for (const [tier] of d.drops) expect(MATERIALS.some(m => m.tier === tier)).toBe(true);
  });

  it('looks up by id', () => {
    expect(material('frost').traits).toEqual(['ice', 'brittle']);
    expect(dungeon('ruins').power).toBe(220);
    expect(() => material('nope')).toThrow();
  });
});
