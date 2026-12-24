import type Phaser from 'phaser';
import { FORGER, type ForgerPose } from '../../scenes/forge/stage';
import { Actor } from '../fx/Actor';
import type { Timeline } from '../fx/Timeline';
import { HAMMER_BOX, SWING_FACES } from '../poses';
import type { Shot } from './Shot';

/** The hero's size where the masters stand at 0.86. */
export const HERO = 1 / 1.2;

/** The hero with his own first hammer, in a story. `over`: the layer where the hammer's head lies on what it hits. */
export function heroIn(shot: Shot, layer: Phaser.GameObjects.Container, over: Phaser.GameObjects.Container | null, x: number, y: number, size = HERO, legs = 130): Actor<ForgerPose> {
  const hero = shot.into(layer, () => new Actor<ForgerPose>(shot.scene, FORGER, 'idle', size, 0, x, y).legsOn(legs));
  if (over) shot.into(over, () => hero.over('strike', HAMMER_BOX, 0));
  shot.each(dt => hero.update(dt));
  return hero;
}

/** The middle of his face in each swing picture, seen from his foot, at size 1. */
const face = (pose: SwingPose) => ({ x: (SWING_FACES[pose][0] - FORGER[pose].footX) * FORGER[pose].w, y: (SWING_FACES[pose][1] - FORGER[pose].footY) * FORGER[pose].h });
type SwingPose = keyof typeof SWING_FACES;

/** How much lower he stands while the hammer is up: he comes up on his toes for the blow. */
const RISE = 44;

/**
 * The hero at an anvil: takes a picture of the swing. The face of the hammer comes down exactly on `on`, shaft and
 * hands above it, and stays there; the other pictures stand so that his head goes in one line down to the blow.
 */
export function swingAt(hero: Actor<ForgerPose>, on: { x: number; y: number }, back = 0): (pose: SwingPose, power?: number) => void {
  return (pose, power = 0.5) => {
    hero.lean = 0;
    if (pose === 'strike') {
      // no lean, and little give: the head is at the end of a long arm, and would go into the metal
      hero.handTo('strike', on.x, on.y).kick(0.012 + 0.016 * power, 0);
      return;
    }
    const r = hero.reach('strike');
    const down = { x: on.x - r.x, y: on.y - r.y };
    const up = { x: down.x + back, y: down.y + RISE };
    const [a, b, own] = [face('windup'), face('strike'), face(pose)];
    // half way, his face is half way too; with the hammer up it stays where he drew back to
    const k = pose === 'half' || pose === 'rebound' ? 0.5 : 0;
    hero.x = up.x + (down.x - up.x) * k + (a.x + (b.x - a.x) * k - own.x) * hero.size;
    hero.y = up.y + (down.y - up.y) * k + (a.y + (b.y - a.y) * k - own.y) * hero.size;
    hero.set(pose, true).kick(k ? 0 : -0.04, k ? 0 : -3);
  };
}

/** His whole swing, written so that the hammer is down at `at`. `gap`: how long he has for it. */
export function heroSwing(tl: Timeline, take: ReturnType<typeof swingAt>, at: number, gap: number, hit: () => void): void {
  const up = Math.min(900, gap);
  tl.at(at - up * 0.8, () => take('windup'));
  tl.at(at - up * 0.45, () => take('top'));
  tl.at(at - 46, () => take('half'));
  tl.at(at, () => {
    take('strike');
    hit();
  });
  tl.at(at + Math.min(130, gap * 0.4), () => take('rebound'));
}
