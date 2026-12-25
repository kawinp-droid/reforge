import { gainToTell } from '../src/view/shopLogic';
import { describe, expect, it } from 'vitest';
import { DUNGEONS, MATERIALS, NAMES, PAIRS, WEAPON_TYPES } from '../src/core/data';
import { TEXT, t } from '../src/i18n';
import { craftStats } from '../src/core/craft';
import { previewStats } from '../src/view/preview';
import { gameSize } from '../src/view/layout';
import { nameLength, validName } from '../src/view/name';

describe('gameSize', () => {
  it('is 720 wide with the screen ratio, clamped to 1280-1600', () => {
    expect(gameSize(390, 844)).toEqual({ width: 720, height: 1558 });
    expect(gameSize(768, 1024)).toEqual({ width: 720, height: 1280 });
    expect(gameSize(360, 900)).toEqual({ width: 720, height: 1600 });
  });
  it('survives a window that has no size yet', () => {
    expect(gameSize(0, 0)).toEqual({ width: 720, height: 1280 });
  });
});

describe('names', () => {
  it('counts Thai the way it is read: marks and leading vowels add nothing', () => {
    expect(nameLength('ไค')).toBe(1);
    expect(nameLength('ที่นี่')).toBe(2);
    expect(nameLength('โรงตีเหล็กพรเทพ')).toBe(10);
    expect(nameLength('Kai')).toBe(3);
  });
  it('accepts 1-12 after trimming', () => {
    expect(validName('  ', 12)).toBeNull();
    expect(validName('  ไค ', 12)).toBe('ไค');
    expect(validName('a'.repeat(13), 12)).toBeNull();
    expect(validName('โรงตีเหล็กพรเทพ', 12)).toBe('โรงตีเหล็กพรเทพ');
    // endless marks must not slip through
    expect(validName('ก' + '้'.repeat(80), 12)).toBeNull();
  });
});

describe('t', () => {
  it('fills in variables', () => {
    expect(t('forge.owned', { n: 3 })).toBe('มี 3');
    expect(t('no.such.key')).toBe('no.such.key');
  });
  it('has a name for everything in the data', () => {
    const keys = [
      ...MATERIALS.map(m => `mat.${m.id}`),
      ...MATERIALS.flatMap(m => m.traits.map(x => `trait.${x}`)),
      ...PAIRS.map(p => `pair.${p.id}`),
      ...DUNGEONS.map(d => `dungeon.${d.id}`),
      ...WEAPON_TYPES.map(w => `type.${w}`),
      ...NAMES.flatMap((_, i) => [`race.${i}`, `say.${i}.0`, `say.${i}.1`, `say.${i}.2`, `greet.${i}.0`, `greet.${i}.1`]),
    ];
    expect(keys.filter(k => !(k in TEXT))).toEqual([]);
  });
});

describe('forge preview', () => {
  const lava = { type: 'sword' as const, metal: 'ember', core: 'slime', grip: 'leather' };

  it('keeps an undiscovered pair bonus out of the numbers', () => {
    const hidden = previewStats(lava, 1, []);
    const known = previewStats(lava, 1, ['lava']);
    expect(known.pair).toBe('lava');
    expect(hidden.pair).toBeNull();
    expect(hidden.matching).toBe(true);
    expect(known.stats).toEqual(craftStats(lava, 'normal', 1));
    expect(known.stats.power / hidden.stats.power).toBeCloseTo(1.5);
  });

  it('says nothing about pairs for a plain recipe', () => {
    const p = previewStats({ type: 'sword', metal: 'copper', core: 'bone', grip: 'leather' }, 1, []);
    expect(p.matching).toBe(false);
  });
});

describe('gainToTell', () => {
  it('tells a gain once, from where the player last was', () => {
    expect(gainToTell(1, 3, 2)).toEqual({ from: 1, to: 3 });
    expect(gainToTell(3, 3, 2)).toBeNull();
    expect(gainToTell(2, 4, 3)).toEqual({ from: 2, to: 4 });
  });

  it('says nothing of a level still behind the door, or of none', () => {
    expect(gainToTell(1, 1, 1)).toBeNull();
    expect(gainToTell(1, 3, 0)).toBeNull();
  });

  it('forgets what it told of another save', () => {
    expect(gainToTell(5, 2, 1)).toEqual({ from: 1, to: 2 });
    expect(gainToTell(1, 4, 1)).toEqual({ from: 3, to: 4 });
  });
});
