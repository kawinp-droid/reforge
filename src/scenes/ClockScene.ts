import Phaser from 'phaser';
import { endHunt } from '../core/hunting';
import { t } from '../i18n';
import { clock, getState, replaceState } from '../store';
import { lazyArt } from '../view/art';
import { BLESSING_ART, prepareBlessing } from '../view/blessingAct';
import { celebrate, startTelling } from '../view/levelUp';
import { onShutdown, toast } from '../view/ui';
import { handsNow } from '../view/hands';
import type { ShopScene } from './ShopScene';

/** Screens where the goddess may break in. Not the minigame, its result, or a return. */
const CALM = ['Shop', 'Forge', 'Stock', 'Town'];
const STEP_MS = 1000;

/**
 * Time passing, for every screen: runs alongside them and draws nothing of its own. A blessing level that
 * arrives this way (someone clearing a new dungeon) is told once the door has nothing left to reveal.
 */
export class ClockScene extends Phaser.Scene {
  /** Levels gained by time passing that the player has not been told of. */
  private toTell = 0;
  private telling: Phaser.Scene | null = null;
  /** Pieces brought home from a hunt that was cut off, until a screen has said so. */
  private brought: number | null = null;

  /** What the helpers had done when the player last saw it, to say only what is new. */
  private seen = { sold: 0, earned: 0, made: 0 };
  private away = { shop: true, forge: true };

  constructor() {
    super('Clock');
  }

  preload(): void {
    lazyArt(this, BLESSING_ART);
  }

  create(): void {
    prepareBlessing(this);
    startTelling();
    this.toTell = 0;
    this.telling = null;
    this.seen = this.done();
    this.away = { shop: true, forge: true };
    this.pass(0);
    this.time.addEvent({ delay: STEP_MS, loop: true, callback: () => this.pass(STEP_MS) });
    // time the page was away counts for trips, not for visitors
    const shown = () => {
      if (!document.hidden) this.pass(0);
    };
    document.addEventListener('visibilitychange', shown);
    onShutdown(this, () => document.removeEventListener('visibilitychange', shown));
  }

  private pass(openMs: number): void {
    if (!getState().introDone) return;
    const before = getState().blessing.level;
    const after = clock(openMs, handsNow(this.game)).blessing.level;
    if (after > before) this.toTell += after - before;
    this.settle();
    this.tell();
    this.note();
  }

  /**
   * A hunt nobody is playing was cut off by closing the game: he comes home with what the cleared waves gave.
   * Like time passing, this is no new act of the player's, so another device's later save still wins.
   */
  private settle(): void {
    const s = getState();
    if (s.hunt && !document.hidden && !this.scene.isActive('Hunt')) {
      const home = endHunt(s);
      replaceState(home.state);
      this.brought = home.loot.length;
    }
    if (this.brought === null) return;
    const scene = CALM.map(key => this.scene.get(key)).find(x => x.scene.isActive());
    if (!scene) return;
    toast(scene, this.brought ? t('hunt.settled', { n: this.brought }) : t('hunt.settled.none'));
    this.brought = null;
  }

  private done(): typeof this.seen {
    const { cat, dwarf } = getState().helpers;
    return { sold: cat.sold, earned: cat.earned, made: dwarf.made };
  }

  /**
   * One short note for what the helpers did while the player looked elsewhere: the cat's sales on the way back to
   * the shop, the dwarf's pieces there or at the forge. What happens before their eyes is not said.
   */
  private note(): void {
    const now = this.done();
    const shop = this.scene.isActive('Shop');
    const forge = this.scene.isActive('Forge');
    if (shop || forge) {
      const lines: string[] = [];
      if (shop && now.sold > this.seen.sold && this.away.shop)
        lines.push(t('helper.note.cat', { name: t('helper.cat.name'), n: now.sold - this.seen.sold, coins: now.earned - this.seen.earned }));
      if (now.made > this.seen.made && (shop ? this.away.shop : this.away.forge))
        lines.push(t('helper.note.dwarf', { name: t('helper.dwarf.name'), n: now.made - this.seen.made }));
      if (lines.length && shop) (this.scene.get('Shop') as ShopScene).helperNote(lines);
      else if (lines.length) toast(this.scene.get('Forge'), lines.join('\n'));
      if (shop) this.seen = now;
      else this.seen.made = now.made;
    }
    this.away = { shop: !shop, forge: !forge };
  }

  private tell(): void {
    if (!this.toTell || this.telling || getState().returned.length) return;
    const scene = CALM.map(key => this.scene.get(key)).find(s => s.scene.isActive());
    if (!scene) return;
    this.telling = scene;
    // leaving the screen before it is dismissed: tell it again on the next one
    const left = () => (this.telling = null);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, left);
    celebrate(scene, this.toTell, () => {
      scene.events.off(Phaser.Scenes.Events.SHUTDOWN, left);
      this.toTell = 0;
      this.telling = null;
    });
  }

  /** A gain some screen could not tell of before it was left. */
  owe(levels: number): void {
    this.toTell += levels;
  }
}
