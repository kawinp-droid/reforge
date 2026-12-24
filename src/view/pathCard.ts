/** The town's quest card for the next dungeon: the place behind its chains, and the four things it asks. */
import Phaser from 'phaser';
import { dungeon } from '../core/data';
import { huntReady } from '../core/hunting';
import { guildFits, pathStatus, type PathStatus } from '../core/paths';
import type { GameState } from '../core/types';
import { t } from '../i18n';
import { art, portraitKey, thumb, weaponPic } from './art';
import { chain, padlock } from './chains';
import { paint } from './fx/textures';
import { priceCoin } from './haggleArt';
import { tickIcon } from './hunt/supplyIcons';
import { shownCleared } from './shopLogic';
import { sfx } from './sound';
import { C, INK, button, drawPanel, fitText, plate, tappable, toast, txt } from './ui';

export const PATH_CARD_H = 738;

/** The boss's picture of a dungeon, as the hunt names it. */
export const bossKey = (id: string): string => `hunt-${id === 'firecave' ? 'fire' : id}-boss-1`;

export interface PathActions {
  /** Whether a touch is inside the list the card scrolls in. */
  inside(): boolean;
  give(): void;
  open(): void;
  hunt(dungeonId: string): void;
}

/** The quest as the town shows it: only the clears of those who are home count yet. */
export function shownPath(s: GameState): PathStatus | null {
  const status = pathStatus(s);
  return status && pathStatus({ ...s, cleared: { ...s.cleared, [status.prev]: shownCleared(s, status.prev) } });
}

/** A dungeon's picture cut to a banner and darkened, as seen from outside. */
function banner(scene: Phaser.Scene, id: string, w: number, h: number): string {
  const key = art(`dgn-${id}`);
  const source = scene.textures.get(key).getSourceImage() as HTMLImageElement;
  return paint(scene, `quest-banner-${key}`, w, h, ctx => {
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, 16);
    ctx.clip();
    const k = Math.max(w / source.width, h / source.height);
    ctx.drawImage(source, (w - source.width * k) / 2, (h - source.height * k) * 0.55, source.width * k, source.height * k);
    ctx.fillStyle = 'rgba(16,10,28,0.52)';
    ctx.fillRect(0, 0, w, h);
    const shade = ctx.createLinearGradient(0, h * 0.4, 0, h);
    shade.addColorStop(0, 'rgba(12,6,2,0)');
    shade.addColorStop(1, 'rgba(12,6,2,0.92)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
  });
}

/** A progress bar from `x`, `w` wide. */
function bar(scene: Phaser.Scene, x: number, y: number, w: number, k: number): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  g.fillStyle(C.ink).fillRoundedRect(x - 3, y - 12, w + 6, 24, 12);
  g.fillStyle(0x3b2518).fillRoundedRect(x, y - 9, w, 18, 9);
  if (k > 0) {
    const long = Math.max(18, w * Math.min(1, k));
    g.fillStyle(k >= 1 ? 0x57b032 : 0xd9721f).fillRoundedRect(x, y - 9, long, 18, 9);
    g.fillStyle(k >= 1 ? 0xb8f08a : 0xffd45a).fillRoundedRect(x + 4, y - 6, long - 8, 6, 3);
  }
  return g;
}

export function pathCard(scene: Phaser.Scene, s: GameState, on: PathActions): Phaser.GameObjects.Container {
  const q = shownPath(s)!;
  const d = dungeon(q.id);
  const top = -PATH_CARD_H / 2;
  const back = scene.add.graphics();
  drawPanel(back, 672, PATH_CARD_H - 12, 'wood', 24);
  const card = scene.add.container(340, 0, [back]).setData('h', PATH_CARD_H);

  // the place, behind chains
  const by = top + 116;
  card.add(scene.add.image(0, by, banner(scene, q.id, 640, 200)));
  card.add([...chain(scene, -296, by - 78, 296, by + 42, 0.9), ...chain(scene, -296, by + 42, 296, by - 78, 0.9)]);
  card.add(padlock(scene, 0, by - 22));
  card.add([
    plate(scene, -206, top + 34, 236, 48, 'gold'),
    fitText(txt(scene, -206, top + 33, t('path.tag'), 24, INK.gold, { weight: 700, stroke: true }), 214),
    txt(scene, 0, by + 46, t('path.title', { name: t(`dungeon.${q.id}`) }), 40, INK.gold, { weight: 700, stroke: true }),
    txt(scene, 0, by + 82, t('town.power', { n: d.power, element: t(`trait.${d.element}`) }), 24, INK.cream, { weight: 600, stroke: true }),
  ]);

  const tick = (): Phaser.GameObjects.Image => scene.add.image(276, 0, tickIcon(scene)).setDisplaySize(62, 62);
  const right = (line: string, color = INK.cream): Phaser.GameObjects.Text =>
    txt(scene, 306, 0, line, 30, color, { weight: 700, stroke: true, origin: [1, 0.5] });
  const row = (i: number, done: boolean, icon: Phaser.GameObjects.GameObject, title: string): Phaser.GameObjects.Container => {
    const y = top + 272 + i * 94;
    const plank = plate(scene, 0, 0, 640, 90, done ? 'slot-on' : 'slot');
    const c = scene.add.container(0, y, [plank, icon, fitText(txt(scene, -222, -18, title, 29, done ? INK.gold : INK.cream, { weight: 700, origin: [0, 0.5] }), 420)]);
    if (done) c.add(tick());
    card.add(c);
    return c;
  };
  const sub = (line: string, color = INK.dim): Phaser.GameObjects.Text =>
    fitText(txt(scene, -222, 20, line, 24, color, { origin: [0, 0.5], weight: 600 }), 420);
  const prev = t(`dungeon.${q.prev}`);

  const clears = row(0, q.clears.done, thumb(scene, -272, 0, 76, portraitKey(0)), t('path.clears', { prev }));
  clears.add(bar(scene, -222, 20, 390, q.clears.have / q.clears.need));
  if (!q.clears.done) clears.add(right(`${q.clears.have}/${q.clears.need}`));

  const bossPic = scene.add.image(-272, 0, art(bossKey(q.prev)));
  bossPic.setScale(Math.min(82 / bossPic.width, 82 / bossPic.height));
  const boss = row(1, q.boss.done, bossPic, t('path.boss', { prev }));
  const canHunt = !q.boss.done && huntReady(s) && q.boss.hunt !== null;
  boss.add(q.boss.done ? sub(t('path.boss.done'), INK.green)
    : !canHunt ? sub(t('path.boss.notyet'))
    : q.boss.hunt === q.prev ? sub(t('path.boss.go'), INK.green)
    : sub(t('path.boss.first', { name: t(`dungeon.${q.boss.hunt}`) }), INK.green));
  if (canHunt) {
    boss.add(txt(scene, 284, -3, '›', 64, INK.gold, { weight: 700, stroke: true }));
    tappable(boss, 640, 90, () => {
      if (!on.inside()) return;
      sfx('tap');
      on.hunt(q.boss.hunt!);
    });
  }

  const fits = q.weapon.done ? [] : guildFits(s);
  const icon = weaponPic(scene, -272, 0, 78, { type: q.weapon.type, metal: 'iron', core: '', grip: '' }, q.weapon.quality);
  const weapon = row(2, q.weapon.done, icon, t('path.weapon'));
  weapon.add(q.weapon.done ? sub(t('path.weapon.done'), INK.green)
    : sub(t('path.weapon.ask', { type: t(`type.${q.weapon.type}`), quality: t(`quality.${q.weapon.quality}`), n: q.weapon.power })));
  if (!q.weapon.done && fits.length) weapon.add(right(t('path.weapon.fits'), INK.green));

  const coins = row(3, q.coins.done, priceCoin(scene, -272, 0, 66), t('path.coins'));
  coins.add(bar(scene, -222, 20, 300, q.coins.have / q.coins.need));
  coins.add(txt(scene, q.coins.done ? 232 : 306, 20, `${Math.min(q.coins.have, q.coins.need)}/${q.coins.need}`, 24, q.coins.done ? INK.green : INK.cream, { weight: 700, origin: [1, 0.5] }));

  // the one thing to do now
  const y = top + PATH_CARD_H - 74;
  const press = (label: string, style: 'gold' | 'wood', tap: () => void, shine = false) => {
    const b = button(scene, 0, y, 600, label, () => on.inside() && tap(), { h: 108, size: 38, style, shine });
    card.add(b);
    return b;
  };
  if (q.ready && q.coins.done) {
    const glow = scene.add.image(0, y, 'fx-dot').setDisplaySize(720, 230).setTint(0xffc040).setAlpha(0.55).setBlendMode('ADD');
    card.add(glow);
    scene.tweens.add({ targets: glow, alpha: 0.2, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    press(t('path.open', { n: q.coins.need }), 'gold', on.open, true);
  } else if (!q.weapon.done && fits.length) press(t('path.give'), 'gold', on.give, true);
  else if (q.ready) press(t('path.short', { n: q.coins.need - q.coins.have }), 'wood', () => toast(scene, t('path.short.hint')));
  else if (!q.weapon.done) press(t('path.give.look'), 'wood', on.give);
  else if (canHunt) press(t('path.boss.press', { name: t(`dungeon.${q.boss.hunt}`) }), 'wood', () => on.hunt(q.boss.hunt!));
  else press(q.clears.done ? t('path.boss', { prev: t(`dungeon.${q.prev}`) }) : t('path.left.clears', { n: q.clears.need - q.clears.have }), 'wood',
    () => toast(scene, t('path.left.hint', { prev })));
  return card;
}
