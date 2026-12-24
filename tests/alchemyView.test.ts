import { describe, expect, it } from 'vitest';
import { comboKey, mix } from '../src/core/alchemy';
import { MATERIALS, REAGENTS, RECIPES } from '../src/core/data';
import { newGame, setTutorial } from '../src/core/game';
import type { GameState } from '../src/core/types';
import { TEXT } from '../src/i18n';
import {
  DOT_HIT, SHAPES, TRACE_H, TRACE_W, advance, castBlock, failedSets, foundRecipes, near, nextShape, openRiddles,
  pickable, runes, stockReagents, stockShows, toggle, unseenRiddles,
} from '../src/view/alchemyView';

const g = setTutorial(newGame(1000, 3), 6);
const s0: GameState = { ...g, blessing: { level: 2, xp: 0 }, materials: { iron: 5, charcoal: 5, copper: 5, sulfur: 5 } };

describe('the rune trace', () => {
  const all = SHAPES.flatMap((_, index) => [true, false].map(mirrored => runes({ index, mirrored }, 360, 700)));

  it('keeps thumb-sized runes apart and on the screen', () => {
    expect(DOT_HIT * 2).toBeGreaterThanOrEqual(88);
    for (const dots of all) {
      expect(dots).toHaveLength(5);
      for (const [i, a] of dots.entries()) {
        expect(Math.abs(a.x - 360)).toBeLessThanOrEqual(TRACE_W / 2);
        expect(Math.abs(a.y - 700)).toBeLessThanOrEqual(TRACE_H / 2);
        for (const b of dots.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(DOT_HIT * 2);
      }
    }
  });

  it('never sends the finger down onto the rune it covers', () => {
    for (const dots of all) {
      for (let i = 1; i < dots.length; i++) {
        const dx = Math.abs(dots[i].x - dots[i - 1].x);
        expect(dots[i].y - dots[i - 1].y).toBeLessThanOrEqual(dx);
      }
    }
  });

  it('does not repeat the last shape', () => {
    for (let last = 0; last < SHAPES.length; last++) {
      for (const r of [0, 0.3, 0.6, 0.999999, 1]) expect(nextShape(last, r, 0).index).not.toBe(last);
    }
  });

  it('lights runes in order only, a fast stroke included', () => {
    const dots = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 600, y: 0 }];
    expect(advance(dots, 1, dots[0], { x: 120, y: 0 })).toBe(1);
    expect(advance(dots, 1, { x: 200, y: 20 }, { x: 400, y: 20 })).toBe(2);
    expect(advance(dots, 1, dots[0], dots[2])).toBe(3);
    // the third rune before the second does nothing
    expect(advance(dots, 1, { x: 600, y: 200 }, dots[2])).toBe(1);
    expect(near({ x: DOT_HIT + 1, y: 0 }, dots[0])).toBe(false);
  });
});

describe('the circle and the notebook', () => {
  it('toggles up to three ingredients', () => {
    expect(toggle(['a'], 'a')).toEqual({ chosen: [], full: false });
    expect(toggle(['a'], 'b')).toEqual({ chosen: ['a', 'b'], full: false });
    expect(toggle(['a', 'b', 'c'], 'd')).toEqual({ chosen: ['a', 'b', 'c'], full: true });
  });

  it('says why a cast is off', () => {
    expect(castBlock(s0, ['iron', 'charcoal'])).toBeNull();
    expect(castBlock(s0, ['iron'])?.reason).toBe('count');
    expect(castBlock(s0, ['iron', 'salt'])).toMatchObject({ reason: 'missing', missing: ['salt'] });
    expect(castBlock({ ...s0, blessing: { level: 1, xp: 0 } }, ['iron', 'charcoal'])?.reason).toBe('locked');
  });

  it('keeps failed sets with their smoke and found recipes', () => {
    const bad = mix(s0, ['copper', 'iron'], 0);
    expect(bad.product).toBeNull();
    expect(failedSets(bad.state)).toEqual([{ ids: comboKey(['copper', 'iron']).split('+'), smoke: bad.smoke }]);
    expect(castBlock(bad.state, ['iron', 'copper'])).toMatchObject({ reason: 'tried', smoke: bad.smoke });
    const good = mix(s0, ['iron', 'charcoal'], 0).state;
    expect(foundRecipes(good).map(r => r.out)).toEqual(['steel']);
    expect(openRiddles({ ...good, alchemy: { ...good.alchemy, riddles: ['steel', 'ember'] } })).toEqual(['ember']);
    expect(unseenRiddles({ ...s0, alchemy: { ...s0.alchemy, riddles: ['ember'] } }, ['ember'])).toEqual([]);
  });

  it('lists reagents first, and only what is owned', () => {
    expect(pickable(s0)).toEqual(['sulfur', 'copper', 'iron', 'charcoal']);
    expect(pickable({ ...s0, materials: {} })).toEqual([]);
  });

  it('shows in the store what is sold, owned or mixed before', () => {
    expect(stockShows(s0, 'iron')).toBe(true);
    expect(stockShows({ ...s0, materials: {} }, 'starmetal')).toBe(false);
    expect(stockShows({ ...s0, materials: { starmetal: 1 } }, 'starmetal')).toBe(true);
    expect(stockReagents(s0)).toHaveLength(REAGENTS.length);
    expect(stockReagents({ ...s0, blessing: { level: 1, xp: 0 }, materials: {} })).toEqual([]);
  });

  it('has a Thai line for every name, riddle and reason', () => {
    for (const x of [...MATERIALS, ...REAGENTS]) expect(TEXT[`mat.${x.id}`], x.id).toBeTruthy();
    for (const r of RECIPES) expect(TEXT[`riddle.${r.out}`], r.out).toBeTruthy();
    for (const k of ['locked', 'count', 'same', 'unknown', 'missing', 'tried']) expect(TEXT[`alch.block.${k}`], k).toBeTruthy();
    for (const k of ['gold', 'purple', 'black']) {
      expect(TEXT[`alch.smoke.${k}`]).toBeTruthy();
      expect(TEXT[`alch.boom.${k}`]).toBeTruthy();
    }
  });
});
