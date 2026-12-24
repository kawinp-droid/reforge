import Phaser from 'phaser';
import { openingDue } from '../core/opening';
import { account } from '../net/account';
import { getState } from '../store';
import { ART_KEYS, artFailed, artUrl, makeShapes } from '../view/art';
import { readFlag, writeFlag } from '../view/flags';
import type { Anvil } from '../view/openingAct';
import { loadKit } from '../view/ui';

const flags = window as unknown as { __reforgeStage?: string; __reforgeAlive?: number; __reforgeReady?: boolean };

/** Fonts, then pictures, with a bar. A picture that does not arrive does not stop the game. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload(): void {
    // the page shows the words and the bar from its first moment on; this only fills the bar
    const page = document.getElementById('loading');
    const bar = page?.querySelector<HTMLElement>('.bar i');
    flags.__reforgeStage = 'loading pictures';
    this.load.on('progress', (p: number) => {
      flags.__reforgeAlive = Date.now();
      if (bar) bar.style.width = `${Math.round(p * 100)}%`;
      // the metal on the loading page's anvil heats as the bar fills
      page?.style.setProperty('--heat', p.toFixed(2));
    });
    this.load.on('loaderror', (file: Phaser.Loader.File) => artFailed(file.key));
    for (const key of ART_KEYS) this.load.image(key, artUrl(key));
    loadKit(this);
  }

  /** Where the loading page's anvil stands, in game pixels, so that the opening can start on it. */
  private loaderAnvil(): Anvil | undefined {
    const forge = document.getElementById('forge')?.getBoundingClientRect();
    const view = this.game.canvas.getBoundingClientRect();
    if (!forge || !view.width) return undefined;
    const k = this.scale.width / view.width;
    // the middle of the hot metal within the 220x170 box
    return { x: (forge.left - view.left + 98) * k, y: (forge.top - view.top + 96) * k, scale: k };
  }

  create(): void {
    makeShapes(this);
    flags.__reforgeStage = 'loading fonts';
    const fonts = [400, 600, 700].map(w => document.fonts.load(`${w} 32px Kanit`, 'ก a'));
    const start = () => {
      flags.__reforgeStage = 'running';
      flags.__reforgeReady = true;
      // read before the login code is taken out of the address
      const fromLogin = /[?&#](code|access_token|error_code)=/.test(location.href);
      this.scene.launch('Account');
      // a logged-in player gets the cloud save before the door opens; a slow network does not hold it shut
      const waited = new Promise(resolve => setTimeout(resolve, 6000));
      void Promise.race([account.syncOnBoot(), waited]).then(() => {
        // the loading page fades off the game's first picture instead of cutting to it
        const today = new Date().toDateString();
        const opening = openingDue(getState(), { last: readFlag('opening'), today, fromLogin, choosing: account.pending() !== null });
        if (opening) writeFlag('opening', today);
        const anvil = this.loaderAnvil();
        const page = document.getElementById('loading');
        page?.classList.add('gone');
        setTimeout(() => page?.remove(), 800);
        this.scene.launch('Clock');
        this.scene.start('Title', { opening, anvil });
      });
    };
    // a font that never answers must not hold the game at the door
    const timeout = new Promise(resolve => setTimeout(resolve, 5000));
    void Promise.race([Promise.all(fonts).catch(() => undefined), timeout]).then(start);
  }
}
