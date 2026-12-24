import Phaser from 'phaser';
import { C, DRAG_PX, INK, onShutdown, plate, tappable, txt } from './ui';

export interface ScrollList {
  /** Add rows here, their y measured from the top of the list. Give each `setData('h', height)`. */
  content: Phaser.GameObjects.Container;
  /** Whether the finger is on the list: rows that have scrolled out of it must not take taps. */
  inside(): boolean;
  offset(): number;
  /** Lets go of the drag under way: the finger is busy with something else. */
  letGo(): void;
  /** Call after filling: `height` of everything, `at` where to scroll to. */
  fill(height: number, at?: number): void;
  destroy(): void;
}

/** A window onto a longer column, moved by dragging (or the wheel). */
export function scrollList(scene: Phaser.Scene, x: number, y: number, w: number, h: number, depth = 0, fade?: number): ScrollList {
  const shape = scene.make.graphics({}, false);
  shape.fillStyle(0xffffff).fillRect(x, y, w, h);
  const content = scene.add.container(x, y).setDepth(depth).setMask(shape.createGeometryMask());
  const bar = scene.add.graphics().setDepth(depth);
  const view = new Phaser.Geom.Rectangle(x, y, w, h);
  let max = 0;
  let at = 0;
  let from: { y: number; at: number; id: number } | null = null;

  const move = (to: number) => {
    at = Phaser.Math.Clamp(to, 0, max);
    content.y = y - at;
    for (const row of content.list as Phaser.GameObjects.Container[]) {
      const half = (row.getData('h') ?? 0) / 2;
      row.visible = row.y + half > at && row.y - half < at + h;
    }
    bar.clear();
    // on a plain ground the row that is cut off sinks into it
    if (fade !== undefined && at < max - 1) {
      bar.fillGradientStyle(fade, fade, fade, fade, 0, 0, 1, 1).fillRect(x, y + h - 28, w - 12, 28);
    }
    if (max > 0) {
      const size = Math.max(60, (h * h) / (h + max));
      bar.fillStyle(C.gold, 0.55).fillRoundedRect(x + w - 8, y + (h - size) * (at / max), 6, size, 3);
    }
  };
  const down = (p: Phaser.Input.Pointer) => {
    if (view.contains(p.x, p.y)) from = { y: p.y, at, id: p.id };
  };
  const drag = (p: Phaser.Input.Pointer) => {
    if (from && p.id === from.id && p.isDown && Math.abs(p.y - from.y) > DRAG_PX) move(from.at - (p.y - from.y));
  };
  const up = () => void (from = null);
  const wheel = (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
    if (view.contains(p.x, p.y)) move(at + dy);
  };
  scene.input.on('pointerdown', down);
  scene.input.on('pointermove', drag);
  scene.input.on('pointerup', up);
  scene.input.on('wheel', wheel);

  let gone = false;
  const destroy = () => {
    if (gone) return;
    gone = true;
    scene.input.off('pointerdown', down);
    scene.input.off('pointermove', drag);
    scene.input.off('pointerup', up);
    scene.input.off('wheel', wheel);
    if (content.scene) content.destroy();
    bar.destroy();
    shape.destroy();
  };
  onShutdown(scene, destroy);

  // the mask hides what has scrolled away but does not stop it being tapped: a row (or a button in one)
  // half out of the window would otherwise take the taps meant for what is drawn there
  const clip = (o: Phaser.GameObjects.GameObject) => {
    const input = o.input;
    if (input && !o.getData('clipped')) {
      o.setData('clipped', true);
      const hit = input.hitAreaCallback;
      input.hitAreaCallback = (area, px, py, go) => {
        const p = scene.input.activePointer;
        return view.contains(p.x, p.y) && hit(area, px, py, go);
      };
    }
    (o as Phaser.GameObjects.Container).list?.forEach(clip);
  };

  return {
    content,
    inside: () => view.contains(scene.input.activePointer.x, scene.input.activePointer.y),
    offset: () => at,
    letGo: up,
    fill(height, to = at) {
      max = Math.max(0, height - h);
      content.list.forEach(clip);
      move(to);
    },
    destroy,
  };
}

/** A row of choices; the chosen one is lit. */
export function tabs(scene: Phaser.Scene, y: number, labels: string[], active: number, onPick: (i: number) => void): Phaser.GameObjects.Container[] {
  const w = (scene.scale.width - 24) / labels.length;
  return labels.map((label, i) => {
    const on = i === active;
    const face = plate(scene, 0, 0, w - 8, 88, on ? 'slot-on' : 'dark');
    const name = txt(scene, 0, 0, label, 30, on ? INK.gold : INK.dim, { weight: on ? 700 : 600, stroke: on });
    const box = scene.add.container(12 + w * i + w / 2, y, [face, name]);
    tappable(box, w - 8, 88, () => {
      if (!on) onPick(i);
    });
    return box;
  });
}
