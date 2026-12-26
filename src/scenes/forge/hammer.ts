import Phaser from 'phaser';
import { FORGE } from '../../core/config';
import { blowEndMs, blowLeadMs, blowOkMs, drawScore, heavyCounts, heavyScore, hitScore, rushScore, strikePlan, type Blow, type BlowKind } from '../../core/minigame';
import { t } from '../../i18n';
import { readFlag, writeFlag } from '../../view/flags';
import { cutIn } from '../../view/fx/cutIn';
import { DULL } from '../../view/fx/palette';
import { ENERGY_FX } from '../../view/art';
import { CUTIN, SWING_FACES } from '../../view/poses';
import { sfx } from '../../view/sound';
import { INK, plate, txt } from '../../view/ui';
import { goddessHint } from '../TutorialOverlay';
import { BLOW_COLOR } from './blowIcon';
import { lit } from './forgeArt';
import type { ForgeGame, Step } from './game';
import { Rail, Seal, below, burst } from './seal';
import { FORGER, LAYER, type Stage } from './stage';

const TARGET_R = 60;
const START_R = 215;
/** How far the finisher's seal, and its closing ring, reach past their own circles: they stay on the screen. */
const FINAL_REACH = 1.8;
const FINAL_RING_REACH = 1.08;
/** How long the hammer stays down before he lifts it again. */
const DOWN_MS = 170;
const CUTIN_AFTER = 170;
/** The hammer rests on the metal this long, then bounces; less for the quick ones. */
const IMPACT_MS = 80;
const QUICK_IMPACT_MS = 45;
/** He is half way down this long before the beat. */
const HALF_MS = 70;
/** The highest he may stand: any higher and the hammer of `top` is under the instruction banner. */
const TOP_FOOT_MIN = 883;

type Score = 0 | 0.6 | 1;

/**
 * The blows. Every blow has its beat on the game's clock, fixed when the one before it is; a touch is measured
 * against that, whatever the picture is doing (hit stop, slow motion).
 */
export class Hammer implements Step {
  readonly plan: Blow[];
  readonly beats: number[] = [];
  readonly hits: number[] = [];
  private i = 0;
  private streak = 0;
  private mercyShown = false;
  /** For the blow that counts and the one after it, in turn. */
  private seals: Seal[];
  private rail: Rail;
  private word: Phaser.GameObjects.Text;
  /** What gathers on the hammer's head while a blow is held. */
  private heat: Phaser.GameObjects.Image;
  private drawn = 0;
  private hint: Phaser.GameObjects.Container | null = null;
  private told: BlowKind | null = null;
  private downUntil = 0;
  private reboundAt = Infinity;
  /** Where the hammer last came down. */
  private hit = { x: 0, y: 0 };
  private heldFrom: number | null = null;
  private holder: number | null = null;
  private from: { x: number; y: number } | null = null;
  taps = 0;
  private cutAt = Infinity;
  /** The finisher has no beat until it is pressed (`beats` holds Infinity): from `openAt` on it waits for that. */
  private openAt = 0;
  private opened = false;
  /** Every finger that has come down, to find one still resting when the finisher opens. */
  private fingers = new Set<Phaser.Input.Pointer>();
  private call: Phaser.GameObjects.Container;
  private pop = 0;
  private over = false;

  constructor(private game: ForgeGame, private done: () => void) {
    this.plan = strikePlan(game.recipe, game.tutorial);
    this.seals = [0, 1].map(() => new Seal(game, LAYER.ring, FORGE.rushTaps));
    this.rail = this.makeRail();
    game.stage.fx.pin(this.rail.box);
    this.heat = game.add.image(0, 0, 'fx-dot').setBlendMode('ADD').setTint(game.stage.palette.hot).setDepth(LAYER.hero + 0.1).setVisible(false);
    this.word = txt(game, 0, 0, '', 44, INK.white, { weight: 700, stroke: true }).setDepth(LAYER.ring + 0.1);
    this.beats[0] = game.clock + (game.tutorial ? FORGE.firstRingTutorialMs : FORGE.firstRingMs) + this.lead(0);
    this.plan.forEach((b, i) => i && (this.beats[i] = this.beats[i - 1] + blowEndMs(this.plan[i - 1]) + b.gapMs));
    this.planCut();
    const end = this.plan.length - 1;
    this.openAt = this.beats[end] - this.lead(end);
    this.beats[end] = Infinity;
    this.call = this.makeCall();
    if (game.tutorial) this.hint = goddessHint(game, game.scale.height - 90, t('tut.hit'));
    game.stage.metal.temp = 0.8;
    game.stage.fire.power = 0.5;
    this.downUntil = game.clock + 250;
  }

  // ---- for the automatic player ----

  get current(): Blow | null {
    return this.over ? null : this.plan[this.i] ?? null;
  }
  get beat(): number {
    return this.beats[this.i];
  }
  get live(): boolean {
    return !this.over && this.i < this.plan.length && this.game.clock >= this.beat - this.lead(this.i);
  }
  /** The finisher is waiting for a press. */
  get open(): boolean {
    return this.opened && this.waiting;
  }

  /** The blow that counts is the finisher, and nobody is charging it. */
  private get waiting(): boolean {
    return !this.over && this.beats[this.i] === Infinity;
  }

  private get finisher(): boolean {
    return this.i === this.plan.length - 1;
  }
  private lead(i: number): number {
    return blowLeadMs(this.plan[i], this.game.rules.ringMs, i === this.plan.length - 1);
  }
  private get easy(): boolean {
    return this.game.tutorial && this.finisher;
  }

  /** The close-up fits between the last blow and the finisher's ring. */
  private planCut(): void {
    const n = this.plan.length - 1;
    this.cutAt = this.beats[n - 1] + blowEndMs(this.plan[n - 1]) + CUTIN_AFTER;
  }

  // ---- touch ----

  press(pointer: Phaser.Input.Pointer): void {
    this.fingers.add(pointer);
    const b = this.current;
    if (!b) return;
    if (this.waiting) {
      // during the close-up a finger only rests
      if (this.opened) this.begin(pointer);
      return;
    }
    const now = this.game.now();
    const off = now - this.beat;
    if (b.kind === 'tap') {
      // a touch while the ring is still far out is not a swing
      if (off < -this.reach()) return;
      this.land(hitScore(off), true, off);
    } else if (b.kind === 'rush') {
      if (off < -FORGE.okMs) return;
      this.taps++;
      if (this.taps >= FORGE.rushTaps) this.land(1, true, 0);
      else this.quick();
    } else if (this.holder === null) {
      this.holder = pointer.id;
      this.from = { x: pointer.x, y: pointer.y };
      if (b.kind === 'heavy') {
        this.heldFrom = now;
        this.charge();
      }
    }
  }

  /** The finisher starts under this finger: its ring closes from full size. */
  private begin(pointer: Phaser.Input.Pointer): void {
    const now = this.game.now();
    this.holder = pointer.id;
    this.heldFrom = now;
    this.beats[this.i] = now + this.lead(this.i);
    this.charge();
  }

  move(pointer: Phaser.Input.Pointer): void {
    const b = this.current;
    if (!b || b.kind !== 'draw' || pointer.id !== this.holder || !this.from) return;
    const dx = pointer.x - this.from.x;
    const dy = pointer.y - this.from.y;
    if (Math.hypot(dx, dy) < FORGE.drawPx) return;
    const off = this.game.now() - this.beat;
    if (off < -this.reach()) {
      // still far out: the stroke starts from here
      this.from = { x: pointer.x, y: pointer.y };
      return;
    }
    this.holder = null;
    this.land(drawScore(off, dx, dy, b.dir ?? 0), true, off);
  }

  release(pointer?: Phaser.Input.Pointer): void {
    if (this.holder === null || (pointer && pointer.id !== this.holder)) return;
    if (pointer) this.move(pointer);
    this.holder = null;
    const from = this.heldFrom;
    this.heldFrom = null;
    const b = this.current;
    if (!b || b.kind !== 'heavy' || from === null) return;
    const now = this.game.now();
    const off = now - this.beat;
    this.calmDown();
    // a tap long before the beat, or letting go of an early hold, is not a blow: the finisher waits again
    if (!heavyCounts(off, now - from, this.reach(), this.easy)) {
      if (this.finisher) this.beats[this.i] = Infinity;
      return;
    }
    this.land(heavyScore(off, now - from, this.easy), true, off);
  }

  freeze(): void {
    this.holder = this.heldFrom = null;
    this.fingers.clear();
    if (this.current && this.finisher) this.beats[this.i] = Infinity;
    this.calmDown();
  }

  resume(): void {
    if (!this.current) return;
    // a blow that was cut short starts again, and all after it move along
    const from = this.beat - this.lead(this.i);
    if (this.game.clock < from) return;
    const shift = this.game.clock - from;
    for (let j = this.i; j < this.beats.length; j++) this.beats[j] += shift;
    this.openAt += shift;
    if (this.cutAt !== Infinity) this.planCut();
    this.taps = 0;
  }

  /** How early a touch still counts as this blow. */
  private reach(): number {
    const gap = this.i ? this.beat - this.beats[this.i - 1] - blowEndMs(this.plan[this.i - 1]) : Infinity;
    return Math.min(this.lead(this.i) / 2, gap * 0.6);
  }

  // ---- time ----

  update(dt: number): void {
    const { game } = this;
    this.pop *= Math.exp(-dt / 90);
    this.pose();
    this.draw();
    const b = this.current;
    if (!b) return;
    if (game.clock >= this.cutAt) this.closeUp();
    if (this.waiting && !this.opened && game.clock >= this.openAt) this.openFinisher(b);
    if (this.live && this.told !== b.kind) this.teach(b);
    const late = game.clock - this.beat;
    if (late <= blowOkMs(b, this.easy)) return;
    if (b.kind === 'rush' && this.taps > 0) this.land(rushScore(this.taps), true, 1);
    else {
      const held = this.heldFrom !== null;
      this.holder = this.heldFrom = null;
      this.calmDown();
      this.land(0, held, late);
    }
  }

  private openFinisher(b: Blow): void {
    this.opened = true;
    this.told = null;
    this.teach(b);
    const resting = [...this.fingers].find(p => p.isDown);
    if (resting) this.begin(resting);
  }

  /** The call under the anvil while the finisher waits. */
  private makeCall(): Phaser.GameObjects.Container {
    const { game } = this;
    const words = txt(game, 0, 0, t('mini.finisher'), 48, INK.gold, { weight: 700, stroke: true });
    const w = Math.round(words.width + 96);
    const glow = lit(game, 'bar-bloom').setDisplaySize(w * 1.7, 250).setTint(BLOW_COLOR.heavy);
    const call = game.add.container(game.scale.width / 2, game.stage.anvilY + FORGE.finisherCallDy, [glow, plate(game, 0, 0, w, 108, 'gold'), words]).setDepth(LAYER.ring + 0.2).setVisible(false);
    game.stage.fx.pin(call);
    return call;
  }

  /** The first times a kind comes, one line says how. */
  private teach(b: Blow): void {
    this.told = b.kind;
    const known = readFlag(`blow.${b.kind}`);
    if (b.kind === 'tap') this.game.tell(this.i === 0 && !known && !this.game.tutorial ? t('mini.hit.help') : null);
    else if (!known || this.game.tutorial) {
      this.game.tell(t(`blow.${b.kind}.help`), BLOW_COLOR[b.kind]);
      this.hint?.destroy();
      this.hint = null;
    } else this.game.tell(null);
  }

  private closeUp(): void {
    this.cutAt = Infinity;
    const { game } = this;
    const { stage } = game;
    const blessed = this.streak >= 4 || (this.hits.length > 0 && this.hits.every(h => h === 1));
    const free = this.openAt - game.clock;
    const key = blessed ? CUTIN.goddess : CUTIN.hero;
    if (free < 420) return;
    sfx('cutin', 0, 0.5); // under the voice
    sfx(blessed ? 'voice-goddess' : 'voice-hero');
    stage.fire.surge(0.9);
    stage.fx.flash(stage.palette.hot, 0.5, 160);
    stage.fx.shake(8);
    cutIn(game, key, stage.anvilY - 330, stage.palette, t(blessed ? 'cut.goddess' : 'cut.hero'), Math.min(960, free + 120), LAYER.cutin);
  }

  // ---- the hero ----

  private spot(): { x: number; y: number } {
    return this.game.stage.metal.spot(this.plan[Math.min(this.i, this.plan.length - 1)].at);
  }

  private pose(): void {
    const { stage, clock } = this.game;
    const { hero, fx } = stage;
    // a new pose only when its time has come: a quick player never waits for one
    if (clock >= this.reboundAt) {
      this.reboundAt = Infinity;
      if (hero.pose === 'strike') {
        this.stand('rebound', this.hit);
        hero.kick(-0.02, -2);
      }
    }
    if (this.over || clock < this.downUntil) return;
    const at = this.spot();
    if (this.waiting && clock >= this.openAt - 900) {
      this.ready(at);
      return;
    }
    const near = Phaser.Math.Clamp(1 - (this.beat - clock) / this.lead(this.i), 0, 1);
    if (this.heldFrom !== null) {
      const held = this.game.now() - this.heldFrom;
      const full = Math.min(1, held / FORGE.heavyHoldMs);
      // back in three jerks, further each time; the last when the hold is long enough
      const jerk = full >= 1 ? 3 : full >= 0.45 ? 2 : 1;
      // the last of them lifts it right up
      const lift = jerk === 3 ? 'top' : 'windup';
      this.stand(lift, at);
      if (jerk !== this.drawn) {
        this.drawn = jerk;
        hero.kick(jerk === 3 ? 0.03 : 0.03 + 0.02 * jerk, jerk === 3 ? 0 : 3);
        if (jerk === 3) {
          const h = hero.hand();
          fx.shockRing(h.x, h.y, 150, stage.palette.core, { life: 220 });
          fx.sparks(h.x, h.y, 12, stage.palette, { spread: 360, speed: 620 });
        }
      }
      // a small lean only: any more and his face and the hammer leave the screen
      const goal = jerk === 3 ? -1 - 2 * near : -1 - jerk - near;
      hero.lean += (goal - hero.lean) * 0.3;
      hero.y += 6 * Math.min(2, jerk);
      hero.tremble = 0.8 + full * 2.2 + (full >= 1 ? near * 2.6 : 0);
      fx.hold = 0.02 + 0.045 * near;
      const hand = hero.hand();
      if (Math.random() < 0.5) fx.gather(hand.x, hand.y, 2, stage.palette, 120 + 60 * near);
      if (full >= 1 && Math.random() < 0.07) this.bolt(hand.x, hand.y);
      const beatIn = 1 + 0.12 * Math.sin(clock / 34);
      this.heat.setPosition(hand.x, hand.y).setVisible(true).setAlpha(0.45 + 0.55 * full).setDisplaySize((90 + 130 * full + 90 * near) * beatIn, (90 + 130 * full + 90 * near) * beatIn);
      stage.fire.power = 0.6 + near * 0.7;
      return;
    }
    const wait = this.beat - clock > this.lead(this.i) + (this.i ? 900 : 250);
    const left = this.beat - clock;
    const rushing = this.plan[this.i]?.kind === 'rush' && this.taps > 0;
    const pose = wait ? 'idle' : rushing ? 'rebound' : left <= HALF_MS ? 'half' : near > 0.6 ? 'top' : 'windup';
    const was = hero.pose;
    hero.lean = pose === 'top' ? -3 * near : 0;
    this.stand(pose, at);
    if (pose === 'top' || pose === 'half' || pose === 'rebound') {
      hero.tremble = pose === 'top' ? (near - 0.55) * 4 : 0;
      return;
    }
    if (was !== pose && was !== 'top') hero.kick(-0.05, -3);
    // he leans back further as the ring closes
    hero.lean = wait ? 0 : -1.2 * near - 3 * near * near;
    hero.y -= wait ? 0 : 10 * near * near;
    // he rocks on his feet and heaves the hammer until the last moment
    const rock = Math.sin(clock / 210) * (1 - near * near);
    hero.lean += rock * 2.4;
    hero.x += rock * 9;
    hero.y += Math.abs(rock) * 9;
    if (!wait && near > 0.55) hero.tremble = (near - 0.55) * 4;
    else hero.tremble = 0;
  }

  /** The hammer up and still, breathing, until the finisher is pressed. */
  private ready(at: { x: number; y: number }): void {
    const { hero } = this.game.stage;
    const breath = Math.sin(this.game.clock / FORGE.finisherBreathMs);
    const was = hero.pose;
    hero.lean = -1.4 + breath * 0.6;
    hero.tremble = 0;
    this.stand('windup', at);
    hero.y += breath * 3;
    if (was !== 'windup' && was !== 'top') hero.kick(-0.05, -3);
  }

  /** How low he stands: level with the blow, and never so high that the raised hammer meets the banner. */
  private base(): number {
    return Math.max(this.game.stage.anvilY - 30, TOP_FOOT_MIN);
  }

  /** Where the face of a swing picture is, seen from its foot. */
  private face(pose: string): { x: number; y: number } | null {
    const at = SWING_FACES[pose as keyof typeof SWING_FACES];
    if (!at) return null;
    const p = FORGER[pose as keyof typeof SWING_FACES];
    const { size } = this.game.stage.hero;
    return { x: (at[0] - p.footX) * p.w * size, y: (at[1] - p.footY) * p.h * size };
  }

  /**
   * Stands him in a picture, for a blow on `at`. The blow itself is placed by the hammer's head (`swing`); every
   * other picture by his face, so the arms move and the man stays: the raised ones have it where `windup` does, the
   * ones on the way down and back up have it half way to the blow. A change of place is eased, never waited for.
   */
  private stand(pose: Parameters<Stage['hero']['set']>[0], at: { x: number; y: number }): void {
    const { hero } = this.game.stage;
    const from = this.face(hero.pose);
    const old = from && { x: hero.img.x + from.x, y: hero.img.y + from.y };
    const lifted = pose === 'windup' || pose === 'top';
    const between = pose === 'half' || pose === 'rebound';
    // where `windup` stands, so that the blow comes from straight behind it
    let x = at.x - hero.reach('strike').x;
    let y = this.base();
    const wind = this.face('windup')!;
    const own = this.face(pose);
    if (own && between) {
      const blow = this.face('strike')!;
      x = x + (wind.x + blow.x) / 2 - own.x;
      y = (y + wind.y + (at.y - 8 - hero.reach('strike').y) + blow.y) / 2 - own.y;
    } else if (own && pose === 'top') {
      const turn = Phaser.Math.DegToRad(hero.lean);
      const dx = wind.x - own.x;
      const dy = wind.y - own.y;
      x += dx * Math.cos(turn) - dy * Math.sin(turn);
      y += dx * Math.sin(turn) + dy * Math.cos(turn);
    }
    hero.x = x;
    hero.y = y;
    if (hero.pose === pose) return;
    // the arms going up and down is the drawing's own movement: nothing to ease
    const arms = lifted && (hero.pose === 'windup' || hero.pose === 'top');
    hero.set(pose, !old || !own);
    if (old && own && !arms) hero.easeFrom(old.x - x - own.x, old.y - y - own.y);
  }

  private charge(): void {
    sfx('charge');
    this.downUntil = 0;
  }

  private calmDown(): void {
    const { hero, fx, fire } = this.game.stage;
    this.heat.setVisible(false);
    this.drawn = 0;
    hero.tremble = 0;
    fx.hold = 0;
    fire.power = 0.5 + Math.min(0.5, this.streak * 0.08);
  }

  /** The hammer comes down on a point, now. */
  private swing(x: number, y: number, power: number, via = 1): void {
    const { hero, fx, palette } = this.game.stage;
    this.hit = { x, y };
    const was = hero.pose === 'windup' || hero.pose === 'top' ? hero.hand() : null;
    hero.tremble = 0;
    hero.handTo('strike', x, y - 8);
    // no lean, and little give: the head is at the end of a long arm, and must stay on the point
    hero.kick(0.012 + 0.012 * power, 0);
    const from: [number, number] = was ? [was.x, was.y] : [x - 230, y - 420];
    // over his head and down
    fx.smear(from, [x + 40 * via, Math.min(from[1], y - 330) - 90], [x + 4, y - 26], 80 + 60 * power, palette, 130 + 40 * power);
    this.reboundAt = this.game.clock + IMPACT_MS;
    this.downUntil = this.game.clock + DOWN_MS + 60 * power;
  }

  // ---- landing ----

  /** One of the quick ones. */
  private quick(): void {
    const { stage } = this.game;
    const { x, y } = this.spot();
    const dx = [-18, 14, -6, 22, 0][this.taps % 5];
    this.swing(x + dx, y, 0.15);
    this.reboundAt = this.game.clock + QUICK_IMPACT_MS;
    this.downUntil = this.game.clock + 200;
    this.pop = 1;
    stage.fx.impact(x + dx, y, { power: 0.32 + this.taps * 0.07, palette: stage.palette });
    stage.metal.hit(this.plan[this.i].at + dx / 200, 0.05, true);
    sfx('hammer', this.taps);
  }

  private land(score: Score, swung: boolean, offset: number): void {
    const { game } = this;
    const { stage } = game;
    const { fx, metal, palette } = stage;
    const b = this.plan[this.i];
    const last = this.finisher;
    const { x, y } = this.spot();
    // the words for this blow take the place of the last one's
    game.hush();
    this.hits.push(score);
    this.streak = score === 1 ? this.streak + 1 : 0;
    this.taps = 0;
    this.holder = this.heldFrom = null;
    this.pop = 1;
    burst(game, last ? 'final' : b.kind, score, x, y, this.target(this.i, x), LAYER.ring, b.dir, fx.calm);
    if (score > 0) {
      writeFlag(`blow.${b.kind}`, '1');
      const perfect = score === 1;
      const heavy = b.kind === 'heavy';
      const power = (perfect ? 0.95 : 0.5) + (last ? 0.75 : heavy ? 0.35 : b.kind === 'rush' ? 0.2 : 0) + Math.min(0.2, this.streak * 0.04);
      this.swing(x, y, power);
      if (b.kind === 'draw') this.slash(b, x, y);
      const share = 0.9 / this.plan.length;
      metal.hit(b.at, share * (perfect ? 1 : 0.75) * (heavy ? 1.3 : 1), true);
      fx.impact(x, y, { power, palette, debris: heavy, ink: perfect && b.kind !== 'rush' ? stage.ink : undefined });
      stage.fire.surge(perfect ? 0.45 + power * 0.25 : 0.2);
      if (heavy) sfx('impact');
      else if (b.kind === 'draw') sfx('slash');
      sfx('hammer', this.streak);
      if (perfect) fx.frames(ENERGY_FX, x, y - 18, { size: 170 + 130 * power, grow: 0.7, life: 260, color: palette.hot, add: true });
      if (this.streak >= 3) for (let n = 0; n < Math.min(3, this.streak - 2); n++) this.bolt(x, y);
      this.say(perfect ? 'mini.perfect' : 'mini.ok', perfect ? INK.gold : INK.cream, perfect ? 78 : 58);
      if (this.streak > 1) game.shout(t('mini.streak', { n: this.streak }), INK.white, { y: stage.anvilY - 226, size: 38 });
    } else {
      this.miss(b, x, y, swung, offset);
    }
    this.i++;
    this.calmDown();
    if (this.i >= this.plan.length) this.finish(score, x, y);
  }

  private say(key: string, color: string, size: number): void {
    this.game.shout(t(key), color, { size });
  }

  private bolt(x: number, y: number): void {
    const a = -Math.PI * (0.15 + Math.random() * 0.7);
    const r = 220 + Math.random() * 180;
    this.game.stage.fx.lightning(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r, this.game.stage.palette, { life: 200, width: 7 });
  }

  /** A stroke of light along the arrow. */
  private slash(b: Blow, x: number, y: number): void {
    const { fx, palette } = this.game.stage;
    const a = Phaser.Math.DegToRad(b.dir ?? 0);
    const [cx, cy] = [Math.cos(a), Math.sin(a)];
    fx.smear([x - cx * 330, y - cy * 330 + 30], [x, y - 46], [x + cx * 380, y + cy * 380], 74, palette, 240);
    fx.sparks(x, y, 26, palette, { angle: b.dir ?? 0, spread: 26, speed: 2100, size: 0.8, gravity: 900 });
  }

  private miss(b: Blow, x: number, y: number, swung: boolean, offset: number): void {
    const { game } = this;
    const { stage } = game;
    if (swung) {
      // it glances off
      this.swing(x + (offset < 0 ? 46 : -46), y, 0.2, -1);
      stage.hero.kick(-0.06, -9);
      stage.fx.hitStop(40);
      stage.fx.shake(5);
      stage.fx.sparks(x, y, 9, DULL, { angle: offset < 0 ? -30 : -150, spread: 50, speed: 800 });
      stage.fx.puffs(x, y, 3, 0x6a5f5a, { size: 0.5, life: 420 });
      sfx('clang');
    } else {
      stage.fx.puffs(x, y - 6, 4, 0x6a5f5a, { width: 40, up: 130, out: 60, size: 0.6 });
      this.reboundAt = Infinity;
      stage.hero.y = this.base();
      stage.hero.set('fail', true).kick(-0.04, 4);
      this.downUntil = game.clock + 330;
    }
    stage.metal.hit(b.at, 0.05, false);
    this.say('mini.miss', INK.red, 62);
    if (swung) game.shout(t(offset < 0 ? 'mini.early' : 'mini.late'), INK.cream, { y: stage.anvilY - 250, size: 36 });
    if (game.rules.mercy && !this.mercyShown) {
      this.mercyShown = true;
      stage.fx.shockRing(x, y, 260, 0xffe9a0, { life: 500 });
      stage.fx.embers(x, y, 14, { core: 0xffffff, hot: 0xfff0a8, mid: 0xffc94a, deep: 0 }, 70, 300);
      game.shout(`✦ ${t('mini.mercy')}`, INK.gold, { y: stage.anvilY - 420, size: 42, hold: 620 });
    }
  }

  private finish(score: Score, x: number, y: number): void {
    const { game } = this;
    const { stage } = game;
    this.over = true;
    game.tell(null);
    this.hint?.destroy();
    this.hint = null;
    stage.metal.finish();
    if (score > 0) {
      stage.fx.slow(0.35, 420);
      stage.fx.shockRing(x, y, 620, stage.palette.core, { squash: 0.42, life: 620 });
      for (let n = 0; n < (score === 1 ? 5 : 2); n++) this.bolt(x, y);
      stage.fx.embers(x, y - 10, score === 1 ? 40 : 16, stage.palette, 220, 760);
      stage.fire.surge(1);
    }
    game.after(420, () => stage.metal.sweep());
    game.after(820, this.done);
  }

  // ---- drawing ----

  /** How big a blow's seal is. The last is the greatest that the screen has room for. */
  private target(j: number, x: number): number {
    if (j < this.plan.length - 1) return TARGET_R * (this.plan[j].kind === 'heavy' ? 1.18 : 1);
    return Math.min(TARGET_R * 1.15, (this.game.scale.width - x - 6) / FINAL_REACH);
  }

  private draw(): void {
    const { game } = this;
    this.word.setVisible(false);
    this.seals.forEach(s => s.hide());
    const open = this.open;
    this.call.setVisible(open).setScale(1 + 0.03 * Math.sin(game.clock / (FORGE.finisherBreathMs / 2)));
    if (!this.over) {
      for (let j = this.i; j <= Math.min(this.i + 1, this.plan.length - 1); j++) {
        const left = this.beats[j] - game.clock;
        const waits = this.beats[j] === Infinity;
        /** Time until its ring is there. */
        const until = waits ? this.openAt - game.clock : left - this.lead(j);
        if (j === this.i && open) this.ring(j, this.lead(j), 1, Math.sin(game.clock / FORGE.finisherBreathMs));
        else if (!waits && until <= 0) this.ring(j, left);
        else if (j === this.i && until < 420) this.ring(j, this.lead(j), 1 - Math.max(0, until) / 420);
      }
    }
    this.rail.update(this.plan, this.hits, this.over ? -1 : this.i, this.pop, game.clock);
  }

  /** `rising`: 0 to 1 while the seal comes up, before its ring starts. `breath`, -1 to 1: the finisher's ring standing still before the press. */
  private ring(j: number, left: number, rising?: number, breath?: number): void {
    const b = this.plan[j];
    const mine = j === this.i;
    const last = j === this.plan.length - 1;
    const { x, y } = this.game.stage.metal.spot(b.at);
    const target = this.target(j, x);
    const start = last ? (this.game.scale.width - x - 6) / FINAL_RING_REACH : START_R * (b.kind === 'heavy' ? 1.18 : 1) + target - TARGET_R;
    const lead = this.lead(j);
    const k = left / lead;
    const size = (ms: number) => Math.max(10, target + (start - target) * (ms / lead)) * (1 + 0.035 * (breath ?? 0));
    const near = rising === undefined && Math.abs(left) <= (b.kind === 'heavy' ? FORGE.heavyOkMs : b.kind === 'draw' ? FORGE.drawOkMs : FORGE.okMs);
    const rushing = b.kind === 'rush' && left < 0;
    this.seals[j % 2].show(b, last, {
      x, y, target, r: size(left), before: ms => size(Math.min(lead, left + ms)), k, near, mine,
      rising: breath === undefined ? rising : 1, waits: breath !== undefined,
      rest: rushing ? 1 + left / FORGE.rushMs : undefined, taps: this.taps, pop: mine && rushing ? this.pop : 0, clock: this.game.clock,
    });
    // one short order under the mark; it changes at the moment that counts
    if (mine) {
      const now = near && !rushing;
      this.word.setText(t(now ? `blow.${b.kind}.now` : `blow.${b.kind}`)).setColor(now ? INK.gold : INK.white).setScale(now ? 1.35 : 1)
        .setPosition(x, y + below(last ? 'final' : b.kind, target) + 12).setVisible(!rushing && breath === undefined && k < 0.95);
    }
  }

  /** The whole tune, blow by blow, close together where the beats are. */
  private makeRail(): Rail {
    const n = this.plan.length;
    const steps: number[] = this.plan.map((b, i) => (i === 0 ? 0 : b.gapMs < this.game.rules.ringMs * 0.7 ? 0.68 : i === n - 1 ? 1.25 : 1));
    const total = steps.reduce((a, b) => a + b, 0);
    const from = 172;
    const unit = Math.min(74, (655 - from) / total);
    let x = 415 - (unit * total) / 2;
    return new Rail(this.game, this.plan, steps.map(s => (x += s * unit)), 66);
  }

  end(): void {
    this.hint?.destroy();
    this.seals.forEach(s => s.box.destroy());
    this.rail.box.destroy();
    this.word.destroy();
    this.call.destroy();
    this.calmDown();
    this.heat.destroy();
  }
}
