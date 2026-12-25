import Phaser from 'phaser';
import { CUTS } from './cuts';
import { HUNT_LOOKS } from './looks';
import type { Kind, Kinds } from './layout';

/** One cut-out in a thing: which, where its upper left corner goes, how large, turned round, its top or a side torn off. */
interface Part { cut: string; x?: number; y?: number; k?: number; flip?: boolean; torn?: number; frayed?: 'l' | 'r' }
/** `base`: how much of it from the bottom lies on the ground. `sky`: bits of misty distance between its leaves go. `glow`: lights on it, as parts of its width and height, and their reach. */
interface Prop { parts: Part[]; base: number; glow?: [u: number, v: number, reach: number][]; size?: number; sky?: boolean }
interface PlaceArt {
  /** The clean part of the ground picture the floor is laid with, and how large. */
  floor: [x: number, y: number, w: number, h: number]; floorSize: number;
  /** A paved floor keeps its lines: its patches are not turned. */
  paved?: boolean;
  /** The colour the rock goes to away from the light, and the light of the rooms and of the glowing things. */
  dark: number; warm: number; glow: number; haze: number;
  props: Record<string, Prop>;
  use: { wall: string[]; low: string[]; tall: string[]; post: string[]; litter: string[]; peak: string[]; arch?: string };
}

/** A thing cut off by the picture's left or right side, and its mirror image: a whole one. `w`: how wide the cut-out is. */
const both = (cut: string, side: 'l' | 'r', w: number, more: Part[] = [], x = 0, y = 0, k = 1): Part[] =>
  [{ cut, x: x + (side === 'l' ? -w * 0.97 + 5 : w - 5) * k, y: y + 5 * k, flip: true, k: 0.97 * k }, { cut, x, y, k }, ...more];
const one = (cut: string, base = 20, glow?: Prop['glow'], size?: number): Prop => ({ parts: [{ cut }], base, glow, size });

export const PLACE_ART: Record<string, PlaceArt> = {
  meadow: {
    floor: [225, 350, 390, 1040], floorSize: 1.15, dark: 0x08150f, warm: 0xffe9a0, glow: 0xb26cff, haze: 0x9fd0b0,
    props: {
      tree: {
        base: 60,
        parts: [
          ...both('bush', 'r', 155, [], -70, -92, 1.02), ...both('bush', 'r', 155, [], 95, -84, 0.98), { cut: 'tree' },
          ...both('bush', 'r', 155, [], -10, -178, 1.05), ...both('bush', 'r', 155, [], -40, -74, 0.72), ...both('bush', 'r', 155, [], 120, -60, 0.7), ...both('bush', 'r', 155, [], 28, -118, 0.86),
        ],
      },
      rock: one('rock', 34), rock2: { base: 34, parts: both('rock2', 'l', 148, [{ cut: 'stone', x: 60, y: 160 }]) }, rock3: { base: 30, parts: both('rock3', 'r', 156, [{ cut: 'mush2', x: 40, y: 95 }]), glow: [[0.3, 0.8, 90]] },
      crag: { base: 34, parts: [{ cut: 'rock', x: 90, y: -46, flip: true }, { cut: 'rock' }, { cut: 'fern', x: 150, y: 90, k: 0.9 }] },
      wall: { base: 30, parts: both('wall', 'l', 202, [{ cut: 'stone', x: -50, y: 92, k: 1.2 }]) }, wall2: { base: 30, parts: both('wall2', 'l', 190, [{ cut: 'mush2', x: -40, y: 90 }]), glow: [[0.5, 0.75, 90]] },
      bush: { base: 24, parts: both('bush', 'r', 155) }, log: { base: 40, parts: [{ cut: 'log', frayed: 'r' }] }, fern: one('fern', 24), stone: one('stone', 16),
      mush: one('mush', 14, [[0.5, 0.4, 120]]), mush2: one('mush2', 14, [[0.5, 0.4, 110]]), mush3: one('mush3', 10, [[0.5, 0.4, 80]]),
    },
    use: { wall: ['crag', 'rock3', 'bush', 'rock', 'wall', 'bush', 'bush', 'rock2', 'wall2'], low: ['bush', 'stone', 'fern', 'bush', 'mush'], tall: ['tree', 'crag', 'log'], post: ['crag', 'rock'], litter: ['stone', 'mush', 'fern', 'mush2', 'mush3', 'mush3'], peak: ['tree'] },
  },
  mine: {
    floor: [225, 430, 440, 960], floorSize: 1.15, dark: 0x07080e, warm: 0xffd9a0, glow: 0x3fa8ff, haze: 0x7f9cc0,
    props: {
      rock: { base: 40, parts: both('rock', 'r', 153), glow: [[0.5, 0.9, 110]] },
      rock2: { base: 40, parts: both('rock', 'r', 153, [{ cut: 'stone', x: 60, y: 200, k: 1.3 }, { cut: 'stone2', x: 170, y: 190, k: 1.3 }, { cut: 'stone', x: 210, y: 205 }]) },
      gate: one('gate', 24), gate2: one('gate2', 40),
      crystal: one('crystal', 24, [[0.6, 0.45, 190]], 1.15), crystal2: one('crystal2', 34, [[0.5, 0.35, 230]], 1.2), crystal4: one('crystal4', 10, [[0.5, 0.5, 120]], 0.7),
      crystal5: { base: 34, parts: both('crystal5', 'r', 113), glow: [[0.35, 0.3, 170], [0.65, 0.3, 170]], size: 1.1 },
      stone: one('stone', 18), stone2: one('stone2', 14), planks: { base: 40, parts: [{ cut: 'planks', frayed: 'r' }] }, beams: one('beams', 30), pick: one('pick', 40, undefined, 0.85),
    },
    use: { wall: ['rock', 'rock2', 'rock', 'rock2', 'rock', 'crystal5'], low: ['stone', 'stone2', 'planks', 'stone', 'crystal'], tall: ['rock2', 'crystal2', 'gate2', 'rock'], post: ['crystal2', 'crystal5', 'beams'], litter: ['stone', 'stone2', 'pick', 'crystal4', 'stone'], peak: ['rock2'], arch: 'gate' },
  },
  firecave: {
    floor: [225, 560, 380, 860], floorSize: 1.2, dark: 0x0b0405, warm: 0xffa060, glow: 0xff5a10, haze: 0xc05a30,
    props: {
      col: one('col', 24, undefined, 1.5), col2: { base: 40, parts: both('col2', 'r', 131) }, col3: one('col3', 26, undefined, 1.4),
      table: { base: 36, parts: both('table', 'r', 173), glow: [[0.33, 0.7, 170], [0.67, 0.7, 170]] },
      lava: { base: 60, parts: both('lava', 'l', 197), glow: [[0.22, 0.7, 210], [0.78, 0.7, 210]] },
      rock: { base: 40, parts: both('rock', 'l', 120, [{ cut: 'stone3', x: -50, y: 165, k: 1.2 }]) }, vent: one('vent', 18, [[0.5, 0.4, 150]], 1.2),
      stone: one('stone', 16), stone2: one('stone2', 18), stone3: one('stone3', 16),
    },
    use: { wall: ['col2', 'table', 'rock', 'col2', 'lava', 'rock', 'col3'], low: ['stone3', 'stone2', 'vent', 'stone'], tall: ['col', 'col2', 'col3'], post: ['col3', 'col'], litter: ['stone2', 'stone3', 'stone3'], peak: ['col2'] },
  },
  swamp: {
    floor: [285, 420, 320, 960], floorSize: 1.2, dark: 0x07130f, warm: 0xf0f0a0, glow: 0x7fe060, haze: 0xa0d8b0,
    props: {
      tree: { base: 90, parts: [{ cut: 'tree', torn: 46, frayed: 'l' }], size: 1.15, sky: true }, tree2: { base: 40, parts: [{ cut: 'tree2', torn: 40 }, { cut: 'fern', x: 70, y: 200 }], size: 1.15, sky: true },
      root: { base: 90, parts: both('root', 'r', 246, [{ cut: 'fern', x: 60, y: 265, k: 1.1 }]), sky: true }, stump: { base: 46, parts: [{ cut: 'stump', frayed: 'r' }], size: 1.1, sky: true },
      root2: { base: 60, parts: both('root2', 'l', 217, [{ cut: 'plants', x: -90, y: 110, k: 0.75 }]), sky: true },
      log: { base: 30, parts: both('log', 'l', 146, [{ cut: 'fern', x: -60, y: 45, k: 0.8 }]), sky: true }, log2: { base: 60, parts: [{ cut: 'log2', frayed: 'l' }], sky: true }, fern: one('fern', 24),
      plants: { base: 24, parts: both('plants', 'l', 202), sky: true }, bank: { base: 24, parts: [{ cut: 'plants', frayed: 'l' }], sky: true },
    },
    use: { wall: ['root2', 'stump', 'log2', 'plants', 'root', 'tree2', 'log'], low: ['plants', 'fern', 'bank', 'log'], tall: ['tree', 'tree2', 'stump'], post: ['stump', 'log2'], litter: ['fern', 'bank'], peak: ['tree', 'tree2', 'root'] },
  },
  ruins: {
    floor: [225, 405, 385, 1060], floorSize: 1.1, paved: true, dark: 0x0e1613, warm: 0xfff0c0, glow: 0xa070ff, haze: 0xd8d8c0,
    props: {
      wall: { base: 26, parts: both('wall', 'l', 213, [{ cut: 'stone', x: -190, y: 178, k: 1.1 }, { cut: 'stone', x: 20, y: 184, k: 1.2, flip: true }, { cut: 'block', x: 110, y: 165 }, { cut: 'stone', x: -80, y: 188 }]) },
      wall3: { base: 26, parts: [...both('wall', 'l', 213, [], 20, -46, 0.9), ...both('wall', 'l', 213, [], 60, 30, 0.8), { cut: 'stone', x: -160, y: 118, k: 1.3 }, { cut: 'fallen', x: -110, y: 130, k: 1.1 }, { cut: 'block2', x: 40, y: 125 }, { cut: 'stone', x: 160, y: 170 }] },
      arch: one('arch', 20, undefined, 1.25), pillar: one('pillar', 14, undefined, 1.7), pillar2: one('pillar2', 20, undefined, 1.6), pillar4: one('pillar4', 26, undefined, 1.35), pillar5: { base: 34, parts: [{ cut: 'pillar5', frayed: 'r' }] },
      fallen: one('fallen', 40, undefined, 1.2), fallen2: one('fallen2', 50, undefined, 1.2), drum: one('drum', 36), drum2: one('drum2', 34), statue: one('statue', 34, undefined, 1.25),
      block: one('block', 26), block2: one('block2', 34), block3: one('block3', 60), stone: one('stone', 18),
    },
    use: { wall: ['wall', 'wall3', 'wall', 'wall3', 'block3', 'arch'], low: ['block', 'block2', 'fallen', 'drum', 'drum2', 'stone'], tall: ['pillar2', 'pillar5', 'statue', 'pillar4', 'pillar'], post: ['pillar2', 'pillar', 'statue'], litter: ['stone', 'stone', 'block'], peak: ['arch', 'pillar5'] },
  },
};

type Shape = { pts: number[]; x: number; y: number; w: number; h: number };
const shapeOf = (place: string, cut: string): Shape => {
  const pts = CUTS[place]![cut]!.split(' ').map(Number);
  let [x0, y0, x1, y1] = [Infinity, Infinity, 0, 0];
  for (let i = 0; i < pts.length; i += 2) {
    x0 = Math.min(x0, pts[i]!);
    x1 = Math.max(x1, pts[i]!);
    y0 = Math.min(y0, pts[i + 1]!);
    y1 = Math.max(y1, pts[i + 1]!);
  }
  return { pts, x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

export interface Cell { x: number; y: number; w: number; h: number; glow: [number, number, number][] }
export const css = (c: number, a = 1): string => `rgba(${c >> 16},${(c >> 8) & 255},${c & 255},${a})`;
const sheet = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
};

const WIDE = 2048;
/** The things of one place: a texture with all of them, and the same going into the dark, for what stands further back. */
export class Props {
  readonly key: string;
  readonly farKey: string;
  readonly art: PlaceArt;
  readonly cells: Record<string, Cell> = {};
  readonly kinds: Kinds;
  /** Lit, half dark, and dark at half the size. */
  readonly shades: HTMLCanvasElement[] = [];

  constructor(private scene: Phaser.Scene, readonly place: string) {
    this.art = PLACE_ART[place]!;
    this.key = `hunt-props-${place}`;
    this.farKey = `${this.key}-far`;
    const plan = Object.entries(this.art.props).map(([name, prop]) => {
      const size = prop.size ?? 1;
      const parts = prop.parts.map(p => ({ ...p, shape: shapeOf(place, p.cut), x: p.x ?? 0, y: p.y ?? 0, k: p.k ?? 1 }));
      const x0 = Math.min(...parts.map(p => p.x));
      const y0 = Math.min(...parts.map(p => p.y));
      const w = Math.ceil((Math.max(...parts.map(p => p.x + p.shape.w * p.k)) - x0) * size);
      const h = Math.ceil((Math.max(...parts.map(p => p.y + p.shape.h * p.k)) - y0) * size);
      return { name, prop, parts, x0, y0, w, h, size };
    }).sort((a, b) => b.h - a.h);
    let [x, y, row] = [2, 2, 0];
    for (const p of plan) {
      if (x + p.w + 2 > WIDE) [x, y, row] = [2, y + row + 4, 0];
      this.cells[p.name] = { x, y, w: p.w, h: p.h, glow: p.prop.glow ?? [] };
      row = Math.max(row, p.h);
      x += p.w + 4;
    }
    const tall = y + row + 2;
    scene.textures.remove(this.key);
    const tex = scene.textures.createCanvas(this.key, WIDE, tall)!;
    const ctx = tex.getContext();
    ctx.imageSmoothingEnabled = true; // Phaser hands its canvases out with this off
    const from = this.source();
    for (const p of plan) {
      const at = this.cells[p.name]!;
      for (const part of p.parts) {
        const { shape: s } = part;
        const k = part.k * p.size;
        ctx.save();
        ctx.translate(at.x + (part.x - p.x0) * p.size, at.y + (part.y - p.y0) * p.size);
        if (part.flip) ctx.transform(-1, 0, 0, 1, s.w * k, 0);
        ctx.scale(k, k);
        ctx.beginPath();
        for (let i = 0; i < s.pts.length; i += 2) ctx.lineTo(s.pts[i]! - s.x, s.pts[i + 1]! - s.y);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(from, s.x, s.y, s.w, s.h, 0, 0, s.w, s.h);
        ctx.restore();
        if (part.torn) this.tear(ctx, at.x, at.y, p.w, part.torn);
        if (part.frayed) this.fray(ctx, at.x + (part.x - p.x0) * p.size, at.y + (part.y - p.y0) * p.size, s.w * k, s.h * k, part.frayed);
      }
      if (p.prop.sky) this.clear(ctx, at.x, at.y, p.w, p.h);
      tex.add(p.name, 0, at.x, at.y, p.w, p.h);
    }
    tex.refresh();
    const lit = tex.getSourceImage() as HTMLCanvasElement;
    this.shades.push(lit, this.darker(lit, 1, 0.52), this.darker(lit, 0.5, 0.8));
    // the ones that pass before the camera: only their shape, soft
    scene.textures.remove(this.farKey);
    const near = scene.textures.createCanvas(this.farKey, WIDE / 8, Math.ceil(tall / 8))!;
    near.getContext().imageSmoothingEnabled = true;
    const small = this.darker(lit, 0.125, 0.93);
    near.getContext().globalAlpha = 0.24;
    for (const [name, c] of Object.entries(this.cells)) {
      const [x, y, w, h] = [c.x / 8, c.y / 8, c.w / 8, c.h / 8];
      for (let i = 0; i < 12; i++) near.getContext().drawImage(small, x, y, w, h, x + 2 + Math.cos(i * 2.4) * i * 0.14, y + 2 + Math.sin(i * 2.4) * i * 0.14, w - 4, h - 4);
      near.add(name, 0, x, y, w, h);
    }
    near.refresh();
    const list = (names: string[]): Kind[] => names.map(name => ({ name, w: this.cells[name]!.w, h: this.cells[name]!.h, base: this.art.props[name]!.base * (this.art.props[name]!.size ?? 1) }));
    const u = this.art.use;
    this.kinds = { wall: list(u.wall), low: list(u.low), tall: list(u.tall), post: list(u.post), litter: list(u.litter), peak: list(u.peak), arch: u.arch ? list([u.arch])[0] : undefined };
  }

  source(): HTMLImageElement {
    return this.scene.textures.get(`${HUNT_LOOKS[this.place]!.pic}-ground`).getSourceImage() as HTMLImageElement;
  }

  /** A trunk the picture's upper edge cut off straight ends in splinters. */
  private tear(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, deep: number): void {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.moveTo(x - 2, y - 2);
    for (let i = 0; i <= w; i += 9) ctx.lineTo(x + i, y + deep * (0.35 + 0.65 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.31))) * (i % 18 ? 1 : 0.45));
    ctx.lineTo(x + w + 2, y - 2);
    ctx.fill();
    ctx.restore();
  }

  /** A side the picture's edge cut off straight becomes a rough round one. */
  private fray(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, side: 'l' | 'r'): void {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.translate(x, y);
    if (side === 'r') ctx.transform(-1, 0, 0, 1, w, 0);
    ctx.beginPath();
    ctx.moveTo(-3, -3);
    for (let i = 0; i <= h; i += 7) ctx.lineTo(3 + 26 * ((2 * i) / h - 1) ** 2 + 13 * Math.abs(Math.sin(i * 1.3) * Math.cos(i * 0.23)), i);
    ctx.lineTo(-3, h + 3);
    ctx.fill();
    ctx.restore();
  }

  /** Takes out what still shows of the bright misty distance. */
  private clear(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    const data = ctx.getImageData(x, y, w, h);
    const d = data.data;
    for (let i = 0; i < d.length; i += 4) {
      const far = Math.min(d[i + 2]! - d[i]! - 8, d[i + 2]! - 58);
      if (far > 0) d[i + 3] = d[i + 3]! * Math.max(0, 1 - far / 10);
    }
    ctx.putImageData(data, x, y);
  }

  private darker(lit: HTMLCanvasElement, k: number, a: number): HTMLCanvasElement {
    const [c, ctx] = sheet(Math.ceil(lit.width * k), Math.ceil(lit.height * k));
    ctx.drawImage(lit, 0, 0, c.width, c.height);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = css(this.art.dark, a);
    ctx.fillRect(0, 0, c.width, c.height);
    return c;
  }

  destroy(): void {
    this.scene.textures.remove(this.key);
    this.scene.textures.remove(this.farKey);
  }
}
