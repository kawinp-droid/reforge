import Phaser from 'phaser';
import { t } from '../i18n';
import { getState, onChange } from '../store';
import { C, DEPTH, INK, calm, onShutdown, tappable, txt } from './ui';

export type Tab = 'shop' | 'forge' | 'stock' | 'town';
export const NAV_HEIGHT = 136;
const SCENES: Record<Tab, string> = { shop: 'Shop', forge: 'Forge', stock: 'Stock', town: 'Town' };
const GLOW = 'ui-glow';

/** A soft warm light, for behind whatever is chosen. */
export function glow(scene: Phaser.Scene, x: number, y: number, w: number, h: number): Phaser.GameObjects.Image {
  if (!scene.textures.exists(GLOW)) {
    const canvas = scene.textures.createCanvas(GLOW, 128, 128)!;
    const ctx = canvas.getContext();
    const light = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
    light.addColorStop(0, 'rgba(255,190,90,0.85)');
    light.addColorStop(0.55, 'rgba(255,150,50,0.3)');
    light.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 128, 128);
    canvas.refresh();
  }
  return scene.add.image(x, y, GLOW).setDisplaySize(w, h).setBlendMode(Phaser.BlendModes.ADD);
}

/** How many are waiting at the door: the number only, never how they fared. Follows the save. */
function doorBadge(scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Container {
  const g = scene.add.graphics();
  g.fillStyle(0x000000, 0.4).fillCircle(0, 4, 26);
  g.fillStyle(C.red).fillCircle(0, 0, 25).lineStyle(4, C.goldLight).strokeCircle(0, 0, 25);
  g.fillStyle(0xffffff, 0.22).fillEllipse(0, -11, 30, 14);
  const count = txt(scene, 0, 0, '', 26, INK.white, { weight: 700 });
  const badge = scene.add.container(x, y, [g, count]);
  const show = () => {
    const n = getState().returned.length;
    badge.setVisible(n > 0);
    if (n > 0) count.setText(String(n));
  };
  show();
  onShutdown(scene, onChange(show));
  return badge;
}

/** The four signs at the foot of the screen. Returns where each sits, for the tutorial to point at. */
export function bottomNav(scene: Phaser.Scene, active: Tab): Record<Tab, Phaser.Geom.Rectangle> {
  const { width, height } = scene.scale;
  const top = height - NAV_HEIGHT;
  if (scene.textures.exists('ui-board')) scene.add.image(0, height, 'ui-board').setOrigin(0, 1).setDepth(DEPTH.bar);
  else scene.add.rectangle(0, top, width, NAV_HEIGHT, C.woodDark).setOrigin(0).setDepth(DEPTH.bar);
  const w = width / 4;
  const rects = {} as Record<Tab, Phaser.Geom.Rectangle>;
  (Object.keys(SCENES) as Tab[]).forEach((tab, i) => {
    const on = tab === active;
    const lift = on ? -18 : 0;
    const face = scene.add.container(0, lift);
    const key = on ? 'ui-sign-on' : 'ui-sign';
    if (scene.textures.exists(key)) face.add(scene.add.image(0, 0, key).setDisplaySize(on ? 176 : 164, on ? 142 : 124));
    if (scene.textures.exists(`ui-ico-${tab}`)) {
      const size = on ? 96 : 78;
      const picture = scene.add.image(0, on ? -26 : -18, `ui-ico-${tab}`).setDisplaySize(size, size);
      if (!on) picture.setTint(0xb8a594);
      face.add(picture);
    }
    face.add(txt(scene, 0, on ? 36 : 32, t(`nav.${tab}`), on ? 30 : 27, on ? INK.gold : INK.cream, { weight: on ? 700 : 600, stroke: true }));
    const item = scene.add.container(w * i + w / 2, top + NAV_HEIGHT / 2, [face]).setDepth(DEPTH.bar);
    if (on) {
      const light = glow(scene, 0, -20, 250, 190);
      item.addAt(light, 0);
      if (!calm()) {
        face.y = 6;
        scene.tweens.add({ targets: face, y: lift, duration: 260, ease: 'Back.easeOut', easeParams: [2.6] });
        scene.tweens.add({ targets: light, alpha: { from: 0.55, to: 1 }, duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      }
    }
    tappable(item, w - 8, NAV_HEIGHT - 8, () => {
      if (!on) scene.scene.start(SCENES[tab]);
    });
    if (tab === 'shop') item.add(doorBadge(scene, 56, -48));
    onShutdown(scene, () => item.removeAllListeners());
    rects[tab] = new Phaser.Geom.Rectangle(w * i + 8, top + 8, w - 16, NAV_HEIGHT - 16);
  });
  return rects;
}
