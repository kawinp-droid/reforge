import { TUTORIAL } from './config';
import type { GameState } from './types';

export interface Arrival {
  /** The day the opening last played on this device, as `today` is written; null if never. */
  last: string | null;
  today: string;
  /** Coming back from the login page. */
  fromLogin: boolean;
  /** A cloud save is waiting for the player to pick one. */
  choosing: boolean;
}

/** The opening greets the first arrival of a day, never someone who is in the middle of something. */
export function openingDue(s: GameState, a: Arrival): boolean {
  const midTutorial = s.introDone && s.tutorial < TUTORIAL.done;
  return a.last !== a.today && !midTutorial && !a.fromLogin && !a.choosing;
}
