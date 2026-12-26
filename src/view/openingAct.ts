import Phaser from 'phaser';
import { art, lazyArt } from './art';
import { pushLayers } from './fx/cinema';
import { EASE, Timeline } from './fx/Timeline';
import { makeFxTextures, paint } from './fx/textures';
import { sfx } from './sound';
import { calm } from './ui';

type Part = Phaser.GameObjects.Image | Phaser.GameObjects.Text | Phaser.GameObjects.Container | Phaser.GameObjects.TileSprite | Phaser.GameObjects.Graphics;

/** The title's own logo, which the opening forges where it already stands. */
export interface Logo {
  name: Phaser.GameObjects.Text;
  /** The board, its chains and the words on it. */
  under: Part[];
  /** The light behind the name. */
  lights: Phaser.GameObjects.Image[];
}

/** Where the loading page had its anvil, in the game's own pixels: the first thing seen is that anvil again. */
export interface Anvil { x: number; y: number; scale: number }

const DEPTH = 20;
const LOGO_DEPTH = DEPTH + 10;
const NIGHT = 0x243050;
const RIM = 0xffa04a;
const METAL = 0x8a2c14;
// the loading page's anvil, in its 220x170 box
const ANVIL = 'M24 101h120v12c-14 1-24 5-28 14-3 8 0 14 8 18v5H68v-5c8-4 11-10 8-18-5-10-24-14-52-26z';
const STUMP = 'M58 150h80l6 20H52z';
const EDGE = 'M26 101.5h117M28 103c22 11 40 14 48 24M117 127c4-8 13-12 26-13';
/** The middle of the hot metal in that box. */
const FACE = { x: 98, y: 96 };
/** The pictures of the smith, and where the head of the hammer is in each. */
const RAISED = { key: 'hero-windup', x: 222, y: 138 };
const STRUCK = { key: 'hero-strike', x: 412, y: 650 };
const HITS = [3600, 4650, 5800];

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** The anvil, three times the loader's size so that it stays sharp when it stands large. */
function anvilTexture(scene: Phaser.Scene): string {
  return paint(scene, 'op-anvil', 660, 510, ctx => {
    ctx.scale(3, 3);
    ctx.fillStyle = '#0b0706';
    ctx.fill(new Path2D(ANVIL));
    ctx.fill(new Path2D(STUMP));
    ctx.strokeStyle = '#e08a3c';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.stroke(new Path2D(EDGE));
  });
}

/** Dark with a soft hole in the middle: what one light lets be seen. */
function holeTexture(scene: Phaser.Scene): string {
  return paint(scene, 'op-hole', 512, 512, ctx => {
    const g = ctx.createRadialGradient(256, 256, 20, 256, 256, 150);
    g.addColorStop(0, 'rgba(4,2,3,0)');
    g.addColorStop(0.45, 'rgba(4,2,3,.45)');
    g.addColorStop(1, 'rgba(4,2,3,1)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
  });
}

/** The door of the shop seen from just outside: a black wall, the doorway's edge cold under the night sky. */
function doorTexture(scene: Phaser.Scene, w: number, h: number): string {
  return paint(scene, `op-door-${h}`, w, h, ctx => {
    const top = h * 0.2;
    const inner = new Path2D(`M140 ${h}V${top + 190}Q150 ${top + 20} ${w / 2} ${top}Q${w - 150} ${top + 20} ${w - 140} ${top + 190}V${h}`);
    const wall = new Path2D(`M0 0H${w}V${h}H0z`);
    wall.addPath(inner);
    const night = ctx.createLinearGradient(0, 0, 0, h);
    night.addColorStop(0, '#111a30');
    night.addColorStop(1, '#05060b');
    ctx.fillStyle = night;
    ctx.fill(wall, 'evenodd');
    // courses of stone, barely there
    ctx.save();
    ctx.clip(wall, 'evenodd');
    ctx.strokeStyle = 'rgba(110,140,205,.16)';
    ctx.lineWidth = 3;
    for (let row = 0, y = 40; y < h; row++, y += 84) {
      ctx.fillStyle = 'rgba(0,0,0,.45)';
      ctx.fillRect(0, y, w, 6);
      for (let x = row % 2 ? 40 : 130; x < w; x += 180) ctx.strokeRect(x, y + 8, 4, 70);
    }
    ctx.restore();
    ctx.lineWidth = 16;
    ctx.strokeStyle = '#17110d';
    ctx.stroke(inner);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(140,180,255,.75)';
    ctx.stroke(inner);
  });
}

/**
 * Night at the door, in through the shop to the furnace, three blows that each show more of the room, and
 * the sparks of the last one become the name. It lies over the title and leaves it exactly as it stands.
 */
export class OpeningAct {
  private show = new Timeline();
  private root: Phaser.GameObjects.Container;
  private skipper: Phaser.GameObjects.Zone;
  private hot: Phaser.GameObjects.Text;
  private sparks: Phaser.GameObjects.Image[] = [];
  private loose: { img: Phaser.GameObjects.Image; vx: number; vy: number; life: number; age: number }[] = [];
  private shake = 0;
  private gone = false;
  private homes: number[];

  constructor(private scene: Phaser.Scene, private logo: Logo, from: Anvil | null, private done: (skipped: boolean) => void) {
    makeFxTextures(scene);
    const { width, height } = scene.scale;
    const add = scene.add;
    const full = (color: number, alpha = 1) => add.rectangle(width / 2, height / 2, width * 1.2, height * 1.2, color, alpha);

    this.root = add.container(0, 0).setDepth(DEPTH);
    this.root.add(full(0x060405));
    const name = logo.name;
    this.homes = logo.under.map(p => p.y);
    for (const part of [name, ...logo.under]) part.setDepth(LOGO_DEPTH).setAlpha(0);
    for (const light of logo.lights) light.setVisible(false);
    // the name white hot, lying under the real one until it cools into it
    this.hot = add.text(name.x, name.y, name.text, name.style).setPadding(name.padding).setStroke('#000000', 0).setOrigin(0.5).setTintFill(0xffffff).setDepth(LOGO_DEPTH + 1).setAlpha(0);

    // the smith's two pictures come in while the night street is on; nothing waits for them
    lazyArt(scene, [RAISED.key, STRUCK.key]);
    scene.load.start();

    const at = from ?? { x: width / 2, y: height * 0.45, scale: 2 };
    if (calm()) this.quiet(at);
    else this.play(at);

    // a tap anywhere, from the first frame
    this.skipper = add.zone(width / 2, height / 2, width, height).setDepth(LOGO_DEPTH + 5).setInteractive();
    // a finger already down when it began (it held the button for a new game) is not a tap on it
    this.skipper.once('pointerdown', () => this.skipper.once('pointerup', () => this.finish(true)));
  }

  /** The loading page's anvil, where it was. */
  private opener(at: Anvil): Phaser.GameObjects.Container {
    const { add } = this.scene;
    const s = at.scale;
    const spot = (x: number, y: number) => ({ x: at.x + (x - FACE.x) * s, y: at.y + (y - FACE.y) * s });
    const glow = add.image(at.x, at.y, 'fx-dot').setDisplaySize(260 * s, 220 * s).setTint(0xff7a22).setBlendMode('ADD').setAlpha(0.5);
    const corner = spot(0, 0);
    const anvil = add.image(corner.x, corner.y, anvilTexture(this.scene)).setOrigin(0).setScale(s / 3);
    const metal = add.rectangle(at.x, at.y, 80 * s, 9 * s, 0xffb050);
    const c = add.container(0, 0, [glow, anvil, metal]);
    this.root.add(c);
    return c;
  }

  /** Reduced motion: the loader's anvil, then one soft fade onto the title. */
  private quiet(at: Anvil): void {
    this.opener(at);
    this.show
      .at(0, () => this.logo.lights.forEach(l => l.setVisible(true)))
      .span(500, 900, k => this.root.setAlpha(1 - k), EASE.soft)
      .span(700, 700, k => this.logo.name.setAlpha(k))
      .span(700, 700, k => this.logo.under.forEach(p => p.setAlpha(k)))
      .at(1400, () => this.finish(false));
  }

  private play(at: Anvil): void {
    const { scene, show } = this;
    const { width, height } = scene.scale;
    const add = scene.add;
    const full = (color: number, alpha = 1) => add.rectangle(width / 2, height / 2, width * 1.2, height * 1.2, color, alpha);

    // --- the street: cold and quiet; far, middle and near move apart as we walk in
    const far = add.container(0, 0);
    const mid = add.container(0, 0);
    const near = add.container(0, 0);
    const shop = add.image(width / 2, height / 2, art('bg-shop')).setTint(NIGHT);
    shop.setScale(Math.max(width / shop.width, height / shop.height));
    // a point of that picture, on the screen
    const on = (x: number, y: number) => ({ x: width / 2 + (x - shop.width / 2) * shop.scale, y: height / 2 + (y - shop.height / 2) * shop.scale });
    far.add(shop);
    const door = on(90, 320);
    const moon = add.image(door.x, door.y, 'fx-dot').setDisplaySize(420, 700).setTint(0x6c90e0).setBlendMode('ADD').setAlpha(0.55);
    const floor = on(250, 930);
    const spill = add.image(floor.x, floor.y, 'fx-dot').setDisplaySize(620, 190).setAngle(24).setTint(0x4a6cc0).setBlendMode('ADD').setAlpha(0.45);
    const fire = on(650, 830);
    const ember = add.image(fire.x, fire.y, 'fx-dot').setDisplaySize(120, 90).setTint(0xff6a1c).setBlendMode('ADD').setAlpha(0.35);
    const wake = add.image(fire.x, fire.y, 'fx-dot').setDisplaySize(900, 900).setTint(0xff7a1e).setBlendMode('ADD').setAlpha(0);
    mid.add([moon, spill, wake, ember]);
    near.add(add.image(width / 2, height / 2, doorTexture(scene, 720, Math.round(height))));
    const street = add.container(0, 0, [far, mid, near]).setAlpha(0);
    this.root.add(street);

    // --- the forge: black but for what the fire and the blows let be seen
    const room = add.image(width / 2, height / 2, art('bg-forge'));
    room.setScale(Math.max(width / room.width, height / room.height) * 1.04).setTint(0x8a7468);
    const floorY = height * 0.66;
    const size = 3.1;
    const strike = { x: width * 0.6, y: floorY };
    const hero = (into: Phaser.GameObjects.Container, p: typeof RAISED, x: number, y: number) => {
      if (!scene.textures.exists(p.key)) return;
      const make = (dx: number, dy: number) => {
        const img = add.image(0, 0, art(p.key)).setScale(1.3).setTintFill(0x070403);
        return img.setOrigin(p.x / img.width, p.y / img.height).setPosition(x + dx, y + dy);
      };
      // the fire behind him catches one edge
      const edge = make(5, -5).setTintFill(RIM);
      into.add([edge, make(0, 0)]);
    };
    // the struck picture is laid with its hammer on the metal; the raised one with its body where that body is
    const left = strike.x - STRUCK.x * 1.3;
    const raised = add.container(0, 0);
    const struck = add.container(0, 0).setVisible(false);
    const behind = add.image(width / 2, height * 0.46, 'fx-dot').setDisplaySize(1000, 1000).setTint(0xff6a18).setBlendMode('ADD').setAlpha(0.3);
    const dark = add.image(strike.x, strike.y - 120, holeTexture(scene)).setDisplaySize(1900, 1900);
    const shade = full(0x040203).setAlpha(0.55);
    const anvil = add.image(strike.x - FACE.x * size + 20, strike.y - FACE.y * size + 14, anvilTexture(scene)).setOrigin(0).setScale(size / 3);
    const block = add.rectangle(strike.x - FACE.x * size + 20 + 52 * size, anvil.y + 170 * size, 92 * size, height, 0x0b0706).setOrigin(0);
    const metal = add.rectangle(strike.x + 10, strike.y + 12, 80 * size * 0.8, 20, METAL);
    const heat = add.image(strike.x + 10, strike.y + 8, 'fx-dot').setDisplaySize(380, 140).setTint(0xff8a2a).setBlendMode('ADD').setAlpha(0.6);
    const flash = add.image(strike.x, strike.y, 'fx-dot').setDisplaySize(760, 520).setTint(0xffd9a0).setBlendMode('ADD').setAlpha(0);
    const vignette = add.image(width / 2, height / 2, 'fx-vignette').setDisplaySize(width * 1.15, height * 1.1);
    const forge = add.container(0, 0, [room, behind, dark, shade, raised, struck, anvil, block, metal, heat, flash, vignette]).setVisible(false);
    this.root.add(forge);

    const out = full(0x040203).setAlpha(0);
    const first = this.opener(at);
    this.root.add(out);

    // 0: the loader's anvil sinks into the dark
    show.span(150, 650, k => first.setAlpha(1 - k), EASE.soft).at(800, () => first.setVisible(false));
    // 0.3: the night street, then in through the door to the furnace
    const goal = on(650, 830);
    show.span(250, 700, k => street.setAlpha(k), EASE.soft);
    show.span(700, 2400, k => {
      const zoom = 1 + 0.75 * k;
      // never so far across that the shop's edge shows
      const to = { x: Math.max(width + (goal.x - width) * zoom, lerp(goal.x, width * 0.55, k)), y: lerp(goal.y, height * 0.56, k) };
      pushLayers([[far, 1], [mid, 1]], goal, to, zoom);
      // the doorway opens round us and is left behind
      const past = 1 + 1.3 * EASE.soft(Math.min(1, k * 1.5));
      near.setScale(past).setPosition((1 - past) * width / 2, (1 - past) * height * 0.55);
    }, EASE.soft);
    show.show(1900, () => sfx('ignite'));
    show.span(1900, 500, k => {
      ember.setAlpha(0.35 + 0.6 * k).setDisplaySize(120 + 260 * k, 90 + 260 * k);
      wake.setAlpha(0.4 * k);
      shop.setTint(Phaser.Display.Color.GetColor(lerp(0x24, 0x80, k), lerp(0x30, 0x55, k), lerp(0x50, 0x48, k)));
      moon.setAlpha(0.55 * (1 - 0.6 * k));
    }, EASE.fall);
    show.span(2750, 300, k => out.setAlpha(k), EASE.fall);
    show.at(3050, () => {
      street.setVisible(false);
      forge.setVisible(true);
      hero(raised, RAISED, left + (RAISED.x + 16) * 1.3, strike.y - (STRUCK.y - RAISED.y) * 1.3);
      hero(struck, STRUCK, strike.x, strike.y);
    });
    show.span(3050, 300, k => out.setAlpha(1 - k), EASE.out);

    // 3.6, 4.65, 5.8: slow up, very fast down, hold
    const open = [1900, 2400, 3200, 4200];
    const lift = [0.55, 0.36, 0.16, 0];
    HITS.forEach((t, i) => {
      show.span(t - 620, 500, k => raised.setAngle(-7 * k).setPosition(0, -22 * k), EASE.soft);
      show.span(t - 90, 90, k => raised.setAngle(-7 + 19 * k).setPosition(46 * k, 60 * k), EASE.fast);
      show.show(t, () => {
        sfx(i === 2 ? 'impact' : 'hammer', i * 3);
        if (i === 2) sfx('clang');
        this.shake = 9 + i * 7;
        if (i < 2) this.burst(strike.x + 10, strike.y, 16 + i * 10);
      });
      show.at(t, () => {
        raised.setVisible(false);
        struck.setVisible(true);
      });
      show.span(t, 420, k => {
        flash.setAlpha((0.45 + i * 0.1) * (1 - k));
        dark.setDisplaySize(lerp(open[i], open[i + 1], k), lerp(open[i], open[i + 1], k));
        shade.setAlpha(lerp(lift[i], lift[i + 1], k));
        metal.setFillStyle(Phaser.Display.Color.GetColor(255, lerp(240, 130 + i * 40, k), lerp(200, 40 + i * 30, k)));
        heat.setAlpha(1 - 0.3 * k);
      }, EASE.out);
      if (i < 2) {
        show.at(t + 260, () => {
          struck.setVisible(false);
          raised.setVisible(true);
        });
        show.span(t + 260, 200, k => raised.setAngle(12 * (1 - k)).setPosition(46 * (1 - k), 60 * (1 - k)), EASE.out);
      }
    });

    // 5.8: the last sparks do not fall, they gather into the name
    const last = HITS[2];
    const targets = this.letters(170);
    const trips = targets.map((to, i) => {
      const a = -Math.PI * (0.08 + 0.84 * ((i * 61) % 100) / 100);
      const r = 260 + ((i * 97) % 240);
      return { to, bend: { x: strike.x + Math.cos(a) * r, y: strike.y + Math.sin(a) * r }, late: ((i * 37) % 100) / 100 * 0.3 };
    });
    this.sparks = trips.map((_, i) => add.image(strike.x, strike.y, 'fx-dot').setDisplaySize(20, 20)
      .setTint(i % 4 ? 0xffb050 : 0xfff0c8).setBlendMode('ADD').setDepth(LOGO_DEPTH + 2).setVisible(false));
    show.show(last, () => this.sparks.forEach(s => s.setVisible(true)));
    // the sparks are heard drawing together
    show.show(last + 150, () => sfx('charge', 0, 0.8));
    show.span(last, 1250, k => {
      this.sparks.forEach((s, i) => {
        const p = trips[i];
        const u = EASE.soft(Phaser.Math.Clamp((k - p.late) / (1 - 0.3), 0, 1));
        const v = 1 - u;
        s.setPosition(v * v * strike.x + 2 * v * u * p.bend.x + u * u * p.to.x, v * v * strike.y + 2 * v * u * p.bend.y + u * u * p.to.y);
        s.setDisplaySize(26 - 12 * u, 26 - 12 * u);
      });
    });
    show.span(last + 250, 900, k => out.setAlpha(k * 0.93), EASE.soft);

    // white hot, orange, gold
    const name = this.logo.name;
    show.span(last + 1000, 260, k => this.hot.setAlpha(k), EASE.fall);
    show.span(last + 1150, 300, k => this.sparks.forEach(s => s.setAlpha(1 - k)));
    show.at(last + 1260, () => name.setAlpha(1));
    show.span(last + 1350, 800, k => {
      this.hot.setTintFill(Phaser.Display.Color.GetColor(255, lerp(255, 130, k), lerp(255, 30, k))).setAlpha(1 - k);
    }, EASE.soft);
    show.show(last + 1350, () => sfx('success'));
    // the board drops onto its chains
    show.span(last + 1700, 420, k => this.logo.under.forEach((p, i) => {
      p.setAlpha(Math.min(1, k * 2));
      p.y = this.homes[i] - 46 * (1 - k);
    }), EASE.back);
    // and the board catches on its chains
    show.show(last + 1950, () => sfx('clang', 0, 0.6));
    // the dark draws back off the title, which has been there all along
    show.at(last + 2300, () => this.logo.lights.forEach(l => l.setVisible(true)));
    show.span(last + 2300, 850, k => this.root.setAlpha(1 - k), EASE.soft);
    show.at(last + 3150, () => this.finish(false));
  }

  /** Points inside the gold of the name, for sparks to fly to. */
  private letters(n: number): { x: number; y: number }[] {
    const text = this.logo.name;
    const { width: w, height: h } = text.canvas;
    const data = text.context.getImageData(0, 0, w, h).data;
    const found: number[] = [];
    for (let y = 0; y < h; y += 4) {
      for (let x = 0; x < w; x += 4) {
        const i = (y * w + x) * 4;
        if (data[i + 3] > 200 && data[i] > 180) found.push(x, y);
      }
    }
    const count = found.length / 2;
    const s = text.width / w;
    return Array.from({ length: count ? n : 0 }, (_, i) => {
      const k = Math.floor((i * count) / n);
      return { x: text.x - text.width / 2 + found[k * 2] * s, y: text.y - text.height / 2 + found[k * 2 + 1] * s };
    });
  }

  private burst(x: number, y: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI * (0.05 + 0.9 * Math.random());
      const speed = 500 + Math.random() * 800;
      const img = this.scene.add.image(x, y, 'fx-streak').setTint(i % 3 ? 0xffa040 : 0xffe6b0).setBlendMode('ADD').setDepth(DEPTH + 1);
      this.loose.push({ img, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: 300 + Math.random() * 450, age: 0 });
    }
  }

  update(dt: number): void {
    if (this.gone) return;
    this.show.update(dt);
    if (this.gone) return;
    const t = dt / 1000;
    this.loose = this.loose.filter(s => {
      s.age += dt;
      if (s.age >= s.life) {
        s.img.destroy();
        return false;
      }
      s.vy += 2200 * t;
      s.img.x += s.vx * t;
      s.img.y += s.vy * t;
      const k = s.age / s.life;
      s.img.setRotation(Math.atan2(s.vy, s.vx)).setScale((1 - k) * 0.7, (1 - k) * 0.9);
      return true;
    });
    this.shake *= Math.max(0, 1 - dt / 90);
    this.root.setPosition(Math.sin(this.show.clock * 0.11) * this.shake, Math.cos(this.show.clock * 0.17) * this.shake);
  }

  /** The title as it would have been at the end, and nothing of the show left. */
  private finish(skipped: boolean): void {
    if (this.gone) return;
    this.gone = true;
    this.show.clear();
    const { name, under, lights } = this.logo;
    name.setAlpha(1);
    under.forEach((p, i) => {
      p.setAlpha(1);
      p.y = this.homes[i];
    });
    for (const part of [name, ...under]) part.setDepth(0);
    lights.forEach(l => l.setVisible(true));
    this.root.destroy();
    this.hot.destroy();
    for (const s of this.sparks) s.destroy();
    for (const s of this.loose) s.img.destroy();
    this.sparks = [];
    this.loose = [];
    for (const key of this.scene.textures.getTextureKeys()) if (key.startsWith('op-')) this.scene.textures.remove(key);
    // still here for the rest of this tap, so it does not reach what was under it
    this.scene.time.delayedCall(0, () => this.skipper.destroy());
    this.done(skipped);
  }
}
