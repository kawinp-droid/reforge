/** What the guild's full-screen scenes stand on: its banners, the party, and the arched way into a place. */
import Phaser from 'phaser';
import { art, portraitKey, thumb } from './art';
import { paint } from './fx/textures';
import { C, calm, plate } from './ui';

/** The way in: an arched opening this big. */
export const GW = 600;
export const GH = 560;

/** The place itself, filling the arch; dark while it is shut. */
export function archGate(scene: Phaser.Scene, x: number, y: number, id: string, shut: boolean): Phaser.GameObjects.Image {
  const name = art(`dgn-${id}`);
  const source = scene.textures.get(name).getSourceImage() as HTMLImageElement;
  const arch = (ctx: CanvasRenderingContext2D, inset: number) => {
    ctx.beginPath();
    ctx.roundRect(inset, inset, GW - inset * 2, GH - inset * 2, [260 - inset, 260 - inset, 24, 24]);
  };
  const key = paint(scene, `path-gate-${name}-${shut ? 'shut' : 'open'}`, GW, GH, ctx => {
    arch(ctx, 0);
    ctx.fillStyle = '#1a0d07';
    ctx.fill();
    arch(ctx, 8);
    ctx.fillStyle = '#d9a640';
    ctx.fill();
    arch(ctx, 22);
    ctx.save();
    ctx.clip();
    const back = ctx.createRadialGradient(GW / 2, GH / 2, 40, GW / 2, GH / 2, GW * 0.6);
    back.addColorStop(0, shut ? '#3a3050' : '#fff3cf');
    back.addColorStop(1, shut ? '#140f1e' : '#e0a95c');
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, GW, GH);
    const k = Math.max(GW / source.width, GH / source.height);
    ctx.drawImage(source, (GW - source.width * k) / 2, (GH - source.height * k) / 2, source.width * k, source.height * k);
    if (shut) {
      ctx.fillStyle = 'rgba(14,8,26,0.68)';
      ctx.fillRect(0, 0, GW, GH);
    }
    ctx.restore();
  });
  return scene.add.image(x, y, key);
}

/** The guild's banner: a red cloth on a pole with a gold crest. */
export function guildFlag(scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Container {
  const g = scene.add.graphics();
  g.fillStyle(C.ink).fillRect(-7, -96, 14, 250);
  g.fillStyle(0x9a6636).fillRect(-3, -92, 6, 242);
  const cloth = [[-52, -78], [52, -78], [52, 62], [0, 30], [-52, 62]].map(([px, py]) => new Phaser.Math.Vector2(px, py));
  g.fillStyle(0xa82a22).fillPoints(cloth, true);
  g.lineStyle(7, C.ink).strokePoints(cloth, true, true);
  g.lineStyle(4, C.goldLight).lineBetween(-45, -66, 45, -66);
  g.fillStyle(C.goldLight).fillPoints([[0, -46], [20, -22], [0, 8], [-20, -22]].map(([px, py]) => new Phaser.Math.Vector2(px, py)), true);
  g.fillStyle(0xa82a22).fillCircle(0, -20, 7);
  g.fillStyle(C.goldLight).fillCircle(0, -100, 12);
  return scene.add.container(x, y, [g]);
}

/** The camp before the way: the banners at the sides and the party between, their heads at `y`. */
export function guildCamp(scene: Phaser.Scene, y: number, looks: number[] = [0, 1, 2]): Phaser.GameObjects.GameObject[] {
  const { width: w } = scene.scale;
  const flags = [guildFlag(scene, 68, y - 70), guildFlag(scene, w - 68, y - 70)];
  const party = looks.map((look, i) => {
    const x = w / 2 + (i - (looks.length - 1) / 2) * 150;
    const pic = scene.add.container(x, y, [plate(scene, 0, 0, 132, 132, 'slot-on'), thumb(scene, 0, 0, 112, portraitKey(look))]);
    if (!calm()) scene.tweens.add({ targets: pic, y: y - 12, delay: 200 + i * 130, duration: 300, yoyo: true, repeat: -1, repeatDelay: 500, ease: 'Quad.easeOut' });
    return pic;
  });
  return [...flags, ...party];
}
