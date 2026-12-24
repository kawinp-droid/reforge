import type Phaser from 'phaser';
import { FORGE, SHOP } from '../core/config';
import { DUNGEONS, MATERIALS } from '../core/data';
import { type Upgrade, shelfSize, upgradeCost, upgradeNeeds, upgradeShort, wholesalePrice } from '../core/game';
import type { GameState } from '../core/types';
import { t } from '../i18n';
import { art, fit, matKeys } from './art';
import { C, INK, button, fitText, plate, txt } from './ui';

/** Everything the upgrade rows draw. */
export const UPGRADE_KEYS = (): string[] => {
  const kinds = Object.keys(SHOP.upgradeMax) as Upgrade[];
  const mats = kinds.flatMap(k => Array.from({ length: SHOP.upgradeMax[k] }, (_, i) => upgradeNeeds(k, i + 1).map(n => n.id)).flat());
  return [...kinds.map(k => `up-${k}`), ...matKeys([...new Set(mats)])];
};

/** What a level is worth, as the row says it; nothing where there is no plain number to give. */
function worth(s: GameState, kind: Upgrade, level: number): string | null {
  switch (kind) {
    case 'anvil': return `+${Math.round(FORGE.anvilBonus * (level - 1) * 100)}%`;
    case 'shelf': return `${shelfSize({ ...s, upgrades: { ...s.upgrades, shelf: level } })}`;
    case 'tub': return `+${Math.round((FORGE.quenchTubMs * (level - 1) * 100) / FORGE.quenchPerfectMs)}%`;
    case 'cauldron': return `${Math.round(SHOP.cauldronChance[level - 1] * 100)}%`;
    case 'bag': return `+${Math.round(SHOP.bagPerLevel * (level - 1) * 100)}%`;
    default: return null;
  }
}

function gain(s: GameState, kind: Upgrade): string {
  const level = s.upgrades[kind];
  const now = worth(s, kind, level);
  if (now === null) return t(`town.up.${kind}.sub`);
  const next = level < SHOP.upgradeMax[kind] ? ` → ${worth(s, kind, level + 1)}` : '';
  return `${t(`town.up.${kind}.sub`)} ${now}${next}`;
}

/** What is still missing, for the word that follows a tap on a dimmed button. */
export function upgradeMissing(s: GameState, kind: Upgrade): string | null {
  const coins = upgradeCost(kind, s.upgrades[kind]) - s.coins;
  const list = upgradeShort(s, kind).map(n => t('town.up.short.mat', { name: t(`mat.${n.id}`), n: n.n - n.have }));
  if (coins > 0) list.unshift(t('town.up.short.coins', { n: coins }));
  return list.length ? t('town.up.short', { list: list.join(' · ') }) : null;
}

export interface UpgradeCard {
  items: Phaser.GameObjects.GameObject[];
  h: number;
  /** Where the newest step's stud is, from the row's middle. */
  pip: { x: number; y: number };
}

/** One upgrade: picture, what the next level gives, its steps and price; under them, the materials a step also takes. */
export function upgradeCard(scene: Phaser.Scene, s: GameState, kind: Upgrade, onBuy: () => void): UpgradeCard {
  const level = s.upgrades[kind];
  const max = SHOP.upgradeMax[kind];
  const needs = level < max ? upgradeNeeds(kind, level) : [];
  const h = 178 + needs.length * 86;
  const top = -(h - 12) / 2 + 83;
  const items: Phaser.GameObjects.GameObject[] = [];
  const left = (x: number, y: number, line: string, size: number, color: string, weight: 400 | 700 = 400) =>
    txt(scene, x, y, line, size, color, { weight, origin: [0, 0.5] });

  // the picture stands in a lit niche
  const niche = scene.add.image(-270, top, 'fx-dot').setDisplaySize(150, 150).setTint(C.ember).setAlpha(0.35).setBlendMode('ADD');
  const name = left(-208, top - 46, t(`town.up.${kind}`), 34, INK.gold, 700);
  items.push(
    niche,
    fit(scene.add.image(-270, top, art(`up-${kind}`)), 108),
    name,
    left(name.x + name.width + 14, top - 43, t('town.up.level', { n: level, max }), 23, INK.dim),
    fitText(left(-208, top - 2, gain(s, kind), 25, INK.cream), 312),
  );

  // the steps of the upgrade, one stud each; those that take materials are ringed
  const pips = scene.add.graphics();
  for (let i = 0; i < max; i++) {
    const x = -198 + i * 24;
    const mat = i > 0 && upgradeNeeds(kind, i).length > 0;
    pips.fillStyle(mat ? C.goldLight : C.ink).fillCircle(x, top + 42, mat ? 11 : 9);
    pips.fillStyle(i < level ? C.ember : 0x4a3222).fillCircle(x, top + 42, 7);
    if (i < level) pips.fillStyle(0xffe6a3).fillCircle(x - 1, top + 40, 2.5);
  }
  items.push(pips);

  if (level >= max) items.push(txt(scene, 218, top, t('town.up.max'), 32, INK.green, { weight: 700 }));
  else {
    const ready = upgradeMissing(s, kind) === null;
    const buy = button(scene, 218, top, 212, t('town.up.cost', { n: upgradeCost(kind, level).toLocaleString('en-US') }), onBuy, { h: 100, size: 28, style: ready ? 'gold' : 'wood', shine: ready });
    if (!ready) buy.setAlpha(0.6);
    items.push(buy);
  }

  needs.forEach((need, i) => {
    const y = top + 111 + i * 86;
    const have = s.materials[need.id] ?? 0;
    const enough = have >= need.n;
    const tier = MATERIALS.find(m => m.id === need.id)!.tier;
    items.push(plate(scene, 0, y, 644, 78, 'dark'), fit(scene.add.image(-270, y, art(`mat-${need.id}`)), 68));
    const what = left(-222, y, t(`mat.${need.id}`), 26, INK.cream, 700);
    const count = left(what.x + what.width + 16, y, `${have}/${need.n}`, 30, enough ? INK.green : INK.red, 700);
    items.push(what, count);
    const where = enough
      ? t('town.up.enough')
      : t(wholesalePrice(need.id) === null ? 'town.up.where' : 'town.up.where.buy', { place: t(`dungeon.${DUNGEONS[tier - 1].id}`) });
    const note = txt(scene, 306, y, where, 22, enough ? INK.green : INK.dim, { origin: [1, 0.5] });
    items.push(fitText(note, 306 - (count.x + count.width + 14)));
  });

  return { items, h, pip: { x: -198 + level * 24 - 24, y: top + 42 } };
}
