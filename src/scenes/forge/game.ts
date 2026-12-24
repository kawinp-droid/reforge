import type Phaser from 'phaser';
import type { ForgeRules } from '../../core/minigame';
import type { Recipe } from '../../core/types';
import type { Stage } from './stage';

/** What the three steps of the forging share. All waiting is counted on the game's clock, which stands while paused. */
export interface ForgeGame extends Phaser.Scene {
  readonly recipe: Recipe;
  readonly rules: ForgeRules;
  readonly tutorial: boolean;
  readonly stage: Stage;
  /** Time the game has been running, in ms, at the last frame. */
  readonly clock: number;
  /** The same at this very moment, for judging a touch between two frames. */
  now(): number;
  after(ms: number, then: () => void): void;
  /** A word struck onto the picture. */
  shout(message: string, color: string, o?: { x?: number; y?: number; size?: number; hold?: number }): void;
  /** Takes the struck words off at once. */
  hush(): void;
  /** One line that says what to do, or nothing. */
  tell(message: string | null, color?: number): void;
}

/** One step: heat, blows or quench. `dt` is game time. */
export interface Step {
  update(dt: number): void;
  press(pointer: Phaser.Input.Pointer): void;
  move?(pointer: Phaser.Input.Pointer): void;
  release(pointer?: Phaser.Input.Pointer): void;
  /** The game stops: whatever the finger was doing is let go and not judged. */
  freeze(): void;
  /** It goes on again after the count. */
  resume?(): void;
  end(): void;
}
