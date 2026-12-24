import Phaser from 'phaser';
import { BAR, PIECES, RING, SEAL, TONGS, VESSEL } from './atlas';

export { BAR, RING, SEAL, TONGS, VESSEL };
export const FORGE_FX = 'forge-fx';
export type Piece = keyof typeof PIECES;

/** Names the pieces on the loaded sheet. If it did not load, plain shapes stand in, so the game can still be played. */
export function cutForgeArt(scene: Phaser.Scene): void {
  const { textures } = scene;
  const names = Object.keys(PIECES) as Piece[];
  if (!textures.exists(FORGE_FX)) {
    const [w, h] = [2, 3].map(n => Math.max(...names.map(p => PIECES[p][n - 2] + PIECES[p][n])));
    const canvas = textures.createCanvas(FORGE_FX, w, h)!;
    const ctx = canvas.getContext();
    for (const name of names) plain(ctx, name);
    canvas.refresh();
  }
  const sheet = textures.get(FORGE_FX);
  for (const name of names) {
    const [x, y, w, h] = PIECES[name];
    if (!sheet.has(name)) sheet.add(name, 0, x, y, w, h);
  }
}

const PLAIN: [RegExp, string][] = [[/heavy|final|hot-1/, '#ff5a3a'], [/draw/, '#5fe0ff'], [/rush/, '#c07bff'], [/back|trough|tongs|cold|lost|crack/, '#4b4f5a'], [/tap|hot-2|melt|stream|clasp|pointer|badge|rail/, '#ffb040']];

function plain(ctx: CanvasRenderingContext2D, name: Piece): void {
  const [x, y, w, h] = PIECES[name];
  ctx.fillStyle = ctx.strokeStyle = PLAIN.find(([re]) => re.test(name))?.[1] ?? '#ffffff';
  ctx.lineWidth = 8;
  ctx.beginPath();
  if (/^(ring|seal|runes)/.test(name)) {
    const r = name.startsWith('ring') && w > 300 ? RING.far : RING.near;
    ctx.arc(x + w / 2, y + h / 2, r, 0, Math.PI * 2);
    ctx.stroke();
  } else if (name === 'vessel') ctx.strokeRect(x + VESSEL.x, y + VESSEL.y, VESSEL.tube, VESSEL.tall);
  else if (/^(gem|glyph|bubble)/.test(name)) {
    ctx.arc(x + w / 2, y + h / 2, w * 0.32, 0, Math.PI * 2);
    ctx.fill();
  } else if (/^(bar-[ch]o|melt$|stream|clasp|badge|trough|rail|vessel-back|pointer)/.test(name)) ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
}

/** One piece of the sheet, its middle at x, y. */
export const piece = (scene: Phaser.Scene, name: Piece, x = 0, y = 0): Phaser.GameObjects.Image => scene.add.image(x, y, FORGE_FX, name);
export const lit = (scene: Phaser.Scene, name: Piece, x = 0, y = 0): Phaser.GameObjects.Image => piece(scene, name, x, y).setBlendMode('ADD');
