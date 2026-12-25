/** Which way a figure is turned, from an angle on the ground. Pure. */

/** sfront, sback: slanting towards us, slanting away from us. */
export type View = 'side' | 'front' | 'back' | 'sfront' | 'sback';
export interface Facing { readonly view: View; readonly flip: boolean }

/** How far past a border the angle must go before he turns, so that he does not flicker on it. */
const HOLD = Math.PI / 20;
const EIGHTH = Math.PI / 4;
const TURN = Math.PI * 2;

const make = (view: View, flip: boolean): Facing => Object.freeze({ view, flip });
/** Eighths of a turn from the right, clockwise on the screen. Straight to and from us there are two, one to each side. */
const RIGHT: Facing[] = [
  make('side', false), make('sfront', false), make('front', false), make('sfront', true),
  make('side', true), make('sback', true), make('back', false), make('sback', false),
];
const FRONT_LEFT = make('front', true);
const BACK_LEFT = make('back', true);

const eighthOf = (f: Facing): number =>
  f.view === 'front' ? 2 : f.view === 'back' ? 6 : f.view === 'side' ? (f.flip ? 4 : 0) : f.view === 'sfront' ? (f.flip ? 3 : 1) : f.flip ? 5 : 7;

/** From an angle on the ground (0 right, PI/2 towards us). Keeps `was` until the angle is clearly past the border. */
export function viewOf(angle: number, was?: Facing): Facing {
  if (was) {
    const off = Math.abs((((angle - eighthOf(was) * EIGHTH) % TURN) + TURN + Math.PI) % TURN - Math.PI);
    if (off < EIGHTH / 2 + HOLD) return was;
  }
  const at = ((Math.round(angle / EIGHTH) % 8) + 8) % 8;
  if (was?.flip && at === 2) return FRONT_LEFT;
  if (was?.flip && at === 6) return BACK_LEFT;
  return RIGHT[at]!;
}

const NEAR: Record<View, readonly View[]> = {
  side: [], sfront: ['side'], sback: ['side'], front: ['sfront', 'side'], back: ['sback', 'side'],
};

/** The nearest view that has pictures: sfront -> side, front -> sfront -> side, and so on. */
export function haveView(view: View, has: (v: View) => boolean): View {
  if (has(view)) return view;
  for (const v of NEAR[view]) if (has(v)) return v;
  return 'side';
}
