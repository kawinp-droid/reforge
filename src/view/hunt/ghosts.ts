import type Phaser from 'phaser';

/** Room beside the screen in which figures are still drawn: nothing may appear at its edge. */
const EDGE = 190;

/** Whether a figure standing here is on the screen, or close to it. */
export function onScreen(scene: Phaser.Scene, x: number, y: number, h: number): boolean {
  const v = scene.cameras.main.worldView;
  // before the first frame the camera does not know yet
  return v.width === 0 || (x > v.x - EDGE && x < v.right + EDGE && y > v.y - 40 && y - h < v.bottom + EDGE);
}

/** Where a figure has just been: a few pictures of it that fade out, used again and again. */
export class Ghosts {
  private pics: Phaser.GameObjects.Image[] = [];
  private at: { x: number; y: number; age: number }[] = [];
  private next = 0;
  private wait = 0;
  private live = 0;

  /** They lie in the figure's own `root`, at the very back, so that they are sorted with it. */
  constructor(scene: Phaser.Scene, root: Phaser.GameObjects.Container, n: number, key: string, private color: number, private life = 0.24, private alpha = 0.5) {
    for (let i = 0; i < n; i++) {
      const img = scene.add.image(0, 0, key).setVisible(false);
      root.addAt(img, 0);
      this.pics.push(img);
      this.at.push({ x: 0, y: 0, age: Infinity });
    }
  }

  /** Leaves one behind every `every` seconds: a copy of `pic`, whose own place in the world is given. */
  leave(dt: number, every: number, pic: Phaser.GameObjects.Image, x: number, y: number, turn: number, sx: number, sy: number): void {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = every;
    const img = this.pics[this.next]!;
    const at = this.at[this.next]!;
    this.next = (this.next + 1) % this.pics.length;
    if (img.texture !== pic.texture) img.setTexture(pic.texture.key);
    img.setOrigin(pic.originX, pic.originY).setRotation(turn).setScale(sx, sy).setTintFill(this.color).setVisible(true);
    at.x = x;
    at.y = y;
    at.age = 0;
    this.live = this.pics.length;
  }

  /** `x`, `y`: where `root` is now. */
  update(dt: number, x: number, y: number): void {
    if (!this.live) return;
    this.live = 0;
    for (let i = 0; i < this.pics.length; i++) {
      const at = this.at[i]!;
      const img = this.pics[i]!;
      if (!img.visible) continue;
      at.age += dt;
      if (at.age >= this.life) img.setVisible(false);
      else {
        img.setPosition(at.x - x, at.y - y).setAlpha(this.alpha * (1 - at.age / this.life));
        this.live++;
      }
    }
  }

  clear(): void {
    this.live = 0;
    for (const img of this.pics) img.setVisible(false);
  }
}
