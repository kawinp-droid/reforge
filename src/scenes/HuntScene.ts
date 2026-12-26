import Phaser from 'phaser';
import { HUNT, STAGE } from '../core/config';
import { material } from '../core/data';
import { type HuntEvent, type HuntRun, type Mark, STEP, beginLair, createRun, floorOf, onBoss, startFloor, step } from '../core/hunt';
import { FLOORS, canDescend, clearWave, descend, endHunt, huntBreaks, huntPrize, huntWear, startHunt } from '../core/hunting';
import { way } from '../core/huntMap';
import { stageStatus } from '../core/stages';
import { closedFloorHint } from '../view/stageHint';
import { rngFrom } from '../core/rng';
import type { Rng, Supply, Weapon } from '../core/types';
import { t } from '../i18n';
import { act, getState, onChange } from '../store';
import { ELEMENT_COLOR, ENERGY_FX, TIER_COLOR, art, fit, lazyArt, weaponPic } from '../view/art';
import { readFlag, writeFlag } from '../view/flags';
import { Fx } from '../view/fx/Fx';
import { type Palette, paletteOf } from '../view/fx/palette';
import { Barrier } from '../view/hunt/Barrier';
import { GroundMap } from '../view/hunt/GroundMap';
import { HeroFig } from '../view/hunt/HeroFig';
import { Hud } from '../view/hunt/Hud';
import { Meeting } from '../view/hunt/Meeting';
import { MobFig } from '../view/hunt/MobFig';
import { Props } from '../view/hunt/props';
import { Scenery, WIDE, towards } from '../view/hunt/Scenery';
import { HUNT_LOOKS, SHOT_TINT, huntKeys } from '../view/hunt/looks';
import { cutPieces, piece } from '../view/hunt/pieces';
import { stairsDown } from '../view/hunt/stairs';
import { SUPPLY_PICS, supplyIcon } from '../view/hunt/supplyIcons';
import { makeHuntTextures } from '../view/hunt/textures';
import { takeData } from '../view/sceneData';
import { weaponTitle } from '../view/shopLogic';
import { storyFirst } from '../view/story';
import { type SfxName, music, sfx } from '../view/sound';
import { C, INK, button, calm, fitText, onShutdown, panel, plate, popup, txt } from '../view/ui';

const HINTED = 'hunt.hinted';
const TILT = HUNT.tilt;
/** At most this many steps in one frame: a phone that stalls slows down rather than jumps. */
const MAX_STEPS = 4;
/** Milliseconds of a frame for painting the ground: more while the floor's name hides the work. */
const PAINT = { opening: 9, walking: 3 };
/** Where he stands on the screen, from the top. */
const EYE = 0.54;
/** How far the camera looks ahead of him. */
const AHEAD = 90;
/** Seconds without a fight before the arrow shows the nearest pack. */
const LOST = 9;

/** The hunt itself. The rules run in src/core/hunt.ts; this draws them and passes on where the thumb points. */
export class HuntScene extends Phaser.Scene {
  private place = '';
  private weaponId = -1;
  private supplies: Supply[] = [];
  private run!: HuntRun;
  private rng!: Rng;
  private fx!: Fx;
  private hero!: HeroFig;
  private scenery!: Scenery;
  private hud!: Hud;
  private palette!: Palette;
  private mobs = new Map<number, MobFig>();
  private leaving: MobFig[] = [];
  private input$ = { dx: 0, dy: 0, roll: false };
  private owed = 0;
  private held = true;
  private board: Phaser.GameObjects.Container | null = null;
  private over = false;
  private heard: Partial<Record<SfxName, number>> = {};
  private riddles = 0;
  /** Whether this place's boss had fallen before he went out. */
  private bossDown = false;
  /** The deepest floor cleared here before this hunt. */
  private floorWas = 0;
  private startFloor = 1;
  private ground!: GroundMap;
  private barrier: Barrier | null = null;
  private meeting: Meeting | null = null;
  /** The floor's name is on the screen and its ground is being painted behind it. */
  private opening: { left: number; cover: Phaser.GameObjects.Rectangle | null } | null = null;
  /** The middle of the camera, and what it looks ahead. */
  private cam = { x: 0, y: 0, ax: 0, ay: 0 };
  private quiet = 0;
  private toldSealed = 0;

  constructor() {
    super('Hunt');
  }

  init(data: { weaponId?: number; dungeon?: string; supplies?: Supply[]; floor?: number }): void {
    const { weaponId, dungeon, supplies, floor } = takeData(data);
    this.startFloor = floor ?? 1;
    this.supplies = supplies ?? [];
    this.weaponId = weaponId ?? -1;
    this.place = dungeon && dungeon in HUNT_LOOKS ? dungeon : '';
  }

  preload(): void {
    if (!this.place) return;
    const { width, height } = this.scale;
    this.add.rectangle(width / 2, height / 2, width, height, C.ink);
    this.add.image(width / 2, height * 0.42, art(`dgn-${this.place}`)).setDisplaySize(300, 300).setAlpha(0.9);
    txt(this, width / 2, height * 0.42 + 200, t(`dungeon.${this.place}`), 48, INK.gold, { weight: 700, stroke: true });
    txt(this, width / 2, height * 0.42 + 262, t('hunt.floor', { n: this.startFloor }), 36, INK.cream, { weight: 700, stroke: true });
    lazyArt(this, [...huntKeys(this.place), ...this.supplies.map(id => SUPPLY_PICS[id])]);
  }

  create(): void {
    this.children.removeAll(true);
    const before = getState();
    const after = this.place ? act(s => startHunt(s, this.weaponId, this.place, this.supplies, this.startFloor)) : before;
    const hunt = after.hunt;
    if (after === before || !hunt || hunt.weapon.id !== this.weaponId) return void this.scene.start('HuntPick');

    this.mobs.clear();
    this.leaving = [];
    this.heard = {};
    this.board = null;
    this.over = false;
    this.meeting = null;
    this.barrier = null;
    this.opening = null;
    this.owed = 0;
    this.riddles = before.alchemy.riddles.length;
    this.bossDown = before.bosses.includes(this.place);
    this.floorWas = before.floors[this.place] ?? 0;
    this.palette = paletteOf(hunt.weapon.element);
    this.rng = rngFrom(Math.floor(Math.random() * 2 ** 32));
    this.run = createRun(this.place, hunt.weapon, hunt.supplies, hunt.floor, getState().upgrades.bag);
    this.run.prize = huntPrize(after);
    makeHuntTextures(this);
    cutPieces(this);
    this.ground = new GroundMap(this, new Props(this, this.place), calm());
    this.fx = new Fx(this, 30, 2.6);
    this.scenery = new Scenery(this, this.palette);
    this.hero = new HeroFig(this, hunt.weapon, this.fx, this.palette);
    this.hud = new Hud(this, t(`hunt.boss.${this.place}`), readFlag(HINTED) ? '' : t('hunt.hint'), () => this.pause(), () => this.pause());
    this.hud.carry(hunt.supplies);
    this.fx.pin(this.hud.root);
    music('forge');
    sfx('door');
    this.input.on('pointerdown', (_p: Phaser.Input.Pointer, over: unknown[]) => {
      if (this.meeting && !over.length && !this.board) this.meeting.tap();
    });
    onShutdown(this, () => this.ground.destroy());

    const hidden = () => {
      if (document.hidden) this.pause();
    };
    document.addEventListener('visibilitychange', hidden);
    onShutdown(this, () => document.removeEventListener('visibilitychange', hidden));
    // the save was replaced, or another window ended this hunt: nothing here counts any more
    onShutdown(this, onChange(s => {
      if (!this.over && s.hunt?.weapon.id !== this.weaponId) this.scene.start('Shop');
    }));
    this.lay(hunt.floor);
    this.name();
  }

  /** Deeper is darker. */
  private shade(floor: number): number {
    const dim = Phaser.Display.Color.IntegerToColor(HUNT_LOOKS[this.place].dim ?? 0xffffff);
    const k = 1 - (floor - 1) * 0.018;
    return Phaser.Display.Color.GetColor(dim.red * k, dim.green * k, dim.blue * k);
  }

  /** A new floor under his feet; black until its ground is there. */
  private lay(floor: number): void {
    const { run } = this;
    for (const f of [...this.mobs.values(), ...this.leaving]) f.destroy();
    this.mobs.clear();
    this.leaving = [];
    startFloor(run, floor, this.rng);
    run.events.length = 0;
    this.ground.load(run.map, Math.floor(this.rng.next() * 1e9), this.shade(floor));
    this.barrier?.destroy();
    this.barrier = new Barrier(this, run.map, HUNT_LOOKS[this.place].glow);
    this.scenery.clear();
    this.hero.update(run, 0);
    this.quiet = LOST - 4;
    this.toldSealed = 0;
    this.look(0, true);
  }

  /** The floor's name, long enough to paint the first ground behind it. */
  private name(cover: Phaser.GameObjects.Rectangle | null = null): void {
    const { width, height } = this.scale;
    this.held = true;
    this.opening = { left: 1.05, cover: cover ?? this.add.rectangle(width / 2, height / 2, width * 1.3, height * 1.3, 0x05030a).setScrollFactor(0).setDepth(46) };
    this.banner(t('hunt.floor', { n: this.run.floor }), t(`hunt.twist.${floorOf(this.run).twist}`), 'floor');
    sfx('whoosh');
  }

  /** What the camera shows, in the world. */
  private get view(): { x: number; y: number; w: number; h: number } {
    return { ...this.fx.follow, w: this.scale.width, h: this.scale.height };
  }

  /** The camera goes after him, a little ahead of him; in a lair it leans to its middle, in the scene of the lair to its master. */
  private look(dt: number, now = false): void {
    const { run, cam } = this;
    const { hero, map } = run;
    const { width, height } = this.scale;
    const go = (rate: number) => (now ? 1 : 1 - Math.exp(-dt * rate));
    const [vx, vy] = [Phaser.Math.Clamp(hero.vx / HUNT.speed, -1, 1), Phaser.Math.Clamp(hero.vy / HUNT.speed, -1, 1)];
    cam.ax += (vx * AHEAD - cam.ax) * go(1.8);
    cam.ay += (vy * AHEAD * TILT - cam.ay) * go(1.8);
    let [x, y] = [hero.x + cam.ax, hero.y * TILT + cam.ay];
    if (run.locked) {
      const lair = map.rooms[map.lair]!;
      x += (lair.x - x) * 0.25;
      y += (lair.y * TILT - y) * 0.25;
    }
    cam.x += (x - cam.x) * go(5.5);
    cam.y += (y - cam.y) * go(5.5);
    [x, y] = [cam.x, cam.y];
    const { meeting } = this;
    if (meeting && this.met) {
      const p = this.met.middle();
      x += (p.x - x) * meeting.look;
      y += (p.y + 60 - y) * meeting.look;
    }
    const clamp = Phaser.Math.Clamp;
    // some dark rock beyond the edge, so that nothing happens under the gauges or under the thumb
    this.fx.follow.x = clamp(x - width / 2, -60, map.w + 60 - width);
    this.fx.follow.y = clamp(y - height * EYE, -height * 0.32, map.h * TILT + height * 0.12 - height);
  }

  /** The master of the lair he has just met. */
  private met: MobFig | undefined;

  /** The figure of a monster is made when he comes near, at most one a frame. */
  private figures(): void {
    const v = this.view;
    const far = (m: HuntRun['mobs'][number]) => Math.max(v.x - m.x, m.x - v.x - v.w, v.y - m.y * TILT, m.y * TILT - v.y - v.h);
    let best: HuntRun['mobs'][number] | null = null;
    for (const m of this.run.mobs) if (m.hp > 0 && !this.mobs.has(m.id) && far(m) < 420 && (!best || far(m) < far(best))) best = m;
    if (best) this.figure(best);
  }

  private figure(mob: HuntRun['mobs'][number]): MobFig {
    const look = HUNT_LOOKS[this.place];
    const f = this.mobs.get(mob.id) ?? new MobFig(this, mob, `${look.pic}-${mob.is}`, look.mobs[mob.is], this.fx);
    this.mobs.set(mob.id, f);
    return f;
  }

  /** The lair closes behind him and its master shows itself; the rules wait until that is over. */
  private meet(id: number): void {
    const { run } = this;
    const mob = run.mobs.find(m => m.id === id);
    const f = floorOf(run);
    const [name, under] = f.boss ? [t(`hunt.boss.${this.place}`), t('hunt.boss')] : f.elite ? [t('hunt.elite'), t('hunt.elite.line')] : [t('hunt.lair.guards'), t('hunt.floor', { n: run.floor })];
    this.held = true;
    this.met = mob && this.figure(mob);
    this.hud.cinema(true);
    this.meeting = new Meeting(this, this.fx, this.met, name, under, !!f.boss || !!f.elite);
  }

  private fightLair(): void {
    this.meeting = null;
    this.hud.cinema(false);
    beginLair(this.run);
    this.held = false;
    this.play('impact');
    if (this.met?.boss) this.scenery.scar(this.met.mob.x, this.met.mob.y, 260);
  }

  /** Which way the arrow at the edge points: to the open lair, or to a pack when he has seen none for a while. */
  private lead(dt: number): void {
    const { run } = this;
    const { hero, map } = run;
    this.quiet = run.packs.some(p => p.awake && !p.cleared) ? 0 : this.quiet + dt;
    const v = this.view;
    const shown = (x: number, y: number) => x > v.x + 60 && x < v.x + v.w - 60 && y * TILT > v.y + 200 && y * TILT < v.y + v.h - 200;
    let to: { x: number; y: number } | null = null;
    const open = !run.sealed && !run.locked;
    if (run.phase === 'fight' && !this.held) {
      if (open && this.quiet > 0.6) to = map.rooms[map.lair]!;
      else if (run.sealed && this.quiet > LOST) {
        const far = (id: number) => Math.hypot(map.rooms[id]!.x - hero.x, map.rooms[id]!.y - hero.y);
        const next = run.packs.filter(p => !p.cleared && !p.lair).sort((a, b) => far(a.room) - far(b.room))[0];
        to = next ? map.rooms[next.room]! : null;
      }
    }
    if (!to || shown(to.x, to.y)) return this.hud.lead(null, open);
    const next = way(map, hero, to);
    this.hud.lead(Math.atan2((next.y - hero.y) * TILT, next.x - hero.x), open);
  }

  /** He stands before the closed lair: why it does not open. */
  private sealed(dt: number): void {
    const { run, barrier } = this;
    this.toldSealed -= dt;
    if (!run.sealed || this.toldSealed > 0 || !barrier || Math.hypot(run.hero.x - barrier.at.x, run.hero.y - barrier.at.y) > 170) return;
    this.toldSealed = 4;
    this.word(barrier.at.x, barrier.at.y * TILT - 170, t('hunt.lair.sealed', { n: run.need - run.cleared }), INK.gold, 34, 1700);
    this.play('tap');
  }

  /** The plaque that names what comes; a boss or a strong one comes with a dark sky, a skull and red light. */
  private banner(title: string, under: string, style: 'wave' | 'floor' | 'boss'): void {
    const { width, height } = this.scale;
    const y = height * 0.4;
    const boss = style === 'boss';
    const stay = style === 'wave' ? 720 : 1000;
    const dark = this.add.rectangle(width / 2, height / 2, width * 1.2, height * 1.2, boss ? 0x1a0208 : C.ink, boss ? 0.62 : style === 'floor' ? 0.45 : 0.25).setScrollFactor(0).setDepth(47);
    const rays = piece(this, 0, boss ? -60 : 0, 'rays', boss ? 1.9 : style === 'floor' ? 1.7 : 1.3).setBlendMode('ADD').setTint(boss ? 0xff2a18 : style === 'floor' ? HUNT_LOOKS[this.place].glow : 0xffc040).setAlpha(boss ? 0.75 : 0.45);
    const plaque = piece(this, 0, 0, boss ? 'plaque-red' : 'plaque', boss ? 0.84 : style === 'floor' ? 0.78 : 0.62);
    const name = fitText(txt(this, 0, 0, title, boss ? 52 : style === 'floor' ? 60 : 46, boss ? INK.white : INK.gold, { weight: 700, stroke: true }), boss ? 540 : 400);
    const box = this.add.container(width / 2, y, [rays, plaque, name]).setDepth(48);
    const skull = boss ? piece(this, 0, -132, 'skull-big', 1) : null;
    const line = under ? txt(this, 0, boss ? 84 : 96, under, 40, boss ? '#ffb0a0' : INK.cream, { weight: 700, stroke: true }) : null;
    if (skull) box.add(skull);
    if (line) box.add(line);
    box.setScrollFactor(0, 0, true);
    const gone = () => [box, dark].forEach(o => o.destroy());
    if (calm()) return void this.time.delayedCall(stay, gone);
    this.tweens.add({ targets: rays, angle: 50, duration: stay + 400 });
    this.tweens.add({ targets: dark, alpha: { from: 0, to: 1 }, duration: 140 });
    plaque.setScale(0.1, plaque.scaleY);
    this.tweens.add({ targets: plaque, scaleX: plaque.scaleY, duration: 260, ease: 'Back.easeOut' });
    this.tweens.add({ targets: name, scale: { from: name.scale * 2, to: name.scale }, alpha: { from: 0, to: 1 }, delay: 110, duration: 170, ease: 'Quad.easeIn' });
    if (skull) this.tweens.add({ targets: skull, scale: { from: 4, to: 1 }, alpha: { from: 0, to: 1 }, delay: 180, duration: 190, ease: 'Quad.easeIn', onComplete: () => { this.fx.shake(16); this.fx.sparks(width / 2 + this.fx.follow.x, y - 120 + this.fx.follow.y, 24, { core: 0xffffff, hot: 0xffb070, mid: 0xff3018, deep: 0x600010 }, { speed: 900, size: 0.6 }); this.play('impact', 1, 0); } });
    if (line) this.tweens.add({ targets: line, alpha: { from: 0, to: 1 }, delay: 330, duration: 160 });
    this.tweens.add({ targets: box, alpha: 0, scale: 1.25, delay: stay, duration: 170, ease: 'Quad.easeIn', onComplete: gone });
    this.tweens.add({ targets: dark, alpha: 0, delay: stay, duration: 170 });
  }

  update(_time: number, delta: number): void {
    if (!this.run || !this.hud?.root.active) return;
    // a screen drawing at 60 gets exactly one step a frame
    const real = Math.abs(delta - 1000 / 60) < 2.5 ? 1000 / 60 : Math.min(delta, 100);
    const dt = (this.board && !this.over ? this.fx.update(real) * 0 : this.fx.update(real)) / 1000;
    const { run } = this;
    if (this.opening && !this.board) this.unveil(real / 1000);
    if (this.meeting && !this.board) {
      this.meeting.update(dt);
      if (this.meeting.over) this.fightLair();
    }
    if (!this.held && !this.board) {
      this.owed = Math.min(this.owed + dt, STEP * MAX_STEPS);
      while (this.owed > STEP * 0.98) {
        this.owed -= STEP;
        this.hud.steer(this.input$);
        this.handle(step(run, this.input$, this.rng));
        if (this.held || this.board) break;
      }
    }
    this.figures();
    this.look(dt);
    this.hero.update(run, dt);
    for (const f of this.mobs.values()) f.update(dt, run.hero);
    this.leaving = this.leaving.filter(f => f.update(dt));
    this.scenery.update(run, dt, HUNT_LOOKS[this.place].mobs[floorOf(run).boss && onBoss(run) ? 'boss' : 'a'].shot);
    this.barrier!.update(dt, run.sealed || run.locked, run.locked);
    if (!this.held && !this.board) this.sealed(dt);
    this.lead(dt);
    this.ground.update(dt * 1000, { x: run.hero.x, y: run.hero.y * TILT }, this.view, this.opening ? PAINT.opening : PAINT.walking);
    this.hud.update(run, dt);
  }

  /** Behind the floor's name: the black goes when the ground is painted, then he may walk. */
  private unveil(dt: number): void {
    const o = this.opening!;
    o.left -= dt;
    if (!this.ground.prepare(this.view, PAINT.opening)) return;
    const { cover } = o;
    if (cover) {
      o.cover = null;
      if (calm()) cover.destroy();
      else this.tweens.add({ targets: cover, alpha: 0, duration: 260, onComplete: () => cover.destroy() });
    }
    if (o.left > 0) return;
    this.opening = null;
    this.held = false;
  }

  /** Never the same sound twice within a moment, however many are struck. */
  private play(name: SfxName, n = 1, gap = 70): void {
    if (this.time.now - (this.heard[name] ?? -1000) < gap) return;
    this.heard[name] = this.time.now;
    sfx(name, n);
  }

  // ---- what the rules say happened ----

  private handle(events: HuntEvent[]): void {
    for (const e of events) this.one(e);
  }

  private one(e: HuntEvent): void {
    const { run, fx } = this;
    const look = HUNT_LOOKS[this.place];
    if (e.type === 'pack') this.pack(e);
    else if (e.type === 'wake') {
      const pack = run.packs[e.pack];
      if (!pack?.champion || pack.lair) return;
      const p = this.hero.chest();
      this.word(p.x, p.y - 240, t('hunt.pack.champion'), '#ffd890');
      this.play('cutin');
    } else if (e.type === 'unseal') {
      this.barrier!.burst(fx);
      this.time.delayedCall(700, () => !this.over && !this.meeting && this.banner(t('hunt.lair.open'), '', 'wave'));
      sfx('door');
    } else if (e.type === 'meet') this.meet(e.id);
    else if (e.type === 'roll') {
      const { x, y } = run.hero;
      fx.puffs(x, y * TILT, 6, look.dust, { width: 50, up: 40, out: 170, size: 0.44, life: 380, alpha: 0.55 });
      fx.shockRing(x, y * TILT, 90, look.dust, { squash: TILT, life: 240, alpha: 0.6 });
      this.play('whoosh', 1, 0);
    } else if (e.type === 'swing') {
      this.play('whoosh', 1, 160);
    } else if (e.type === 'blow') this.blow(e);
    else if (e.type === 'hit') this.hit(e);
    else if (e.type === 'hurt') {
      this.hero.hurt();
      const p = this.hero.chest();
      this.scenery.number(p.x, p.y - 60, e.amount, 0xff5a4a, 1.15);
      fx.sparks(p.x, p.y, 10, { core: 0xffffff, hot: 0xff9a7a, mid: 0xe02a2a, deep: 0x600010 }, { speed: 520, size: 0.5 });
      fx.hitStop(60);
      fx.shake(13);
      fx.flash(0xc01020, 0.13, 150);
      this.play('injured', 1, 300);
    } else if (e.type === 'heal') {
      if (e.by === 'potion') return this.heal(e.amount);
      const p = this.hero.chest();
      this.scenery.number(p.x, p.y - 90, e.amount, 0x8cff7a, e.by === 'pack' ? 1.3 : 0.9, false, true);
      if (e.by === 'pack') fx.shockRing(p.x, p.y, 120, 0x6cff70, { life: 360 });
    }
    else if (e.type === 'warn') {
      if (e.kind === 'drop') this.scenery.fallOn(run, e.id, look.mobs[run.mobs.find(m => m.id === e.id)?.is ?? 'a'].falls);
    } else if (e.type === 'act') {
      const f = this.mobs.get(e.id);
      f?.act();
      if (f && e.kind === 'shots') {
        const p = f.middle();
        fx.puffs(p.x, p.y, 3, SHOT_TINT[look.mobs[f.mob.is].shot], { width: 20, up: 20, out: 90, size: 0.28, life: 260, alpha: 0.5 });
      }
      if (f && e.kind === 'dash') fx.puffs(f.mob.x, f.mob.y * TILT, 5, look.dust, { width: 60, up: 50, out: 160, size: 0.42, alpha: 0.5 });
      if (e.kind === 'dash' || e.kind === 'swoop') this.play('whoosh', 1, 200);
    } else if (e.type === 'blast') this.blast(e.mark);
    else if (e.type === 'drop') this.play('tap', 1, 120);
    else if (e.type === 'pick') {
      const tier = material(e.item).tier;
      this.play('loot', tier, 60);
      const p = this.hero.chest();
      fx.shockRing(p.x, p.y, 70, TIER_COLOR[tier - 1], { life: 260 });
      this.hud.fly(e.x - fx.follow.x, e.y * TILT - 26 - fx.follow.y, art(`mat-${e.item}`));
      this.hud.gained((getState().hunt?.loot.length ?? 0) + run.picked.length);
    } else if (e.type === 'rage') {
      const f = this.mobs.get(e.id);
      if (!f) return;
      const p = f.middle();
      this.word(p.x, p.y - f.h * 0.6, t('hunt.rage'), '#ff8a70');
      fx.shockRing(p.x, p.y, 380, 0xff5030, { life: 420 });
      fx.speedLines(p.x, p.y, 0xff7050, 260);
      fx.hitStop(110);
      fx.shake(18);
      this.play('explode');
    } else if (e.type === 'down') this.down();
    else if (e.type === 'clear') this.cleared();
    else if (e.type === 'beaten') this.beaten();
  }

  /** The potion works by itself: green light climbs him and the life comes back. */
  private heal(amount: number): void {
    const { fx } = this;
    const green = { core: 0xffffff, hot: 0xc8ffb0, mid: 0x4ad860, deep: 0x0c5a2a };
    const p = this.hero.chest();
    this.hud.drink();
    this.scenery.number(p.x, p.y - 130, amount, 0x8cff7a, 1.9, false, true);
    this.word(p.x, p.y - 200, t('hunt.potion'), '#b6ff9a');
    fx.gather(p.x, p.y, 22, green, 190);
    fx.shockRing(p.x, p.y, 210, 0x6cff70, { life: 460 });
    fx.shockRing(p.x, p.y + 40, 150, 0xe0ffd0, { squash: TILT, life: 340 });
    fx.embers(p.x, p.y + 50, 26, green, 130, 340);
    fx.flash(0x40d060, 0.16, 260);
    this.play('loot', 4);
  }

  private blow(e: Extract<HuntEvent, { type: 'blow' }>): void {
    const { fx, palette } = this;
    const { type } = this.run.weapon.recipe;
    const [x, y] = [e.x, e.y * TILT];
    this.scenery.slash(type, e.x, e.y, e.aim, this.hero.blow.turned !== Math.cos(e.aim) < 0);
    const a = towards(e.aim);
    if (type === 'hammer') {
      // the ground gives way
      fx.shockRing(x, y, 190, palette.hot, { squash: TILT, life: 330 });
      fx.shockRing(x, y, 120, 0xffffff, { squash: TILT, life: 220 });
      fx.puffs(x, y, 7, HUNT_LOOKS[this.place].dust, { width: 90, up: 80, out: 300, size: 0.52, life: 520, alpha: 0.5 });
      fx.shards(x, y, 9, 0x6a5a50, 560);
      fx.shake(e.hits ? 15 : 8);
      this.play('impact', 1, 120);
    } else if (type === 'bow') {
      const p = this.hero.chest();
      fx.sparks(p.x + Math.cos(a) * 60, p.y + Math.sin(a) * 60, 5, palette, { speed: 420, size: 0.35 });
      this.play('slash', 1, 90);
    } else {
      this.play('slash', 1, 90);
      if (WIDE.has(type) && e.hits) {
        fx.shake(type === 'axe' ? 9 : 12);
        fx.puffs(x + Math.cos(a) * 80, y + Math.sin(a) * 80, 3, HUNT_LOOKS[this.place].dust, { width: 60, up: 40, out: 150, size: 0.35, alpha: 0.5 });
      }
    }
    if (!e.hits) return;
    const power = HUNT.weapon[type].dmg;
    fx.hitStop(type === 'dagger' || type === 'twin' ? 16 : 22 + 48 * power);
    if (power > 0.7) fx.punch(x + Math.cos(a) * 90, y + Math.sin(a) * 90, 0.012 + 0.012 * power);
  }

  private hit(e: Extract<HuntEvent, { type: 'hit' }>): void {
    const { fx, palette } = this;
    const f = this.mobs.get(e.id);
    if (!f) return;
    const p = f.middle();
    if (e.by) return this.tick(e, f);
    f.hit(e.aim);
    const weapon = this.run.weapon;
    const color = e.crit ? 0xffd23c : e.edge > 0 && weapon.element ? ELEMENT_COLOR[weapon.element] : e.edge < 0 ? 0xb8b0a8 : 0xffffff;
    this.scenery.number(p.x + (Math.random() - 0.5) * 40, p.y - f.h * 0.3, e.amount, color, e.crit ? 1.5 : e.edge > 0 ? 1.12 : 0.92, e.crit);
    fx.sparks(p.x, p.y, e.crit ? 14 : 7, palette, { speed: e.crit ? 900 : 620, size: e.crit ? 0.6 : 0.42 });
    fx.shards(p.x, p.y, e.dead ? 9 : 3, HUNT_LOOKS[this.place].mobs[f.mob.is].chips, 480);
    if (e.crit) {
      fx.shockRing(p.x, p.y, 120, palette.hot, { life: 240 });
      fx.shake(9);
      fx.hitStop(70);
    }
    this.play('hammer', 1, 90);
    if (e.dead) this.fell(e, f);
  }

  /** What burns or poisons it: a small number, and no more. */
  private tick(e: Extract<HuntEvent, { type: 'hit' }>, f: MobFig): void {
    const p = f.middle();
    f.hit(undefined, true);
    this.scenery.number(p.x + (Math.random() - 0.5) * 50, p.y - f.h * 0.2, e.amount, e.by === 'burn' ? 0xff9a40 : 0x9ae04a, 0.66);
    if (e.dead) this.fell(e, f);
  }

  private fell(e: Extract<HuntEvent, { type: 'hit' }>, f: MobFig): void {
    const { fx, palette } = this;
    const p = f.middle();
    f.die(e.aim);
    this.mobs.delete(e.id);
    this.leaving.push(f);
    if (f.boss) return;
    fx.puffs(p.x, p.y, 4, 0xffffff, { width: 40, up: 40, out: 170, size: 0.39, life: 380, alpha: 0.5 });
    fx.frames(ENERGY_FX, p.x, p.y, { size: 210, life: 300, color: palette.hot, grow: 1.35, add: true });
    fx.shockRing(p.x, p.y, 95, palette.hot, { life: 230 });
    fx.embers(p.x, p.y, 6, palette, 70, 200);
  }

  /** A mark goes off. */
  private blast(m: Mark): void {
    const { fx } = this;
    const look = HUNT_LOOKS[this.place];
    const boss = onBoss(this.run);
    const tint = look.mobs[boss ? 'boss' : 'b'].chips;
    const [x, y] = [m.x, m.y * TILT];
    if (m.shape === 'line') {
      const n = Math.ceil(m.len / 85);
      for (let i = 0; i < n; i++) {
        const far = 50 + i * 85;
        const [px, py] = [m.x + Math.cos(m.aim) * far, (m.y + Math.sin(m.aim) * far) * TILT];
        fx.puffs(px, py, 1, tint, { width: 20, up: 110, out: 50, size: 0.42, life: 380, alpha: 0.5 });
        fx.shards(px, py, 2, tint, 420);
      }
      fx.shake(9);
    } else {
      const size = m.shape === 'ring' ? m.size : m.size * 1.1;
      fx.shockRing(x, y, size * 1.15, 0xffe2b0, { squash: TILT, life: 360, from: m.inner });
      if (m.shape === 'ring') {
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const r = (m.size + m.inner) / 2;
          fx.puffs(x + Math.cos(a) * r, y + Math.sin(a) * r * TILT, 1, tint, { width: 30, up: 90, out: 40, size: 0.56, life: 420, alpha: 0.5 });
        }
      } else {
        fx.puffs(x, y, m.size > 100 ? 7 : 4, look.dust, { width: m.size, up: 90, out: m.size * 2.4, size: m.size / 260, life: 460, alpha: 0.5 });
        fx.shards(x, y, m.size > 100 ? 10 : 5, tint, 520);
      }
      if (m.size > 100 && m.shape === 'circle') this.scenery.scar(m.x, m.y, m.size);
      fx.shake(m.size > 140 ? 19 : 8);
    }
    this.play(boss ? 'impact' : 'hammer', 1, 110);
  }

  /** A pack has fallen. Kept at once, so closing the game now loses nothing of it. */
  private pack(e: Extract<HuntEvent, { type: 'pack' }>): void {
    act(s => clearWave(s, this.weaponId, e.n, e.loot, e.last));
    this.hud.gained((getState().hunt?.loot.length ?? 0) + this.run.picked.length);
    this.quiet = LOST - 5;
    if (e.last) return;
    const p = this.hero.chest();
    this.word(p.x, p.y - 170, t('hunt.pack.clear'), INK.gold);
    this.fx.shockRing(p.x, p.y + 50, 240, 0xffe08a, { squash: TILT, life: 460 });
    sfx('success');
  }

  /** The last of the lair has fallen. */
  private down(): void {
    if (!floorOf(this.run).boss) return;
    const { fx } = this;
    const f = this.leaving[this.leaving.length - 1];
    const p = f?.middle() ?? this.hero.chest();
    fx.impact(p.x, p.y, { power: 1.5, palette: this.palette, debris: true });
    fx.hitStop(190);
    fx.slow(0.32, 1100);
    fx.flash(0xffffff, 0.6, 260);
    this.play('explode');
    this.time.delayedCall(1250, () => {
      fx.frames(ENERGY_FX, p.x, p.y, { size: 620, life: 520, color: 0xffd070, grow: 1.5, add: true });
      fx.shockRing(p.x, p.y, 520, 0xffe6a3, { life: 620 });
      fx.puffs(p.x, p.y + 60, 14, 0xffffff, { width: 150, up: 130, out: 460, size: 1.2, life: 800 });
      fx.sparks(p.x, p.y, 44, this.palette, { speed: 1250, size: 0.75 });
      fx.shake(22);
      this.play('impact', 1, 0);
    });
  }

  private word(x: number, y: number, s: string, color: string, size = 46, stay = 800): void {
    const { follow } = this.fx;
    const text = txt(this, x, Math.max(follow.y + 230, y), s, size, color, { weight: 700, stroke: true }).setDepth(33).setScale(0.4);
    text.x = follow.x + Phaser.Math.Clamp(x - follow.x, text.width / 2 + 10, 710 - text.width / 2);
    this.tweens.add({ targets: text, scale: 1, duration: 200, ease: 'Back.easeOut' });
    this.tweens.add({ targets: text, alpha: 0, y: text.y - 50, delay: stay, duration: 300, onComplete: () => text.destroy() });
  }

  // ---- between the floors ----

  private cleared(): void {
    const { run } = this;
    this.held = true;
    writeFlag(HINTED, '1');
    this.hud.gained(getState().hunt?.loot.length ?? 0);
    this.hud.release();
    const last = run.floor === FLOORS;
    // the boss is given time to fall
    this.time.delayedCall(last ? 1900 : 500, () => this.triumph(last));
  }

  /** The beat of a floor cleared, a much bigger one for the boss; then what comes after. */
  private triumph(boss: boolean): void {
    if (this.over) return;
    const { width, height } = this.scale;
    const { fx } = this;
    const y = height * 0.4;
    const gold = { core: 0xffffff, hot: 0xfff0a0, mid: 0xffc030, deep: 0x804000 };
    const dark = this.add.rectangle(width / 2, height / 2, width * 1.2, height * 1.2, C.ink, boss ? 0.6 : 0.35).setScrollFactor(0).setDepth(47);
    const rays = piece(this, 0, 0, 'rays', boss ? 2.6 : 1.8).setBlendMode('ADD').setTint(0xffc850).setAlpha(0.8);
    const box = this.add.container(width / 2, y, [rays, piece(this, 0, 0, 'plaque', boss ? 0.9 : 0.74)]).setDepth(48);
    box.add(fitText(txt(this, 0, 0, boss ? t('hunt.conquered') : t('hunt.clear', { n: this.run.floor }), boss ? 56 : 50, INK.gold, { weight: 700, stroke: true }), boss ? 560 : 460));
    const stars = [-1, 0, 1].map(i => piece(this, i * 108, boss ? -196 + Math.abs(i) * 30 : -112 + Math.abs(i) * 18, 'star', i ? 0.7 : 1).setTint(0xffe070));
    box.add(stars);
    if (boss) {
      box.add(piece(this, 0, -112, 'skull-big', 1.1));
      box.add(txt(this, 0, 104, t('hunt.conquered.line', { name: t(`dungeon.${this.place}`) }), 36, INK.cream, { weight: 700, stroke: true }));
    }
    box.setScrollFactor(0, 0, true);
    const burst = (sx: number, sy: number, delay: number) => this.time.delayedCall(delay, () => {
      const [x, at] = [sx + fx.follow.x, sy + fx.follow.y];
      fx.sparks(x, at, boss ? 34 : 20, gold, { speed: boss ? 1100 : 800, size: 0.65 });
      fx.shockRing(x, at, boss ? 260 : 170, 0xffe6a3, { life: 440 });
      this.play('impact', 1, 0);
    });
    sfx(boss ? 'levelup' : 'success');
    if (!calm()) {
      this.tweens.add({ targets: rays, angle: 90, duration: boss ? 2600 : 1400 });
      box.setScale(0.2);
      this.tweens.add({ targets: box, scale: 1, duration: 300, ease: 'Back.easeOut' });
      stars.forEach((star, i) => {
        const to = star.scale;
        star.setScale(0);
        this.tweens.add({ targets: star, scale: to, angle: 360, delay: 220 + i * 130, duration: 280, ease: 'Back.easeOut' });
      });
      burst(width / 2, y, 120);
      if (boss) {
        fx.shake(20);
        fx.flash(0xfff0c0, 0.5, 300);
        [[150, -230], [570, -170], [180, 210], [540, 250], [360, -300]].forEach(([x, dy], i) => burst(x, y + dy, 420 + i * 260));
      }
    }
    this.time.delayedCall(boss ? 2300 : 1100, () => {
      box.destroy();
      dark.destroy();
      if (this.over) return;
      if (boss) this.finish(false);
      else this.choose();
    });
  }

  private open(): Phaser.GameObjects.Container {
    this.hud.release();
    this.board?.destroy();
    const layer = popup(this, 0.6);
    // the board comes down inside a pane that keeps its place on the glass
    this.board = this.add.container(0, 0, [layer]).setDepth(layer.depth);
    this.fx.pin(this.board);
    return layer;
  }

  private close(): void {
    this.board?.destroy();
    this.board = null;
  }

  /** The floor is his: down the stairs with everything at risk, or home with all of it. */
  private choose(): void {
    if (this.over) return;
    const { run } = this;
    const hunt = getState().hunt!;
    const { weapon, loot, breaks: spent } = hunt;
    const down = run.floor + 1;
    const twist = HUNT.floors[down - 1].twist;
    // the stage's deepest floor: the stairs go on, but the guild has not opened them yet
    const capped = !spent && !canDescend(getState());
    const mid = this.scale.height * 0.5;
    const layer = this.open();
    const top = mid - 535;
    layer.add([panel(this, 360, mid + 12, 660, 1040), ...this.title(top + 22, t('hunt.clear', { n: run.floor }), true)]);

    // the way down
    layer.add(stairsDown(this, 360, top + 200, 560, 240, HUNT_LOOKS[this.place].glow, spent || capped));
    const ahead = spent ? t('hunt.stairs.spent') : capped ? t('hunt.next.closed', { floor: down }) : t('hunt.stairs', { n: down, twist: t(`hunt.twist.${twist}`) });
    layer.add(fitText(txt(this, 360, top + 108, ahead, 32, spent ? INK.red : INK.gold, { weight: 700, stroke: true }), 600));

    // what is in the bag
    layer.add(txt(this, 360, top + 356, t('hunt.clear.loot', { n: loot.length }), 30, INK.cream, { weight: 700 }));
    this.tiles(layer, loot.slice(-14), top + 422, 7, 78);

    // life and weapon
    const hp = Math.ceil(run.hero.hp);
    const rest = Math.min(HUNT.floorHeal, HUNT.life - hp);
    this.meter(layer, top + 612, hp / HUNT.life, 0x52c850, this.add.image(0, 0, supplyIcon('potion')), t(rest > 0 && !capped ? 'hunt.clear.life' : 'hunt.clear.life.full', { n: hp, max: HUNT.life, heal: rest }), INK.green);
    const left = Math.max(0, weapon.stats.durability - weapon.wear);
    const wear = huntWear(this.place, hunt.supplies);
    const breaks = !spent && !capped && huntBreaks(weapon, this.place, hunt.supplies);
    const words = spent ? t('hunt.clear.spent') : capped ? weaponTitle(getState(), weapon) : t(breaks ? 'hunt.clear.breaks' : 'hunt.clear.weapon', { n: Math.round(left), after: Math.max(0, Math.round(left - wear)) });
    this.meter(layer, top + 706, left / weapon.stats.durability, breaks || spent ? 0xe04a38 : 0x60a8e8, weaponPic(this, 0, 0, 70, weapon.recipe, weapon.quality, weapon.element), words, breaks || spent ? INK.red : INK.cream);
    const hint = capped ? closedFloorHint(getState(), this.place) : null;
    const foot = hint ?? (spent || capped ? t('hunt.clear.home') : t('hunt.clear.risk'));
    layer.add(fitText(txt(this, 360, top + 776, foot, 27, hint ? INK.green : spent || capped ? INK.cream : INK.red, { weight: 600 }), 590));

    if (spent || capped) {
      layer.add(button(this, 360, top + 896, 440, t('hunt.home.all', { n: loot.length }), () => this.finish(false), { h: 128, size: 40 }));
    } else {
      layer.add([
        button(this, 196, top + 896, 280, t('hunt.home.all', { n: loot.length }), () => this.finish(false), { style: 'wood', h: 128, size: 32 }),
        button(this, 510, top + 896, 300, t('hunt.clear.go', { n: down }), () => this.goDown(), { style: breaks ? 'red' : 'gold', h: 128, size: 42 }),
      ]);
    }
  }

  /** A line of the choice board: a picture, a bar and what it says. */
  private meter(layer: Phaser.GameObjects.Container, y: number, k: number, color: number, pic: Phaser.GameObjects.Image | Phaser.GameObjects.Container, words: string, ink: string): void {
    if (pic instanceof Phaser.GameObjects.Image) pic.setDisplaySize(70, 70);
    pic.setPosition(108, y);
    const bar = this.add.graphics();
    bar.fillStyle(C.ink, 0.9).fillRoundedRect(160, y + 6, 480, 24, 12);
    if (k > 0) bar.fillStyle(color).fillRoundedRect(163, y + 9, Math.max(18, 474 * Math.min(1, k)), 18, 9);
    bar.fillStyle(0xffffff, 0.28).fillRoundedRect(166, y + 10, Math.max(12, 468 * Math.min(1, k)), 6, 3);
    layer.add([plate(this, 360, y, 600, 88, 'slot'), pic, bar, fitText(txt(this, 162, y - 20, words, 26, ink, { weight: 600, origin: [0, 0.5] }), 470)]);
  }

  /** Down the stairs: dark for a breath, then the floor below. */
  private goDown(): void {
    const before = getState();
    const after = act(s => descend(s, this.weaponId));
    if (after === before || !after.hunt) return;
    this.close();
    this.held = true;
    const floor = after.hunt.floor;
    const { width, height } = this.scale;
    const black = this.add.rectangle(width / 2, height / 2, width * 1.3, height * 1.3, 0x05030a).setScrollFactor(0).setDepth(46).setAlpha(0);
    sfx('door');
    const swap = () => {
      if (this.over) return;
      black.setAlpha(1);
      this.lay(floor);
      this.run.prize = huntPrize(getState());
      this.name(black);
    };
    if (calm()) return swap();
    this.tweens.add({ targets: black, alpha: 1, duration: 260, onComplete: swap });
  }

  /** The plaque over a board, with light behind it for good news. */
  private title(y: number, words: string, good: boolean, red = false): Phaser.GameObjects.GameObject[] {
    const rays = piece(this, 360, y, 'rays', 1.5).setBlendMode('ADD').setTint(0xffc850).setAlpha(good ? 0.7 : 0);
    if (good && !calm()) this.tweens.add({ targets: rays, angle: 360, duration: 26000, repeat: -1 });
    return [rays, piece(this, 360, y, red ? 'plaque-red' : 'plaque', 0.78), fitText(txt(this, 360, y, words, 46, red ? INK.white : INK.gold, { weight: 700, stroke: true }), 480)];
  }

  /** Stops the fight; from here he may also go home. */
  private pause(): void {
    if (this.board || this.over || this.run.phase === 'beaten' || this.run.phase === 'clear') return;
    const mid = this.scale.height / 2;
    const layer = this.open();
    layer.add([
      panel(this, 360, mid, 620, 440),
      ...this.title(mid - 212, t('hunt.pause'), false),
      txt(this, 360, mid - 60, t('hunt.pause.kept', { n: getState().hunt?.loot.length ?? 0 }), 30, INK.cream, { wrap: 540 }),
      button(this, 208, mid + 122, 240, t('hunt.home'), () => this.finish(false), { style: 'wood', h: 108 }),
      button(this, 484, mid + 122, 280, t('hunt.pause.go'), () => this.close(), { h: 108, size: 40 }),
    ]);
  }

  private beaten(): void {
    this.held = true;
    this.fx.hitStop(160);
    this.fx.slow(0.4, 900);
    this.fx.shake(20);
    sfx('farewell');
    // settled now, shown when he has fallen
    const done = this.settle(true);
    this.time.delayedCall(1300, () => this.result(done, 'beaten'));
  }

  private finish(beaten: boolean): void {
    if (this.over) return;
    const won = this.run.phase === 'clear' && this.run.floor === FLOORS;
    this.close();
    this.result(this.settle(beaten), won ? 'won' : 'home');
  }

  private settle(beaten: boolean): { loot: string[]; lost: string[]; weapon: Weapon; broke: boolean } {
    this.over = true;
    this.held = true;
    this.meeting?.end();
    this.meeting = null;
    const hunt = getState().hunt!;
    let done = { loot: [] as string[], lost: [] as string[] };
    act(s => {
      const end = endHunt(s, beaten, this.run.picked);
      done = end;
      return end.state;
    });
    return { ...done, weapon: hunt.weapon, broke: hunt.breaks };
  }

  // ---- home ----

  /** The one way out of the result of a hunt. */
  private leaveResult(to: 'again' | 'home', weaponId: number): void {
    const [next, data]: [string, object] = to === 'again' ? ['HuntPick', { weaponId, dungeon: this.place }] : ['Shop', {}];
    // the boss's story comes first, if one waits
    if (!storyFirst(this, next, data)) this.scene.start(next, data);
  }

  /** Pieces in rows, each on a plate in the colour of its tier. */
  private tiles(layer: Phaser.GameObjects.Container, items: string[], top: number, across: number, size: number, lostFrom = items.length): Phaser.GameObjects.Container[] {
    return items.map((id, i) => {
      const row = Math.floor(i / across);
      const inRow = Math.min(across, items.length - row * across);
      const box = this.add.container(360 + ((i % across) - (inRow - 1) / 2) * (size + 6), top + row * (size + 6), [plate(this, 0, 0, size, size, 'slot')]);
      const { tier } = material(id);
      const lost = i >= lostFrom;
      if (!lost) box.add(this.add.image(0, 0, 'fx-dot').setDisplaySize(size, size).setTint(TIER_COLOR[tier - 1]).setAlpha(0.7));
      const pic = fit(this.add.image(0, 0, art(`mat-${id}`)), size - 24);
      box.add([pic, piece(this, 0, 0, 'tile', size / 122).setTint(lost ? 0x6a5c58 : TIER_COLOR[tier - 1])]);
      if (lost) {
        pic.setTint(0x4a4040).setAlpha(0.8);
        box.add(piece(this, 0, 0, 'gone', size / 130));
      }
      layer.add(box);
      return box;
    });
  }

  private result(done: { loot: string[]; lost: string[]; weapon: Weapon; broke: boolean }, how: 'won' | 'home' | 'beaten'): void {
    const s = getState();
    const { loot, lost, weapon } = done;
    this.hud.setButtons(false);
    const mid = this.scale.height / 2;
    const layer = this.open();
    const all = [...loot, ...lost];
    const across = 6;
    const size = 88;
    const rows = Math.max(1, Math.ceil(all.length / across));
    const news: string[] = [];
    const quest = stageStatus(s);
    if (!this.bossDown && quest?.n === 3 && quest.next && quest.dungeon === this.place && quest.floor!.done)
      news.push(t('hunt.end.path', { name: t(`dungeon.${quest.next}`) }));
    if (quest?.n === 2 && quest.dungeon === this.place && quest.floor!.done && this.floorWas < quest.floor!.need)
      news.push(t('hunt.end.miniboss', { name: t(`dungeon.${this.place}`) }));
    const hint = how === 'beaten' || !quest || (s.floors[this.place] ?? 0) < STAGE.floors[quest.n - 1] ? null : closedFloorHint(s, this.place);
    if (hint) news.push(hint);
    if (s.alchemy.riddles.length > this.riddles) news.push(t('hunt.end.riddle'));
    const h = 84 + 100 + rows * (size + 6) + 20 + 116 + news.length * 48 + 150;
    let y = mid - h / 2 + 24;
    layer.add([
      panel(this, 360, mid, 660, h),
      ...this.title(mid - h / 2 + 8, t(`hunt.end.${how}`), how !== 'beaten', how === 'beaten'),
    ]);
    y += 66;
    const words = !all.length ? t('hunt.end.none') : lost.length ? t('hunt.end.lost', { n: loot.length, lost: lost.length }) : t('hunt.end.loot', { n: loot.length });
    layer.add(txt(this, 360, y, words, 32, INK.cream, { weight: 600 }));
    y += 42;
    layer.add(txt(this, 360, y, t('hunt.end.floor', { n: s.floors[this.place] ?? 0, max: FLOORS }), 27, INK.gold, { weight: 700 }));
    y += 40 + size / 2;
    const boxes = this.tiles(layer, all, y, across, size, loot.length);
    y += rows * (size + 6) - size / 2 + 16 + 50;
    const name = weaponTitle(s, weapon);
    layer.add([
      plate(this, 360, y, 600, 104, 'dark'),
      weaponPic(this, 122, y, 88, weapon.recipe, weapon.quality, weapon.element).setAlpha(done.broke ? 0.45 : 1),
      txt(this, 182, y, done.broke ? t('hunt.end.broke', { name }) : t('hunt.end.weapon', { name, n: Math.round(weapon.stats.durability - weapon.wear) }), 26, done.broke ? INK.red : INK.cream, { weight: 600, wrap: 450, align: 'left', origin: [0, 0.5] }),
    ]);
    y += 86;
    for (const line of news) {
      layer.add(fitText(txt(this, 360, y, `✦ ${line}`, 30, INK.green, { weight: 700 }), 600));
      y += 48;
    }
    const foot = mid + h / 2 - 82;
    layer.add([
      button(this, 200, foot, 250, t('hunt.end.again'), () => this.leaveResult('again', weapon.id), { style: 'wood', h: 104 }),
      button(this, 494, foot, 290, t('hunt.home'), () => this.leaveResult('home', weapon.id), { h: 104, size: 40 }),
    ]);
    sfx(how === 'won' ? 'levelup' : how === 'home' ? 'success' : 'tap');
    if (calm()) return;
    // one piece after the other
    boxes.forEach((box, i) => {
      box.setScale(0.01);
      this.time.delayedCall(420 + i * 110, () => {
        if (!box.scene) return;
        this.tweens.add({ targets: box, scale: { from: 1.7, to: 1 }, duration: 200, ease: 'Back.easeOut' });
        if (i < loot.length) {
          const star = piece(this, box.x, box.y, 'star', 0.5).setBlendMode('ADD').setTint(TIER_COLOR[material(all[i]).tier - 1]);
          layer.add(star);
          this.tweens.add({ targets: star, scale: 2.6, angle: 70, alpha: 0, duration: 320, onComplete: () => star.destroy() });
        }
        if (i < loot.length) sfx('loot', material(all[i]).tier);
        else this.play('tap');
      });
    });
  }
}
