import Phaser from 'phaser';
import { art } from '../art';
import type { Point } from '../fx/cinema';

const W = 720;
const H = 1280;
const COLS = 24;
const ROWS = 40;
/** The end of the road in the picture, where all its lines meet. */
const FAR = { x: 330, y: 560 };
/** Things are never nearer to the eye than this: behind it they are out of the picture. */
const NEAREST = 0.07;
const step = (a: number, b: number, v: number) => Phaser.Math.SmoothStep(v, a, b);

/** How near a point of the painting is (1 at our feet, 0 at the sky's edge): the road, the houses on both sides, the hills. */
function near(x: number, y: number): number {
  const road = (y - FAR.y) / (H - FAR.y);
  const left = (1 - step(190, 262, x)) * (0.17 + 0.3 * Math.max(0, 1 - x / 190));
  const smithy = step(338, 396, x) * 0.285;
  const sky = 0.06 + 0.05 * Math.max(0, (FAR.y - y) / FAR.y);
  return Math.max(road, left, smithy, sky);
}

/**
 * The painted street as a space to walk into: the picture lies on a net whose points have a distance, and going forward
 * moves each by its own. `go` is how far (1 is the length of the nearest cobbles).
 */
export class Street {
  readonly img: Phaser.GameObjects.Mesh | Phaser.GameObjects.Image;
  private net: { x: number; y: number; d: number }[] = [];
  private go = 0;
  private focus: Point = { x: W / 2, y: H / 2 };
  private zoom = 1;

  constructor(private scene: Phaser.Scene, key: string, cell: Phaser.GameObjects.Container) {
    if (scene.sys.renderer.type !== Phaser.WEBGL) {
      this.img = scene.add.image(0, 0, art(key));
    } else {
      const uvs: number[] = [];
      const at: number[] = [];
      const faces: number[] = [];
      for (let r = 0; r <= ROWS; r++) {
        for (let c = 0; c <= COLS; c++) {
          const [u, v] = [c / COLS, r / ROWS];
          this.net.push({ x: u * W, y: v * H, d: 1 / near(u * W, v * H) });
          at.push(0, 0);
          uvs.push(u, v);
          if (r === ROWS || c === COLS) continue;
          const i = r * (COLS + 1) + c;
          faces.push(i, i + COLS + 1, i + 1, i + 1, i + COLS + 1, i + COLS + 2);
        }
      }
      const mesh = scene.add.mesh(0, 0, art(key));
      mesh.addVertices(at, uvs, faces);
      mesh.hideCCW = false;
      // the points are put on the glass here, not by the mesh's own camera
      (mesh as unknown as { preUpdate(): void }).preUpdate = () => {};
      // the mesh has its own point for every corner of every face
      const all = this.net;
      this.net = faces.map(i => all[i]);
      this.img = mesh;
    }
    cell.add(this.img);
    this.look(0, this.focus, 1);
  }

  private push(d: number): number {
    return d / Math.max(NEAREST, d - this.go);
  }

  /** Where a point of the painting is on the glass; `d` for something that stands nearer than what is painted there. */
  glass(x: number, y: number, d = 1 / near(x, y)): Point & { size: number } {
    const { width, height } = this.scene.scale;
    const k = this.push(d);
    const s = Math.max(width / W, height / H) * this.zoom;
    return { x: width / 2 + (FAR.x + (x - FAR.x) * k - this.focus.x) * s, y: height / 2 + (FAR.y + (y - FAR.y) * k - this.focus.y) * s, size: k * s };
  }

  /**
   * `focus` stands in the middle of the glass: a point of the far end of the street, or, as `k` goes to 1,
   * the place `at` in the painting, wherever going forward has moved it.
   */
  look(go: number, focus: Point, zoom: number, at: Point = focus, k = 0): void {
    this.go = go;
    this.zoom = zoom;
    const near1 = this.push(1 / near(at.x, at.y));
    const to = { x: FAR.x + (at.x - FAR.x) * near1, y: FAR.y + (at.y - FAR.y) * near1 };
    this.focus = { x: focus.x + (to.x - focus.x) * k, y: focus.y + (to.y - focus.y) * k };
    if (!(this.img instanceof Phaser.GameObjects.Mesh)) {
      const a = this.glass(W / 2, H / 2, 3);
      this.img.setPosition(a.x, a.y).setScale((a.size * W) / this.img.width);
      return;
    }
    const v = this.img.vertices as unknown as { vx: number; vy: number }[];
    this.net.forEach((p, i) => {
      const g = this.glass(p.x, p.y, p.d);
      v[i].vx = g.x;
      v[i].vy = g.y;
    });
  }
}
