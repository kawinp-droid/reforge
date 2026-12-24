/** What a bigger shop gives, as three chips with a painted mark each. */
import Phaser from 'phaser';
import { SHOP_SIZE } from '../core/config';
import { t } from '../i18n';
import { paint } from './fx/textures';
import { INK, fitText, plate, txt } from './ui';

export type Gain = 'case' | 'shelf' | 'fast';

function mark(scene: Phaser.Scene, kind: Gain): string {
  return paint(scene, `gain-${kind}`, 72, 72, ctx => {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const shape = (fill: string, draw: () => void) => {
      ctx.beginPath();
      draw();
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#1a0d07';
      ctx.stroke();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    if (kind === 'case') {
      shape('#ffd45a', () => ctx.roundRect(9, 7, 54, 58, 9));
      shape('#7a2c3c', () => ctx.roundRect(17, 14, 38, 38, 5));
      shape('#eef4ff', () => { ctx.moveTo(36, 17); ctx.lineTo(42, 27); ctx.lineTo(39, 42); ctx.lineTo(33, 42); ctx.lineTo(30, 27); ctx.closePath(); });
      shape('#ffd45a', () => ctx.roundRect(27, 41, 18, 5, 2));
    } else if (kind === 'shelf') {
      for (const x of [13, 31, 49]) shape('#cfd8ea', () => { ctx.moveTo(x + 5, 8); ctx.lineTo(x + 11, 18); ctx.lineTo(x + 8, 40); ctx.lineTo(x + 2, 40); ctx.lineTo(x - 1, 18); ctx.closePath(); });
      shape('#b57a46', () => ctx.roundRect(6, 40, 60, 13, 5));
      shape('#8a5a34', () => ctx.roundRect(11, 53, 9, 12, 3));
      shape('#8a5a34', () => ctx.roundRect(52, 53, 9, 12, 3));
    } else {
      // someone in a hurry: a head and shoulders with the wind behind
      shape('#ffcf9a', () => ctx.arc(47, 24, 13, 0, Math.PI * 2));
      shape('#59c46a', () => { ctx.moveTo(29, 64); ctx.quadraticCurveTo(31, 40, 47, 40); ctx.quadraticCurveTo(64, 40, 65, 64); ctx.closePath(); });
      for (const [x, y, w] of [[7, 22, 18], [4, 37, 22], [9, 52, 12]]) shape('#ffe9a8', () => ctx.roundRect(x!, y!, w!, 5, 2));
    }
  });
}

/** The three chips side by side, centred on x,y; each its own container, so that they can pop in one by one. */
export function gainChips(scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Container[] {
  const rows: [Gain, string, string][] = [
    ['case', `+${SHOP_SIZE.places}`, t('grow.gain.case')],
    ['shelf', `+${SHOP_SIZE.shelf}`, t('grow.gain.shelf')],
    ['fast', t('grow.gain.fast'), t('grow.gain.fast.n', { n: Math.round(SHOP_SIZE.waitCut * 100) })],
  ];
  return rows.map(([kind, top, under], i) => {
    const wordy = kind === 'fast';
    return scene.add.container(x + (i - 1) * 208, y, [
      plate(scene, 0, 0, 200, 96, 'light'),
      scene.add.image(-58, 0, mark(scene, kind)),
      fitText(txt(scene, 34, -17, top, wordy ? 28 : 38, wordy ? INK.cream : INK.gold, { weight: 700, stroke: true }), 112),
      fitText(txt(scene, 34, 24, under, 24, wordy ? INK.gold : INK.cream, { weight: 600, stroke: true }), 112),
    ]);
  });
}
