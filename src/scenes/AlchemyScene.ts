import Phaser from 'phaser';
import { alchemyOpen, castScore, mix } from '../core/alchemy';
import { ALCHEMY } from '../core/config';
import { MATERIALS, RECIPES } from '../core/data';
import { t } from '../i18n';
import { act, getState } from '../store';
import {
  DOT_HIT, type Point, advance, castBlock, hasMixed, near, nextShape, pickable, runes, toggle, unseenRiddles,
} from '../view/alchemyView';
import { ALCHEMY_POSE_KEYS, GODDESS_POSE_KEYS, TIER_COLOR, art, fit, lazyArt, matKeys } from '../view/art';
import { craftSwitch, newDot } from '../view/craftSwitch';
import { readFlag, seenRiddles, writeFlag } from '../view/flags';
import type { Actor } from '../view/fx/Actor';
import { Fx } from '../view/fx/Fx';
import type { Palette } from '../view/fx/palette';
import { type ScrollList, scrollList } from '../view/list';
import { NAV_HEIGHT, bottomNav } from '../view/nav';
import { music, sfx } from '../view/sound';
import { C, DEPTH, INK, button, calm, coinBar, drawPanel, fitText, goddessPopup, onShutdown, tappable, toast, txt } from '../view/ui';
import { LivingCircle, RUNE } from './alchemy/circle';
import { paletteFor } from './alchemy/element';
import { alchemyHero, type CasterPose, lunge } from './alchemy/hero';

/** What lies in the circle; kept while the game is open. */
export const table: { ids: string[] } = { ids: [] };

export const SMOKE_INK = { gold: INK.gold, purple: '#d3a6ff', black: '#d5cdd8' } as const;
export const SMOKE_COLOR = { gold: 0xffc93a, purple: 0x9b5cff, black: 0x17121c } as const;
export { RUNE };

/** The room with the middle of the stone table at (360, y). */
export function tableRoom(scene: Phaser.Scene, y: number, dim = 0): void {
  const { width, height } = scene.scale;
  scene.add.rectangle(width / 2, height / 2, width, height, C.ink);
  const room = scene.add.image(width / 2, y, art('bg-alchemy')).setOrigin(0.5, 990 / 1280);
  room.setScale(width / room.width);
  // on a tall screen the floor fades out instead of ending in a line
  const floor = y + room.displayHeight * (1 - 990 / 1280);
  if (floor < height) scene.add.graphics().fillGradientStyle(C.ink, C.ink, C.ink, C.ink, 0, 0, 1, 1).fillRect(0, floor - 220, width, 221);
  if (dim > 0) scene.add.rectangle(width / 2, height / 2, width, height, C.ink, dim);
}

interface Trace {
  dots: Point[];
  reached: number;
  /** When the finger took the first rune; 0 before that. */
  began: number;
  finger: number | null;
  last: Point;
  g: Phaser.GameObjects.Graphics;
  layer: Phaser.GameObjects.Container;
  labels: Phaser.GameObjects.Text[];
  line: Phaser.GameObjects.Text;
  palette: Palette;
  ring: LivingCircle;
  hero: Actor<CasterPose>;
  stop: Phaser.GameObjects.GameObject;
  /** When each rune was taken, for its punch. */
  hit: number[];
  emberAt: number;
}

let lastShape = -1;

export class AlchemyScene extends Phaser.Scene {
  private body!: Phaser.GameObjects.Container;
  private list: ScrollList | null = null;
  private scroll = 0;
  private trace: Trace | null = null;
  /** Set once the cast has ended, so `mix` is called once only. */
  private cast = false;
  private fx!: Fx;
  private circle!: LivingCircle;
  /** Ingredients still in the air: their socket stays empty until they land. */
  private flying = new Set<string>();
  private icons = new Map<string, Phaser.GameObjects.Image>();
  /** The figure and circle of a trace that has just ended, still moving while the last blow is seen. */
  private ending: Trace | null = null;
  private clock = 0;

  constructor() {
    super('Alchemy');
  }

  preload(): void {
    lazyArt(this, ['bg-alchemy', ...ALCHEMY_POSE_KEYS, ...GODDESS_POSE_KEYS, ...matKeys([...pickable(getState()), ...table.ids])]);
  }

  create(): void {
    this.list = null;
    this.trace = null;
    this.cast = false;
    this.scroll = 0;
    this.ending = null;
    this.flying.clear();
    this.icons.clear();
    const s = getState();
    if (!alchemyOpen(s)) return void this.scene.start('Forge');
    music('forge');
    tableRoom(this, this.layout().cy + 10, 0.12);
    this.circle = new LivingCircle(this, 360, this.layout().cy);
    this.fx = new Fx(this, DEPTH.popup + 5, DEPTH.popup - 5);
    coinBar(this, t('title.alchemy'));
    bottomNav(this, 'forge');
    craftSwitch(this, 'alchemy');
    this.body = this.add.container();
    this.draw();
    this.listen();
    onShutdown(this, () => (this.trace = null));

    if (!readFlag('alchemy.intro') && !hasMixed(s)) {
      writeFlag('alchemy.intro', '1');
      goddessPopup(this, 'bless', t('alch.intro.title'), t('alch.intro'), () => {});
    }
  }

  private layout() {
    const { height } = this.scale;
    const extra = height - 1280;
    const castY = height - NAV_HEIGHT - 62;
    return { cy: 430 + extra * 0.35, picker: 600 + extra * 0.5, castY, reasonY: castY - 90, listBottom: castY - 122 };
  }

  private draw(): void {
    this.circle.power = table.ids.length;
    this.circle.color = paletteFor(table.ids).hot;
    this.icons.clear();
    this.scroll = this.list?.offset() ?? this.scroll;
    this.list?.destroy();
    this.list = null;
    this.body.removeAll(true);
    this.drawTop();
    this.drawCircle();
    this.drawPicker();
    this.drawCast();
  }

  private drawTop(): void {
    const s = getState();
    const count = txt(this, 160, 246, t('alch.found', { n: s.alchemy.found.length, max: RECIPES.length }), 28, INK.cream, { weight: 600, stroke: true });
    const book = button(this, 566, 246, 260, t('alch.notebook'), () => this.scene.start('Notebook'), { h: 88, size: 30, style: 'wood' });
    this.body.add([count, book]);
    if (unseenRiddles(s, seenRiddles()).length) this.body.add(newDot(this, 690, 208));
  }

  private drawCircle(): void {
    const s = getState();
    const { cy } = this.layout();
    this.spots(cy).forEach(({ x, y }, i) => {
      const id = table.ids[i];
      const have = id ? (s.materials[id] ?? 0) : 0;
      const g = this.add.graphics();
      g.fillStyle(0x0d0918, id ? 0.9 : 0.66).fillCircle(0, 0, 66);
      g.lineStyle(id ? 6 : 4, id ? (have ? tierColor(id) : C.red) : RUNE, id ? 1 : 0.75).strokeCircle(0, 0, 66);
      const slot = this.add.container(x, y, [g]);
      if (id) {
        const icon = fit(this.add.image(0, 0, art(`mat-${id}`)), 96, 92).setAlpha(have ? 1 : 0.35).setVisible(!this.flying.has(id));
        this.icons.set(id, icon);
        slot.add(icon);
        slot.add(fitText(txt(this, 0, 82, have ? t(`mat.${id}`) : t('alch.slot.none', { name: t(`mat.${id}`) }), 26, have ? INK.cream : INK.red, { weight: 600, stroke: true }), 200));
        // the name under the socket is part of the target
        tappable(slot, 152, 196, () => {
          table.ids = table.ids.filter(x => x !== id);
          this.draw();
        });
      } else slot.add(txt(this, 0, -2, '+', 64, '#9fe8ff'));
      this.body.add(slot);
    });
  }

  private spots(cy: number): Point[] {
    return [{ x: 360, y: cy - 80 }, { x: 178, y: cy + 50 }, { x: 542, y: cy + 50 }];
  }

  /** The ingredient leaps from its tile into its socket, drawing back first, and lands with a pulse. */
  private fly(id: string, from: Point): void {
    const to = this.spots(this.layout().cy)[table.ids.indexOf(id)];
    if (calm() || !to) return;
    const p = paletteFor([id]);
    const color = paletteFor(table.ids).hot;
    this.flying.add(id);
    this.icons.get(id)?.setVisible(false);
    const pic = fit(this.add.image(0, 0, art(`mat-${id}`)), 110);
    const flyer = this.add.container(from.x, from.y, [
      this.add.image(0, 0, 'fx-dot').setDisplaySize(190, 190).setTint(color).setAlpha(0.8).setBlendMode('ADD'),
      pic,
    ]).setDepth(DEPTH.bar - 1);
    const via = { x: (from.x + to.x) / 2 + (to.x - from.x) * 0.2, y: Math.min(from.y, to.y) - 230 };
    let last = from;
    this.tweens.addCounter({
      from: 0, to: 1, duration: 380,
      onUpdate: tween => {
        const t01 = tween.getValue() ?? 0;
        // drawn back and swollen, then thrown, faster all the way
        const back = t01 < 0.22 ? Math.sin((t01 / 0.22) * Math.PI) : 0;
        const k = t01 < 0.22 ? 0 : ((t01 - 0.22) / 0.78) ** 1.7;
        const at = (n: 'x' | 'y') => (1 - k) ** 2 * from[n] + 2 * k * (1 - k) * via[n] + k * k * to[n];
        const here = { x: at('x'), y: at('y') + back * 26 };
        const dx = here.x - last.x;
        const dy = here.y - last.y;
        const speed = Math.hypot(dx, dy);
        const stretch = Math.min(0.7, speed / 130);
        flyer.setPosition(here.x, here.y).setRotation(speed > 2 ? Math.atan2(dy, dx) : 0).setScale(1 + back * 0.3 + stretch, 1 + back * 0.3 - stretch * 0.5);
        pic.setRotation(-flyer.rotation + t01 * 5);
        if (speed > 6) this.fx.smear([last.x - dx, last.y - dy], [last.x, last.y], [here.x, here.y], 62, paletteFor(table.ids), 170);
        this.fx.sparks(here.x, here.y, 2, paletteFor(table.ids), { spread: 360, speed: 300, gravity: 500, size: 0.4, life: 300 });
        last = here;
      },
      onComplete: () => {
        flyer.destroy();
        this.flying.delete(id);
        if (this.trace || this.cast || !table.ids.includes(id)) return;
        const icon = this.icons.get(id);
        const socket = icon?.parentContainer;
        if (icon && socket) {
          icon.setVisible(true);
          this.tweens.add({ targets: socket, scale: { from: 1.4, to: 1 }, duration: 330, ease: 'Back.easeOut', easeParams: [3.4] });
        }
        this.circle.flare(0.9);
        this.fx.shockRing(to.x, to.y, 250, paletteFor(table.ids).hot, { life: 340 });
        this.fx.shockRing(360, this.layout().cy, 640, p.hot, { squash: 0.48, life: 360, from: 180, alpha: 0.6 });
        this.fx.sparks(to.x, to.y, 22, paletteFor(table.ids), { spread: 360, speed: 900, gravity: 1400, size: 0.5 });
        this.fx.shake(5);
        sfx('loot', Math.min(3, table.ids.length - 1));
      },
    });
  }

  private drawPicker(): void {
    const s = getState();
    const { picker, listBottom } = this.layout();
    const { width, height } = this.scale;
    const bg = this.add.graphics();
    bg.fillStyle(C.woodDark, 0.97).fillRect(0, picker, width, height - NAV_HEIGHT - picker);
    bg.fillStyle(C.gold).fillRect(0, picker, width, 3);
    this.body.add(bg);

    const owned = pickable(s);
    if (!owned.length) {
      const y = (picker + listBottom) / 2;
      this.body.add([
        txt(this, 360, y - 50, t('alch.empty'), 32, INK.dim, { wrap: 620 }),
        button(this, 360, y + 56, 380, t('alch.empty.go'), () => this.scene.start('Stock', { tab: 1 })),
      ]);
      return;
    }
    const list = scrollList(this, 8, picker + 10, 704, listBottom - picker - 10, 0, C.woodDark);
    this.list = list;
    // whole rows of names: what peeks under them is only the top of a picture
    const room = listBottom - picker - 10;
    const rows = Math.max(2, Math.floor(room / 162));
    const H = Phaser.Math.Clamp(Math.floor((room - 56) / rows) - 10, 156, 188);
    owned.forEach((id, i) => {
      const on = table.ids.includes(id);
      const g = this.add.graphics();
      drawPanel(g, 162, H, on ? 'light' : 'dark', 18);
      g.lineStyle(on ? 7 : 4, on ? C.goldLight : tierColor(id)).strokeRoundedRect(-81, -H / 2, 162, H, 18);
      const tile = this.add.container(95 + (i % 4) * 172, H / 2 + 2 + Math.floor(i / 4) * (H + 10), [
        g,
        this.add.image(0, -18, 'fx-dot').setDisplaySize(130, 130).setTint(tierColor(id)).setAlpha(0.3),
        fit(this.add.image(0, -18, art(`mat-${id}`)), 100, 84),
        fitText(txt(this, 0, 52, t(`mat.${id}`), 26, INK.cream, { weight: 600 }), 150),
        txt(this, 72, -H / 2 + 24, `${s.materials[id]}`, 28, INK.white, { weight: 700, stroke: true, origin: [1, 0.5] }),
      ]).setData('h', H + 4);
      tappable(tile, 162, H, () => {
        if (!list.inside()) return;
        const next = toggle(table.ids, id);
        if (next.full) return toast(this, t('alch.full', { n: ALCHEMY.maxParts }));
        const added = next.chosen.includes(id) && !table.ids.includes(id);
        const m = tile.getWorldTransformMatrix();
        const from = { x: m.tx, y: m.ty - 18 };
        table.ids = next.chosen;
        this.draw();
        if (added) this.fly(id, from);
      });
      list.content.add(tile);
    });
    list.fill(Math.ceil(owned.length / 4) * (H + 10), this.scroll);
  }

  private drawCast(): void {
    const s = getState();
    const { castY, reasonY } = this.layout();
    const block = castBlock(s, table.ids);
    if (block) {
      let line = t(`alch.block.${block.reason}`, { n: ALCHEMY.minParts, max: ALCHEMY.maxParts });
      let color: string = INK.cream;
      if (block.reason === 'missing') {
        line = t('alch.block.missing', { names: block.missing.map(id => t(`mat.${id}`)).join(' · ') });
        color = INK.red;
      } else if (block.reason === 'tried' && block.smoke) {
        line = t('alch.block.tried', { colour: t(`alch.smoke.${block.smoke}`) });
        color = SMOKE_INK[block.smoke];
      }
      const text = fitText(txt(this, 360, reasonY, line, 28, color, { weight: 600 }), 610);
      this.body.add(text);
      if (block.reason === 'tried' && block.smoke) {
        this.body.add(this.puff(360 - text.displayWidth / 2 - 34, reasonY, SMOKE_COLOR[block.smoke]));
      }
    } else {
      this.body.add(txt(this, 360, reasonY, t('alch.ready'), 28, INK.green, { weight: 600 }));
    }
    this.body.add(button(this, 360, castY, 480, t('alch.cast'), () => this.startTrace(), { h: 100, size: 40, enabled: !block }));
  }

  private puff(x: number, y: number, color: number): Phaser.GameObjects.Graphics {
    const g = this.add.graphics({ x, y });
    g.fillStyle(color).fillCircle(-8, 4, 12).fillCircle(8, 3, 11).fillCircle(0, -6, 14);
    g.lineStyle(2, 0xe8dcf0, 0.8).strokeCircle(0, -6, 14);
    return g;
  }

  // ---- the trace ----

  private startTrace(): void {
    if (this.trace || this.cast || castBlock(getState(), table.ids)) return;
    // the list behind must not move under the tracing finger
    this.scroll = this.list?.offset() ?? 0;
    this.list?.destroy();
    this.list = null;

    const { width, height } = this.scale;
    const shape = nextShape(lastShape, Math.random(), Math.random());
    lastShape = shape.index;
    const cy = height / 2 - 30;
    const dots = runes(shape, width / 2, cy);
    const palette = paletteFor(table.ids);

    const shade = this.add.rectangle(width / 2, height / 2, width, height, 0x070410, 0.96).setInteractive();
    const ring = new LivingCircle(this, width / 2, cy);
    ring.color = palette.hot;
    ring.root.setScale(1.15, 2.3).setAlpha(0.3);
    // as tall as the room under the circle and the lowest rune on his side allows, so he hides neither
    const lowest = Math.max(cy + 230, ...dots.filter(d => d.x < 290).map(d => d.y));
    const tall = Phaser.Math.Clamp(height - lowest - 40, 320, 460);
    const hero = alchemyHero(this, 'rune', tall, 0, tall * 0.27, height);
    hero.lightColor = palette.hot;
    lunge(this, hero, -280);
    const head = txt(this, width / 2, 76, t('alch.trace.title'), 44, INK.gold, { weight: 700 });
    const line = txt(this, width / 2, 148, t('alch.trace.help', { s: ALCHEMY.traceMs / 1000 }), 28, INK.cream, { wrap: 660 });
    const g = this.add.graphics();
    const labels = dots.map((d, i) => txt(this, d.x, d.y, String(i + 1), 40, INK.white, { weight: 700, stroke: true }));
    const stop = button(this, width / 2, height - 80, 320, t('alch.trace.cancel'), () => this.cancelTrace(), { style: 'wood' });
    const layer = this.add.container(0, 0, [shade, ring.root, hero.img, head, line, g, ...labels, stop]).setDepth(DEPTH.popup);
    for (const still of [head, line, stop]) this.fx.pin(still);
    this.trace = { dots, reached: 0, began: 0, finger: null, last: dots[0], g, layer, labels, line, palette, ring, hero, stop, hit: [], emberAt: 0 };
    this.paint();
  }

  /** A rune is taken: each one is a blow. */
  private punch(tr: Trace, i: number): void {
    const d = tr.dots[i];
    tr.hit[i] = performance.now();
    tr.ring.flare(0.7);
    tr.hero.kick(0.06, 3);
    this.fx.shockRing(d.x, d.y, 230, tr.palette.hot, { life: 260 });
    this.fx.sparks(d.x, d.y, 24, tr.palette, { spread: 360, speed: 1200, gravity: 1200, size: 0.6, life: 420 });
    this.fx.punch(d.x, d.y, 0.035);
    this.fx.shake(8);
    this.fx.hitStop(55);
  }

  private cancelTrace(): void {
    this.trace?.layer.destroy();
    this.trace = null;
    this.draw();
  }

  private listen(): void {
    const down = (p: Phaser.Input.Pointer) => {
      const tr = this.trace;
      if (!tr || tr.finger !== null || !near(p, tr.dots[0])) return;
      tr.finger = p.id;
      tr.began = performance.now();
      tr.reached = 1;
      tr.last = { x: p.x, y: p.y };
      this.punch(tr, 0);
      sfx('tap');
    };
    const move = (p: Phaser.Input.Pointer) => {
      const tr = this.trace;
      if (!tr || p.id !== tr.finger) return;
      const to = { x: p.x, y: p.y };
      const reached = advance(tr.dots, tr.reached, tr.last, to);
      tr.last = to;
      this.fx.sparks(p.x, p.y, 2, tr.palette, { spread: 220, speed: 520, gravity: 1500, size: 0.35, life: 280 });
      if (reached === tr.reached) return;
      for (let i = tr.reached; i < reached; i++) this.punch(tr, i);
      tr.reached = reached;
      sfx('loot', Math.min(3, reached - 1));
      if (reached === tr.dots.length) this.finish();
    };
    // lifting early spends nothing: the trace starts over
    const up = (p: Phaser.Input.Pointer) => {
      const tr = this.trace;
      if (!tr || p.id !== tr.finger) return;
      this.restartTrace('alch.trace.again');
    };
    const hidden = () => {
      if (document.hidden && this.trace?.finger != null) this.restartTrace('alch.trace.again');
    };
    this.input.on('pointerdown', down);
    this.input.on('pointermove', move);
    this.input.on('pointerup', up);
    this.input.on('pointerupoutside', up);
    document.addEventListener('visibilitychange', hidden);
    onShutdown(this, () => {
      this.input.off('pointerdown', down);
      this.input.off('pointermove', move);
      this.input.off('pointerup', up);
      this.input.off('pointerupoutside', up);
      document.removeEventListener('visibilitychange', hidden);
    });
  }

  private restartTrace(message: string): void {
    const tr = this.trace!;
    tr.finger = null;
    tr.began = 0;
    tr.reached = 0;
    tr.hit = [];
    tr.line.setText(t(message));
    this.paint();
  }

  update(_time: number, delta: number): void {
    this.clock += delta;
    const dt = this.fx.update(delta);
    this.circle.update(dt);
    // nothing on the table stands still
    let i = 0;
    for (const icon of this.icons.values()) icon.y = Math.sin(this.clock / 380 + i++ * 2.1) * 4;
    const tr = this.trace ?? this.ending;
    if (!tr) return;
    tr.hero.update(dt);
    tr.ring.update(dt);
    if (!this.trace) return;
    tr.ring.power = (tr.reached / tr.dots.length) * 3;
    this.paint();
    if (tr.reached && (tr.emberAt -= dt) <= 0) {
      tr.emberAt = 45;
      const k = Math.floor(Math.random() * tr.reached);
      const a = tr.dots[k];
      const b = k + 1 < tr.reached ? tr.dots[k + 1] : tr.finger !== null ? tr.last : a;
      const at = Math.random();
      this.fx.embers(a.x + (b.x - a.x) * at, a.y + (b.y - a.y) * at, 2, tr.palette, 8, 130);
    }
    if (tr.began && performance.now() - tr.began >= ALCHEMY.traceMs) this.finish();
  }

  private paint(): void {
    const tr = this.trace!;
    const { g, dots, reached, palette: p } = tr;
    const now = performance.now();
    g.clear();
    // the line burns: a wide dim heat, the flame, a white-hot thread, and tongues that lick upwards
    const burn = (points: Point[]) => {
      const beat = 1 + Math.sin(now / 47) * 0.09;
      for (const [w, color, alpha] of [[46, p.deep, 0.45], [28, p.mid, 0.7], [14, p.hot, 0.95], [5, p.core, 1]] as const) {
        g.lineStyle(w * beat, color, alpha);
        for (let i = 1; i < points.length; i++) g.lineBetween(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y);
        g.fillStyle(color, alpha);
        for (const q of points.slice(1)) g.fillCircle(q.x, q.y, (w * beat) / 2);
      }
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        const n = Math.floor(Math.hypot(b.x - a.x, b.y - a.y) / 24);
        for (let k = 0; k < n; k++) {
          const x = a.x + ((b.x - a.x) * (k + 0.5)) / n;
          const y = a.y + ((b.y - a.y) * (k + 0.5)) / n;
          const wave = Math.sin(now / 70 + k * 2.3 + i * 4);
          g.fillStyle(k % 2 ? p.hot : p.mid, 0.75).fillTriangle(x - 8, y, x + 8, y, x + wave * 9, y - 22 - wave * 12);
        }
      }
    };
    // the way to the next rune
    if (reached < dots.length) {
      const from = dots[Math.max(0, reached - 1)];
      const to = dots[Math.max(1, reached)];
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      const flow = (now / 14) % 34;
      g.fillStyle(C.goldLight, 0.75);
      for (let d = DOT_HIT + flow; d < length - DOT_HIT; d += 34) {
        g.fillCircle(from.x + ((to.x - from.x) * d) / length, from.y + ((to.y - from.y) * d) / length, 5);
      }
    }
    if (reached) burn([...dots.slice(0, reached), ...(tr.finger !== null ? [tr.last] : [])]);
    const pulse = 1 + Math.sin(now / 130) * 0.08;
    dots.forEach((d, i) => {
      const lit = i < reached;
      const next = i === reached;
      // swells past its size when taken, and falls back
      const since = tr.hit[i] ? (now - tr.hit[i]) / 260 : 1;
      const swell = since < 1 ? 1 + Math.sin(since * Math.PI * 1.5) * 0.4 * (1 - since) : 1;
      const r = 52 * (next ? pulse : swell);
      g.fillStyle(lit ? p.mid : next ? 0x6b4312 : 0x1c1634, 1).fillCircle(d.x, d.y, r);
      if (lit) g.fillStyle(p.hot, 0.55).fillCircle(d.x, d.y, r * 0.62);
      if (since < 0.45) g.fillStyle(0xffffff, 1 - since * 2).fillCircle(d.x, d.y, r);
      g.lineStyle(next ? 8 : 5, lit ? p.core : next ? C.goldLight : RUNE, lit || next ? 1 : 0.7).strokeCircle(d.x, d.y, r);
      tr.labels[i].setAlpha(lit || next ? 1 : 0.75).setScale(next ? pulse : swell);
    });
    const left = tr.began ? Math.max(0, 1 - (now - tr.began) / ALCHEMY.traceMs) : 1;
    g.fillStyle(0x000000, 0.6).fillRoundedRect(110, 196, 500, 22, 11);
    g.fillStyle(left > 0.3 ? C.goldLight : C.ember).fillRoundedRect(114, 200, Math.max(14, 492 * left), 14, 7);
  }

  /** The cast is over: spend and get, once, then show it. */
  private finish(): void {
    const tr = this.trace;
    if (!tr || this.cast) return;
    this.cast = true;
    const ids = [...table.ids];
    const score = castScore(tr.reached, performance.now() - tr.began);
    const before = getState().alchemy.riddles.length;
    let out: ReturnType<typeof mix> | undefined;
    act(s => (out = mix(s, ids, score)).state);
    const { state, ...result } = out!;
    // nothing was mixed: another tab used the ingredients. Draw the table as it is now
    if (!result.product && !result.smoke) return void this.scene.restart();
    // the last rune is seen lit
    tr.finger = null;
    this.paint();
    this.trace = null;
    // the spell goes off before the table is left
    this.ending = tr;
    (tr.stop as Phaser.GameObjects.Container).setVisible(false);
    tr.hero.set('cast', true);
    tr.hero.kick(-0.1, 6);
    tr.ring.flare(1.6);
    const mid = { x: this.scale.width / 2, y: this.scale.height / 2 - 30 };
    this.fx.shockRing(mid.x, mid.y, 900, tr.palette.hot, { life: 380 });
    this.fx.gather(mid.x, mid.y, 30, tr.palette, 420);
    this.fx.speedLines(mid.x, mid.y, tr.palette.hot, 260);
    this.fx.punch(mid.x, mid.y, 0.05);
    this.time.delayedCall(calm() ? 0 : 320, () => this.scene.start('AlchemyResult', { ids, ...result, riddles: state.alchemy.riddles.slice(before) }));
  }
}

export function tierColor(id: string): number {
  return TIER_COLOR[(MATERIALS.find(m => m.id === id)?.tier ?? 1) - 1];
}

