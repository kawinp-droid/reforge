import Phaser from 'phaser';
import { t } from '../i18n';
import type { GameState } from '../core/types';
import { portraitKey, thumb } from './art';
import { scrollList } from './list';
import { timeLeft, tripRows } from './shopLogic';
import { C, INK, txt } from './ui';

const ROW = 76;

export interface TripList {
  /** Which trips the list was drawn for: draw it again when `tripsKey` differs. */
  key: string;
  tick(now: number): void;
  offset(): number;
  destroy(): void;
}

export const tripsKey = (s: GameState): string => tripRows(s).map(r => `${r.id}:${r.endsAt}`).join();

/** Who is out and for how much longer, in a box that scrolls by drag. */
export function tripList(scene: Phaser.Scene, s: GameState, x: number, y: number, w: number, h: number, at = 0): TripList {
  const list = scrollList(scene, x, y, w, h);
  const times: { text: Phaser.GameObjects.Text; endsAt: number }[] = [];
  const rows = tripRows(s);
  rows.forEach((r, i) => {
    const time = txt(scene, w - 24, 0, '', 32, INK.gold, { weight: 700, origin: [1, 0.5] });
    const g = scene.add.graphics();
    g.fillStyle(0xffffff, i % 2 ? 0.03 : 0.07).fillRoundedRect(8, -35, w - 16, 70, 14);
    g.fillStyle(C.ink, 0.6).fillCircle(48, 0, 32);
    const row = scene.add.container(0, i * ROW + ROW / 2, [
      g,
      thumb(scene, 48, 0, 62, portraitKey(r.look), true),
      txt(scene, 96, 0, r.name, 28, INK.cream, { weight: 600, origin: [0, 0.5] }),
      txt(scene, 322, 0, t(`dungeon.${r.dungeon}`), 26, INK.dim, { origin: [0, 0.5] }),
      time,
    ]);
    list.content.add(row.setData('h', ROW));
    times.push({ text: time, endsAt: r.endsAt });
  });
  if (!rows.length) list.content.add(txt(scene, w / 2, h / 2 - 6, t('shop.trips.none'), 28, INK.dim).setData('h', ROW));
  list.fill(rows.length * ROW, at);

  const tick = (now: number) => {
    for (const { text, endsAt } of times) text.setText(timeLeft(endsAt - now));
  };
  tick(Date.now());
  return { key: tripsKey(s), tick, offset: list.offset, destroy: list.destroy };
}
