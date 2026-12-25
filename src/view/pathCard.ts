/** The town's quest card: the next dungeon behind its chains, and what the present stage asks. */
import Phaser from 'phaser';
import { dungeon } from '../core/data';
import { guildFits, stageReward } from '../core/stages';
import type { GameState } from '../core/types';
import { t } from '../i18n';
import { art, portraitKey, thumb, weaponPic } from './art';
import { chain, padlock } from './chains';
import { paint } from './fx/textures';
import { priceCoin } from './haggleArt';
import { tickIcon } from './hunt/supplyIcons';
import { canHuntFor, pathPress, rewardItems, shownPath } from './pathLogic';
import { sfx } from './sound';
import { gemKey, rewardRow, stageTrack } from './stageArt';
import { C, INK, button, calm, drawPanel, fitText, plate, tappable, toast, txt } from './ui';

/** The banner of the place, and the rows of asks under the stage marks. */
const BANNER_H = 150;
const ROW_Y = 318;
const ROW_PITCH = 88;

/** The boss's picture of a dungeon, as the hunt names it. */
export const bossKey = (id: string): string => `hunt-${id === 'firecave' ? 'fire' : id}-boss-1`;

export interface PathActions {
  /** Whether a touch is inside the list the card scrolls in. */
  inside(): boolean;
  give(): void;
  open(): void;
  hunt(dungeonId: string): void;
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

/** The card's panel with the place across its top and the card's tag on it. */
function frame(scene: Phaser.Scene, id: string, h: number): Phaser.GameObjects.Container {
  const top = -h / 2;
  const back = scene.add.graphics();
  drawPanel(back, 672, h - 12, 'wood', 24);
  return scene.add.container(340, 0, [back, scene.add.image(0, top + 12 + BANNER_H / 2, banner(scene, id, 640, BANNER_H))]).setData('h', h);
}

/** The tag, the name of the place and its power, over the banner. */
function heading(scene: Phaser.Scene, card: Phaser.GameObjects.Container, title: string, id: string): void {
  const top = -(card.getData('h') as number) / 2;
  const d = dungeon(id);
  card.add([
    plate(scene, -206, top + 34, 236, 48, 'gold'),
    fitText(txt(scene, -206, top + 33, t('path.tag'), 24, INK.gold, { weight: 700, stroke: true }), 214),
    fitText(txt(scene, 0, top + 112, title, 40, INK.gold, { weight: 700, stroke: true }), 610),
    txt(scene, 0, top + 146, t('town.power', { n: d.power, element: t(`trait.${d.element}`) }), 24, INK.cream, { weight: 600, stroke: true }),
  ]);
}

export function pathCard(scene: Phaser.Scene, s: GameState, on: PathActions): Phaser.GameObjects.Container {
  const q = shownPath(s)!;
  // the way to the next place is only spoken of once its last stage is under way; the last dungeon opens nothing
  const beyond = q.n === 3 ? q.next : null;
  const d = dungeon(beyond ?? q.dungeon);
  const here = t(`dungeon.${q.dungeon}`);
  const asks = [q.trips, q.levels, q.floor, q.weapon, q.coins].filter(Boolean).length;
  const rowsEnd = ROW_Y + (asks - 1) * ROW_PITCH + 42;
  const height = rowsEnd + 184;
  const card = frame(scene, d.id, height);
  const top = -height / 2;

  // the place, behind chains while it is shut
  const by = top + 12 + BANNER_H / 2;
  if (beyond) {
    card.add([...chain(scene, -296, by - 62, 296, by - 8, 0.7), ...chain(scene, -296, by - 8, 296, by - 62, 0.7)]);
    card.add(padlock(scene, 0, by - 34, 0.8));
  }
  heading(scene, card, beyond ? t('path.title', { name: t(`dungeon.${d.id}`) }) : t(`dungeon.${d.id}`), d.id);
  card.add(stageTrack(scene, 0, top + 204, q.n).box);

  const tick = (): Phaser.GameObjects.Image => scene.add.image(276, 0, tickIcon(scene)).setDisplaySize(58, 58);
  const right = (line: string, color = INK.cream): Phaser.GameObjects.Text =>
    txt(scene, 306, 0, line, 30, color, { weight: 700, stroke: true, origin: [1, 0.5] });
  let rows = 0;
  const row = (done: boolean, icon: Phaser.GameObjects.GameObject, title: string): Phaser.GameObjects.Container => {
    const y = top + ROW_Y + rows++ * ROW_PITCH;
    const plank = plate(scene, 0, 0, 640, 84, done ? 'slot-on' : 'slot');
    const c = scene.add.container(0, y, [plank, icon, fitText(txt(scene, -222, -17, title, 29, done ? INK.gold : INK.cream, { weight: 700, origin: [0, 0.5] }), 420)]);
    if (done) c.add(tick());
    card.add(c);
    return c;
  };
  const sub = (line: string, color = INK.dim): Phaser.GameObjects.Text =>
    fitText(txt(scene, -222, 19, line, 24, color, { origin: [0, 0.5], weight: 600 }), 420);
  /** An ask that counts up: a bar, and how far while it is short. */
  const counted = (ask: { have: number; need: number; done: boolean }, title: string, far: string): void => {
    const c = row(ask.done, thumb(scene, -272, 0, 72, portraitKey(0)), title);
    c.add(bar(scene, -222, 19, 370, ask.have / ask.need));
    if (!ask.done) c.add(right(far));
  };

  if (q.trips) counted(q.trips, t('path.clears', { prev: here }), `${q.trips.have}/${q.trips.need}`);

  const canHunt = canHuntFor(s, q);
  if (q.floor) {
    const bossPic = scene.add.image(-272, 0, art(bossKey(q.dungeon)));
    bossPic.setScale(Math.min(78 / bossPic.width, 78 / bossPic.height));
    const boss = row(q.floor.done, bossPic, q.n === 3 ? t('path.boss', { prev: here }) : t('path.floor', { n: q.floor.need }));
    boss.add(q.floor.done ? sub(t('path.boss.done'), INK.green)
      : canHunt ? sub(t('path.boss.go'), INK.green) : sub(t('path.boss.notyet')));
    if (canHunt) {
      boss.add(txt(scene, 284, -3, '›', 64, INK.gold, { weight: 700, stroke: true }));
      tappable(boss, 640, 88, () => {
        if (!on.inside()) return;
        sfx('tap');
        on.hunt(q.dungeon);
      });
    }
  }

  if (q.levels) counted(q.levels, t('path.levels', { n: q.levels.level }), t('path.people', { have: q.levels.have, need: q.levels.need }));

  if (q.weapon) {
    const icon = weaponPic(scene, -272, 0, 74, { type: q.weapon.type, metal: 'iron', core: '', grip: '' }, q.weapon.quality);
    const weapon = row(q.weapon.done, icon, t('path.weapon'));
    weapon.add(q.weapon.done ? sub(t('path.weapon.done'), INK.green)
      : sub(t('path.weapon.ask', { type: t(`type.${q.weapon.type}`), quality: t(`quality.${q.weapon.quality}`), n: q.weapon.power })));
    if (guildFits(s).length) weapon.add(right(t('path.weapon.fits'), INK.green));
  }

  if (q.coins) {
    const coins = row(q.coins.done, priceCoin(scene, -272, 0, 62), t('path.coins'));
    coins.add(bar(scene, -222, 19, 280, q.coins.have / q.coins.need));
    coins.add(txt(scene, q.coins.done ? 236 : 306, 19, `${q.coins.have.toLocaleString('en-US')}/${q.coins.need.toLocaleString('en-US')}`, 24, q.coins.done ? INK.green : INK.cream, { weight: 700, origin: [1, 0.5] }));
  }

  card.add(rewardLine(scene, top + rowsEnd + 36, s, q.n, q.next));

  // the one thing to do now
  const y = top + height - 64;
  const press = (label: string, style: 'gold' | 'wood', tap: () => void, shine = false) => {
    card.add(button(scene, 0, y, 600, label, () => on.inside() && tap(), { h: 92, size: 36, style, shine }));
  };
  const hint = (key: string) => () => toast(scene, t(key, { prev: here }));
  switch (pathPress(s, q)) {
    case 'pass': {
      const glow = scene.add.image(0, y, 'fx-dot').setDisplaySize(720, 210).setTint(0xffc040).setAlpha(0.55).setBlendMode('ADD');
      card.add(glow);
      if (!calm()) scene.tweens.add({ targets: glow, alpha: 0.2, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      const label = q.n === 3 && !q.next ? t('path.finish') : q.n === 3 && q.coins ? t('path.open', { n: q.coins.need }) : t('path.claim');
      press(label, 'gold', on.open, true);
      break;
    }
    case 'give': press(t('path.give'), 'gold', on.give, true); break;
    case 'short': press(t('path.short', { n: q.coins!.need - q.coins!.have }), 'wood', hint('path.short.hint')); break;
    case 'look': press(t('path.give.look'), 'wood', on.give); break;
    case 'hunt': press(t(q.n === 2 ? 'path.miniboss.press' : 'path.boss.press', { name: here }), 'wood', () => on.hunt(q.dungeon)); break;
    case 'wait-trips': press(t('path.left.clears', { n: q.trips!.need - q.trips!.have }), 'wood', hint('path.left.hint')); break;
    case 'wait-levels': press(t('path.left.levels', { n: q.levels!.need - q.levels!.have }), 'wood', hint('path.left.levels.hint')); break;
    default: press(t('path.floor', { n: q.floor!.need }), 'wood', hint('path.left.hint'));
  }
  return card;
}

/** What passing the stage gives: its pieces, or in the last stage where it leads. */
function rewardLine(scene: Phaser.Scene, y: number, s: GameState, n: number, next: string | null): Phaser.GameObjects.Container {
  const line = scene.add.container(0, y, [
    plate(scene, 0, 0, 640, 62, 'dark'),
    fitText(txt(scene, -302, -1, t('path.reward'), 27, INK.gold, { weight: 700, stroke: true, origin: [0, 0.5] }), 150),
  ]);
  const items = rewardItems(stageReward(s));
  if (n < 3) return line.add(rewardRow(scene, 74, 0, 54, items, 440));
  // the last stage: the way it opens, or the smith's highest title
  const extra = items.filter(i => i.kind === 'riddle');
  const what = next ? t('path.title', { name: t(`dungeon.${next}`) }) : t('finish.rank');
  const room = extra.length ? 250 : 430;
  const words = fitText(txt(scene, 0, -1, what, 28, INK.cream, { weight: 700, stroke: true }), room - 58);
  const gem = scene.add.image(0, 0, gemKey(scene, 'now')).setDisplaySize(50, 50);
  const mid = extra.length ? -24 : 74;
  gem.x = mid - words.displayWidth / 2 - 8;
  words.x = mid + 28;
  line.add([gem, words]);
  if (extra.length) line.add(rewardRow(scene, 212, 0, 54, extra, 184));
  return line;
}

/** In the quest's place once there is no quest left. */
export function finishedCard(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const height = 530;
  const card = frame(scene, 'ruins', height);
  const top = -height / 2;
  heading(scene, card, t('dungeon.ruins'), 'ruins');
  card.add(stageTrack(scene, 0, top + 204, 4).box);
  card.add([
    plate(scene, 0, top + 352, 620, 92, 'gold'),
    scene.add.image(-252, top + 352, gemKey(scene, 'now')).setDisplaySize(72, 72),
    scene.add.image(252, top + 352, gemKey(scene, 'now')).setDisplaySize(72, 72),
    fitText(txt(scene, 0, top + 350, t('finish.rank'), 46, INK.gold, { weight: 700, stroke: true }), 420),
    plate(scene, 0, top + 456, 636, 100, 'parch'),
    txt(scene, 0, top + 456, t('path.finished'), 28, INK.dark, { weight: 600, wrap: 590 }),
  ]);
  return card;
}
