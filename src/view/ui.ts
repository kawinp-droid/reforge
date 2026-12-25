import Phaser from 'phaser';
import { t } from '../i18n';
import { getState, onChange } from '../store';
import { art, artUrl, lazyArt } from './art';
import { rays } from './fx/rays';
import { sfx } from './sound';
import { blessingShown } from './flags';
import { createTapGuard } from './tapGuard';

export const C = {
  wood: 0x3a2418, woodDark: 0x24150f, woodLight: 0x5a3a26, gold: 0xd9a84e, goldLight: 0xf6d58a,
  ink: 0x140c09, red: 0x9c3b2e, green: 0x4f8a3c, ember: 0xff8a2a,
};
export const INK = {
  cream: '#f7ead2', gold: '#f6d58a', dim: '#e6d3ae', dark: '#2a1a10', red: '#ffad9c', green: '#a6e27a', white: '#ffffff',
};

/** Above the scene: tutorial, pop-ups, toasts. */
export const DEPTH = { bar: 50, tutorial: 1000, popup: 1500, toast: 2000 };

/** The player asked for less motion. */
export const calm = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

type TextOpts = { weight?: 400 | 600 | 700; wrap?: number; align?: 'left' | 'center' | 'right'; stroke?: boolean; origin?: [number, number] };

export function txt(scene: Phaser.Scene, x: number, y: number, s: string, size = 28, color = INK.cream, o: TextOpts = {}): Phaser.GameObjects.Text {
  const text = scene.add.text(x, y, s, {
    fontFamily: 'Kanit, sans-serif',
    fontSize: `${size}px`,
    fontStyle: `${o.weight ?? 400}`,
    color,
    align: o.align ?? 'center',
    // Thai stacks marks high above the line: measure with them or they are cut off
    testString: '|MÉqgyที่ปู่ญุ้',
    padding: { x: 4, y: Math.ceil(size * 0.12) },
    // Thai has no spaces between words: break between words as the browser knows them
    wordWrap: o.wrap ? { callback: (line: string) => wrapThai(line, o.wrap!, `${o.weight ?? 400} ${size}px Kanit, sans-serif`) } : undefined,
  });
  if (o.stroke) text.setStroke('#1a0d07', Math.max(4, size * 0.16));
  // light words stand off the grain of the wood
  else if (color !== INK.dark) text.setShadow(0, 2, 'rgba(12,6,2,0.85)', 3);
  const [ox, oy] = o.origin ?? [0.5, 0.5];
  return text.setOrigin(ox, oy);
}

/** Shrinks a line that is wider than its box. */
export function fitText(text: Phaser.GameObjects.Text, width: number): Phaser.GameObjects.Text {
  if (text.width > width) text.setScale(width / text.width);
  return text;
}

const measure = document.createElement('canvas').getContext('2d')!;

function wrapThai(source: string, width: number, font: string): string {
  measure.font = font;
  const Segmenter = (Intl as any).Segmenter;
  const words: string[] = Segmenter
    ? Array.from(new Segmenter('th', { granularity: 'word' }).segment(source) as Iterable<{ segment: string }>, w => w.segment)
    : source.split(/(\s+)/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (word.includes('\n')) {
      lines.push(line);
      line = '';
    } else if (line && measure.measureText(line + word).width > width && !/^[\s!?…”,.]+$/.test(word)) {
      // an opening quote belongs with the word after it
      const quote = line.endsWith('“') ? '“' : '';
      lines.push(line.slice(0, line.length - quote.length).trimEnd());
      line = quote + word.trimStart();
    } else line += word;
  }
  lines.push(line);
  return lines.join('\n');
}

export type PanelStyle = 'wood' | 'dark' | 'light' | 'gold';
const PANEL: Record<PanelStyle, { fill: number; edge: number; alpha: number }> = {
  wood: { fill: C.wood, edge: C.gold, alpha: 0.97 },
  dark: { fill: C.woodDark, edge: 0x7a5530, alpha: 0.93 },
  light: { fill: C.woodLight, edge: C.goldLight, alpha: 1 },
  gold: { fill: 0x5b3c14, edge: C.goldLight, alpha: 1 },
};

/** The painted pictures of the kit (scripts/ui-kit.mjs makes them). */
export const UI_KEYS = [
  'wood', 'dark', 'light', 'gold', 'parch', 'slot', 'slot-on', 'brass', 'brass-down', 'iron', 'iron-down', 'red', 'red-down',
  'face-oak', 'face-oak-dark', 'face-leather', 'face-leather-warm', 'face-parch', 'face-iron', 'beam', 'board', 'sign', 'sign-on', 'chain', 'ico-coin', 'ico-gem', 'ico-shop', 'ico-forge', 'ico-stock', 'ico-town',
].map(name => `ui-${name}`);

export const loadKit = (scene: Phaser.Scene): void => {
  for (const key of UI_KEYS) scene.load.image(key, artUrl(key));
};

export type PlateStyle = PanelStyle | 'parch' | 'slot' | 'slot-on' | 'round';
type Skin = PlateStyle | 'brass' | 'brass-down' | 'iron' | 'iron-down' | 'red' | 'red-down';

/** Corner radius of each framed picture: the shadow under it follows it. */
const CORNER: Record<string, number> = { wood: 22, dark: 18, light: 20, gold: 22, parch: 18, slot: 18, 'slot-on': 18 };
/** What lies inside each frame: a picture that repeats without a seam. */
const FACE: Record<string, string> = { wood: 'oak', dark: 'oak-dark', light: 'leather-warm', gold: 'leather', parch: 'parch', slot: 'iron', 'slot-on': 'leather', round: 'iron' };
const SHADOW = 14;

/** The look of a forge set: the pictures its boxes and its main button are cut from, and that button's ink. */
export interface Dress { name: string; ink: string; panel: string; button: string }
let dress: Dress | null = null;
/** While it is on, every box and gold button made is the set's (see forgeSet.ts). */
export const dressUi = (d: Dress | null): void => void (dress = d);
/** How thick the set's frame is on each kind of box; the kinds not named keep their own look. */
const DRESSED: Partial<Record<Skin, number>> = { wood: 46, dark: 40, gold: 50, slot: 26, 'slot-on': 30 };

/** A box of the set: its corners as painted, its edges and its board drawn out. */
function setBox(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, corner: number): void {
  const c = Math.min(corner, w * 0.4, h * 0.4);
  // a quarter of the picture's width holds a whole corner piece
  const s = Math.round(img.width * 0.235);
  const sx = [0, s, img.width - s];
  const sy = [0, s, img.height - s];
  const dx = [0, c, w - c, w];
  const dy = [0, c, h - c, h];
  for (let r = 0; r < 3; r++) {
    for (let k = 0; k < 3; k++) {
      ctx.drawImage(img, sx[k], sy[r], k === 1 ? img.width - s * 2 : s, r === 1 ? img.height - s * 2 : s, x + dx[k], y + dy[r], dx[k + 1] - dx[k], dy[r + 1] - dy[r]);
    }
  }
}

/** The set's button: its ends keep their shape, the plain middle is drawn out. */
function setButton(ctx: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number, down: boolean): void {
  const [y, tall] = [down ? 6 : 0, down ? h - 2 : h + 2];
  const s = Math.round(img.width * 0.31);
  const e = Math.min(w * 0.42, s * (tall / img.height));
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, s, img.height, 0, y, e, tall);
  ctx.drawImage(img, s, 0, img.width - s * 2, img.height, e - 0.5, y, w - e * 2 + 1, tall);
  ctx.drawImage(img, img.width - s, 0, s, img.height, w - e, y, e, tall);
  if (!down) return;
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = 'rgba(20,8,4,0.28)';
  ctx.fillRect(0, 0, w, h + 8);
}

/**
 * Cuts a picture in nine and lays it out at w×h: corners as painted (smaller only when the box is
 * smaller than two of them), edges and middle repeated so the grain is never stretched.
 */
function nine(ctx: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, h: number, l: number, t: number, b: number, tileRows: boolean): void {
  const k = Math.min(1, w / (l * 2), h / (t + b));
  const sx = [0, l, img.width - l];
  const sw = [l, img.width - l * 2, l];
  const sy = [0, t, img.height - b];
  const sh = [t, img.height - t - b, b];
  const dx = [0, Math.round(l * k), w - Math.round(l * k), w];
  const dy = [0, Math.round(t * k), h - Math.round(b * k), h];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const width = dx[col + 1] - dx[col];
      const height = dy[row + 1] - dy[row];
      if (width <= 0 || height <= 0) continue;
      const stepX = col === 1 ? Math.round(sw[1] * k) : width;
      const stepY = row === 1 && tileRows ? Math.round(sh[1] * k) : height;
      for (let ty = 0; ty < height; ty += stepY) {
        for (let tx = 0; tx < width; tx += stepX) {
          const pw = Math.min(stepX, width - tx);
          const ph = Math.min(stepY, height - ty);
          ctx.drawImage(img, sx[col], sy[row], sw[col] * (pw / stepX), sh[row] * (ph / stepY), x + dx[col] + tx, y + dy[row] + ty, pw, ph);
        }
      }
    }
  }
}

/** A round plate: the painted face in a brass ring. */
function medallion(ctx: CanvasRenderingContext2D, face: CanvasImageSource | undefined, cx: number, cy: number, d: number): void {
  const r = d / 2;
  const circle = (radius: number) => {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  };
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#20130b';
  circle(r);
  ctx.fill();
  ctx.restore();
  ctx.save();
  circle(r);
  ctx.clip();
  if (face) ctx.drawImage(face, cx - r, cy - r, d, d);
  const sink = ctx.createRadialGradient(cx, cy - r * 0.2, r * 0.3, cx, cy, r);
  sink.addColorStop(0, 'rgba(0,0,0,0)');
  sink.addColorStop(1, 'rgba(0,0,0,0.65)');
  ctx.fillStyle = sink;
  ctx.fillRect(cx - r, cy - r, d, d);
  ctx.restore();
  const rim = Math.max(7, d * 0.075);
  const brass = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  brass.addColorStop(0, '#ffe6a3');
  brass.addColorStop(0.35, '#c6903c');
  brass.addColorStop(0.65, '#8a5c22');
  brass.addColorStop(1, '#d7a350');
  ctx.strokeStyle = brass;
  ctx.lineWidth = rim;
  circle(r - rim / 2);
  ctx.stroke();
  ctx.strokeStyle = '#241408';
  ctx.lineWidth = 3;
  circle(r - 1.5);
  ctx.stroke();
  circle(r - rim - 1);
  ctx.stroke();
}

/** The texture of one painted box, made once for each size; `dy` is where its centre sits below the box's. */
function skinTexture(scene: Phaser.Scene, skin: Skin, w: number, h: number): { key: string; dy: number } {
  w = Math.max(8, Math.round(w));
  h = Math.max(8, Math.round(h));
  const button = /^(brass|iron|red)/.test(skin);
  const dy = button ? 4 : 0;
  const set = dress && ((/^brass/.test(skin) && dress.button) || (DRESSED[skin] && dress.panel));
  const key = `skin:${skin}:${w}x${h}${set ? `@${dress!.name}` : ''}`;
  if (scene.textures.exists(key)) return { key, dy };
  const pad = button ? 0 : SHADOW;
  const canvas = scene.textures.createCanvas(key, w + pad * 2, h + (button ? 8 : pad * 2))!;
  const ctx = canvas.getContext();
  const picture = (name: string) => (scene.textures.exists(name) ? (scene.textures.get(name).getSourceImage() as HTMLImageElement) : undefined);
  const img = picture(`ui-${skin}`);
  const face = picture(`ui-face-${FACE[skin]}`);
  const own = set ? picture(set) : undefined;
  if (own && button) setButton(ctx, own, w, h, skin === 'brass-down');
  else if (own) {
    ctx.save();
    ctx.shadowColor = skin === 'slot-on' ? 'rgba(255,214,110,0.95)' : 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = SHADOW - 2;
    ctx.shadowOffsetY = skin === 'slot-on' ? 0 : 6;
    ctx.fillStyle = '#1c100a';
    ctx.beginPath();
    ctx.roundRect(pad + 3, pad + 3, w - 6, h - 6, 8);
    ctx.fill();
    if (skin === 'slot-on') ctx.fill();
    ctx.restore();
    setBox(ctx, own, pad, pad, w, h, DRESSED[skin]!);
    if (skin === 'slot-on') {
      // the chosen one: its board alight, in a bright line
      const lit = ctx.createRadialGradient(pad + w / 2, pad + h / 2, 4, pad + w / 2, pad + h / 2, Math.max(w, h) * 0.6);
      lit.addColorStop(0, 'rgba(255,206,110,0.42)');
      lit.addColorStop(1, 'rgba(255,170,60,0.05)');
      ctx.fillStyle = lit;
      ctx.fillRect(pad + 6, pad + 6, w - 12, h - 12);
      ctx.strokeStyle = '#ffdf86';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(pad + 2, pad + 2, w - 4, h - 4, 8);
      ctx.stroke();
    }
  } else if (skin === 'round') medallion(ctx, face, pad + w / 2, pad + h / 2, Math.min(w, h));
  else if (button) {
    if (img) nine(ctx, img, 0, 0, w, h + 8, 40, 40, 48, false);
  } else {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = SHADOW - 2;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#1c100a';
    ctx.beginPath();
    ctx.roundRect(pad + 2, pad + 2, w - 4, h - 4, Math.min(CORNER[skin] ?? 18, w / 2, h / 2));
    ctx.fill();
    ctx.restore();
    if (img && face) {
      // the face in one piece from side to side, then its frame
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(pad + 3, pad + 3, w - 6, h - 6, Math.max(2, Math.min((CORNER[skin] ?? 18) - 2, w / 2 - 3, h / 2 - 3)));
      ctx.clip();
      ctx.translate(pad, pad);
      ctx.fillStyle = ctx.createPattern(face, 'repeat')!;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      nine(ctx, img, pad, pad, w, h, 48, 48, 48, true);
    }
  }
  canvas.refresh();
  return { key, dy };
}

/** A painted box centred on x,y, as an image. */
export function plate(scene: Phaser.Scene, x: number, y: number, w: number, h: number, style: PlateStyle = 'wood'): Phaser.GameObjects.Image {
  const { key, dy } = skinTexture(scene, style, w, h);
  return scene.add.image(x, y + dy, key);
}

/** The face of something to hold down, and the ink for its word: a set lends it its button. */
export function pressPlate(scene: Phaser.Scene, w: number, h: number): { face: Phaser.GameObjects.Image; ink: string } {
  if (!dress) return { face: plate(scene, 0, 0, w, h, 'gold'), ink: INK.gold };
  const { key, dy } = skinTexture(scene, 'brass', w, h);
  return { face: scene.add.image(0, dy, key), ink: dress.ink };
}

type Skinned = Phaser.GameObjects.Graphics & { skin?: Phaser.Textures.Frame[] };

/** Lets a Graphics carry painted boxes: they are drawn first, its own shapes on top. `clear` drops both. */
function lay(g: Skinned, style: PlateStyle, w: number, h: number): void {
  const { key } = skinTexture(g.scene, style, w, h);
  const frame = g.scene.textures.getFrame(key);
  if (!g.skin) {
    g.skin = [];
    const anyG = g as any;
    const paint = anyG.renderWebGL;
    const clear = g.clear;
    anyG.renderWebGL = (renderer: any, src: any, camera: any, parent?: Phaser.GameObjects.Components.TransformMatrix) => {
      if (g.skin!.length) {
        camera.addToRenderList(src);
        const pipeline = renderer.pipelines.set(src.pipeline, src);
        renderer.pipelines.preBatch(src);
        const matrix = (Phaser.GameObjects as any).GetCalcMatrix(src, camera, parent).calc;
        for (const f of g.skin!) pipeline.batchTextureFrame(f, -f.width / 2, -f.height / 2, 0xffffff, camera.alpha * src.alpha, matrix);
        renderer.pipelines.postBatch(src);
      }
      paint(renderer, src, camera, parent);
    };
    g.clear = () => {
      g.skin!.length = 0;
      return clear.call(g);
    };
  }
  g.skin.push(frame);
}

/** A framed panel painted into `g`, centred on its origin. `g.clear()` takes it away again. */
export function drawPanel(g: Phaser.GameObjects.Graphics, w: number, h: number, style: PanelStyle = 'wood', radius = 22): void {
  g.setData('box', { w, h });
  const round = radius > 40 && radius >= Math.min(w, h) / 2 - 1;
  if (g.scene.sys.game.renderer.type === Phaser.WEBGL && g.scene.textures.exists(`ui-${style}`)) return lay(g, round ? 'round' : style, w, h);
  const p = PANEL[style];
  const r = Math.min(radius, h / 2, w / 2);
  g.fillStyle(0x000000, 0.35).fillRoundedRect(-w / 2, -h / 2 + 6, w, h, r);
  g.fillStyle(p.fill, p.alpha).fillRoundedRect(-w / 2, -h / 2, w, h, r);
  g.lineStyle(4, p.edge, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, r);
}

/** A framed panel centred on x,y. */
export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, style: PanelStyle = 'wood'): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics({ x, y });
  drawPanel(g, w, h, style);
  return g;
}

/**
 * Lets the parts of a screen settle into place one after another: each group a moment behind the one
 * before, all done within 330 ms. Taps work from the first frame.
 */
export function enter(scene: Phaser.Scene, groups: Phaser.GameObjects.GameObject[][], dx = 0, dy = 34): void {
  if (calm()) return;
  const step = Math.min(45, 130 / Math.max(1, groups.length - 1));
  groups.forEach((group, i) => {
    for (const o of group as (Phaser.GameObjects.Image & { x: number; y: number })[]) {
      const { x, y, alpha } = o;
      // never fully clear: Phaser stops hit-testing what it does not draw
      o.setPosition(x + dx, y + dy).setAlpha(alpha * 0.02);
      scene.tweens.add({ targets: o, x, y, alpha, delay: i * step, duration: 200, ease: 'Back.easeOut' });
    }
  });
}

/** One of the things not found yet: a small dark tag, so that what has been found stands out. */
export function unknownTag(scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.GameObject[] {
  const g = scene.add.graphics({ x, y });
  g.fillStyle(C.ink, 0.78).fillRoundedRect(-44, -25, 88, 50, 12);
  g.lineStyle(2, C.woodLight, 0.9).strokeRoundedRect(-44, -25, 88, 50, 12);
  return [g, txt(scene, x, y, t('stock.unknown'), 26, INK.dim, { weight: 700 }).setAlpha(0.65)];
}

/** Calls `fn` with 0..1 over `ms`, on the scene's frames but not its tweens, which a scene may hold still. */
function animate(scene: Phaser.Scene, ms: number, fn: (p: number) => void): void {
  const from = performance.now();
  const stop = () => {
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, step);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, stop);
  };
  function step(): void {
    const p = Math.min(1, (performance.now() - from) / ms);
    fn(p);
    if (p === 1) stop();
  }
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, step);
  onShutdown(scene, stop);
  fn(0);
}

export interface ButtonOpts { h?: number; style?: 'gold' | 'wood' | 'red'; size?: number; enabled?: boolean; shine?: boolean }
export type Button = Phaser.GameObjects.Container & { setEnabled(on: boolean): Button };

const BUTTON = {
  gold: { skin: 'brass', fill: 0xe0a94a, edge: 0x6b4312, ink: INK.dark },
  wood: { skin: 'iron', fill: C.woodLight, edge: C.gold, ink: INK.cream },
  red: { skin: 'red', fill: C.red, edge: C.goldLight, ink: INK.cream },
} as const;

/** A finger that moved further than this was dragging, not tapping. */
export const DRAG_PX = 16;

/** Shared by every tappable thing, across screens: see tapGuard. */
const guard = createTapGuard();

/**
 * Makes any object tappable: it dips while held, ignores taps for 250 ms after one, and ignores a
 * double tap that lands on it from whatever stood there before.
 */
export function tappable(target: Phaser.GameObjects.Container, w: number, h: number, onTap: () => void, enabled: () => boolean = () => true): void {
  let last = -Infinity;
  let down = false;
  target.setSize(w, h).setInteractive({ useHandCursor: true });
  const release = () => {
    down = false;
    target.setScale(1);
  };
  target.on('pointerdown', () => {
    if (!enabled()) return;
    down = true;
    target.setScale(0.96);
  });
  target.on('pointerout', release);
  target.on('pointerup', (pointer: Phaser.Input.Pointer) => {
    if (!down) return;
    release();
    // a drag (scrolling a list) is not a tap
    if (pointer.getDistance() > DRAG_PX) return;
    const now = performance.now();
    if (now - last < 250 || !guard(target, pointer.x, pointer.y, now)) return;
    last = now;
    sfx('tap');
    onTap();
  });
}

const GLINT = 'ui-glint';

/** A slanted streak of light that crosses the main button now and then. */
function glint(scene: Phaser.Scene, b: Phaser.GameObjects.Container, w: number, h: number, on: () => boolean): void {
  if (!scene.textures.exists(GLINT)) {
    const canvas = scene.textures.createCanvas(GLINT, 64, 64)!;
    const ctx = canvas.getContext();
    ctx.transform(1, 0, -0.45, 1, 22, 0);
    const fade = ctx.createLinearGradient(8, 0, 40, 0);
    fade.addColorStop(0, 'rgba(255,255,255,0)');
    fade.addColorStop(0.5, 'rgba(255,255,255,0.9)');
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = fade;
    ctx.fillRect(8, 0, 32, 64);
    canvas.refresh();
  }
  const light = scene.add.image(0, -3, GLINT).setDisplaySize(84, h - 22).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
  b.add(light);
  const run = scene.tweens.addCounter({
    from: 0, to: 1, duration: 620, delay: 900, repeat: -1, repeatDelay: 3600,
    onUpdate: tween => {
      const p = tween.getValue() ?? 0;
      light.x = (p - 0.5) * (w - 108);
      light.setAlpha(on() ? Math.sin(p * Math.PI) * 0.42 : 0);
    },
  });
  b.once(Phaser.GameObjects.Events.DESTROY, () => run.remove());
}

/** A button centred on x,y. */
export function button(scene: Phaser.Scene, x: number, y: number, w: number, label: string, onTap: () => void, o: ButtonOpts = {}): Button {
  const h = o.h ?? 96;
  const style = o.style ?? 'gold';
  const look = BUTTON[style];
  const ink = style === 'gold' && dress ? dress.ink : look.ink;
  let face: Phaser.GameObjects.Image | Phaser.GameObjects.Graphics;
  let press = (_down: boolean): void => undefined;
  let dim = (_off: boolean): void => undefined;
  const text = txt(scene, 0, -3, label, o.size ?? 36, ink, { weight: 700 });
  // cut into the brass, or raised on wood and leather
  if (style === 'gold' && ink === INK.dark) text.setShadow(0, 2, 'rgba(255,244,205,0.75)', 0);
  else text.setStroke('#1a0d07', 5);
  if (scene.textures.exists(`ui-${look.skin}`)) {
    const up = skinTexture(scene, look.skin, w, h);
    const low = skinTexture(scene, `${look.skin}-down`, w, h);
    const image = scene.add.image(0, up.dy, up.key);
    face = image;
    press = down => {
      image.setTexture(down ? low.key : up.key);
      text.y = down ? 2 : -3;
    };
    dim = off => void image.setTint(off ? 0x8d8078 : 0xffffff);
  } else {
    face = scene.add.graphics();
    face.fillStyle(look.fill).fillRoundedRect(-w / 2, -h / 2, w, h, 24);
    face.lineStyle(4, look.edge).strokeRoundedRect(-w / 2, -h / 2, w, h, 24);
  }
  const b = scene.add.container(x, y, [face, text]) as Button;
  let on = true;
  b.setEnabled = (next: boolean) => {
    on = next;
    b.setAlpha(next ? 1 : 0.62);
    dim(!next);
    return b;
  };
  let held = false;
  tappable(b, w, h, onTap, () => on);
  b.on('pointerdown', () => {
    if (!on) return;
    held = true;
    press(true);
  });
  const release = (bounce: boolean) => {
    if (!held || !b.scene) return;
    held = false;
    press(false);
    if (bounce && !calm()) scene.tweens.add({ targets: b, scale: { from: 0.93, to: 1 }, duration: 240, ease: 'Back.easeOut', easeParams: [3.2] });
  };
  b.on('pointerout', () => release(false));
  b.on('pointerup', () => release(true));
  if (style === 'gold' && w >= 300 && (o.shine ?? true) && !calm()) glint(scene, b, w, h, () => on && !held);
  return b.setEnabled(o.enabled ?? true);
}

/** Runs `off` when the scene closes. */
export const onShutdown = (scene: Phaser.Scene, off: () => void): void => void scene.events.once(Phaser.Scenes.Events.SHUTDOWN, off);

/** The number the bar last showed, so that a change counts up even across screens. */
let shownCoins: number | null = null;

/**
 * The top strip: coins on the left, the screen's name, the blessing on the right. Follows the save.
 * `level` says which blessing level to show; call the result to read it again.
 */
export function coinBar(scene: Phaser.Scene, title = '', level = () => blessingShown(getState())): () => void {
  const { width } = scene.scale;
  const parts: Phaser.GameObjects.GameObject[] = [];
  const has = (key: string) => scene.textures.exists(key);
  if (has('ui-beam')) parts.push(scene.add.image(width / 2, 0, 'ui-beam').setOrigin(0.5, 0));
  else parts.push(scene.add.rectangle(0, 0, width, 100, C.woodDark).setOrigin(0));
  const pill = (x: number) => parts.push(plate(scene, x, 50, 196, 68, 'slot'));
  pill(116);
  pill(width - 116);
  const name = txt(scene, width / 2, 53, title, 40, INK.cream, { weight: 700, stroke: true });
  if (title.trim()) {
    // the screen's name on a board that hangs from the beam
    const w = Math.max(220, Math.min(272, name.width + 76));
    if (has('ui-chain')) for (const side of [-1, 1]) parts.push(scene.add.tileSprite(width / 2 + side * (w / 2 - 34), 10, 32, 30, 'ui-chain'));
    parts.push(plate(scene, width / 2, 56, w, 74, 'gold'));
    fitText(name, w - 30);
  }
  const icon = (key: string, x: number) => has(key) ? scene.add.image(x, 48, key).setDisplaySize(key === 'ui-ico-gem' ? 66 : 78, key === 'ui-ico-gem' ? 66 : 78) : scene.add.circle(x, 50, 20, C.gold);
  const coin = icon('ui-ico-coin', 46);
  const gem = icon('ui-ico-gem', width - 190);
  const coins = txt(scene, 86, 50, '', 34, INK.gold, { weight: 700, origin: [0, 0.5] });
  const blessing = txt(scene, width - 86, 50, '', 30, '#aee8ff', { weight: 600 });
  const format = (n: number) => coins.setText(Math.round(n).toLocaleString('en-US')).setScale(Math.min(1, 122 / coins.width));
  let target: number | null = null;
  const show = () => {
    const s = getState();
    blessing.setText(`✦ ${t('bar.blessing', { level: level() })}`);
    fitText(blessing, 124);
    if (s.coins === target) return;
    target = s.coins;
    const from = shownCoins ?? s.coins;
    const to = s.coins;
    if (from === to || calm()) {
      shownCoins = to;
      return void format(to);
    }
    animate(scene, 620, p => {
      if (target !== to || !coins.scene) return;
      shownCoins = from + (to - from) * (1 - (1 - p) ** 3);
      format(shownCoins);
      const bounce = 1 + Math.sin(Math.min(1, p * 2.2) * Math.PI) * 0.22;
      coins.setScale(coins.scale * bounce);
      coin.setScale((78 / coin.width) * bounce);
    });
  };
  show();
  onShutdown(scene, onChange(show));
  scene.add.container(0, 0, [...parts, coins, name, blessing, coin, gem]).setDepth(DEPTH.bar);
  return show;
}

/** A short message that floats up and goes. */
export function toast(scene: Phaser.Scene, message: string): void {
  const y = scene.scale.height * 0.4;
  const text = txt(scene, 0, 0, message, 30, INK.cream, { weight: 600, wrap: 560 });
  const bg = scene.add.graphics();
  drawPanel(bg, Math.ceil(text.width / 20) * 20 + 60, text.height + 40, 'gold');
  const box = scene.add.container(scene.scale.width / 2, y, [bg, text]).setDepth(DEPTH.toast).setAlpha(0);
  if (!calm()) box.setScale(0.7);
  scene.tweens.add({ targets: box, alpha: 1, y: y - 30, scale: 1, duration: 200, ease: 'Back.easeOut' });
  scene.tweens.add({ targets: box, alpha: 0, y: y - 70, delay: Math.max(1800, message.length * 45), duration: 300, onComplete: () => box.destroy() });
}

/**
 * A dimmed layer over the scene that swallows taps; `add` the dialog's parts to it. It comes down with
 * its weight and, when it holds a board, hangs that board on chains.
 */
export function popup(scene: Phaser.Scene, dim = 0.72): Phaser.GameObjects.Container {
  const { width, height } = scene.scale;
  // taller than the screen: it rides with the layer and must still cover everything
  const shade = scene.add.rectangle(width / 2, height / 2, width, height * 3, C.ink, dim).setInteractive();
  const layer = scene.add.container(0, 0, [shade]).setDepth(DEPTH.popup);
  if (calm()) return layer;
  const from = -Math.round(height * 0.36);
  let hung = false;
  animate(scene, 400, p => {
    if (!layer.scene) return;
    if (p > 0 && !hung) {
      hung = true;
      hang(scene, layer);
    }
    // falls, goes a little past, comes back
    const k = p - 1;
    layer.y = from * -(k * k * (2.3 * k + 1.3));
    shade.setAlpha(Math.min(1, p * 2.5));
  });
  return layer;
}

/** Chains from above the screen down to the widest board of a pop-up. */
function hang(scene: Phaser.Scene, layer: Phaser.GameObjects.Container): void {
  if (!scene.textures.exists('ui-chain')) return;
  let board: Phaser.GameObjects.Graphics | undefined;
  for (const o of layer.list as Phaser.GameObjects.Graphics[]) {
    const box = o.getData?.('box');
    if (box && box.w >= 500 && (!board || o.y - box.h / 2 < board.y - board.getData('box').h / 2)) board = o;
  }
  if (!board) return;
  const { w, h } = board.getData('box');
  const top = board.y - h / 2 + 12;
  const long = top + scene.scale.height / 2;
  for (const side of [-1, 1]) {
    const chain = scene.add.tileSprite(board.x + side * (w / 2 - 74), top - long / 2, 32, long, 'ui-chain');
    layer.addAt(chain, 1);
  }
}

export type Face = 'smile' | 'proud' | 'tease' | 'bless' | 'shock' | 'cheer';
/** Where each drawing's face is (0-1) and how big the head is in it. */
export const FACES: Record<Face, [number, number, number]> = {
  smile: [0.5, 0.25, 180], proud: [0.5, 0.25, 180], tease: [0.29, 0.3, 185],
  bless: [0.53, 0.26, 176], shock: [0.6, 0.29, 186], cheer: [0.52, 0.27, 185],
};
/** What stands in for a new drawing that is not here yet. */
const OLD_FACE: Partial<Record<Face, Face>> = { bless: 'smile', shock: 'tease', cheer: 'proud' };
const STRIPS = 12;

export interface FigureOpts { maxW: number; maxH: number; halo?: boolean; delay?: number }

/**
 * The goddess, alive: she pops in past her size and settles, floats and breathes, her hair and robe move,
 * and a halo turns behind her head. `(x, bottom)` is the middle of her cut lower edge: hide it behind a
 * board or below the screen.
 */
export function goddessFigure(scene: Phaser.Scene, face: Face, x: number, bottom: number, o: FigureOpts): Phaser.GameObjects.Container {
  const still = calm();
  const root = scene.add.container(x, bottom);
  const body = scene.add.container(0, 0);
  let shown = face;
  if (!scene.textures.exists(`goddess-${face}`)) {
    const key = `goddess-${face}`;
    shown = OLD_FACE[face] ?? 'smile';
    lazyArt(scene, [key]);
    scene.load.once(`filecomplete-image-${key}`, () => {
      if (!root.scene) return;
      shown = face;
      dress();
    });
    scene.load.start();
  }

  const glow = o.halo ? scene.add.image(0, 0, 'fx-dot').setTint(0xffe3a0).setBlendMode('ADD') : null;
  const beams = o.halo ? rays(scene, 0, 0, 100, 0xffe9b8, 0) : null;
  const dots = o.halo && !still ? [0, 1, 2, 3, 4, 5, 6].map(() => scene.add.image(0, 0, 'fx-dot').setTint(0xfff2c0).setBlendMode('ADD')) : [];
  if (beams && glow) body.add([beams, glow]);
  let rope: Phaser.GameObjects.Rope | null = null;
  let img: Phaser.GameObjects.Image | null = null;
  let scale = 1;
  let tall = 0;
  let wide = 0;
  const dress = (): void => {
    rope?.destroy();
    img?.destroy();
    rope = img = null;
    const key = art(`goddess-${shown}`);
    const src = scene.textures.getFrame(key);
    scale = Math.min(o.maxW / src.width, o.maxH / src.height);
    tall = src.height * scale;
    wide = src.width * scale;
    if (scene.game.renderer.type === Phaser.WEBGL && !still) {
      const points = Array.from({ length: STRIPS }, (_, n) => new Phaser.Math.Vector2(0, src.height * (n / (STRIPS - 1) - 0.5)));
      rope = scene.add.rope(0, -tall / 2, key, undefined, points, false).setScale(scale);
      body.add(rope);
    } else {
      img = scene.add.image(0, 0, key).setOrigin(0.5, 1).setScale(scale);
      body.add(img);
    }
    for (const d of dots) body.bringToTop(d);
    const [fx, fy, head] = FACES[shown];
    const [hx, hy] = [(fx - 0.5) * wide, (fy - 1) * tall];
    glow?.setPosition(hx, hy).setDisplaySize(head * scale * 3.1, head * scale * 3.1);
    beams?.setPosition(hx, hy).setDisplaySize(head * scale * 5.4, head * scale * 5.4);
  };
  dress();
  body.add(dots);
  root.add(body);
  if (still) {
    glow?.setAlpha(0.35);
    beams?.setAlpha(0.25);
    return root;
  }

  const born = performance.now() + (o.delay ?? 0);
  const step = (): void => {
    const now = performance.now();
    const age = now - born;
    root.setVisible(age >= 0);
    // in from small, past her size, back
    const p = Math.max(0, age) / 420;
    const swing = Math.exp(-4.6 * p) * Math.cos(10 * p);
    body.setScale(1 - 0.45 * swing, 1 - 0.45 * swing + Math.exp(-4 * p) * Math.sin(13 * p) * 0.08);
    body.y = -(Math.sin(now / 950) * 0.5 + 0.5) * 12;
    const breath = Math.sin(now / 620);
    if (rope) {
      rope.setScale(scale * (1 - breath * 0.004), scale * (1 + breath * 0.008));
      rope.y = -(tall * (1 + breath * 0.008)) / 2;
      // hair at the top swings most; the cut edge stays put
      rope.points.forEach((pt, n) => (pt.x = Math.sin(now / 760 - n * 0.55) * 7 * (1 - n / (STRIPS - 1))));
      rope.setDirty();
    } else img?.setScale(scale * (1 - breath * 0.004), scale * (1 + breath * 0.008));
    glow?.setAlpha(0.34 + Math.sin(now / 430) * 0.1 + Math.max(0, swing) * 0.4);
    if (beams) beams.setAlpha(0.3 + Math.sin(now / 700) * 0.08).setAngle(now / 90);
    dots.forEach((d, i) => {
      const k = (now / 2100 + i / dots.length) % 1;
      d.setPosition(((i * 97) % 100 / 100 - 0.5) * wide * 0.95 + Math.sin(now / 500 + i) * 10, -tall * (0.15 + k * 0.8))
        .setScale(0.22 * Math.sin(k * Math.PI)).setAlpha(Math.sin(k * Math.PI));
    });
  };
  const stop = (): void => {
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, step);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, stop);
  };
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, step);
  onShutdown(scene, stop);
  root.once(Phaser.GameObjects.Events.DESTROY, stop);
  step();
  return root;
}

/** The goddess says something over everything; a tap on the button closes it. */
export function goddessPopup(scene: Phaser.Scene, face: Face, title: string, line: string, onClose: () => void): void {
  const { width, height } = scene.scale;
  const layer = popup(scene, 0.8);
  const boxY = height / 2 + 260;
  const picture = goddessFigure(scene, face, width / 2, boxY - 108, { maxW: 620, maxH: 640, halo: true, delay: 200 });
  const box = panel(scene, width / 2, boxY, 660, 300, 'gold');
  const head = txt(scene, width / 2, boxY - 100, title, 40, INK.gold, { weight: 700, stroke: true });
  const body = txt(scene, width / 2, boxY + 10, line, 30, INK.cream, { wrap: 570 });
  const ok = button(scene, width / 2, boxY + 214, 340, t('common.ok'), () => {
    layer.destroy();
    onClose();
  });
  layer.add([picture, box, head, body, ok]);
}
