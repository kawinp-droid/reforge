import type Phaser from 'phaser';
import { art, lazyArt } from '../art';
import { PIECES } from './atlas';

export type Piece = keyof typeof PIECES;
const SHEET = 'hunt-fx';
/** The pieces of the screen are drawn at 3:2. */
export const SHOWN = 2 / 3;

export const loadPieces = (scene: Phaser.Scene): void => lazyArt(scene, [SHEET]);

/** Marks the pieces on the sheet; to be called once it is loaded. */
export function cutPieces(scene: Phaser.Scene): void {
  if (!scene.textures.exists(SHEET)) return;
  const sheet = scene.textures.get(SHEET);
  if (sheet.has('pip')) return;
  for (const [name, [x, y, w, h]] of Object.entries(PIECES)) sheet.add(name, 0, x, y, w, h);
}

export const sheetKey = (): string => art(SHEET);

export const piece = (scene: Phaser.Scene, x: number, y: number, name: Piece, scale = SHOWN): Phaser.GameObjects.Image =>
  scene.add.image(x, y, sheetKey(), name).setScale(scale);
