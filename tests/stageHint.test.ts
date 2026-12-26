import { describe, expect, it } from 'vitest';
import { newGame, setTutorial } from '../src/core/game';
import type { GameState } from '../src/core/types';
import { closedFloorHint } from '../src/view/stageHint';

const base: GameState = setTutorial(newGame(1000, 1), 6);
const at = (n: 1 | 2 | 3, floors: number, levels = false): GameState =>
  ({ ...base, floors: { meadow: floors }, stage: { n, given: false, levels } });

describe('why the next floor is closed', () => {
  it('names the adventurers still missing once the miniboss is down', () => {
    expect(closedFloorHint(at(2, 5), 'meadow')).toBe('ชั้น 6 ยังปิด: ขาดนักผจญภัย Lv.8+ อีก 3 คน');
  });
  it('sends him to the town when all is met', () => {
    expect(closedFloorHint(at(2, 5, true), 'meadow')).toBe('ครบแล้ว! กด "รับรางวัล" ในเมืองเพื่อเปิดชั้น 6');
  });
  it('names the first stage', () => {
    expect(closedFloorHint(at(1, 4), 'meadow')).toBe('ชั้น 5 ยังปิด: ทำภารกิจ "สำรวจ" ในเมืองให้ครบ');
  });
  it('says nothing before the miniboss is down, at the boss stage, or of another place', () => {
    expect(closedFloorHint(at(2, 4), 'meadow')).toBeNull();
    expect(closedFloorHint(at(3, 5), 'meadow')).toBeNull();
    expect(closedFloorHint(at(2, 5), 'mine')).toBeNull();
  });
});
