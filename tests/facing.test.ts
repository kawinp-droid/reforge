import { describe, expect, it } from 'vitest';
import { haveView, viewOf, type View } from '../src/view/hunt/facing';
import { warp, type Warp } from '../src/view/hunt/warp';

const deg = (d: number) => (d * Math.PI) / 180;
const at = (d: number, was?: ReturnType<typeof viewOf>) => viewOf(deg(d), was);

describe('viewOf', () => {
  it('knows the eight directions, those to the left mirrored', () => {
    expect(at(0)).toEqual({ view: 'side', flip: false });
    expect(at(45)).toEqual({ view: 'sfront', flip: false });
    expect(at(90).view).toBe('front');
    expect(at(135)).toEqual({ view: 'sfront', flip: true });
    expect(at(180)).toEqual({ view: 'side', flip: true });
    expect(at(-135)).toEqual({ view: 'sback', flip: true });
    expect(at(-90).view).toBe('back');
    expect(at(-45)).toEqual({ view: 'sback', flip: false });
  });

  it('takes any angle, however often it has gone round', () => {
    for (let d = -180; d <= 180; d += 15) {
      expect(at(d + 360)).toEqual(at(d));
      expect(at(d - 720)).toEqual(at(d));
    }
    expect(at(-180)).toEqual({ view: 'side', flip: true });
  });

  it('keeps the view until the angle is clearly past the border at 22.5 degrees', () => {
    const side = at(0);
    expect(at(26, side)).toEqual(side);
    expect(at(26)).toEqual({ view: 'sfront', flip: false });
    expect(at(36, side)).toEqual({ view: 'sfront', flip: false });
    const slant = at(45);
    expect(at(19, slant)).toEqual(slant);
    expect(at(9, slant)).toEqual(side);
    // the border where the angle itself jumps from 180 to -180
    expect(at(-155, at(180))).toEqual({ view: 'side', flip: true });
  });

  it('straight towards or away from us stays on the side he was turned to', () => {
    const left = at(180);
    expect(at(90, left)).toEqual({ view: 'front', flip: true });
    expect(at(-90, left)).toEqual({ view: 'back', flip: true });
    expect(at(95, at(0))).toEqual({ view: 'front', flip: false });
    expect(at(90)).toEqual({ view: 'front', flip: false });
  });

  it('does not flicker while the angle trembles on a border', () => {
    let was = at(0);
    let turns = 0;
    for (let i = 0; i < 100; i++) {
      const next = at(22.5 + (i % 2 ? 5 : -5), was);
      if (next.view !== was.view) turns++;
      was = next;
    }
    expect(turns).toBeLessThanOrEqual(1);
  });

  it('makes nothing new from frame to frame', () => {
    expect(at(3)).toBe(at(-4));
  });
});

describe('haveView', () => {
  const pick = (view: View, ...have: View[]) => haveView(view, v => have.includes(v));

  it('is the view itself when it has pictures', () => {
    const all: View[] = ['side', 'front', 'back', 'sfront', 'sback'];
    for (const v of all) expect(pick(v, ...all)).toBe(v);
  });

  it('falls back to the nearest one, and to the side in the end', () => {
    expect(pick('front', 'side', 'sfront')).toBe('sfront');
    expect(pick('front', 'side', 'back')).toBe('side');
    expect(pick('back', 'side', 'sback')).toBe('sback');
    expect(pick('back', 'side')).toBe('side');
    expect(pick('sfront', 'side', 'front')).toBe('side');
    expect(pick('sback', 'side', 'back')).toBe('side');
    expect(pick('sfront')).toBe('side');
  });
});

describe('warp', () => {
  const out: Warp = { turn: 0, sx: 1, sy: 1, inner: 0 };
  /** The point after the inner turn, the scale and the outer turn. */
  const move = (x: number, y: number) => {
    const [a, b] = [x * Math.cos(out.inner) - y * Math.sin(out.inner), x * Math.sin(out.inner) + y * Math.cos(out.inner)];
    const [p, q] = [a * out.sx, b * out.sy];
    return [p * Math.cos(out.turn) - q * Math.sin(out.turn), p * Math.sin(out.turn) + q * Math.cos(out.turn)];
  };

  it('leaves the picture alone, or only makes it larger', () => {
    warp(out, 1, 0, 0, 2, 3);
    expect(move(5, -7)[0]).toBeCloseTo(10);
    expect(move(5, -7)[1]).toBeCloseTo(-21);
  });

  it('pushes the top forward with the feet in place, mirrored or not', () => {
    for (const side of [1, -1]) {
      warp(out, side, 0, 0.2, 1, 1);
      expect(move(0, 0)[0]).toBeCloseTo(0);
      expect(move(0, -100)[0]).toBeCloseTo(20 * side);
      expect(move(0, -100)[1]).toBeCloseTo(-100);
      expect(move(10, 0)[0]).toBeCloseTo(10 * side);
    }
  });

  it('turns forward: the head goes the way the picture looks', () => {
    warp(out, -1, Math.PI / 2, 0, 1, 1);
    expect(move(0, -100)[0]).toBeCloseTo(-100);
    expect(move(0, -100)[1]).toBeCloseTo(0);
  });
});
