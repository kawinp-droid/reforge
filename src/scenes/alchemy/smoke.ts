import Phaser from 'phaser';

const KEY = 'alch-smoke';
const MAX = 60;

const INK_KEY = 'alch-smoke-ink';
const LOBES: [number, number, number][] = [[64, 70, 44], [34, 66, 28], [94, 66, 29], [48, 40, 29], [82, 42, 27], [66, 92, 30]];

/**
 * A puff in two parts, so that many of them make one cloud: a dark shape, drawn under every body so that ink shows
 * only round the whole, and the body, with no line of its own, shaded by soft crescents. Greys, for a tint to colour.
 */
function makeTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(KEY)) return;
  const ink = scene.make.graphics({ x: 0, y: 0 }, false);
  ink.fillStyle(0x0b080e);
  for (const [x, y, r] of LOBES) ink.fillCircle(x, y, r + 6);
  ink.generateTexture(INK_KEY, 128, 128);
  ink.destroy();

  const body = scene.textures.createCanvas(KEY, 128, 128)!;
  const c = body.context;
  for (const [x, y, r] of LOBES) {
    // a soft rim, so that where two tones meet there is no edge
    const fill = c.createRadialGradient(x, y, r - 3, x, y, r);
    fill.addColorStop(0, 'rgb(190,190,190)');
    fill.addColorStop(1, 'rgba(190,190,190,0)');
    c.fillStyle = fill;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  c.globalCompositeOperation = 'source-atop';
  c.lineCap = 'round';
  const arc = (lobe: number, scale: number, from: number, to: number, width: number, style: string) => {
    const [x, y, r] = LOBES[lobe];
    c.strokeStyle = style;
    c.lineWidth = width;
    c.beginPath();
    c.arc(x, y, r * scale, (from * Math.PI) / 180, (to * Math.PI) / 180);
    c.stroke();
  };
  for (const lobe of [5, 2, 0]) {
    arc(lobe, 0.66, 20, 140, 15, 'rgba(0,0,0,0.12)');
    arc(lobe, 0.72, 40, 120, 7, 'rgba(0,0,0,0.14)');
  }
  for (const lobe of [3, 4, 1]) {
    arc(lobe, 0.62, 195, 285, 13, 'rgba(255,255,255,0.2)');
    arc(lobe, 0.66, 210, 265, 5, 'rgba(255,255,255,0.45)');
  }
  body.refresh();
}

export interface Puff {
  x: number; y: number;
  /** Across, in pixels. */
  size: number;
  vx?: number; vy?: number;
  /** 0 stays for good. */
  life?: number;
  wait?: number;
  color: number;
  depth?: number;
  /** Where its ink lies: under every body of the same cloud. */
  under?: number;
}

interface Bit { img: Phaser.GameObjects.Image; ink: Phaser.GameObjects.Image; o: Required<Puff>; age: number; live: boolean }

/** Thick rolling smoke, from a fixed set of puffs. */
export class SmokeCloud {
  private bits: Bit[] = [];

  constructor(private scene: Phaser.Scene) {
    makeTexture(scene);
  }

  puff(p: Puff): void {
    let bit = this.bits.find(b => !b.live);
    if (!bit) {
      if (this.bits.length >= MAX) return;
      bit = { img: this.scene.add.image(0, 0, KEY), ink: this.scene.add.image(0, 0, INK_KEY), o: undefined as never, age: 0, live: false };
      this.bits.push(bit);
    }
    bit.o = { vx: 0, vy: 0, life: 0, wait: 0, depth: 3.2, under: 2.9, ...p };
    bit.age = -bit.o.wait;
    bit.live = true;
    bit.img.setTint(p.color).setDepth(bit.o.depth).setVisible(false).setRotation(((this.bits.indexOf(bit) % 7) - 3) * 0.3);
    bit.ink.setDepth(bit.o.under).setVisible(false);
  }

  update(dt: number): void {
    for (const [i, b] of this.bits.entries()) {
      if (!b.live) continue;
      b.age += dt;
      if (b.age < 0) continue;
      const { o } = b;
      const k = o.life ? b.age / o.life : 0;
      if (k >= 1) {
        b.live = false;
        b.img.setVisible(false);
        b.ink.setVisible(false);
        continue;
      }
      // thrown out fast, then it hangs and rolls upward
      const drift = (1 - Math.exp(-b.age / 190)) * 0.19;
      const grow = Math.min(1, b.age / 170);
      const pop = grow < 1 ? 0.3 + 0.7 * Phaser.Math.Easing.Back.Out(grow) : 1;
      const churn = Math.sin(b.age / 230 + i);
      const thin = k > 0.55 ? 1 - (k - 0.55) / 0.45 : 1;
      const size = (o.size / 116) * pop * (1 + k * 0.35) * (o.life ? 0.4 + 0.6 * thin : 1);
      b.img.setVisible(true)
        .setPosition(o.x + o.vx * drift + churn * 4, o.y + o.vy * drift - (o.life ? k * k * 190 : 0))
        .setScale(size * (1 + churn * 0.04), size * (1 - churn * 0.04))
        .setAlpha(thin)
        .setAngle(b.img.angle + (dt / 1000) * (i % 2 ? 24 : -24) * (o.life ? 1 : 0.15));
      b.ink.setVisible(true).setPosition(b.img.x, b.img.y).setScale(b.img.scaleX, b.img.scaleY).setAngle(b.img.angle).setAlpha(thin * thin);
    }
  }
}
