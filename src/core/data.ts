import { ALCHEMY } from './config';
import type { AlchemyRecipe, Dungeon, HuntPlace, Material, Pair, Reagent, Slot, Trait, WeaponType } from './types';

export { NAMES } from '../i18n';

export const WEAPON_TYPES: WeaponType[] = ['dagger', 'sword', 'axe', 'spear', 'hammer', 'bow'];

const m = (slot: Slot, id: string, tier: Material['tier'], power: number, durability: number, beauty: number, ...traits: Trait[]): Material =>
  ({ id, slot, tier, share: { power, durability, beauty }, traits });

/** What dungeons drop and the wholesaler sells (up to a tier). */
export const BASE_MATERIALS: Material[] = [
  m('metal', 'copper', 1, 0.8, 0.9, 1.3, 'fair'),
  m('metal', 'iron', 1, 1, 1.2, 0.8, 'tough'),
  m('metal', 'blacksteel', 2, 1.2, 1, 0.8, 'heavy'),
  m('metal', 'ember', 2, 1.3, 0.9, 0.8, 'fire'),
  m('metal', 'frost', 3, 1, 0.9, 1.1, 'ice', 'brittle'),
  m('metal', 'silver', 3, 0.9, 0.9, 1.2, 'holy', 'fair'),
  m('metal', 'mithril', 4, 1, 1, 1, 'swift'),
  m('metal', 'dragon', 5, 1.3, 1, 0.7, 'fire', 'heavy'),
  m('core', 'charcoal', 1, 1.2, 0.8, 1, 'brittle'),
  m('core', 'bone', 1, 1, 1.2, 0.8, 'heavy'),
  m('core', 'slime', 2, 0.8, 1.4, 0.8, 'tough'),
  m('core', 'venom', 2, 1.2, 0.9, 0.9, 'poison'),
  m('core', 'crystal', 3, 0.9, 0.8, 1.3, 'holy'),
  m('core', 'wyrmheart', 4, 1.1, 1.1, 0.8, 'ice', 'tough'),
  m('grip', 'oak', 1, 0.9, 1.3, 0.8, 'tough'),
  m('grip', 'leather', 1, 1, 1, 1, 'swift'),
  m('grip', 'ivory', 3, 0.8, 0.9, 1.3, 'fair'),
  m('grip', 'spiritwood', 4, 1, 0.9, 1.1, 'swift', 'holy'),
];

/** Made only at the alchemy table. */
const MIXED: Material[] = [
  m('metal', 'steel', 2, 1.1, 1.3, 0.6, 'tough'),
  m('core', 'vitriol', 2, 1, 0.8, 1.2, 'poison', 'fair'),
  m('core', 'boneash', 2, 0.9, 1.4, 0.7, 'tough'),
  m('core', 'jelly', 2, 1.1, 0.9, 1, 'swift'),
  m('grip', 'smokewood', 2, 1.2, 0.9, 0.9, 'fire'),
  m('grip', 'tanned', 2, 0.9, 1.3, 0.8, 'tough'),
  m('grip', 'venomhide', 2, 1.2, 0.9, 0.9, 'poison'),
  m('metal', 'rosegold', 2, 0.9, 0.8, 1.3, 'fair', 'swift'),
  m('metal', 'blacksilver', 3, 1, 0.8, 1.2, 'poison', 'fair'),
  m('core', 'blastpowder', 2, 1.4, 0.7, 0.9, 'fire'),
  m('metal', 'livingsilver', 4, 1.1, 1, 0.9, 'holy', 'heavy'),
  m('metal', 'snowiron', 2, 1.1, 1, 0.9, 'ice'),
  m('core', 'pearlbone', 2, 0.8, 1, 1.2, 'fair'),
  m('core', 'icecrystal', 3, 1.1, 0.8, 1.1, 'ice'),
  m('grip', 'moonivory', 3, 0.9, 0.9, 1.2, 'holy'),
  m('metal', 'glacier', 4, 1.2, 1.1, 0.7, 'ice', 'heavy'),
  m('metal', 'miststeel', 4, 1, 1.1, 0.9, 'swift', 'tough'),
  m('grip', 'flamehide', 3, 1.2, 1, 0.8, 'fire', 'swift'),
  m('core', 'lightcore', 3, 0.9, 1.1, 1, 'holy', 'tough'),
  m('core', 'venomheart', 5, 1.2, 1, 0.8, 'poison', 'heavy'),
  m('grip', 'everfrost', 5, 1, 1, 1, 'ice', 'swift'),
  m('metal', 'starmetal', 5, 1.3, 1.3, 1, 'holy', 'tough'),
  m('core', 'phoenix', 5, 1.2, 1, 1.3, 'fire', 'fair'),
  m('metal', 'divine', 5, 1.35, 1.1, 1.15, 'holy', 'heavy'),
];

export const MATERIALS: Material[] = [...BASE_MATERIALS, ...MIXED];

/** Sold without limit; only the alchemy table takes them. */
export const REAGENTS: Reagent[] = Object.entries(ALCHEMY.reagentPrice).map(([id, price]) => ({ id, price }));

const mixes = (out: string, ...parts: string[]): AlchemyRecipe => ({ out, in: parts, secret: false });
const secret = (out: string, ...parts: string[]): AlchemyRecipe => ({ out, in: parts, secret: true });

export const RECIPES: AlchemyRecipe[] = [
  mixes('steel', 'iron', 'charcoal'),
  mixes('vitriol', 'copper', 'venom'),
  mixes('boneash', 'bone', 'charcoal'),
  mixes('jelly', 'slime', 'salt'),
  mixes('smokewood', 'oak', 'sulfur'),
  mixes('tanned', 'leather', 'salt'),
  mixes('venomhide', 'leather', 'venom'),
  mixes('rosegold', 'copper', 'mercury'),
  mixes('ember', 'blacksteel', 'sulfur'),
  mixes('blacksilver', 'silver', 'venom'),
  mixes('blastpowder', 'sulfur', 'saltpeter', 'charcoal'),
  mixes('livingsilver', 'silver', 'mercury', 'crystal'),
  mixes('snowiron', 'iron', 'saltpeter', 'salt'),
  mixes('pearlbone', 'bone', 'slime', 'salt'),
  mixes('icecrystal', 'crystal', 'saltpeter', 'salt'),
  mixes('moonivory', 'ivory', 'crystal', 'salt'),
  mixes('glacier', 'frost', 'blacksteel', 'mercury'),
  mixes('miststeel', 'frost', 'ember', 'salt'),
  mixes('flamehide', 'ivory', 'leather', 'sulfur'),
  mixes('lightcore', 'crystal', 'slime'),
  mixes('venomheart', 'wyrmheart', 'mercury', 'venom'),
  mixes('everfrost', 'spiritwood', 'frost'),
  mixes('blacksteel', 'copper', 'iron', 'charcoal'),
  mixes('mithril', 'silver', 'crystal'),
  secret('starmetal', 'mithril', 'mercury', 'spiritwood'),
  secret('phoenix', 'dragon', 'wyrmheart', 'sulfur'),
  secret('divine', 'mithril', 'dragon', 'crystal'),
];

/** In priority order. */
export const PAIRS: Pair[] = [
  { id: 'lava', a: 'fire', b: 'tough' },
  { id: 'frostedge', a: 'ice', b: 'brittle' },
  { id: 'sacred', a: 'holy', b: 'fair' },
  { id: 'shadowfang', a: 'poison', b: 'swift' },
  { id: 'spark', a: 'fire', b: 'brittle' },
  { id: 'cliff', a: 'heavy', b: 'tough' },
  { id: 'icebloom', a: 'ice', b: 'fair' },
  { id: 'dawnwing', a: 'holy', b: 'swift' },
];

export const DUNGEONS: Dungeon[] = [
  { id: 'meadow', power: 12, element: 'poison', seconds: 60, drops: [[1, 80], [2, 20]] },
  { id: 'mine', power: 40, element: 'ice', seconds: 120, drops: [[1, 62], [2, 38]] },
  { id: 'firecave', power: 85, element: 'fire', seconds: 240, drops: [[2, 80], [3, 20]] },
  { id: 'swamp', power: 145, element: 'poison', seconds: 600, drops: [[3, 90], [4, 10]] },
  { id: 'ruins', power: 220, element: 'holy', seconds: 1200, drops: [[3, 72], [4, 24], [5, 4]] },
];

/** The dungeons the smith can hunt in himself. Each boss beaten opens the next. */
export const HUNTS: Record<string, HuntPlace> = {
  meadow: {
    ground: [[0.2, 0.2, 0.8], [0.3, 0.14, 0.82], [0.38, 0.2, 0.72], [0.45, 0.22, 0.76], [0.58, 0.19, 0.84], [0.7, 0.2, 0.82], [0.8, 0.2, 0.84]],
    // the jelly spits a slow shot from afar; the boar charges along a marked line
    a: { hp: 1.5, speed: 70, body: 36, keep: 250, moves: [{ kind: 'shots', wind: 0.55, rest: 1.9, range: 430, dmg: 11, n: 1, speed: 235, size: 15 }] },
    b: { hp: 2.2, speed: 115, body: 38, keep: 150, moves: [{ kind: 'dash', wind: 0.75, rest: 1.7, range: 330, dmg: 14, len: 430, speed: 640, size: 40 }] },
    boss: {
      hp: 30, speed: 80, body: 88, keep: 120, moves: [
        { kind: 'slam', wind: 0.8, rest: 1.1, range: 250, dmg: 20, size: 165 },
        { kind: 'dash', wind: 0.95, rest: 1.3, range: 800, dmg: 22, len: 640, speed: 760, size: 85 },
        { kind: 'drop', wind: 1.0, rest: 1.2, range: 900, dmg: 16, n: 4, more: 3, size: 78 },
      ],
    },
    loot: 12,
  },
  mine: {
    ground: [[0.2, 0.3, 0.7], [0.25, 0.24, 0.8], [0.35, 0.2, 0.78], [0.45, 0.24, 0.8], [0.55, 0.24, 0.82], [0.65, 0.2, 0.84], [0.8, 0.18, 0.84]],
    // the bat swoops through him in a curve; the ore lump slams a marked circle
    a: { hp: 1.1, speed: 135, body: 34, keep: 190, fly: true, moves: [{ kind: 'swoop', wind: 0.6, rest: 2.6, range: 380, dmg: 9, speed: 470 }] },
    b: { hp: 2.4, speed: 78, body: 42, keep: 90, moves: [{ kind: 'slam', wind: 0.8, rest: 1.7, range: 165, dmg: 15, size: 112 }] },
    boss: {
      hp: 27, speed: 70, body: 92, keep: 130, moves: [
        { kind: 'slam', wind: 0.9, rest: 1.2, range: 270, dmg: 20, size: 175 },
        { kind: 'lines', wind: 0.95, rest: 1.3, range: 900, dmg: 17, n: 3, more: 2, spread: 0.5, len: 760, size: 36 },
        { kind: 'ring', wind: 1.15, rest: 1.3, range: 420, dmg: 18, inner: 175, size: 330 },
      ],
    },
    loot: 23,
  },
  firecave: {
    ground: [[0.2, 0.25, 0.72], [0.3, 0.18, 0.8], [0.4, 0.2, 0.78], [0.48, 0.22, 0.8], [0.6, 0.2, 0.85], [0.78, 0.15, 0.85]],
    // the salamander lobs fire onto a marked spot; the burning skull spits a fan of three
    a: { hp: 1.6, speed: 85, body: 40, keep: 260, moves: [{ kind: 'drop', wind: 0.95, rest: 2.2, range: 420, dmg: 13, n: 1, size: 74 }] },
    b: { hp: 1.7, speed: 95, body: 36, keep: 230, fly: true, moves: [{ kind: 'shots', wind: 0.7, rest: 2.5, range: 400, dmg: 9, n: 3, spread: 0.8, speed: 240, size: 15 }] },
    boss: {
      hp: 30, speed: 75, body: 95, keep: 130, moves: [
        { kind: 'leap', wind: 1.2, rest: 1.2, range: 330, dmg: 22, size: 145 },
        { kind: 'drop', wind: 1.0, rest: 1.2, range: 900, dmg: 12, n: 4, more: 3, size: 76 },
        { kind: 'shots', wind: 0.8, rest: 1.3, range: 900, dmg: 8, n: 5, more: 2, spread: 1.7, speed: 230, size: 16 },
      ],
    },
    loot: 25,
  },
  swamp: {
    ground: [[0.2, 0.25, 0.7], [0.3, 0.17, 0.77], [0.36, 0.25, 0.72], [0.45, 0.3, 0.8], [0.55, 0.2, 0.72], [0.65, 0.2, 0.7], [0.78, 0.2, 0.8]],
    // the plant is rooted: it lashes a marked line near by and spits from afar; the masked frog leaps onto him
    a: { hp: 2.2, speed: 0, body: 42, keep: 0, rooted: true, moves: [
      { kind: 'lines', wind: 0.75, rest: 1.7, range: 230, dmg: 20, len: 270, size: 38 },
      { kind: 'shots', wind: 0.6, rest: 3.2, range: 480, dmg: 7, n: 1, speed: 200, size: 16 },
    ] },
    b: { hp: 2, speed: 105, body: 38, keep: 170, moves: [{ kind: 'leap', wind: 0.9, rest: 2.8, range: 300, dmg: 11, size: 80 }] },
    boss: {
      hp: 32, speed: 70, body: 95, keep: 130, moves: [
        { kind: 'lines', wind: 0.95, rest: 1.2, range: 900, dmg: 16, n: 3, more: 2, spread: 0.55, len: 760, size: 38 },
        { kind: 'shots', wind: 0.8, rest: 1.2, range: 900, dmg: 7, n: 5, more: 2, spread: 1.7, speed: 230, size: 16 },
        { kind: 'slam', wind: 0.9, rest: 1.1, range: 280, dmg: 19, size: 170 },
      ],
    },
    loot: 20,
  },
  ruins: {
    ground: [[0.2, 0.22, 0.72], [0.35, 0.25, 0.72], [0.45, 0.2, 0.76], [0.6, 0.22, 0.78], [0.78, 0.2, 0.78]],
    // the rune stone burns a long marked line; the gargoyle swoops, fast
    a: { hp: 2.3, speed: 60, body: 40, keep: 300, fly: true, moves: [{ kind: 'lines', wind: 1, rest: 3, range: 440, dmg: 10, len: 520, size: 34 }] },
    b: { hp: 1.9, speed: 125, body: 38, keep: 200, fly: true, moves: [{ kind: 'swoop', wind: 0.65, rest: 3.4, range: 380, dmg: 8, speed: 470 }] },
    boss: {
      hp: 36, speed: 72, body: 98, keep: 130, moves: [
        { kind: 'slam', wind: 0.9, rest: 1.1, range: 290, dmg: 22, size: 180 },
        { kind: 'lines', wind: 1.0, rest: 1.2, range: 900, dmg: 19, n: 5, more: 2, spread: 0.6, len: 760, size: 36 },
        { kind: 'drop', wind: 1.05, rest: 1.3, range: 900, dmg: 14, n: 5, more: 3, size: 76 },
      ],
    },
    loot: 17,
  },
};

function byId<T extends { id: string }>(list: T[], id: string): T {
  const found = list.find(x => x.id === id);
  if (!found) throw new Error(`unknown id: ${id}`);
  return found;
}

export const material = (id: string): Material => byId(MATERIALS, id);
/** Undefined for a reagent or anything unknown. */
export const slotOf = (id: string): Slot | undefined => MATERIALS.find(x => x.id === id)?.slot;
export const dungeon = (id: string): Dungeon => byId(DUNGEONS, id);
