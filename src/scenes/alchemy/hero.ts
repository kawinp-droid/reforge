import Phaser from 'phaser';
import { Actor, type Pose } from '../../view/fx/Actor';
import { ALCHEMY, CAST, type AlchemyPose } from '../../view/poses';

/** The drawings, and the other three moments of the cast (`cast` itself is the release). */
export type CasterPose = AlchemyPose | 'gather' | 'push' | 'follow';

/** The drawings leave this much of their 720 rows filled: heights are given for what is seen. */
const SEEN = 540;

/**
 * The hero at the alchemy table, `tall` pixels seen, standing on `bottom` (the screen's edge, or behind
 * something: the drawings are cut at the thighs). A missing drawing falls back to the old portrait.
 */
export function alchemyHero(scene: Phaser.Scene, first: CasterPose, tall: number, depth: number, x: number, bottom: number): Actor<CasterPose> {
  const old: Pose = { key: 'hero', w: 433, h: 640, footX: 0.5, footY: 1 };
  const poses = {} as Record<CasterPose, Pose>;
  const loaded = (pic: Pose, other: Pose) => (scene.textures.exists(pic.key) ? pic : other);
  for (const [name, pic] of Object.entries(ALCHEMY)) poses[name as AlchemyPose] = loaded(pic, old);
  const arm = poses.cast;
  poses.cast = loaded(CAST.release, arm);
  for (const name of ['gather', 'push', 'follow'] as const) poses[name] = loaded(CAST[name], arm);
  const actor = new Actor<CasterPose>(scene, poses, first, tall / SEEN, depth, x, bottom + 6);
  actor.light = 1;
  return actor;
}

/** He lunges in from the side and settles. */
export function lunge(scene: Phaser.Scene, actor: Actor<CasterPose>, from: number): void {
  const home = actor.x;
  actor.x = home + from;
  actor.kick(-0.08, from < 0 ? 9 : -9);
  actor.update(0);
  scene.tweens.add({ targets: actor, x: home, duration: 230, ease: 'Back.easeOut', onComplete: () => actor.kick(0.07) });
}

/** Lids over the wide eyes of the sooty face; `shut` 0-1. Drawn where the picture is now. */
export function lids(g: Phaser.GameObjects.Graphics, actor: Actor<CasterPose>, shut: number): void {
  g.clear();
  const img = actor.img;
  if (shut <= 0 || actor.pose !== 'soot' || img.texture.key !== ALCHEMY.soot.key) return;
  g.setPosition(img.x, img.y).setRotation(img.rotation).setScale(img.scaleX, img.scaleY);
  const ox = img.originX * img.width;
  const oy = img.originY * img.height;
  for (const [x, y, rx, ry] of [[163, 302, 14, 11], [211, 304, 11, 11]] as const) {
    g.fillStyle(0xeec6a6).fillEllipse(x - ox, y - oy - ry * (1 - shut), rx * 2 + 3, ry * 2 * shut + 2);
    g.lineStyle(3, 0x2a1a16).lineBetween(x - ox - rx, y - oy + ry * (shut * 2 - 1) * 0.6, x - ox + rx, y - oy + ry * (shut * 2 - 1) * 0.6);
  }
}
