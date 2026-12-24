/** The dwarf at his own small anvil, under the gauges: swinging, how far along, or why he stands still. */
import Phaser from 'phaser';
import { dwarfMs, dwarfStop, forgedRecipes, setDwarfRecipe } from '../../core/helpers';
import { recipeKey } from '../../core/craft';
import type { Recipe, Weapon } from '../../core/types';
import { t } from '../../i18n';
import { act, getState } from '../../store';
import { art, fit, lazyArt, matKeys, weaponPic } from '../../view/art';
import type { Fx } from '../../view/fx/Fx';
import { paletteOf } from '../../view/fx/palette';
import { HELPER_ART } from '../../view/helperArt';
import { scrollList } from '../../view/list';
import { sfx } from '../../view/sound';
import { INK, button, calm, fitText, plate, popup, tappable, txt } from '../../view/ui';

/** One blow, up and down. */
const BEAT_MS = 1000;
/** He is shown from the waist up: this much of his picture's height, with the room above for the raised hammer. */
const WAIST = 440;
const MAX_SCALE = 0.4;

export const dwarfKeys = (): string[] => {
  const s = getState();
  if (!s.helpers.dwarf.level) return [];
  return [...HELPER_ART.dwarf, 'up-anvil', ...matKeys([...new Set(forgedRecipes(s).flatMap(r => [r.metal, r.core, r.grip]))])];
};

export class ForgeDwarf {
  private pic: Phaser.GameObjects.Image;
  private bar: Phaser.GameObjects.Graphics;
  private face: Phaser.GameObjects.Container;
  private sign: Phaser.GameObjects.Container;
  private words: Phaser.GameObjects.Text;
  private shown = '';
  private t = 0;
  private blows = 0;
  private down = false;
  private made: number;
  private pleased = 0;
  private fill = 0;
  private readonly cx: number;
  private readonly w: number;

  /**
   * `x`, `top`, `w`, `h`: the room he has. `changed`: he has made something, so the store and the shelf are not
   * what the screen last drew.
   */
  constructor(private scene: Phaser.Scene, private fx: Fx, x: number, private top: number, w: number, private h: number, depth: number, private changed: () => void) {
    const cx = (this.cx = x + w / 2);
    this.w = w;
    this.made = getState().helpers.dwarf.made;
    const foot = top + h - 6;
    const board = plate(scene, cx, top + h / 2, w + 20, h, 'wood').setDepth(depth);
    board.setInteractive({ useHandCursor: true }).on('pointerup', () => this.open());
    const anvil = scene.add.image(x + 168, foot + 2, art('up-anvil')).setOrigin(0.5, 1).setDepth(depth + 0.2);
    fit(anvil, 104, 84);
    // cropped at the waist, so that what is left can be large enough to read on a short phone
    this.pic = scene.add.image(x + 80, foot, art('dwarf-idle')).setOrigin(0.5, 1).setDepth(depth + 0.1);
    const scale = Math.min(MAX_SCALE, (h - 8) / WAIST);
    this.pic.setScale(scale).setCrop(0, 0, this.pic.width, WAIST).setY(foot + (this.pic.height - WAIST) * scale);
    this.face = scene.add.container(x + w - 32, top + 40).setDepth(depth + 0.3);
    this.words = txt(scene, x + w - 32, top + 93, '', 28, INK.gold, { weight: 700, stroke: true }).setDepth(depth + 0.3);
    this.bar = scene.add.graphics().setDepth(depth + 0.4);
    this.sign = scene.add.container(cx, top + h - 24).setDepth(depth + 0.5);
  }

  update(dt: number): void {
    const s = getState();
    const d = s.helpers.dwarf;
    const stop = d.on ? dwarfStop(s) : null;
    const working = d.on && !stop;
    if (d.made !== this.made) {
      this.made = d.made;
      this.done(d.last);
      this.changed();
    }
    this.draw(d.recipe, d.on, stop);

    this.fill = working ? Math.min(1, d.ms / dwarfMs(d.level)) : 0;
    this.bar.clear();
    const left = this.cx - this.w / 2 + 8;
    const y = this.top + this.h - 20;
    if (working) {
      this.bar.fillStyle(0x1a0d07, 0.9).fillRoundedRect(left, y, this.w - 16, 14, 7);
      this.bar.fillStyle(0xffb43c).fillRoundedRect(left + 2, y + 2, Math.max(10, (this.w - 20) * this.fill), 10, 5);
    }

    if (this.pleased > 0) {
      this.pleased -= dt;
      return this.pose('dwarf-happy');
    }
    if (!working) {
      this.t = 0;
      return this.pose('dwarf-idle');
    }
    this.t += dt;
    const down = this.t % BEAT_MS > BEAT_MS * 0.6;
    this.pose(down ? 'dwarf-down' : 'dwarf-up');
    if (down && !this.down) this.blow();
    this.down = down;
  }

  private pose(key: string): void {
    if (this.pic.getData('key') === key || !this.scene.textures.exists(key)) return;
    this.pic.setData('key', key).setTexture(key);
  }

  private blow(): void {
    const x = this.cx - this.w / 2 + 164;
    const y = this.top + this.h - 74;
    const p = paletteOf(null);
    this.fx.sparks(x, y, 9, p, { spread: 160, speed: 380, size: 0.32, gravity: 900, life: 300 });
    // every other blow, and softly: it goes on for minutes
    if (this.blows++ % 2 === 0) sfx('hammer', 0, 0.22);
  }

  private done(weapon: Weapon | null): void {
    this.pleased = 2200;
    if (!weapon) return;
    const x = this.cx + 20;
    const y = this.top + this.h - 76;
    sfx('success', 0, 0.5);
    this.fx.sparks(x, y, 22, paletteOf(weapon.element), { spread: 360, speed: 520, size: 0.4, gravity: 300, life: 500 });
    const pic = weaponPic(this.scene, x, y, 104, weapon.recipe, weapon.quality, weapon.element).setDepth(40);
    const word = txt(this.scene, this.cx - 20, this.top + 22, `+1 ${t(`type.${weapon.recipe.type}`)} (${t(`quality.${weapon.quality}`)})`, 26, INK.gold, { weight: 700, stroke: true }).setDepth(40);
    if (!calm()) {
      pic.setScale(0);
      this.scene.tweens.add({ targets: pic, scale: 1, y: y - 70, duration: 340, ease: 'Back.easeOut' });
    }
    this.scene.tweens.add({ targets: [pic, word], alpha: 0, delay: 1800, duration: 300, onComplete: () => {
      pic.destroy();
      word.destroy();
    } });
  }

  private draw(recipe: Recipe | null, on: boolean, stop: ReturnType<typeof dwarfStop>): void {
    const why = !on ? t('dwarf.off') : !stop ? '' : stop.why === 'recipe' ? t('dwarf.pick') : stop.why === 'shelf' ? t('dwarf.full')
      : t('dwarf.short', { name: stop.ids.map(id => t(`mat.${id}`)).join(' ') });
    const key = `${recipe ? recipeKey(recipe) : ''}|${why}`;
    if (key === this.shown) return;
    this.shown = key;
    this.face.removeAll(true);
    this.face.add(plate(this.scene, 0, 0, 64, 64, 'slot'));
    this.face.add(recipe
      ? weaponPic(this.scene, 0, 0, 52, recipe)
      : txt(this.scene, 0, -2, '+', 46, INK.gold, { weight: 700 }));
    this.words.setText(recipe ? t('dwarf.change') : t('dwarf.recipe'));
    this.sign.removeAll(true);
    if (!why) return;
    const words = fitText(txt(this.scene, 0, -1, why, 28, INK.white, { weight: 700, stroke: true }), this.w - 24);
    this.sign.add([plate(this.scene, 0, 0, Math.min(this.w + 16, words.displayWidth + 32), 44, on ? 'gold' : 'dark'), words]);
  }

  /** Which of the recipes already forged he is to make. */
  private open(): void {
    const scene = this.scene;
    const { width, height } = scene.scale;
    const all = forgedRecipes(getState());
    const layer = popup(scene);
    const h = Math.min(980, height - 240);
    const y = height / 2;
    const top = y - h / 2;
    layer.add([
      plate(scene, width / 2, y, 684, h, 'dark'),
      plate(scene, width / 2, top, 470, 76, 'gold'),
      txt(scene, width / 2, top, t('dwarf.title'), 34, INK.gold, { weight: 700, stroke: true }),
    ]);
    let list: ReturnType<typeof scrollList> | null = null;
    const close = () => {
      list?.destroy();
      layer.destroy();
    };
    layer.add(button(scene, width / 2, y + h / 2 - 66, 300, t('dwarf.close'), close, { style: 'wood' }));
    if (!all.length) {
      layer.add(txt(scene, width / 2, y - 30, t('dwarf.none'), 30, INK.cream, { wrap: 520 }));
      return;
    }
    const listTop = top + 58;
    const room = h - 58 - 130;
    const view = scrollList(scene, 36, listTop, 648, room, layer.depth + 1, 0x241712);
    list = view;
    const { recipe, level } = getState().helpers.dwarf;
    const chosen = recipe && level ? recipeKey(recipe) : '';
    const rowH = 122;
    all.forEach((r, i) => {
      const s = getState();
      const key = recipeKey(r);
      const row = scene.add.container(324, i * rowH + rowH / 2, [plate(scene, 0, 0, 636, rowH - 8, key === chosen ? 'slot-on' : 'slot')]);
      row.add([
        weaponPic(scene, -258, 0, 92, r),
        txt(scene, -190, -26, t(`type.${r.type}`), 28, INK.cream, { weight: 700, stroke: true, origin: [0, 0.5] }),
        txt(scene, -190, 20, t(`quality.${s.bestQuality[key]}`), 22, INK.gold, { weight: 600, origin: [0, 0.5] }),
      ]);
      [r.metal, r.core, r.grip].forEach((id, k) => {
        const x = 20 + k * 108;
        const have = s.materials[id] ?? 0;
        row.add([
          fit(scene.add.image(x, -8, art(`mat-${id}`)), 70),
          txt(scene, x + 30, 30, `${have}`, 24, have ? INK.white : '#ff8a70', { weight: 700, stroke: true }),
        ]);
      });
      if (key === chosen) row.add(txt(scene, 290, -30, '✓', 40, INK.green, { weight: 700, stroke: true }));
      tappable(row, 636, rowH - 8, () => {
        if (!view.inside()) return;
        sfx('tap');
        act(x => setDwarfRecipe(x, r));
        close();
      });
      view.content.add(row.setData('h', rowH - 8));
    });
    view.fill(all.length * rowH, 0);
  }
}

export const dwarfLoad = (scene: Phaser.Scene): void => lazyArt(scene, dwarfKeys());
