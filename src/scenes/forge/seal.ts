import Phaser from 'phaser';
import type { Blow, BlowKind } from '../../core/minigame';
import { setKit, setPart, wearing } from '../../view/forgeSet';
import { mix } from '../../view/fx/palette';
import { BLOW_COLOR } from './blowIcon';
import { FORGE_FX, RING, SEAL, lit, piece, type Piece } from './forgeArt';

type Img = Phaser.GameObjects.Image;
const { DegToRad } = Phaser.Math;
const clamp = Phaser.Math.Clamp;
export type SealKind = BlowKind | 'final';

/** How far each seal's points reach, as parts of its target circle. */
const REACH: Record<SealKind, number> = { tap: 1.2, heavy: 1.2, draw: 1.75, rush: 1.7, final: 1.25 };
/** From this size down the ring is shown by its strong, near picture. */
const NEAR_FROM = 128;
const NEAR_FULL = 104;
/** The ring stood here this long ago. */
const TRAIL_MS = [45];

export interface SealLook {
  x: number;
  y: number;
  target: number;
  /** The closing ring now, and its size a time ago. */
  r: number;
  before: (ms: number) => number;
  /** 1 far out, 0 on the beat. */
  k: number;
  /** A press counts now. */
  near: boolean;
  /** The blow that counts, not the one after it. */
  mine: boolean;
  /** Not open yet: 0-1 how far it has come up. */
  rising?: number;
  /** The finisher stands waiting. */
  waits?: boolean;
  /** The quick blows: the part of the time that is left, and the taps so far. */
  rest?: number;
  taps?: number;
  pop: number;
  clock: number;
}

/** A magic seal on the metal, and the ring of force that closes on it. */
export class Seal {
  readonly box: Phaser.GameObjects.Container;
  private shade: Img;
  private seal: Img;
  private gold: Img;
  /** The medal alight: press now. */
  private now: Img;
  private glyph: Img;
  private glyphLight: Img;
  private darts: Img[];
  private trail: Img[];
  private far: Img;
  private close: Img;
  private hot: Img;
  private time: Phaser.GameObjects.Graphics;
  private pips: Img[];
  /** The set's own plate under the mark, and its ring around the bright one. */
  private under: Img | null = null;
  private frame: Img | null = null;
  private frameInner = 1;
  private kind: SealKind | null = null;

  constructor(scene: Phaser.Scene, private depth: number, rushTaps: number) {
    this.shade = scene.add.image(0, 0, 'fx-dot').setTint(0x000000);
    this.seal = piece(scene, 'seal-tap');
    this.gold = lit(scene, 'seal-final-gold');
    this.now = lit(scene, 'seal-lit');
    this.darts = [0, 1, 2].map(() => lit(scene, 'dart'));
    this.glyph = piece(scene, 'glyph-tap');
    this.glyphLight = lit(scene, 'glyph-tap');
    this.trail = TRAIL_MS.map(() => lit(scene, 'ring-close'));
    this.far = piece(scene, 'ring-close');
    this.close = piece(scene, 'ring-close-near');
    this.hot = lit(scene, 'ring-hot');
    this.time = scene.add.graphics();
    this.pips = Array.from({ length: rushTaps }, () => piece(scene, 'gem-rush'));
    const set = wearing();
    if (set) {
      this.under = scene.add.image(0, 0, setPart(set, 'target'));
      this.frame = scene.add.image(0, 0, setPart(set, 'ring'));
      this.frameInner = setKit(set).ring.inner;
    }
    const own = (o: Img | null) => (o ? [o] : []);
    this.box = scene.add.container(0, 0, [this.shade, ...own(this.under), this.seal, this.gold, this.now, ...this.darts, this.glyph, this.glyphLight, ...this.trail, ...own(this.frame), this.far, this.close, this.hot, this.time, ...this.pips]).setVisible(false);
  }

  hide(): void {
    this.box.setVisible(false);
  }

  show(blow: Blow, last: boolean, at: SealLook): void {
    const kind: SealKind = last ? 'final' : blow.kind;
    if (kind !== this.kind) this.dress(kind);
    const { target, r, k, near, mine, pop, clock, rising = 1, rest } = at;
    const color = BLOW_COLOR[blow.kind];
    const rushing = rest !== undefined;
    const turn = kind === 'draw' ? blow.dir ?? 0 : 0;
    const hit = near && mine;
    const s = target / (last ? SEAL.final : SEAL.r);
    const come = clamp(1 - k, 0, 1);
    this.box.setVisible(true).setPosition(at.x, at.y).setDepth(this.depth + (mine ? 0.05 : 0)).setAlpha((mine ? 1 : 0.45) * rising);

    // the mark
    const size = s * (0.72 + 0.28 * rising) * (hit ? 1.06 : 1) * (rushing ? 1 + pop * 0.12 : 1);
    this.shade.setDisplaySize(target * 3.4, target * 3.4).setAlpha(mine ? 0.5 : 0.2);
    this.seal.setScale(size).setAngle(turn + (rushing ? (clock / 3.2) % 360 : 0));
    this.now.setVisible(hit || rushing).setScale(size).setTint(mix(color, 0xffffff, 0.25)).setAlpha(rushing ? 0.35 + 0.5 * pop : 0.9);
    this.gold.setVisible(last).setScale(size).setAngle(this.seal.angle).setAlpha(at.waits ? 0.22 + 0.2 * Math.sin(clock / 190) : hit ? 1 : come ** 3 * 0.8);
    const g = (target / SEAL.r) * (1 + pop * 0.24 + (hit ? 0.16 : 0.05 * Math.sin(clock / 150))) * (last ? 0.96 : 1);
    this.glyph.setScale(g).setAngle(turn);
    this.glyphLight.setScale(g).setAngle(turn).setAlpha(hit ? 0.95 : 0.12 + 0.3 * come ** 2);
    this.darts.forEach((d, i) => {
      const run = (clock / 620 + i / 3) % 1;
      const far = target * (0.95 + run * 1.15);
      d.setVisible(kind === 'draw' && mine).setPosition(Math.cos(DegToRad(turn)) * far, Math.sin(DegToRad(turn)) * far).setAngle(turn).setScale(0.75 + run * 0.35).setAlpha(Math.sin(run * Math.PI) * (0.5 + 0.5 * come));
    });

    // the ring that closes on it
    const ringed = !rushing && rising >= 1;
    // the next blow's ring stays faint, so that only one is seen to close
    const strong = mine ? clamp(0.7 + 0.6 * come, 0, 1) : 0.4;
    const near01 = clamp((NEAR_FROM - r) / (NEAR_FROM - NEAR_FULL), 0, 1);
    this.far.setVisible(ringed && near01 < 1).setScale(r / RING.far).setAlpha(strong * (1 - near01));
    this.close.setVisible((ringed && near01 > 0) || rushing).setScale(r / RING.near).setAlpha(strong * near01);
    // the set's ring rides around the bright one, which stays what is aimed with
    this.frame?.setVisible(ringed && mine).setScale((r + 3) / this.frameInner).setAlpha(strong * (0.55 + 0.45 * near01));
    this.under?.setScale((target * 2.5 * (0.8 + 0.2 * rising) * (hit ? 1.05 : 1)) / 280);
    this.trail.forEach((t, i) => {
      const old = at.before(TRAIL_MS[i]);
      t.setVisible(ringed && mine && !at.waits).setScale(old / RING.far).setAlpha(0.22 * strong);
    });
    // white fire while a press counts; before that it only warms up
    this.hot.setVisible(ringed && mine && (hit || come > 0.5)).setScale(r / RING.near).setTint(hit ? 0xffffff : color).setAlpha(hit ? 1 : (come - 0.5) * 0.9);

    this.time.clear().setVisible(rushing);
    this.pips.forEach(p => p.setVisible(rushing));
    if (rest !== undefined) this.hurry(target, rest, at.taps ?? 0, pop, clock, color);
    if (at.waits) {
      // the mark on the metal beats
      const beat = (clock / 900) % 1;
      this.hot.setVisible(true).setScale((target * (1 + 0.75 * beat)) / RING.near).setTint(mix(color, 0xffffff, 0.4)).setAlpha((1 - beat) * 0.9);
    }
  }

  /** The quick ones: a storm around the seal, and an arc of light that burns away with the time. */
  private hurry(target: number, rest: number, taps: number, pop: number, clock: number, color: number): void {
    const r = target + 26 + pop * 10;
    this.close.setScale((r - 4) / RING.near).setAngle((clock / 1.7) % 360).setAlpha(0.75);
    const from = -Math.PI / 2;
    const to = from + Math.PI * 2 * clamp(rest, 0, 1);
    const g = this.time;
    for (const [w, c, a] of [[24, 0x140805, 0.8], [15, color, 1], [6, 0xffffff, 1]] as const) g.lineStyle(w, c, a).beginPath().arc(0, 0, r + 16, from, to).strokePath();
    for (const [size, c] of [[17, color], [9, 0xffffff]] as const) g.fillStyle(c).fillCircle(Math.cos(to) * (r + 16), Math.sin(to) * (r + 16), size * (1 + 0.15 * Math.sin(clock / 30)));
    this.pips.forEach((p, n) => {
      const on = n < taps;
      p.setPosition((n - (this.pips.length - 1) / 2) * 42, target + 74).setTint(on ? 0xffffff : 0x54485c).setScale(on ? 0.78 + (n === taps - 1 ? pop * 0.5 : 0) : 0.62);
    });
  }

  private dress(kind: SealKind): void {
    this.kind = kind;
    this.seal.setFrame(`seal-${kind}`);
    for (const it of [this.glyph, this.glyphLight]) it.setFrame(`glyph-${kind}`);
  }
}

/** How far below its middle a seal's words are clear of it. */
export const below = (kind: SealKind, target: number): number => target * REACH[kind] * (kind === 'draw' ? 0.8 : 1) + 18;

/** What a press does to the seal: it bursts, it breaks up, or it cracks and falls. All of it takes itself away. */
export function burst(scene: Phaser.Scene, kind: SealKind, score: number, x: number, y: number, target: number, depth: number, dir = 0, calm = false): void {
  const color = kind === 'final' ? 0xffa040 : BLOW_COLOR[kind];
  const s = target / (kind === 'final' ? SEAL.final : SEAL.r);
  const turn = kind === 'draw' ? dir : 0;
  const go = (it: Img, d: number, to: object, duration: number, ease = 'Cubic.easeOut', delay = 0) => {
    it.setDepth(depth + d);
    scene.tweens.add({ targets: it, ...to, duration, ease, delay, onComplete: () => it.destroy() });
  };
  const fly = (n: number, tint: number, far: number, life: number) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + Math.random() * 0.7) / n) * Math.PI * 2;
      const d = far * (0.55 + Math.random() * 0.6);
      const from = target * (0.8 + Math.random() * 0.3);
      const bit = (score ? lit : piece)(scene, `splinter-${1 + (i % 3)}` as Piece, x + Math.cos(a) * from, y + Math.sin(a) * from);
      bit.setTint(i % 3 ? tint : mix(tint, 0xffffff, 0.6)).setRotation(a).setScale((0.75 + Math.random() * 0.55) * (score === 1 ? 1.15 : 0.85));
      go(bit, 0.3, { x: x + Math.cos(a) * (from + d), y: y + Math.sin(a) * (from + d) + (score ? 30 : 110), rotation: a + (Math.random() - 0.5) * 5, scale: 0.15, alpha: 0 }, life * (0.75 + Math.random() * 0.5), score ? 'Quart.easeOut' : 'Quad.easeIn');
    }
  };
  if (score === 1) {
    const great = kind === 'final' ? 1.35 : 1;
    go(lit(scene, kind === 'final' ? 'seal-final-gold' : `seal-${kind}`, x, y).setScale(s).setAngle(turn), 0.2, { scale: s * 1.75, alpha: 0 }, 300 * great);
    go(lit(scene, kind === 'final' ? 'runes-great' : 'runes', x, y).setScale(s).setTint(mix(color, 0xffffff, 0.35)), 0.21, { scale: s * 2.5, angle: calm ? 0 : 110, alpha: 0 }, 460 * great);
    go(lit(scene, 'ring-hot', x, y).setScale(target / RING.near), 0.22, { scale: (target / RING.near) * 2.9, alpha: 0 }, 330 * great);
    go(lit(scene, 'ring-close-near', x, y).setScale(target / RING.near).setAngle(turn), 0.21, { scale: (target / RING.near) * 2.2, angle: turn + (calm || kind === 'draw' ? 0 : 60), alpha: 0 }, 420 * great, 'Cubic.easeOut', 40);
    go(lit(scene, 'flare', x, y).setScale(0.6).setTint(mix(color, 0xffffff, 0.5)), 0.23, { scale: 2 * great, angle: calm ? 0 : 35, alpha: 0 }, 300 * great);
    fly(kind === 'final' ? 20 : 12, color, 190 * great, 560);
  } else if (score) {
    go(lit(scene, `seal-${kind}`, x, y).setScale(s).setAngle(turn).setAlpha(0.8), 0.2, { scale: s * 1.25, alpha: 0 }, 220);
    go(lit(scene, 'ring-close-near', x, y).setScale(target / RING.near).setAngle(turn).setAlpha(0.7), 0.21, { scale: (target / RING.near) * 1.5, alpha: 0 }, 260);
    fly(5, color, 100, 380);
  } else {
    const dead = 0x8d8492;
    const seal = piece(scene, `seal-${kind}`, x, y).setScale(s).setAngle(turn).setTint(dead);
    const crack = piece(scene, 'crack', x, y).setScale(s * 0.7);
    if (!calm) for (const it of [seal, crack]) scene.tweens.add({ targets: it, x: x + 7, duration: 36, yoyo: true, repeat: 2 });
    scene.tweens.add({ targets: crack, scale: s * 1.1, duration: 90, ease: 'Quad.easeOut' });
    for (const [it, d] of [[seal, 0.1], [crack, 0.12]] as const) go(it, d, { y: y + 46, alpha: 0, angle: it.angle + (calm ? 0 : 7) }, 340, 'Quad.easeIn', 190);
    scene.time.delayedCall(190, () => fly(7, dead, 60, 460));
  }
}

const GEM_R = 30;

/** The whole tune as gems set in a rail, one for each blow. */
export class Rail {
  readonly box: Phaser.GameObjects.Container;
  private gems: { gem: Img; light: Img; size: number; x: number }[];

  constructor(scene: Phaser.Scene, plan: Blow[], xs: number[], private y: number) {
    const last = plan.length - 1;
    const x0 = xs[0] - 58;
    const x1 = xs[last] + 62;
    const rail = scene.add.nineslice((x0 + x1) / 2, y, FORGE_FX, 'rail', x1 - x0, 92, 46, 46);
    const halos: Img[] = [];
    this.gems = plan.map((b, i) => {
      const light = lit(scene, 'halo', xs[i], y);
      halos.push(light);
      return { gem: piece(scene, `gem-${b.kind}`, xs[i], y).setAngle(b.kind === 'draw' ? b.dir ?? 0 : 0), light, size: i === last ? 28 : 22, x: xs[i] };
    });
    this.box = scene.add.container(0, 0, [rail, ...halos, ...this.gems.map(g => g.gem)]);
  }

  update(plan: Blow[], hits: readonly number[], now: number, pop: number, clock: number): void {
    this.gems.forEach(({ gem, light, size }, i) => {
      const score = hits[i];
      const mine = i === now;
      const fresh = i === hits.length - 1 ? pop : 0;
      gem.setScale((size / GEM_R) * (mine ? 1.22 + Math.sin(clock / 110) * 0.07 : 1) * (1 + fresh * 0.6)).setY(this.y - fresh * 5);
      const color = BLOW_COLOR[plan[i].kind];
      if (score === undefined) {
        gem.setTint(mine ? 0xffffff : 0xb4a6b4);
        light.setTint(color).setScale(0.95).setAlpha(mine ? 0.8 + 0.2 * Math.sin(clock / 110) : 0);
      } else if (score) {
        gem.setTint(score === 1 ? 0xffffff : 0xb08a68);
        light.setTint(score === 1 ? 0xffd060 : 0x8a5a30).setScale(0.8 + fresh * 0.9).setAlpha(score === 1 ? 0.85 : 0.25 + fresh * 0.5);
      } else {
        if (gem.frame.name !== 'gem-lost') gem.setFrame('gem-lost').setAngle(0);
        gem.setTint(0xffffff);
        light.setTint(0xff4030).setScale(0.8).setAlpha(fresh * 0.9);
      }
    });
  }
}
