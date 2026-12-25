import Phaser from 'phaser';
import type { GameState } from '../core/types';
import { t } from '../i18n';
import { account, type Pending, type SyncEvent } from '../net/account';
import { getState, onChange } from '../store';
import { INK, button, onShutdown, panel, popup, toast, txt } from '../view/ui';

/** Screens the save picker and notices may break in on. */
const CALM = ['Title', 'Shop', 'Forge', 'Stock', 'Town', 'Notebook'];
/** Screens a save from the cloud must not replace the game under. */
const BUSY = ['Intro', 'Story', 'Minigame', 'ForgeResult', 'Return', 'Alchemy', 'AlchemyResult', 'Hunt', 'ShopGrow', 'PathOpen', 'StagePass', 'Finish'];
/** What stays when a replaced save closes the screens. */
const STAY = ['Boot', 'Title', 'Account', 'Clock'];

/**
 * The cloud save's face, running above every screen: it asks which save to keep, says what went wrong,
 * and returns to the title when the save under the game is replaced.
 */
export class AccountScene extends Phaser.Scene {
  /** Why the cloud save is not being written, for the settings sheet. */
  problem: 'account.bad' | 'account.update' | null = null;

  private layer: Phaser.GameObjects.Container | null = null;
  private shown = '';
  private later = false;
  private notices: string[] = [];
  private told = new Set<string>();
  private updateNotice = false;
  /** A new game has begun, here or in another tab, and the screens still show the old one. */
  private begun = false;

  constructor() {
    super('Account');
  }

  create(): void {
    account.setGate(() => !BUSY.some(key => this.scene.isActive(key)));
    const off = account.subscribe(e => this.heard(e));
    let playing = getState().introDone;
    const deaf = onChange(s => {
      if (playing && !s.introDone) this.begun = true;
      playing = s.introDone;
    });
    const seen = () => {
      if (document.hidden) void account.flush();
      // back from another app, perhaps from playing on another device
      else void account.syncNow();
    };
    const online = () => void account.syncNow();
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('online', online);
    onShutdown(this, () => {
      off();
      deaf();
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('online', online);
    });
    this.time.addEvent({ delay: 500, loop: true, callback: () => this.step() });
  }

  /** A new game: every screen of the old one goes, and it opens as for a new player. */
  update(): void {
    if (!this.begun) return;
    this.begun = false;
    this.later = false;
    this.leave();
    this.scene.launch('Title', { opening: true });
    // levels of the old game it still had to tell of
    if (this.scene.isActive('Clock')) this.scene.launch('Clock');
  }

  /** Closes every screen of the game. True when there was one. */
  private leave(): boolean {
    const open = this.scene.manager.getScenes(true).map(s => s.scene.key).filter(key => !STAY.includes(key));
    for (const key of open) this.scene.stop(key);
    return open.length > 0;
  }

  /** Open the picker again after "later". */
  choose(): void {
    this.later = false;
    this.step();
  }

  private heard(e: SyncEvent): void {
    if (e === 'update' || e === 'cloud-bad') {
      this.problem = e === 'update' ? 'account.update' : 'account.bad';
      if (!this.told.has(e)) {
        this.told.add(e);
        if (e === 'update') this.updateNotice = true;
        else this.notices.push('account.bad');
      }
    } else if (e === 'expired') this.notices.push('account.expired');
    else if (e === 'login-failed') this.notices.push('account.failed');
    else {
      this.problem = null;
      if (e === 'pulled') this.replaced();
    }
  }

  /** The save under the game changed: every screen starts again from the title. */
  private replaced(): void {
    if (this.leave()) this.scene.run('Title', {});
    this.notices.push('account.pulled');
  }

  private step(): void {
    if (account.deferred() && !BUSY.some(key => this.scene.isActive(key))) void account.syncNow();
    const p = account.pending();
    const key = p ? `${p.uid}:${p.empty}:${p.ask.savedAt}` : '';
    // answered elsewhere, or the cloud moved: what is on screen is stale
    if (this.shown && this.shown !== key) this.close();
    if (!CALM.some(k => this.scene.isActive(k))) return;
    const notice = this.notices.shift();
    if (notice) toast(this, t(notice));
    if (this.layer) return;
    if (p && !this.later) this.show(p);
    else if (this.updateNotice) this.showUpdate();
  }

  private close(): void {
    this.layer?.destroy();
    this.layer = null;
    this.shown = '';
  }

  private showUpdate(): void {
    this.updateNotice = false;
    const { width, height } = this.scale;
    this.layer = popup(this);
    this.layer.add([
      panel(this, width / 2, height / 2, 620, 420, 'gold'),
      txt(this, width / 2, height / 2 - 100, t('account.update'), 30, INK.cream, { wrap: 540 }),
      button(this, width / 2, height / 2 + 40, 340, t('account.reload'), () => location.reload()),
      button(this, width / 2, height / 2 + 145, 340, t('common.close'), () => this.close(), { style: 'wood' }),
    ]);
  }

  show(p: Pending): void {
    this.close();
    this.shown = `${p.uid}:${p.empty}:${p.ask.savedAt}`;
    const { width, height } = this.scale;
    const x = width / 2;
    const top = height / 2 - 500;
    const layer = (this.layer = popup(this, 0.85));
    layer.add([
      panel(this, x, height / 2, 660, 1000, 'wood'),
      txt(this, x, top + 66, t('save.title'), 46, INK.gold, { weight: 700 }),
      txt(this, x, top + 136, t(p.foreign ? 'save.foreign' : 'save.both'), 28, INK.cream, { wrap: 580 }),
    ]);

    const card = (y: number, head: string, s: GameState | null, label: string, sure: string, pick: () => void) => {
      layer.add([
        panel(this, x, y, 580, 308, 'dark'),
        txt(this, x, y - 118, t(head), 30, INK.gold, { weight: 700 }),
      ]);
      if (s) {
        const date = new Date(s.savedAt);
        const shop = txt(this, x, y - 66, String(s.shopName), 32, INK.cream, { weight: 600 });
        shop.setScale(Math.min(1, 540 / shop.width));
        layer.add([
          shop,
          txt(this, x, y - 22, t('save.stats', { level: Number(s.blessing.level), coins: s.coins.toLocaleString('en-US') }), 30, INK.cream),
          txt(this, x, y + 22, t('save.date', {
            date: Number.isNaN(date.getTime()) ? '-' : date.toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
          }), 24, INK.dim),
        ]);
      } else layer.add(txt(this, x, y - 30, t('save.newSub'), 30, INK.cream));
      layer.add(button(this, x, y + 94, 340, t(label), () => this.confirm(p, sure, pick), { h: 92, shine: false }));
    };

    card(top + 340, 'save.local', getState(), 'save.use', p.empty ? 'save.sureUpload' : 'save.sureLocal', () => void account.keepLocal());
    card(top + 668, p.empty ? 'save.new' : 'save.cloud', p.empty ? null : p.ask, p.empty ? 'save.start' : 'save.use', p.empty ? 'save.sureNew' : 'save.sureCloud', () => {
      account.keepCloud(p.ask);
      this.replaced();
      // a new game for an empty account goes up right away
      void account.syncNow();
    });
    layer.add(button(this, x, top + 912, 340, t('save.later'), () => {
      this.later = true;
      this.close();
    }, { style: 'wood', h: 92 }));
  }

  /** Picking a save throws the other away: one more tap to be sure. */
  private confirm(p: Pending, sure: string, pick: () => void): void {
    const { width, height } = this.scale;
    const x = width / 2;
    const y = height / 2;
    this.layer?.destroy();
    const layer = (this.layer = popup(this, 0.85));
    layer.add([
      panel(this, x, y, 620, 420, 'gold'),
      txt(this, x, y - 100, t(sure), 30, INK.cream, { wrap: 540 }),
      button(this, x, y + 40, 340, t('save.sure'), () => {
        this.close();
        pick();
      }),
      button(this, x, y + 145, 340, t('save.back'), () => this.show(p), { style: 'wood' }),
    ]);
  }
}
