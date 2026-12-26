import { STAGE } from '../core/config';
import { stageStatus } from '../core/stages';
import type { GameState } from '../core/types';
import { t } from '../i18n';

/** Why the floor below the stage's deepest is still shut, or null where there is nothing to add. */
export function closedFloorHint(s: GameState, place: string): string | null {
  const q = stageStatus(s);
  if (!q || q.dungeon !== place || q.n === 3) return null;
  const floor = STAGE.floors[q.n - 1] + 1;
  if (q.ready) return t('hunt.next.claim', { floor });
  if (q.n === 1) return t('hunt.next.explore', { floor });
  const { have, need, level } = q.levels!;
  return q.floor!.done ? t('hunt.next.levels', { floor, level, n: need - have }) : null;
}
