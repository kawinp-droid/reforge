import Phaser from 'phaser';
import { sfx } from '../../audio';
import { t } from '../../i18n';
import { FORGER, type ForgerPose } from '../../scenes/forge/stage';
import { art, fit } from '../art';
import { hammerBox, setKit, setPalette, setPart, type SetPart, wearSet, withHammer } from '../forgeSet';
import { HAMMER_BOX } from '../poses';
import { Actor } from '../fx/Actor';
import { EASE } from '../fx/Timeline';
import { rays } from '../fx/rays';
import { INK, button, fitText, plate, txt } from '../ui';
import { hearth, STRIKE } from './hearth';
import { swingAt } from './hero';
import { Shot } from './Shot';
import type { Tale } from './tale';

/** Where the new hammer comes down: on the bare face of the anvil. */
const ON = { x: STRIKE.x + 60, y: STRIKE.y - 2 };
const PIECES: SetPart[] = ['hammer', 'ring', 'gauge'];

/** The hero's own forge takes the look of the set, and the title of what was given. The same for every master. */
export class Unlock {
  private shots: Shot[];
  private hole: Phaser.GameObjects.Graphics;
  private hero: Actor<ForgerPose>;
  private fires: { surge(by?: number): void }[];
  private edge: Phaser.GameObjects.Image;
  private live: ((dt: number) => void)[] = [];
  private cam = { x: 330, y: 500, zoom: 1, left: true };

  constructor(private tale: Tale) {
    const { scene, set } = tale;
    wearSet(scene, set);
    const [oldBack, newBack, man, oldFront, newFront, top] = (this.shots = [0, 0.1, 0.2, 0.3, 0.4, 0.5].map(d => new Shot(scene, 1 + d).show(false)));
    // the front pieces run on their own shot's layer, the fires on the back's
    this.fires = [hearth(oldBack, '', oldBack.layer(1), oldFront.layer(1)), hearth(newBack, set, newBack.layer(1), newFront.layer(1))];
    this.hole = scene.make.graphics({}, false);
    const mask = this.hole.createGeometryMask();
    newBack.root.setMask(mask);
    newFront.root.setMask(mask);
    const poses = withHammer(scene, FORGER);
    this.hero = man.into(man.layer(1), () => new Actor<ForgerPose>(scene, poses, 'idle', 1 / 1.2, 0, 160, 660).legsOn(120));
    man.each(dt => this.hero.update(dt));
    // the head lies on the anvil, not behind it
    top.into(top.layer(1), () => this.hero.over('strike', hammerBox(poses.strike, HAMMER_BOX), 0));
    this.edge = scene.add.image(0, 0, 'fx-ring').setBlendMode('ADD').setTint(setPalette(set).hot).setDepth(2).setVisible(false);
    this.look();
  }

  private look(): void {
    const { width, height } = this.tale.scene.scale;
    const zoom = this.cam.zoom * Math.max(width / 720, height / 1280);
    // as far left as the wall goes, so that his raised hammer is all in the picture
    if (this.cam.left) this.cam.x = width / 2 / zoom;
    for (const s of this.shots) s.look(this.cam, { x: width / 2, y: height * 0.42 }, zoom);
  }

  private hit(): { x: number; y: number } {
    return this.shots[0].glass(this.shots[0].root.list[0] as Phaser.GameObjects.Container, ON.x, ON.y);
  }

  private reveal(k: number): void {
    const { width, height } = this.tale.scene.scale;
    const { x, y } = this.hit();
    const r = Math.hypot(width, height) * k;
    this.hole.clear().fillStyle(0xffffff).fillCircle(x, y, r);
    this.edge.setVisible(k > 0 && k < 1).setPosition(x, y).setDisplaySize(r * 2.1, r * 2.1).setAlpha(1 - k * 0.6);
  }

  /** The first blow with the new hammer changes the forge around him. Returns when the title may come. */
  tell(from: number): number {
    const { tl, fx, calm, set } = this.tale;
    const p = setPalette(set);
    tl.at(from, () => {
      this.shots.forEach(s => s.show(true));
      this.tale.veil(p.core, 1);
    });
    tl.span(from, 700, k => this.tale.veil(p.core, 1 - k), EASE.out);
    const take = swingAt(this.hero, ON, 24);
    const up = from + 1000;
    const blow = up + 780;
    this.tale.hold(up, blow + 700);
    tl.at(up, () => {
      take('windup');
      sfx('whoosh');
    });
    tl.at(up + 330, () => take('top'));
    tl.span(up + 330, 380, k => (this.hero.tremble = 3 * k));
    tl.at(blow - 50, () => {
      this.hero.tremble = 0;
      take('half');
    });
    tl.at(blow, () => {
      const { x, y } = this.hit();
      take('strike', 1);
      sfx('impact');
      sfx('clang');
      fx.impact(x, y, { power: 1, palette: p });
      if (!calm) fx.hitStop(130);
      fx.sparks(x, y, 34, p, { angle: -90, spread: 160, speed: 1050, size: 1.3, gravity: 1300, life: 900 });
      this.fires.forEach(f => f.surge(0.9));
    });
    tl.at(blow + 60, () => sfx('ignite'));
    tl.at(blow + 190, () => take('rebound'));
    tl.span(blow + 60, 900, k => this.reveal(k), EASE.soft);
    if (!calm) tl.span(from, blow - from, k => (this.cam.zoom = 1.1 - 0.1 * k), EASE.soft);
    return blow + 1500;
  }

  /** The title, at once: `go` is what its button does. */
  title(go: () => void): void {
    const { scene, set, fx, calm, bars } = this.tale;
    const { width, height } = scene.scale;
    const spare = height - 1280;
    const p = setPalette(set);
    this.tale.veil(0, 0);
    this.shots.forEach(s => s.show(true));
    this.shots[2].show(false);
    this.shots[5].show(false);
    this.cam = { x: 360, y: 470, zoom: 1.12, left: false };
    this.look();
    this.reveal(1);
    this.fires.forEach(f => f.surge(0.6));
    bars.set(0);
    sfx('success');

    const all = scene.add.container(0, 0).setDepth(5);
    const shade = scene.add.graphics();
    shade.fillGradientStyle(0x0d0709, 0x0d0709, 0x0d0709, 0x0d0709, 0.7, 0.7, 0.3, 0.3).fillRect(-60, -60, width + 120, 360);
    const low = height - 540;
    shade.fillStyle(0x0d0709, 0.3).fillRect(-60, 300, width + 120, height);
    all.add(shade);
    // his lower half goes into the dark, where the pieces are
    const under = scene.add.graphics();
    under.fillGradientStyle(0x0d0709, 0x0d0709, 0x0d0709, 0x0d0709, 0, 0, 0.95, 0.95).fillRect(-60, low - 190, width + 120, 230);
    under.fillStyle(0x0d0709, 0.95).fillRect(-60, low + 40, width + 120, 760);

    // he holds it up for the first time
    const fist = { x: 232, y: 506 + spare * 0.36 };
    const size = 1.02 + spare * 0.0004;
    const beams = [rays(scene, fist.x + 100, fist.y - 40, 1500, p.hot, 0).setAlpha(0.5), rays(scene, fist.x + 100, fist.y - 40, 900, 0xffffff, 0).setAlpha(0.22)];
    const glow = scene.add.image(fist.x + 100, fist.y - 40, 'fx-dot').setDisplaySize(760, 760).setTint(p.mid).setBlendMode('ADD').setAlpha(0.5);
    all.add([...beams, glow]);
    const before = scene.children.list.length;
    const poses = withHammer(scene, FORGER);
    const hero = new Actor<ForgerPose>(scene, poses, 'proud', size, 0, 0, 0);
    hero.over('proud', null, 0);
    hero.handTo('proud', fist.x, fist.y);
    hero.light = 0.9;
    const made = scene.children.list.slice(before);
    const kit = setKit(set).hammer;
    const tool = scene.add.image(fist.x, fist.y, art(setPart(set, 'hammer'))).setOrigin(330 / kit.w, kit.y / kit.h).setAngle(108).setScale(0.76 * size);
    all.add([made[0], tool, ...made.slice(1), under]);

    const head = scene.add.container(width / 2, 118 + spare * 0.25);
    const name = fitText(txt(scene, 0, 30, t(`set.${set}`), 62, INK.gold, { weight: 700, stroke: true }), 500);
    head.add([plate(scene, 0, 0, 620, 184, 'gold'), fitText(txt(scene, 0, -42, t(set === 'dwarf' ? 'unlock.title.dwarf' : 'unlock.title'), 34, INK.cream, { weight: 600, stroke: true }), 560), name]);

    const y = height - 424;
    const slots = PIECES.map((part, i) => {
      const slot = scene.add.container(width / 2 + (i - 1) * 206, y);
      const pic = fit(scene.add.image(0, -8, art(setPart(set, part))), 140, 140);
      if (part === 'hammer') pic.setAngle(-24);
      slot.add([plate(scene, 0, 0, 188, 188, 'slot-on'), pic, plate(scene, 0, 102, 172, 50, 'dark'), txt(scene, 0, 102, t(`unlock.${part}`), 28, INK.cream, { weight: 600 })]);
      return slot;
    });
    const note = fitText(txt(scene, width / 2, height - 236, t('unlock.note'), 28, INK.cream), 640);
    const ok = button(scene, width / 2, height - 130, 420, t('unlock.go'), go, { h: 112, size: 40, shine: true });
    all.add([head, ...slots, note, ok]);

    if (!calm) {
      fx.flash(p.core, 0.8, 320);
      fx.shake(9);
      fx.sparks(fist.x + 60, fist.y - 160, 26, p, { angle: -90, spread: 200, speed: 760, life: 900 });
      // each lands on its own beat
      const drop = (it: Phaser.GameObjects.Container | Phaser.GameObjects.Text, delay: number, from: number, sound?: () => void) => {
        const to = it.scale;
        it.setAlpha(0).setScale(to * from);
        scene.tweens.add({ targets: it, alpha: 1, scale: to, delay, duration: 200, ease: 'Back.easeOut', onStart: sound });
      };
      drop(head, 160, 1.7, () => sfx('levelup'));
      slots.forEach((s, i) => drop(s, 480 + i * 140, 1.5, () => sfx('tap')));
      drop(note, 1000, 1);
      drop(ok, 1000, 0.7);
      const y0 = hero.y;
      const t0 = tool.y;
      scene.tweens.addCounter({ from: 1, to: 0, duration: 420, ease: 'Cubic.easeOut', onUpdate: tw => {
        const k = tw.getValue() ?? 0;
        hero.y = y0 + 130 * k;
        tool.y = t0 + 130 * k;
      } });
    }
    let ember = 0;
    this.live.push(dt => {
      hero.update(dt);
      const h = hero.hand();
      tool.setPosition(h.x, h.y);
      if (!calm) beams.forEach((b, i) => (b.angle += dt * (i ? -0.006 : 0.01)));
      if ((ember -= dt) < 0) {
        ember = 150;
        fx.embers(width / 2, height * 0.6, 1, p, 620, 420);
      }
    });
  }

  update(dt: number): void {
    this.look();
    for (const s of this.shots) s.update(dt);
    for (const run of this.live) run(dt);
  }
}
