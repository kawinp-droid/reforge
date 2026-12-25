// Balance numbers. Each rule module documents how it uses them.
import type { StageNeeds, Quality, Slot, Trait, WeaponType, HuntFloor } from './types';

export const CRAFT = {
  tierBase: { 1: 10, 2: 18, 3: 32, 4: 58, 5: 105 },
  slotWeight: { metal: 0.6, core: 0.25, grip: 0.15 } as Record<Slot, number>,
  // `types` limits a multiplier to those weapon types
  traits: {
    brittle: [{ stat: 'power', mult: 1.25 }, { stat: 'durability', mult: 0.6 }],
    tough: [{ stat: 'durability', mult: 1.4 }],
    fair: [{ stat: 'beauty', mult: 1.5 }],
    swift: [{ stat: 'power', mult: 1.2, types: ['dagger', 'bow', 'twin'] }, { stat: 'power', mult: 0.8, types: ['hammer', 'great'] }],
    heavy: [{ stat: 'power', mult: 1.2, types: ['hammer', 'axe', 'great', 'halberd'] }, { stat: 'power', mult: 0.8, types: ['dagger', 'twin'] }],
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
  // after a random wait in this range the needle runs in for quenchRunMs, always at one speed, and the steam
  // turns as it reaches the gold; a dip in the first quenchGuardMs is ignored, one quenchLateMs past a zero
  // score is made for the player, and the result follows quenchSettleMs later. quenchRunMs is longer than the
  // longest zero score (the best tub), so the gauge holds the whole window on both sides of the gold
  quenchChangeMinMs: 500, quenchChangeMaxMs: 1900, quenchRunMs: 1000, quenchGuardMs: 250, quenchLateMs: 300, quenchSettleMs: 850,
  // lowest score for each quality; `superb` can turn into a masterpiece
  normalAt: 40, goodAt: 70, superbAt: 90,
  masterpieceChance: 0.2, masterpieceStreak: 8,
};

export const BLESSING = {
  cap: 5,
  xpBase: 180, xpGrowth: 3.4,
  forgeXp: { rough: 6, normal: 10, good: 16, superb: 26, masterpiece: 60 } as Record<Quality, number>,
  quickMult: 0.25,
  pairXp: 40, masterpieceXp: 60, newDungeonXp: 80,
  // level at which each weapon type opens
  typeLevel: { dagger: 1, sword: 1, axe: 2, spear: 3, hammer: 4, bow: 5, twin: 3, great: 4, halberd: 5 } as Record<WeaponType, number>,
  pairHintLevel: 3,
};

export const EXPEDITION = {
  // a visitor asks for an easier dungeon than the two hardest open ones this often, and more for each level they are short
  easier: 0.05, easierPerLevel: 0.015, easierMax: 0.25,
  levelBonus: 0.06, favouriteMult: 1.2, elementWin: 1.5, elementLose: 0.7,
  // chance = r / (r + halfRatio), r = total power / dungeon power
  halfRatio: 1, minChance: 0.05, maxChance: 0.97,
  // each trip wears a third of the dungeon's power off the weapon
  wearPerPower: 1 / 3, wornPenalty: 0.15,
  // the part of the failures that kill: a straight line between the two, less for each heart
  death: { safeAt: 0.8, safeShare: 0.08, doomAt: 0.4, doomShare: 0.6 }, heartCut: 0.1,
  // the bond points at which each heart is reached
  heartsAt: [3, 8, 15, 25, 40],
  // experience of a successful trip, and what the step up from level n takes: base x growth^(n-1)
  tripXp: { meadow: 1, mine: 2, firecave: 4, swamp: 7, ruins: 12 } as Record<string, number>,
  xpBase: 2, xpGrowth: 1.16,
  // nobody goes again by themselves at a risk of dying above this
  safeRisk: 0.05,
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

export const SAVE_VERSION = 7;
/** Saves of earlier versions are not brought along: everybody started over in 0.2.0, with a small gift (save.ts). */
export const RESTART_BEFORE = 7;
export const RESTART_GIFT = { coins: 150, materials: { iron: 5, bone: 5, leather: 5 } as Record<string, number> };

export const SHOP_SIZE = {
  // the price of size 2, 3, 4 and 5
  costs: [5000, 20000, 45000, 105000],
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
  tilt: 0.7,
  /**
   * The ground of a floor (huntMap.ts). Radii of the rooms, half the width of a hall; `shift` is how far a room of the
   * way strays from its even place, `apart` the rock between rooms that are not joined, `look` the step of a line of sight.
   */
  map: { w: 2100, h: 3600, edge: 60, start: 240, room: [250, 310], sideRoom: [230, 280], lair: 410, half: [82, 104], hallMin: 90, hallMax: 330, apart: 110, shift: 60, look: 18 },
  // a pack wakes when he is this near and seen, and goes home when he is `homeAt` from its room, but not within `holdSeconds`
  // of being struck; asleep it strays `stray` from its places at `straySpeed` of its speed and gets `mend` of its life back a second
  wakeAt: 420, homeAt: 950, holdSeconds: 3, stray: 80, straySpeed: 0.35, mend: 0.08,
  // only monsters awake or this near move at all
  stirAt: 1300,
  // the part of the packs that opens the lair; he meets its master this far inside the edge
  need: 0.6, meetIn: 110,
  wall: 20, // his middle stays this far from a wall
  // how the pieces of a floor are shared out over its packs
  lootWeight: { path: 1, side: 2, lair: 2 },
  // `heal`: for each pack
  life: 100, heal: 4, floorHeal: 10, body: 26, speed: 265, swingSpeed: 0.82, safeSeconds: 0.75,
  // a roll cannot be hurt; the next one `every` seconds after its start
  roll: { seconds: 0.35, length: 230, every: 2.5 },
  // the weapon's element, as parts of its power a second: fire burns hard and short, poison lingers, ice slows, holy heals at a kill
  dotEvery: 0.5,
  element: { fire: { seconds: 2.5, harm: 0.12 }, poison: { seconds: 6, harm: 0.07 }, ice: { seconds: 2, slow: 0.7 }, holy: { heal: 1 } },
  // a weapon's blow: dmg in weapon powers; `hit` is the part of `every` before it lands; arc in radians to each side;
  // guard: how much of a blow gets through, less for those who fight close up
  weapon: {
    dagger: { every: 0.36, hit: 0.3, dmg: 0.52, reach: 100, shape: 'arc', arc: 0.6, knock: 40, stun: false, guard: 0.5 },
    sword: { every: 0.62, hit: 0.34, dmg: 0.65, reach: 128, shape: 'arc', arc: 1.15, knock: 90, stun: false, guard: 0.45 },
    axe: { every: 1.05, hit: 0.42, dmg: 0.92, reach: 142, shape: 'arc', arc: 2, knock: 150, stun: false, guard: 0.42 },
    spear: { every: 0.74, hit: 0.32, dmg: 0.78, reach: 205, shape: 'line', arc: 34, knock: 80, stun: false, guard: 0.62 },
    hammer: { every: 1.15, hit: 0.46, dmg: 1.2, reach: 125, shape: 'slam', arc: 118, knock: 420, stun: true, guard: 0.45 },
    bow: { every: 0.68, hit: 0.4, dmg: 0.76, reach: 400, shape: 'shot', arc: 16, knock: 50, stun: false, guard: 0.8 },
    twin: { every: 0.44, hit: 0.3, dmg: 0.51, reach: 112, shape: 'arc', arc: 1, knock: 45, stun: false, guard: 0.48 },
    great: { every: 1.2, hit: 0.44, dmg: 0.96, reach: 168, shape: 'arc', arc: 1.5, knock: 210, stun: false, guard: 0.42 },
    halberd: { every: 0.95, hit: 0.38, dmg: 0.82, reach: 188, shape: 'arc', arc: 1.1, knock: 120, stun: false, guard: 0.52 },
  } as Record<WeaponType, { every: number; hit: number; dmg: number; reach: number; shape: 'arc' | 'line' | 'slam' | 'shot'; arc: number; knock: number; stun: boolean; guard: number }>,
  arrowSpeed: 900, arrowPierce: 2, arrowLater: 0.6, // each body an arrow has passed leaves it this much
  spread: 0.1, critChance: 0.12, critMult: 1.8,
  firstWait: 0.9, // seconds before a monster that has just come may strike
  spacing: 1.55, approach: 0.4, // monsters keep this many body widths apart, and come in this far to each side (radians)
  shotSafe: 50, // a boss's shot harms only after this far
  rageAt: 0.5, rageSpeed: 1.25, rageRest: 0.55, rageWind: 0.85, markMin: 0.7,
  magnet: 140, magnetSpeed: 760, clearSeconds: 0.7,
  // a piece is rolled twice and the better kept: this often for each room further in, and by the weapon's beauty
  luckPerRoom: 0.025, luckPerFloor: 0.04, luckBeauty: 400, luckMax: 0.8,
  riddleChance: 0.35, // from a boss
  // the boss gives its riddle and its sure best piece the first time, and after that only to an outing that started
  // here or higher up: three floors at least, so going straight back to floor 10 farms nothing
  prizeFrom: 8,
  floorWear: 0.25, // of what a trip there takes out of a weapon
  // the strong one of a side room, or of a lair without a master: its kind made bigger
  champion: { hp: 2.2, body: 1.25, dmg: 1.1, speed: 1 },
  // the miniboss: the dungeon's boss made smaller, with the blows of the small ones and one of its own
  elite: { hp: 0.52, body: 0.78, dmg: 0.95, speed: 1.1 },
  /**
   * The floors of a dungeon, top first, the same shape in each. `path` rooms from the start to the lair, both counted, and
   * `side` rooms beside it; each but the start holds a pack of `pack` monsters, `b` of them of the second kind.
   * hp, dmg and speed are times the monster's own; `loot` is the part of the dungeon's `loot` the floor gives.
   * In the lair: `boss`, `elite` (the miniboss) or a pack with a champion. `twist` names what is new, for the player.
   */
  floors: [
    { twist: 'start', hp: 1.05, dmg: 1.5, speed: 0.92, loot: 0.288, path: 5, side: 2, pack: [4, 4], b: 0.2 },
    { twist: 'start', hp: 1.1, dmg: 1.5, speed: 0.95, loot: 0.302, path: 5, side: 2, pack: [4, 5], b: 0.25 },
    { twist: 'more', hp: 1.1, dmg: 1.5, speed: 0.95, loot: 0.317, path: 5, side: 2, pack: [5, 5], b: 0.3 },
    { twist: 'mixed', hp: 1.15, dmg: 1.55, speed: 1, loot: 0.331, path: 5, side: 3, pack: [4, 5], b: 0.5 },
    { twist: 'elite', hp: 1.1, dmg: 1.5, speed: 1, loot: 0.389, path: 5, side: 3, pack: [4, 4], b: 0.4, elite: 'b' },
    { twist: 'fast', hp: 1.1, dmg: 1.45, speed: 1.2, loot: 0.389, path: 6, side: 2, pack: [4, 5], b: 0.4 },
    { twist: 'crowd', hp: 1.2, dmg: 1.5, speed: 1.05, loot: 0.403, path: 6, side: 2, pack: [5, 5], b: 0.4 },
    { twist: 'tough', hp: 1.35, dmg: 1.5, speed: 1.05, loot: 0.418, path: 6, side: 2, pack: [4, 5], b: 0.5 },
    { twist: 'all', hp: 1.25, dmg: 1.45, speed: 1.15, loot: 0.432, path: 6, side: 3, pack: [4, 5], b: 0.5 },
    { twist: 'boss', hp: 1.1, dmg: 1.15, speed: 1, loot: 0.432, path: 6, side: 2, pack: [4, 4], b: 0.5, boss: true },
  ] as HuntFloor[],
};

export const SHOP = {
  startCoins: 100,
  startMaterials: { iron: 3, bone: 3, leather: 3 } as Record<string, number>,
  townSize: 12, startLevelMin: 1, startLevelMax: 3,
  visitorMinMs: 20000, visitorMaxMs: 40000,
  villagerPrice: 0.8,
  wholesale: { 1: 5, 2: 12, 3: 30, 4: 75, 5: 190 },
  buyTierMax: 2,
  lootPrice: 0.5, freeLootHearts: 3,
  upgradeBase: { furnace: 400, anvil: 400, shelf: 200, tub: 400, cauldron: 200, bag: 250 }, upgradeGrowth: { furnace: 1.85, anvil: 1.9, shelf: 3.3, tub: 5.4, cauldron: 2.4, bag: 2.4 },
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
  tutorialTripMs: 10000,
  nameMax: 16,
};

/**
 * The three stages of each dungeon (stages.ts). `explore`: adventurers' successful trips and a weapon for the guild.
 * `miniboss`: floor 5 beaten by the smith and `people` adventurers at `level`. `boss`: trips counted from the first,
 * floor 10, a stronger weapon and the price of the next camp.
 */
export const STAGES: Record<string, StageNeeds> = {
  meadow: {
    explore: { trips: 40, weapon: { type: 'sword', quality: 'normal', power: 20 } },
    miniboss: { people: 3, level: 8 },
    boss: { trips: 100, weapon: { type: 'axe', quality: 'normal', power: 40 }, cost: 12000 },
  },
  mine: {
    explore: { trips: 45, weapon: { type: 'dagger', quality: 'good', power: 45 } },
    miniboss: { people: 3, level: 12 },
    boss: { trips: 110, weapon: { type: 'spear', quality: 'good', power: 50 }, cost: 20000 },
  },
  firecave: {
    explore: { trips: 50, weapon: { type: 'axe', quality: 'good', power: 85 } },
    miniboss: { people: 4, level: 16 },
    boss: { trips: 120, weapon: { type: 'hammer', quality: 'good', power: 100 }, cost: 35000 },
  },
  swamp: {
    explore: { trips: 60, weapon: { type: 'spear', quality: 'good', power: 110 } },
    miniboss: { people: 4, level: 18 },
    boss: { trips: 130, weapon: { type: 'bow', quality: 'good', power: 130 }, cost: 45000 },
  },
  ruins: {
    explore: { trips: 90, weapon: { type: 'hammer', quality: 'good', power: 140 } },
    miniboss: { people: 4, level: 20 },
    boss: { trips: 150, weapon: { type: 'sword', quality: 'good', power: 170 }, cost: 0 },
  },
};

export const STAGE = {
  // by stage: how deep adventurers go (times the dungeon's power, for the chance only) and the floors open to the smith
  // below 1: an ordinary trip stays shallower than the floors the smith fights on
  depth: [0.65, 0.7, 0.75],
  floors: [4, 5, 10],
  // the reward of the first: this many materials; of the second: this part of the camp's price, or where there is none
  materials: 6, coinShare: 0.15, lastCoins: 15000,
  // the guild takes a lower quality at this many times the power
  lowerQuality: 1.25,
};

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
  cat: { size: 2, hire: 2000, waitMs: 6000, share: [0.8, 0.83, 0.86, 0.89, 0.92], minChance: 0.6, maxRisk: 0.05 },
  dwarf: { size: 3, hire: 5000, seconds: [90, 75, 62, 50, 40], good: [0, 0.1, 0.2, 0.3, 0.4], free: 2 },
  rabbit: { size: 4, hire: 8000, minutes: [20, 18, 16, 14, 12], load: [10, 13, 16, 19, 22], tier2: [0, 0.2, 0.2, 0.25, 0.3] },
};
