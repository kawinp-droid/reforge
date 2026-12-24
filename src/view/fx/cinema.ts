import Phaser from 'phaser';

/** Black bars above and below. `set(1)` is all the way in, `set(0)` gone. */
export function letterbox(scene: Phaser.Scene, depth: number, tall = 110) {
  const { width, height } = scene.scale;
  // wider and taller than the screen: the camera shakes and punches under them
  const bar = (y: number, origin: number) => scene.add.rectangle(width / 2, y, width * 1.3, tall + 60, 0x000000).setOrigin(0.5, origin).setDepth(depth);
  const top = bar(-60, 0);
  const bottom = bar(height + 60, 1);
  const set = (k: number) => {
    top.y = -60 - (1 - k) * tall;
    bottom.y = height + 60 + (1 - k) * tall;
  };
  set(0);
  return { set, destroy: () => [top, bottom].forEach(b => b.destroy()) };
}

export interface Point { x: number; y: number }

/**
 * A camera push made of layers, so that near things move faster than far ones. The point `focus` of the
 * scene comes to `to` on the glass, `zoom` times as big. Each layer is a container standing at 0,0; `near`
 * is 1 for the subject, less behind it, more in front.
 */
export function pushLayers(layers: [Phaser.GameObjects.Container, number][], focus: Point, to: Point, zoom: number): void {
  for (const [layer, near] of layers) {
    layer.setScale(1 + (zoom - 1) * near).setPosition((to.x - focus.x * zoom) * near, (to.y - focus.y * zoom) * near);
  }
}
