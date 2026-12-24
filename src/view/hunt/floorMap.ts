import Phaser from 'phaser';
import { HUNT } from '../../core/config';
import { FLOORS } from '../../core/hunting';
import { t } from '../../i18n';
import { art } from '../art';
import { HUNT_PICS } from '../huntPics';
import { C, INK, calm, plate, tappable, txt } from '../ui';
import { HUNT_LOOKS } from './looks';
import { piece } from './pieces';

/** The stops go down like a stair that turns at each wall: three to a landing, the boss alone at the bottom. */
const PATH = [[150, 0], [360, 0], [570, 0], [570, 1], [360, 1], [150, 1], [150, 2], [360, 2], [570, 2], [360, 3]] as const;
const SIZE = 100;

export interface FloorMap {
  dungeon: string;
  /** The deepest floor cleared, and the one chosen. */
  cleared: number;
  chosen: number;
}

/** The pictures the map of these dungeons shows. */
export const mapKeys = (dungeons: readonly string[]): string[] =>
  dungeons.flatMap(d => [`${HUNT_LOOKS[d].pic}-ground`, `${HUNT_LOOKS[d].pic}-b-1`, `${HUNT_LOOKS[d].pic}-boss-1`]);

/** A monster standing with its feet at x,y, `tall` high. */
function beast(scene: Phaser.Scene, key: string, x: number, y: number, tall: number): Phaser.GameObjects.Image {
  const p = HUNT_PICS[key];
  const img = scene.add.image(x, y, art(key)).setOrigin(p.footX, p.footY);
  return img.setScale(tall / img.height);
}

/** The way down a dungeon between `top` and `bottom`: ten stops, the cleared ones lit, the deeper ones dark. */
export function floorMap(scene: Phaser.Scene, top: number, bottom: number, o: FloorMap, onTap: (floor: number) => void): Phaser.GameObjects.GameObject[] {
  const look = HUNT_LOOKS[o.dungeon];
  const open = Math.min(FLOORS, o.cleared + 1);
  const high = bottom - top;
  const all: Phaser.GameObjects.GameObject[] = [];

  // the shaft: the dungeon's own ground, darker the deeper, between walls of rock
  const ground = scene.add.image(360, (top + bottom) / 2, art(`${look.pic}-ground`));
  const k = Math.max(680 / ground.width, high / ground.height);
  ground.setScale(k).setCrop((ground.width - 680 / k) / 2, (ground.height - high / k) / 2, 680 / k, high / k).setTint(look.dim ?? 0xd8d0d0);
  const g = scene.add.graphics();
  g.fillGradientStyle(C.ink, C.ink, C.ink, C.ink, 0.15, 0.15, 0.82, 0.82).fillRect(20, top, 680, high);
  const step = high / 12;
  for (const side of [-1, 1]) {
    const edge = 360 + side * 340;
    for (let i = 0; i < 12; i++) {
      const y = top + i * step;
      const deep = 46 + ((i * 37) % 44);
      g.fillStyle(i % 2 ? 0x2a1f1e : 0x392a26).fillPoints([{ x: edge, y }, { x: edge - side * deep, y: y + step * 0.45 }, { x: edge - side * (deep - 20), y: y + step * 0.85 }, { x: edge, y: y + step }], true);
      g.lineStyle(3, look.glow, 0.28).lineBetween(edge - side * deep, y + step * 0.45, edge - side * (deep - 20), y + step * 0.85);
    }
  }
  g.lineStyle(6, 0x6a5040).strokeRoundedRect(20, top, 680, high, 16);
  all.push(ground, g);

  const first = top + 78;
  const gap = (bottom - 84 - first) / 3;
  const at = PATH.map(([x, row]) => ({ x, y: first + row * gap }));

  // the steps between the stops
  const way = scene.add.graphics();
  for (let i = 0; i < FLOORS - 1; i++) {
    const [a, b] = [at[i], at[i + 1]];
    const done = i + 1 <= o.cleared;
    for (let n = 1; n <= 4; n++) {
      const x = a.x + ((b.x - a.x) * n) / 5;
      const y = a.y + ((b.y - a.y) * n) / 5;
      way.fillStyle(C.ink, 0.8).fillRoundedRect(x - 17, y - 3, 34, 16, 6);
      way.fillStyle(done ? 0xd8b070 : 0x6a5c58).fillRoundedRect(x - 17, y - 8, 34, 13, 6);
    }
  }
  all.push(way);

  for (let floor = 1; floor <= FLOORS; floor++) {
    const { x, y } = at[floor - 1];
    const boss = floor === FLOORS;
    const elite = !!HUNT.floors[floor - 1].elite;
    const done = floor <= o.cleared;
    const locked = floor > open;
    const chosen = floor === o.chosen;
    const r = boss ? 66 : SIZE / 2 - 4;
    const box = scene.add.container(x, y);
    if (chosen) {
      const rays = piece(scene, 0, 0, 'rays', boss ? 1.05 : 0.78).setBlendMode('ADD').setTint(look.glow).setAlpha(0.95);
      const halo = scene.add.image(0, 0, 'fx-dot').setTint(look.glow).setBlendMode('ADD').setDisplaySize(r * 4, r * 4).setAlpha(0.8);
      box.add([rays, halo]);
      if (!calm()) {
        scene.tweens.add({ targets: rays, angle: 360, duration: 12000, repeat: -1 });
        scene.tweens.add({ targets: halo, alpha: 0.35, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      }
    }
    const disc = scene.add.graphics();
    disc.fillStyle(C.ink, 0.85).fillEllipse(0, 10, r * 2 + 10, r * 2);
    disc.fillStyle(locked ? 0x2c2426 : boss ? 0x7a2418 : done ? 0x8a6a38 : 0x4a3830).fillCircle(0, 0, r);
    disc.fillStyle(0xffffff, locked ? 0.04 : 0.14).fillEllipse(0, -r * 0.45, r * 1.3, r * 0.7);
    disc.lineStyle(7, locked ? 0x55484a : chosen ? 0xffffff : done ? 0xffd060 : boss ? 0xff5a3a : look.glow).strokeCircle(0, 0, r);
    box.add(disc);
    if (boss) {
      const pic = beast(scene, `${look.pic}-boss-1`, 0, r - 12, 144);
      if (locked) pic.setTint(0x2a2024);
      const skull = piece(scene, -r + 4, -r + 6, 'skull-big', 0.6);
      if (locked) skull.setTint(0x9a8a86);
      box.add([pic, skull]);
    } else {
      box.add(txt(scene, 0, -2, String(floor), 44, locked ? INK.dim : chosen ? INK.gold : INK.white, { weight: 700, stroke: true }));
    }
    if (elite) {
      const pic = beast(scene, `${look.pic}-b-1`, r + 32, r - 6, 104);
      if (locked) pic.setTint(0x40343a);
      box.add([pic, piece(scene, r + 32, -r - 18, 'skull', 0.62).setTint(locked ? 0x8a7a70 : 0xffd060)]);
    }
    if (done) box.add(piece(scene, r - 8, -r + 8, 'star', 0.5).setTint(0xffe070));
    if (locked && !boss) box.add(piece(scene, r - 10, r - 14, 'lock', 0.3));
    tappable(box, boss ? 150 : SIZE, boss ? 150 : 96, () => onTap(floor));
    all.push(box);
  }

  // where the chosen one is, said under it; the boss has it at its side, and the one above the boss on top
  const { x, y } = at[o.chosen - 1];
  const beside = o.chosen === FLOORS;
  const up = o.chosen === FLOORS - 2;
  const tagX = beside ? x - 205 : x;
  const tagY = beside ? y : up ? y - 72 : y + 74;
  const tag = scene.add.container(tagX, tagY, [
    plate(scene, 0, 0, 180, 58, 'slot-on'),
    txt(scene, 0, 0, t(o.chosen <= o.cleared ? 'hunt.map.again' : 'hunt.map.here'), 26, INK.gold, { weight: 700 }),
  ]);
  if (!calm()) scene.tweens.add({ targets: tag, scale: 1.08, duration: 560, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  all.push(tag);
  return all;
}
