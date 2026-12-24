// Balance numbers. Each rule module documents how it uses them.
import type { PathNeed, Quality, Slot, Trait, WeaponType, HuntFloor } from './types';

export const CRAFT = {
  tierBase: { 1: 10, 2: 18, 3: 32, 4: 58, 5: 105 },
  slotWeight: { metal: 0.6, core: 0.25, grip: 0.15 } as Record<Slot, number>,
  // `types` limits a multiplier to those weapon types
  traits: {
    brittle: [{ stat: 'power', mult: 1.25 }, { stat: 'durability', mult: 0.6 }],
    tough: [{ stat: 'durability', mult: 1.4 }],
    fair: [{ stat: 'beauty', mult: 1.5 }],
    swift: [{ stat: 'power', mult: 1.2, types: ['dagger', 'bow'] }, { stat: 'power', mult: 0.8, types: ['hammer'] }],
    heavy: [{ stat: 'power', mult: 1.2, types: ['hammer', 'axe'] }, { stat: 'power', mult: 0.8, types: ['dagger'] }],
  } as Partial<Record<Trait, { stat: 'power' | 'durability' | 'beauty'; mult: number; types?: WeaponType[] }[]>>,
  pairMult: 1.5,
  qualityMult: { rough: 0.7, normal: 1, good: 1.25, superb: 1.6, masterpiece: 2.2 } as Record<Quality, number>,
  blessingGrowth: 1.25,
};

export const PRICE = { power: 1, durability: 0.6, beauty: 0.4, mult: 2 };

export const FORGE = {
  // heat runs 0-1; the good band is centred on heatTarget
  heatTarget: 0.7, heatBand: 0.22, bandPerFurnace: 0.02, brittleBand: 0.7,
  heatRise: 0.55, heatFall: 0.4, // per second
  heatFillMs: 5000, heatLimitMs: 10000, heatGraceMs: 1500, heatMaxScore: 30,
  hits: 6, toughHits: 8,
  ringMs: 900, swiftRingMs: 720, heavyRingMs: 1080,
  // the wait before the first ring (longer in the tutorial)
  firstRingMs: 900, firstRingTutorialMs: 1800,
  // the tune of a mix, from one beat to the next, in ring times; a double beat never comes closer than doubleMinMs
  gapDouble: 0.5, gapShort: 0.95, gapEven: 1.25, gapLong: 1.6, gapSpecial: 1.55, gapFinisher: 2.9, doubleMinMs: 380,
  // how long the ring of each kind takes to close, in ring times
  lead: { tap: 1, heavy: 1.3, draw: 1.1, rush: 1.1 }, finisherLead: 1.55,
  // heavy: let go on the beat after holding heavyHoldMs, or it is half a blow at best. easyWindow: the tutorial's finisher
  heavyPerfectMs: 70, heavyOkMs: 180, heavyHoldMs: 260, easyWindow: 1.8,
  // the finisher waits for the finger: how far under the anvil's top its call stands, and how slowly its ring breathes
  finisherCallDy: 190, finisherBreathMs: 380,
  // draw: the beat is when the finger has moved drawPx, within drawDegrees of the arrow
  drawPerfectMs: 85, drawOkMs: 190, drawPx: 46, drawDegrees: 45,
  // rush: rushTaps in the rushMs after the beat; rushOkShare of them is half a blow
  rushTaps: 5, rushMs: 1150, rushOkShare: 0.6,
  mercyLevel: 5,
  perfectMs: 60, okMs: 140, okScore: 0.6,
  hammerMaxScore: 50, anvilBonus: 0.03,
  quenchMaxScore: 20, quenchPerfectMs: 80, quenchZeroMs: 600,
  /** What a level of the water tub adds to both. */
  quenchTubMs: 25,
  // the steam turns after a random wait in this range; a dip in the first quenchGuardMs is ignored, one
  // quenchLateMs past a zero score is made for the player, and the result follows quenchSettleMs later
  quenchChangeMinMs: 1300, quenchChangeMaxMs: 2900, quenchGuardMs: 250, quenchLateMs: 300, quenchSettleMs: 850,
  // lowest score for each quality; `superb` can turn into a masterpiece
  normalAt: 40, goodAt: 70, superbAt: 90,
  masterpieceChance: 0.2, masterpieceStreak: 8,
};

export const BLESSING = {
  cap: 5,
  xpBase: 60, xpGrowth: 2.2,
  forgeXp: { rough: 6, normal: 10, good: 16, superb: 26, masterpiece: 60 } as Record<Quality, number>,
  quickMult: 0.25,
  pairXp: 40, masterpieceXp: 60, newDungeonXp: 80,
  // level at which each weapon type opens
  typeLevel: { dagger: 1, sword: 1, axe: 2, spear: 3, hammer: 4, bow: 5 } as Record<WeaponType, number>,
  pairHintLevel: 3,
};

export const EXPEDITION = {
  levelBonus: 0.06, favouriteMult: 1.2, elementWin: 1.5, elementLose: 0.7,
  // chance = r / (r + halfRatio), r = total power / dungeon power
  halfRatio: 1, minChance: 0.05, maxChance: 0.97,
  // each trip wears a third of the dungeon's power off the weapon
  wearPerPower: 1 / 3, wornPenalty: 0.15,
  lossShare: 0.3,
  lootMin: 2, lootMax: 4,
  maxLevel: 25, maxHearts: 5, winRestMs: 60000,
};

export const ALCHEMY = {
  unlockLevel: 2,
  minParts: 2, maxParts: 3,
  // wholesale price of each reagent
  reagentPrice: { salt: 3, sulfur: 4, saltpeter: 4, mercury: 8 } as Record<string, number>,
  // the rune trace: dots, time allowed, the time up to which a full trace scores 100, and the most slowness costs
  traceDots: 5, traceMs: 5000, traceFastMs: 2000, traceSlowPenalty: 30,
  // a cast this good sometimes yields a second piece
  bonusScore: 90, bonusChance: 0.35,
  newRecipeXp: 40,
  failsPerRiddle: 5,
};

export const ORDERS = {
  // the chance that a new visitor is a client, while fewer than `max` orders are open
  chance: 0.3, max: 2,
  // from this blessing level an order can hold two wishes and ask for superb
  hardLevel: 3,
  // pay = base price x (payBase + payPerWish for each wish)
  payBase: 1.4, payPerWish: 0.2,
  giftTierMax: 4, xp: 15,
};

export const SAVE_VERSION = 4;

export const SHOP_SIZE = {
  // the price of size 2, 3, 4 and 5
  costs: [4000, 12000, 35000, 90000],
  // for each size above the first: showcase places, shelf places, and the share cut off the wait for a customer
  places: 1, shelf: 2, waitCut: 0.08,
};

export const SPECIAL = {
  fromSize: 2,
  // the chance that a visitor is special: from `chance`, up to `maxChance` when the showcase's beauty reaches `fullCharm`
  chance: 0.1, maxChance: 0.35, fullCharm: 2000,
  // the hidden limit, in base prices; a noble's is the base price with beauty counted this many times over
  mult: { knight: 1.3, collector: 2.5 }, nobleBeauty: 2.5,
};

export const HAGGLE = {
  // the opening offer, as a share of the limit
  openMin: 0.75, openMax: 0.85,
  patience: 3,
  ask: { little: 0.08, lot: 0.2 },
  // asked above their limit: the patience it costs and the raise they answer with
  refuse: { little: { patience: 1, raise: 0.03 }, lot: { patience: 2, raise: 0 } },
  // offer / limit from which their face says "near", and "edge"
  nearFrom: 0.84, edgeFrom: 0.93,
};

export const PEDLAR = {
  // open time; `every` is from one arrival to the next
  firstMs: 600_000, everyMinMs: 600_000, everyMaxMs: 840_000, stayMs: 240_000,
  // a small stock: with more of it the better metals carry a new player up the dungeons far too fast
  kinds: 4, stockMin: 1, stockMax: 3, tierMin: 3,
  priceMult: 1.6,
  riddlePrice: 800, riddleGrowth: 1.5,
};

/** Hunt supplies; the fight reads these (supplies.ts prices them). */
export const SUPPLIES = {
  max: 2,
  price: { meadow: 40, mine: 100, firecave: 250, swamp: 600, ruins: 1400 } as Record<string, number>,
  potion: { heal: 40, under: 35 },
  salveDamage: 0.75,
  whetstoneWear: 0.5,
  // extra rolls for each piece of loot, the best kept
  charmRolls: 1,
};

/** The smith's own hunts (hunt.ts). Lengths are in ground units: 1 is a logical pixel across, `tilt` of one up the screen. */
export const HUNT = {
  tilt: 0.7, top: 0.21, bossTop: 0.29, bottom: 0.77, // where the smith may stand, as parts of the screen's height
  // each dungeon has ten floors; a floor is its waves, and on the last floor the boss after them
  life: 100, heal: 13, floorHeal: 10, body: 26, speed: 265, swingSpeed: 0.82, safeSeconds: 0.75,
  // a weapon's blow: dmg in weapon powers; `hit` is the part of `every` before it lands; arc in radians to each side;
  // guard: how much of a blow gets through, less for those who fight close up
  weapon: {
    dagger: { every: 0.36, hit: 0.3, dmg: 0.5, reach: 100, shape: 'arc', arc: 0.6, knock: 40, stun: false, guard: 0.5 },
    sword: { every: 0.62, hit: 0.34, dmg: 0.62, reach: 128, shape: 'arc', arc: 1.15, knock: 90, stun: false, guard: 0.45 },
    axe: { every: 1.05, hit: 0.42, dmg: 0.98, reach: 142, shape: 'arc', arc: 2, knock: 150, stun: false, guard: 0.42 },
    spear: { every: 0.74, hit: 0.32, dmg: 0.74, reach: 205, shape: 'line', arc: 34, knock: 80, stun: false, guard: 0.62 },
    hammer: { every: 1.15, hit: 0.46, dmg: 1.12, reach: 125, shape: 'slam', arc: 118, knock: 420, stun: true, guard: 0.45 },
    bow: { every: 0.68, hit: 0.4, dmg: 0.54, reach: 400, shape: 'shot', arc: 16, knock: 50, stun: false, guard: 0.85 },
  } as Record<WeaponType, { every: number; hit: number; dmg: number; reach: number; shape: 'arc' | 'line' | 'slam' | 'shot'; arc: number; knock: number; stun: boolean; guard: number }>,
  arrowSpeed: 900, arrowPierce: 2, arrowLater: 0.6, // each body an arrow has passed leaves it this much
  spread: 0.1, critChance: 0.12, critMult: 1.8,
  firstWait: 0.9, // seconds before a monster that has just come may strike
  spacing: 1.55, approach: 0.4, // monsters keep this many body widths apart, and come in this far to each side (radians)
  shotSafe: 50, // a boss's shot harms only after this far
  groupGap: 7, // the next group of a wave comes after this many seconds, or when the last one is down
  rageAt: 0.5, rageSpeed: 1.25, rageRest: 0.55, rageWind: 0.85, markMin: 0.7,
  magnet: 140, magnetSpeed: 760, clearSeconds: 0.7,
  // a piece is rolled twice and the better kept: this often for each wave behind him, and by the weapon's beauty
  luckPerWave: 0.05, luckPerFloor: 0.04, luckBeauty: 400, luckMax: 0.8,
  riddleChance: 0.35, // from a boss
  // the boss gives its riddle and its sure best piece the first time, and after that only to an outing that started
  // here or higher up: three floors at least, so going straight back to floor 10 farms nothing
  prizeFrom: 8,
  floorWear: 0.25, // of what a trip there takes out of a weapon
  // a strong one: its kind made bigger
  elite: { hp: 4, body: 1.35, dmg: 1.15, speed: 0.9 },
  /**
   * The floors of a dungeon, top first, the same shape in each. `waves`: how many of a and b come, group by group.
   * hp, dmg and speed are times the monster's own; `loot` is the part of the dungeon's `loot` the floor gives.
   * `elite` comes with the last wave; `boss` after the last wave. `twist` names what is new, for the player.
   */
  floors: [
    { twist: 'start', hp: 0.75, dmg: 0.7, speed: 0.92, loot: 0.18, waves: [[[3, 0], [2, 1]], [[3, 1], [2, 1]], [[3, 2], [3, 0]]] },
    { twist: 'start', hp: 0.8, dmg: 0.75, speed: 0.95, loot: 0.189, waves: [[[3, 1], [2, 0]], [[2, 2], [3, 0]], [[3, 1], [3, 2]]] },
    { twist: 'more', hp: 0.8, dmg: 0.8, speed: 0.95, loot: 0.198, waves: [[[3, 1], [3, 1]], [[2, 2], [3, 1]], [[3, 2], [3, 2]]] },
    { twist: 'mixed', hp: 0.85, dmg: 0.85, speed: 1, loot: 0.207, waves: [[[2, 2], [2, 2]], [[1, 3], [3, 1]], [[3, 3], [2, 2]]] },
    { twist: 'elite', hp: 0.85, dmg: 0.85, speed: 1, loot: 0.243, elite: 'b', waves: [[[3, 1], [2, 1]], [[2, 2], [2, 2]], [[3, 1]]] },
    { twist: 'fast', hp: 0.85, dmg: 0.9, speed: 1.2, loot: 0.243, waves: [[[3, 1], [3, 1]], [[2, 3], [2, 1]], [[3, 2], [2, 2]]] },
    { twist: 'crowd', hp: 0.9, dmg: 0.9, speed: 1.05, loot: 0.252, waves: [[[3, 2], [3, 1]], [[3, 3], [2, 1]], [[4, 2], [3, 3]]] },
    { twist: 'tough', hp: 1.15, dmg: 1, speed: 1.05, loot: 0.261, waves: [[[3, 1], [2, 2]], [[3, 3]], [[3, 3], [3, 2]]] },
    { twist: 'all', hp: 1.1, dmg: 1, speed: 1.15, loot: 0.27, waves: [[[3, 2], [3, 2]], [[3, 3], [3, 2]], [[4, 3], [3, 3]]] },
    { twist: 'boss', hp: 0.95, dmg: 0.9, speed: 1, loot: 0.27, boss: true, waves: [[[2, 2]]] },
  ] as HuntFloor[],
};

export const SHOP = {
  startCoins: 100,
  startMaterials: { iron: 3, bone: 3, leather: 3 } as Record<string, number>,
  townSize: 6, startLevelMin: 1, startLevelMax: 3,
  visitorMinMs: 20000, visitorMaxMs: 40000,
  villagerPrice: 0.8,
  wholesale: { 1: 5, 2: 12, 3: 30, 4: 75, 5: 190 },
  buyTierMax: 2,
  lootPrice: 0.5, freeLootHearts: 3,
  upgradeBase: { furnace: 80, anvil: 80, shelf: 60, tub: 150, cauldron: 200, bag: 250 }, upgradeGrowth: { furnace: 2, anvil: 2, shelf: 2, tub: 2.4, cauldron: 2.4, bag: 2.4 },
  upgradeMax: { furnace: 10, anvil: 10, shelf: 7, tub: 5, cauldron: 5, bag: 5 },
  /** Materials spent with the coins, by the level a step reaches: a dungeon's worth each time. */
  upgradeMaterials: {
    furnace: { 5: { ember: 10 }, 8: { frost: 8 }, 10: { wyrmheart: 4 } },
    anvil: { 5: { blacksteel: 10 }, 8: { silver: 8 }, 10: { mithril: 4 } },
    shelf: { 3: { slime: 10 }, 5: { ivory: 8 }, 7: { spiritwood: 4 } },
  } as Partial<Record<string, Record<number, Record<string, number>>>>,
  /** By level: the chance the cauldron gives half the parts of a failed mix back. */
  cauldronChance: [0, 0.15, 0.3, 0.45, 0.6],
  /** Loot on the smith's own hunts, a level of the bag. */
  bagPerLevel: 0.1,
  shelfBase: 6, shelfStep: 2,
  rescueBelow: 15, rescueSet: ['iron', 'bone', 'leather'],
  maxUncollected: 3,
  tutorialTripMs: 10000,
  nameMax: 16,
};

/**
 * Opening the path to a dungeon (paths.ts), by the dungeon to open. All about the one before it: `clears` adventurers'
 * successful trips there and its boss beaten by the smith, the `weapon` the guild asks for, and the price of the camp.
 */
export const PATHS: Record<string, PathNeed> = {
  mine: { clears: 35, cost: 4500, weapon: { type: 'axe', quality: 'normal', power: 45 } },
  firecave: { clears: 27, cost: 11000, weapon: { type: 'spear', quality: 'normal', power: 80 } },
  swamp: { clears: 34, cost: 26000, weapon: { type: 'hammer', quality: 'normal', power: 130 } },
  ruins: { clears: 34, cost: 55000, weapon: { type: 'bow', quality: 'normal', power: 195 } },
};

/** Trips that opened each next dungeon before paths.ts: only for saves of that time (save.ts). */
export const LEGACY_UNLOCK_CLEARS = [6, 10, 18, 26];

/** `GameState.tutorial`: open the forge, pick materials, minigame, sell, watch the trip, open the return, done. */
export const TUTORIAL = { sell: 3, done: 6 };

/**
 * The hired helpers (helpers.ts). `size`: the shop size that lets them be hired. Training costs half of `hire`, then
 * doubles. The lists are by level. `share` is what the cat gets of the player's price.
 */
export const HELPERS = {
  maxLevel: 5,
  // from level 1 to 2: this part of the hire price, then this many times dearer each level; prices to the nearest `round`
  train: { first: 0.5, growth: 1.5, round: 100 },
  cat: { size: 2, hire: 2000, waitMs: 6000, share: [0.8, 0.83, 0.86, 0.89, 0.92], minChance: 0.6 },
  dwarf: { size: 3, hire: 5000, seconds: [90, 75, 62, 50, 40], good: [0, 0.1, 0.2, 0.3, 0.4], free: 2 },
  rabbit: { size: 4, hire: 8000, minutes: [20, 18, 16, 14, 12], load: [10, 13, 16, 19, 22], tier2: [0, 0.2, 0.2, 0.25, 0.3] },
};
