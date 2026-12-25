export type Slot = 'metal' | 'core' | 'grip';
export type Trait = 'fire' | 'ice' | 'holy' | 'poison' | 'brittle' | 'tough' | 'swift' | 'heavy' | 'fair';
export type Element = 'fire' | 'ice' | 'holy' | 'poison';
export type WeaponType = 'dagger' | 'sword' | 'axe' | 'spear' | 'hammer' | 'bow' | 'twin' | 'great' | 'halberd';
export type Quality = 'rough' | 'normal' | 'good' | 'superb' | 'masterpiece';

export interface Stats { power: number; durability: number; beauty: number }
export interface Material { id: string; slot: Slot; tier: 1 | 2 | 3 | 4 | 5; share: Stats; traits: Trait[] }
export interface Reagent { id: string; price: number }
export interface AlchemyRecipe { out: string; in: string[]; secret: boolean }
export type Smoke = 'gold' | 'purple' | 'black';
export interface Pair { id: string; a: Trait; b: Trait }
/** What the guild asks of a shelf weapon: this type, at least this quality and this power. */
export interface WeaponAsk { type: WeaponType; quality: Quality; power: number }
/** What a dungeon's three stages ask; the trips of the third are counted from the first. */
export interface StageNeeds {
  explore: { trips: number; weapon: WeaponAsk };
  miniboss: { people: number; level: number };
  boss: { trips: number; weapon: WeaponAsk; cost: number };
}
/** The stage under way in the latest open dungeon: the guild has its weapon (`given`), the levels have been met. */
export interface Stage { n: 1 | 2 | 3; given: boolean; levels: boolean }
export interface Dungeon { id: string; power: number; element: Element; seconds: number; drops: [tier: number, weight: number][] }
export interface Recipe { type: WeaponType; metal: string; core: string; grip: string }
export interface Weapon { id: number; recipe: Recipe; quality: Quality; stats: Stats; wear: number; element: Element | null; pair: string | null; name: string | null }
export interface Trip { dungeon: string; startedAt: number; endsAt: number; success: boolean; lost: boolean; loot: string[]; breaks: boolean; firstTrip: boolean }
export interface Adventurer { id: number; name: string; look: number; favourite: WeaponType; level: number; bond: number; xp: number; met: boolean; weapon: Weapon | null; trip: Trip | null; restUntil: number; wins: number; fails: number; lastDungeon: string | null }
/** What a client from out of town wants; `gift` is the material they add to the pay. */
export interface Order { id: number; look: number; name: string; type: WeaponType; element: Element | null; minQuality: Quality | null; gift: string }
/** A customer of a bigger shop, who haggles. */
export type Special = 'knight' | 'noble' | 'collector';
/** `seed` settles what they open with for each weapon; `offers` holds, by weapon id, the offers haggled up since. */
export interface Haggle { seed: number; patience: number; offers: Record<string, number> }
/** `order` is set for a client only, `haggle` for a special customer only. */
export interface Visitor { kind: 'adventurer' | 'villager' | 'client' | Special; adventurerId: number | null; dungeon: string | null; order: Order | null; haggle?: Haggle }
/** The travelling seller. `ms` is the open time until he comes, or until he goes while `stall` is up; `riddles` counts those bought. */
export interface Pedlar { ms: number; stall: { goods: { id: string; left: number }[]; riddle: boolean } | null; riddles: number }
/** Something taken on a hunt and used up there. */
export type Supply = 'potion' | 'salve' | 'whetstone' | 'charm';
export interface Return { adventurer: Adventurer; trip: Trip }

/** The smith's own trip to a dungeon. The weapon is off the shelf while it lasts; `loot` is what the cleared packs gave. */
/** `floor` is the one he is on, `from` the one the outing began on, `wave` the packs cleared on this floor (hunting.ts: wavesOf when it is done). */
export interface Hunt { dungeon: string; weapon: Weapon; breaks: boolean; floor: number; from: number; wave: number; loot: string[]; supplies: Supply[] }

export interface HuntFloor {
  twist: 'start' | 'more' | 'mixed' | 'elite' | 'fast' | 'crowd' | 'tough' | 'all' | 'boss';
  hp: number; dmg: number; speed: number; loot: number; path: number; side: number; pack: [min: number, max: number]; b: number; elite?: 'a' | 'b'; boss?: boolean;
}

/**
 * One attack of a monster. `wind` is the warning in seconds (the ground marks are shown that long), `range` how near the
 * smith must be. shots: `n` in a fan `spread` wide; dash: a charge along a marked line; swoop: a curve through the smith;
 * drop: `n` circles on and around the smith; slam: a circle in front; leap: jumps onto a marked circle; lines: `n` lines
 * in a fan; ring: a band around the monster, safe close by. `more` is added to `n` in a boss's second half.
 */
export interface HuntMove {
  kind: 'shots' | 'dash' | 'swoop' | 'drop' | 'slam' | 'leap' | 'lines' | 'ring';
  wind: number; rest: number; range: number; dmg: number;
  n?: number; more?: number; spread?: number; size?: number; inner?: number; len?: number; speed?: number;
}
/** `hp` is in dungeon powers; `keep` the distance it likes from the smith; speeds in ground units per second. */
export interface HuntMob { hp: number; speed: number; body: number; keep: number; fly?: boolean; rooted?: boolean; moves: HuntMove[] }
export interface HuntPlace {
  a: HuntMob; b: HuntMob; boss: HuntMob;
  /** Pieces of loot in a whole run of old; a floor gives its part of it (HUNT.floors). */
  loot: number;
  /** The miniboss: `times` its life and blows (HUNT.elite), and which of the boss's blows it has besides the small one's. */
  mini: { times: number; move: number };
}

export type HelperId = 'cat' | 'dwarf' | 'rabbit';
/** Level 0: not hired. `sold`, `earned` and `made` only grow, so a screen can tell what is new. */
export interface Helpers {
  cat: { level: number; on: boolean; waited: number; sold: number; earned: number; last: Weapon | null };
  dwarf: { level: number; on: boolean; recipe: Recipe | null; ms: number; made: number; last: Weapon | null };
  /** `due`: when he is back (0: not out). `load`: what waits at the door. */
  rabbit: { level: number; on: boolean; due: number; load: string[] | null };
}

export interface GameState {
  v: number; savedAt: number; syncedAt: number | null; seed: number; nextId: number; lastSeen: number;
  heroName: string; shopName: string; introDone: boolean; tutorial: number;
  coins: number; materials: Record<string, number>; shelf: Weapon[];
  blessing: { level: number; xp: number }; superbStreak: number;
  upgrades: { furnace: number; anvil: number; shelf: number; tub: number; cauldron: number; bag: number };
  alchemy: { found: string[]; tried: Record<string, Smoke>; riddles: string[] };
  pairs: string[]; bestQuality: Record<string, Quality>;
  town: Adventurer[]; returned: Return[]; visitor: Visitor | null; nextVisitorIn: number;
  /** Accepted orders not handed over yet. */
  orders: Order[];
  cleared: Record<string, number>; masterpieces: { name: string; weapon: Weapon }[];
  /** The hunt under way, and the dungeons whose boss the smith has beaten. */
  hunt: Hunt | null; bosses: string[];
  /** The deepest floor he has cleared, by dungeon. */
  floors: Record<string, number>;
  /** The dungeons opened to adventurers (the first needs none), the stage of the latest, and whether all is done. */
  paths: string[]; stage: Stage; finished: boolean;
  /** The dungeons whose master's story has been seen, and the forge set in use ('' is the first forge). */
  stories: string[]; forgeSet: string;
  /** The player's old save was put away (save.ts), and the news with its gift is still to come. */
  restarted: boolean;
  settings: { music: boolean; sfx: boolean };
  /** 1-5. The weapons in `showcase` are on show: not on the shelf, so no one can be offered them. */
  shopSize: number; showcase: Weapon[]; pedlar: Pedlar;
  helpers: Helpers;
}

export interface Rng { next(): number; seed(): number }
