import type Phaser from 'phaser';
import { EASE } from '../fx/Timeline';
import { INK, plate, txt } from '../ui';

const STEP_MS = 24;
const BREATH_MS = 150;
/** A letter and its marks together, so that no vowel ever floats alone. */
const letters = (s: string): string[] => s.match(/\P{M}\p{M}*|\p{M}+/gu) ?? [];

/** How long a line stays: said, then time to have read it. */
export const lineMs = (words: string): number => 240 + letters(words).length * 13 + 900 + letters(words).length * 34;

/** One line that somebody says, at the foot of the picture. Runs on the picture's own time. */
export class Speech {
  readonly box: Phaser.GameObjects.Container;
  private line: Phaser.GameObjects.Text;
  private tag: Phaser.GameObjects.Container;
  private next: Phaser.GameObjects.Text;
  private glyphs: string[];
  private n = 0;
  private wait = 160;
  private clock = 0;

  constructor(scene: Phaser.Scene, who: string, private words: string, private calm: boolean, depth: number) {
    const { width, height } = scene.scale;
    this.line = txt(scene, 0, 4, words, 37, INK.cream, { wrap: 616, weight: 600, stroke: true });
    const h = Math.max(172, this.line.height + 92);
    const name = txt(scene, 0, 0, who, 30, INK.gold, { weight: 700, stroke: true });
    this.tag = scene.add.container(-190, -h / 2 + 2, [plate(scene, 0, 0, Math.max(200, name.width + 64), 64, 'gold'), name]);
    this.next = txt(scene, 290, h / 2 - 32, '▸', 34, INK.gold, { weight: 700 });
    this.box = scene.add.container(width / 2, height - 44 - h / 2, [plate(scene, 0, 0, 676, h, 'dark'), this.line, this.tag, this.next]).setDepth(depth);
    this.glyphs = letters(this.line.getWrappedText(words).join('\n'));
    if (calm) this.finish();
    else this.line.setText(' ');
    this.update(0);
  }

  get said(): boolean {
    return this.n >= this.glyphs.length;
  }

  finish(): void {
    this.n = this.glyphs.length;
    this.line.setText(this.words);
  }

  update(dt: number): void {
    this.clock += dt;
    const open = this.calm ? 1 : EASE.back(Math.min(1, this.clock / 220));
    this.box.setScale(1.06 - 0.06 * open, 0.3 + 0.7 * open).setAlpha(Math.min(1, this.clock / 90 + (this.calm ? 1 : 0)));
    const tag = this.calm ? 1 : EASE.back(Math.min(1, Math.max(0, this.clock - 70) / 240));
    this.tag.setScale(1.6 - 0.6 * tag).setAngle(-9 + 7 * tag);
    this.next.setAlpha(this.said ? 0.6 + 0.4 * Math.sin(this.clock / 190) : 0);
    if (this.said) return;
    for (this.wait -= dt; this.wait <= 0 && !this.said; ) {
      this.n = Math.min(this.glyphs.length, this.n + 2);
      this.wait += /[…!?,\n ]/.test(this.glyphs[this.n - 1]) ? BREATH_MS * 0.5 : STEP_MS;
    }
    if (this.said) this.finish();
    else this.line.setText(this.glyphs.slice(0, this.n).join('') || ' ');
  }

  destroy(): void {
    this.box.destroy();
  }
}
