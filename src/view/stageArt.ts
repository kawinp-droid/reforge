/** The painted pieces of the stages: cut blue gems in gold settings on a gold chain, and the reward's pieces. */
import Phaser from 'phaser';
import { t } from '../i18n';
import { art, fit } from './art';
import { paint } from './fx/textures';
import { priceCoin } from './haggleArt';
import { tickIcon } from './hunt/supplyIcons';
import { type RewardItem, type StageMark, stageMarks } from './pathLogic';
import { INK, calm, fitText, plate, txt } from './ui';

const LINE = '#1c0f08';

function polygon(ctx: CanvasRenderingContext2D, n: number, r: number, turn: number): [number, number][] {
  const pts = Array.from({ length: n }, (_, i): [number, number] => {
    const a = turn + (i / n) * Math.PI * 2;
    return [64 + Math.cos(a) * r, 64 + Math.sin(a) * r];
  });
  trace(ctx, pts);
  return pts;
}

function trace(ctx: CanvasRenderingContext2D, pts: [number, number][]): void {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

/** The colours of a gem's facets, from the brightest down. */
const STONE: Record<StageMark, [string, string, string, string]> = {
  done: ['#d8f6ff', '#57c2ff', '#2380d8', '#0f4788'],
  now: ['#ffffff', '#9be8ff', '#2fa6ee', '#1462b0'],
  next: ['#6a7096', '#3d426a', '#262a4a', '#15172e'],
};

/** An eight-sided gold setting with a cut stone in it, 128 square. */
export function gemKey(scene: Phaser.Scene, mark: StageMark): string {
  return paint(scene, `stage-gem-${mark}`, 128, 128, ctx => {
    ctx.lineJoin = 'round';
    const turn = Math.PI / 8;
    const gold = ctx.createLinearGradient(10, 10, 118, 118);
    const dim = mark === 'next';
    gold.addColorStop(0, dim ? '#b39a6a' : '#fff0b8');
    gold.addColorStop(0.45, dim ? '#80622f' : '#d89c34');
    gold.addColorStop(0.75, dim ? '#4e3a1a' : '#8a5a18');
    gold.addColorStop(1, dim ? '#8a6c38' : '#f0c056');
    polygon(ctx, 8, 60, turn);
    ctx.fillStyle = gold;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = LINE;
    ctx.stroke();
    polygon(ctx, 8, 46, turn);
    ctx.fillStyle = LINE;
    ctx.fill();
    const [hi, mid, low, deep] = STONE[mark];
    const outer = polygon(ctx, 8, 41, turn);
    ctx.fillStyle = mid;
    ctx.fill();
    const table = polygon(ctx, 8, 22, turn);
    // the slopes between the rim and the flat top, lit from the upper left
    const shade = [low, deep, deep, low, mid, hi, hi, mid];
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      trace(ctx, [outer[i], outer[j], table[j], table[i]]);
      ctx.fillStyle = shade[i];
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.stroke();
    }
    trace(ctx, table);
    const face = ctx.createLinearGradient(45, 45, 85, 85);
    face.addColorStop(0, hi);
    face.addColorStop(1, low);
    ctx.fillStyle = face;
    ctx.fill();
    ctx.fillStyle = dim ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.ellipse(54, 52, 8, 4.5, -Math.PI / 4, 0, Math.PI * 2);
    ctx.fill();
    // four claws hold the stone
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 - Math.PI / 4;
      ctx.beginPath();
      ctx.arc(64 + Math.cos(a) * 45, 64 + Math.sin(a) * 45, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = gold;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = LINE;
      ctx.stroke();
    }
  });
}

/** One link of the gold chain, lit or dull. */
function linkKey(scene: Phaser.Scene, lit: boolean): string {
  return paint(scene, `stage-link-${lit ? 'on' : 'off'}`, 48, 28, ctx => {
    ctx.beginPath();
    ctx.roundRect(5, 5, 38, 18, 9);
    ctx.lineWidth = 11;
    ctx.strokeStyle = LINE;
    ctx.stroke();
    ctx.lineWidth = 6;
    ctx.strokeStyle = lit ? '#eeb844' : '#6e5a3c';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(14, 4);
    ctx.lineTo(34, 4);
    ctx.lineWidth = 2;
    ctx.strokeStyle = lit ? '#fff3c4' : '#9a835a';
    ctx.stroke();
  });
}

export interface StageTrack {
  box: Phaser.GameObjects.Container;
  gems: Phaser.GameObjects.Image[];
}

/**
 * The row of three marks with stage `n` under way (4: all done), `gap` between the gems, scaled by `k`. The present one
 * is larger and glows.
 */
export function stageTrack(scene: Phaser.Scene, x: number, y: number, n: number, gap = 210, k = 1): StageTrack {
  const marks = stageMarks(n);
  const box = scene.add.container(x, y);
  for (let i = 0; i < 2; i++) {
    const from = (i - 1) * gap;
    const links = Math.floor((gap - 56 * k) / (26 * k));
    for (let l = 0; l < links; l++) {
      const lx = from + gap / 2 + (l - (links - 1) / 2) * 26 * k;
      box.add(scene.add.image(lx, 0, linkKey(scene, marks[i] === 'done')).setScale(k * (l % 2 ? 0.8 : 1)));
    }
  }
  const gems = marks.map((mark, i) => {
    const gx = (i - 1) * gap;
    const size = (mark === 'now' ? 90 : 66) * k;
    if (mark !== 'next') {
      const glow = scene.add.image(gx, 0, 'fx-dot').setDisplaySize(size * 2, size * 2).setTint(0x4ab8ff).setBlendMode('ADD').setAlpha(mark === 'now' ? 0.85 : 0.35);
      box.add(glow);
      if (mark === 'now' && !calm()) scene.tweens.add({ targets: glow, alpha: 0.35, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
    const gem = scene.add.image(gx, 0, gemKey(scene, mark)).setDisplaySize(size, size);
    box.add(gem);
    if (mark === 'done') box.add(scene.add.image(gx + size * 0.34, size * 0.3, tickIcon(scene)).setDisplaySize(36 * k, 36 * k));
    box.add(fitText(txt(scene, gx, 58 * k, t(`path.stage.${i + 1}`), Math.round((mark === 'now' ? 30 : 25) * k), mark === 'now' ? INK.gold : mark === 'done' ? INK.cream : INK.dim, { weight: 700, stroke: true }), gap - 16));
    return gem;
  });
  return { box, gems };
}

/** A reward's piece on a plate of its own, `size` square: a material with its count, coins, or a riddle. */
export function rewardPiece(scene: Phaser.Scene, x: number, y: number, size: number, item: RewardItem): Phaser.GameObjects.Container {
  const wide = item.kind === 'riddle' ? size * 3.4 : item.kind === 'coins' ? size * 2.3 : size;
  const box = scene.add.container(x, y, [plate(scene, 0, 0, wide, size, item.kind === 'riddle' ? 'slot-on' : 'slot')]).setData('w', wide);
  if (item.kind === 'mat') {
    box.add(fit(scene.add.image(0, -size * 0.04, art(`mat-${item.id}`)), size * 0.74));
    box.add(txt(scene, size * 0.46, size * 0.3, `×${item.n}`, Math.round(size * 0.3), INK.gold, { weight: 700, stroke: true, origin: [1, 0.5] }));
  } else if (item.kind === 'coins') {
    box.add(priceCoin(scene, -wide / 2 + size * 0.48, 0, size * 0.68));
    box.add(fitText(txt(scene, size * 0.34, -1, item.n.toLocaleString('en-US'), Math.round(size * 0.4), INK.gold, { weight: 700, stroke: true }), wide - size * 1.05));
  } else box.add(fitText(txt(scene, 0, -1, t('path.reward.riddle'), Math.round(size * 0.44), INK.green, { weight: 700 }), wide - 18));
  return box;
}

/** Lays pieces side by side around `x`, shrunk to fit `max` wide. */
export function rewardRow(scene: Phaser.Scene, x: number, y: number, size: number, items: RewardItem[], max: number): Phaser.GameObjects.Container {
  const pieces = items.map(item => rewardPiece(scene, 0, 0, size, item));
  const space = 10;
  const total = pieces.reduce((w, p) => w + (p.getData('w') as number), 0) + space * (pieces.length - 1);
  let at = -total / 2;
  for (const p of pieces) {
    const w = p.getData('w') as number;
    p.x = at + w / 2;
    at += w + space;
  }
  return scene.add.container(x, y, pieces).setScale(Math.min(1, max / total));
}
