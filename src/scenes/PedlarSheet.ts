/**
 * The travelling pedlar's stall: him behind his counter, what he brought, and a sealed riddle. Opened from the
 * shop and the town. Everything is read from the save; a purchase is in it the moment it is made.
 */
import Phaser from 'phaser';
import { buyFromPedlar, buyPedlarRiddle, pedlarPrice, riddlePrice } from '../core/pedlar';
import { material } from '../core/data';
import { t } from '../i18n';
import { act, getState, onChange } from '../store';
import { TIER_COLOR, art, fit, lazyArt, matKeys } from '../view/art';
import { markPedlarTold } from '../view/flags';
import { Fx } from '../view/fx/Fx';
import { PALETTE } from '../view/fx/palette';
import { rays } from '../view/fx/rays';
import { paint } from '../view/fx/textures';
import { createHoldBuy } from '../view/holdBuy';
import { awningKey, withPedlarArt } from '../view/pedlarSign';
import { timeLeft } from '../view/shopLogic';
import { type GuestPose, GUEST_PICS } from '../view/shopPics';
import { sfx } from '../view/sound';
import { C, DRAG_PX, INK, button, calm, fitText, goddessPopup, onShutdown, panel, plate, tappable, txt } from '../view/ui';
import { counter } from './shop/counter';
import { coinTexture } from './shop/stage';

const D = 900; // as the sell sheet
const TOP = 114;
const FX = D + 20;
/** How far a finger may slip while it holds a card that has started to repeat. */
const HOLD_SLIP = 90;
/** Where the coins of the top strip are. */
const PURSE = { x: 46, y: 48 };

interface Hold {
  id: string;
  pointer: Phaser.Input.Pointer;
  count: ReturnType<typeof createHoldBuy>;
  got: number;
  rang: number;
  tally: Phaser.GameObjects.Text | null;
}

interface Card { id: string; box: Phaser.GameObjects.Container; update(): void }

const money = (n: number): string => n.toLocaleString('en-US');

/** A rolled parchment tied shut with red wax. */
function scrollKey(scene: Phaser.Scene): string {
  return paint(scene, 'pedlar-scroll', 176, 120, ctx => {
    ctx.lineJoin = 'round';
    const shape = (fill: string | CanvasGradient, draw: () => void, line = 6) => {
      ctx.beginPath();
      draw();
      ctx.lineWidth = line;
      ctx.strokeStyle = '#1a0d07';
      ctx.stroke();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    const roll = ctx.createLinearGradient(0, 26, 0, 94);
    roll.addColorStop(0, '#fff0c4');
    roll.addColorStop(0.55, '#dfbd7c');
    roll.addColorStop(1, '#9a7442');
    shape(roll, () => ctx.roundRect(24, 30, 128, 60, 8));
    for (const x of [8, 140]) {
      shape(roll, () => ctx.roundRect(x, 20, 28, 80, 14));
      shape('#7a5630', () => ctx.ellipse(x + 14, 33, 8, 7, 0, 0, 7), 3);
    }
    shape('#8d2b20', () => ctx.rect(76, 28, 24, 64), 4);
    shape('#8d2b20', () => { ctx.moveTo(78, 90); ctx.lineTo(70, 116); ctx.lineTo(84, 108); ctx.lineTo(90, 92); }, 4);
    shape('#8d2b20', () => { ctx.moveTo(98, 90); ctx.lineTo(108, 114); ctx.lineTo(94, 108); ctx.lineTo(86, 92); }, 4);
    shape('#c8362a', () => {
      for (let i = 0; i <= 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const r = i % 2 ? 29 : 25;
        ctx[i ? 'lineTo' : 'moveTo'](88 + Math.cos(a) * r, 60 + Math.sin(a) * r);
      }
    });
    ctx.fillStyle = '#ffd45a';
    ctx.font = '700 36px Kanit, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 88, 62);
  });
}

/** An iron lantern, unlit: the light is laid over it. */
function lanternKey(scene: Phaser.Scene): string {
  return paint(scene, 'pedlar-lantern', 72, 104, ctx => {
    ctx.lineJoin = 'round';
    const shape = (fill: string, draw: () => void) => {
      ctx.beginPath();
      draw();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#1a0d07';
      ctx.stroke();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    shape('rgba(0,0,0,0)', () => ctx.arc(36, 14, 11, Math.PI, 0));
    shape('#c6903c', () => { ctx.moveTo(8, 34); ctx.lineTo(36, 14); ctx.lineTo(64, 34); ctx.closePath(); });
    const g = ctx.createRadialGradient(36, 60, 4, 36, 60, 34);
    g.addColorStop(0, '#fffbe0');
    g.addColorStop(0.5, '#ffc94a');
    g.addColorStop(1, '#d9721f');
    ctx.beginPath();
    ctx.roundRect(14, 34, 44, 52, 10);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1a0d07';
    ctx.fillRect(34, 36, 4, 48);
    shape('#8a5c22', () => ctx.roundRect(10, 82, 52, 12, 4));
  });
}

export function openPedlar(scene: Phaser.Scene, onClose: () => void = () => undefined): { destroy(): void } {
  const { width, height } = scene.scale;
  markPedlarTold();
  const before = new Set(scene.children.list);
  const fx = new Fx(scene, FX, D + 0.5);
  const fxParts = scene.children.list.filter(o => !before.has(o));
  const parts: Phaser.GameObjects.GameObject[] = [];
  const tweens: Phaser.Tweens.Tween[] = [];
  let cards: Card[] = [];
  let hold: Hold | null = null;
  let gone = false;
  let left = false;
  let warned = false;
  let coinAt = 0;
  let last = performance.now();
  let stopArt = () => undefined as void;
  let moodEnd: Phaser.Time.TimerEvent | null = null;

  const keep = <T extends Phaser.GameObjects.GameObject>(o: T, depth = D + 8): T => {
    (o as unknown as Phaser.GameObjects.Image).setDepth(depth);
    parts.push(o);
    return o;
  };
  const loop = (config: Phaser.Types.Tweens.TweenBuilderConfig) => {
    if (!calm()) tweens.push(scene.tweens.add({ repeat: -1, yoyo: true, ease: 'Sine.easeInOut', ...config }));
  };

  // ---- where things stand ----
  const footerY = height - 60;
  const riddleY = footerY - 124;
  const cardH = Math.round(Phaser.Math.Clamp(196 + (height - 1280) * 0.17, 196, 250));
  const gridTop = riddleY - 76 - (cardH * 2 + 10);
  const line = gridTop - 66;
  const headTop = TOP + 84;

  // ---- the stall ----
  keep(scene.add.rectangle(width / 2, (TOP + height) / 2, width, height - TOP, C.ink, 0.96).setInteractive(), D);
  keep(panel(scene, width / 2, (TOP + height - 8) / 2, 712, height - TOP - 8, 'dark'), D + 1);
  // the evening behind him, warm around his head
  keep(scene.add.image(360, line - 180, 'fx-dot').setDisplaySize(900, 760).setTint(0xd97a22).setAlpha(0.55).setBlendMode('ADD'), D + 1.5);
  const spin = keep(rays(scene, 360, headTop + 110, 620, 0xffc860, D + 2).setAlpha(0.22), D + 2);
  const inside = scene.make.graphics({}, false).fillStyle(0xffffff).fillRect(10, TOP + 4, width - 20, line - TOP);
  parts.push(inside);
  spin.setMask(inside.createGeometryMask());
  loop({ targets: spin, angle: 360, duration: 26000, yoyo: false, ease: 'Linear' });

  const man = keep(scene.add.image(360, 0, art(GUEST_PICS.pedlar.waiting.key)).setVisible(false), D + 3);
  let pose: GuestPose = 'waiting';
  let breath: Phaser.Tweens.Tween | null = null;
  const stand = (next: GuestPose, hop = false) => {
    pose = next;
    const p = GUEST_PICS.pedlar[next];
    if (!scene.textures.exists(p.key)) return;
    const size = Math.min(0.8, (line - headTop) / 650);
    const tall = p.h * size;
    const k = tall / scene.textures.getFrame(p.key).height;
    man.setTexture(p.key).setVisible(true).setOrigin(p.footX, p.footY);
    man.setPosition(360 + (p.footX - p.faceX) * p.w * size, headTop + tall).setScale(k);
    breath?.remove();
    breath = null;
    if (calm()) return;
    if (hop) scene.tweens.add({ targets: man, scaleX: { from: k * 1.06, to: k }, scaleY: { from: k * 0.94, to: k }, duration: 320, ease: 'Back.easeOut' });
    breath = scene.tweens.add({ targets: man, scaleY: k * 1.012, delay: 340, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  };
  stopArt = withPedlarArt(scene, () => !gone && stand(pose));

  // posts and cloth
  for (const x of [28, 692]) keep(plate(scene, x, (TOP + line) / 2, 34, line - TOP, 'light'), D + 4);
  keep(scene.add.image(360, TOP + 44, awningKey(scene, 708, 92, 12)), D + 5);
  for (const x of [88, 632]) {
    const ly = TOP + 244;
    keep(scene.add.tileSprite(x, (TOP + 80 + ly - 40) / 2, 32, ly - TOP - 116, 'ui-chain'), D + 4.5);
    const glow = keep(scene.add.image(x, ly + 8, 'fx-dot').setDisplaySize(230, 230).setTint(0xffa63a).setBlendMode('ADD').setAlpha(0.55), D + 4.6);
    keep(scene.add.image(x, ly, lanternKey(scene)), D + 4.7);
    loop({ targets: glow, alpha: 0.82, duration: 420 + x });
  }

  keep(plate(scene, 146, TOP + 116, 250, 66, 'gold'));
  keep(fitText(txt(scene, 146, TOP + 114, t('pedlar.title'), 36, INK.gold, { weight: 700, stroke: true }), 210));
  const timeBox = keep(scene.add.container(604, TOP + 122, [plate(scene, 0, 0, 172, 92, 'wood')]));
  const timeWord = txt(scene, 0, -23, t('pedlar.time'), 22, INK.dim, { weight: 600 });
  const time = txt(scene, 0, 13, '', 42, INK.gold, { weight: 700, stroke: true });
  timeBox.add([timeWord, time]);

  keep(counter(scene, line, height - line, D + 6, 0.6), D + 6);

  // what he says, on the counter's edge
  const bubble = keep(scene.add.container(360, line + 26, [plate(scene, 0, 0, 664, 64, 'parch')]));
  const words = txt(scene, 0, -1, '', 30, INK.dark, { weight: 700 });
  bubble.add(words);
  const say = (key: string) => {
    words.setText(t(`pedlar.say.${key}`)).setScale(1);
    fitText(words, 630);
    if (!calm()) scene.tweens.add({ targets: bubble, scale: { from: 1.06, to: 1 }, duration: 260, ease: 'Back.easeOut' });
  };
  say('hello');

  /** A face for a moment, then back to waiting. */
  const mood = (next: GuestPose, line_: string, ms = 1800) => {
    if (left) return;
    say(line_);
    if (pose !== next) stand(next, true);
    moodEnd?.remove();
    moodEnd = scene.time.delayedCall(ms, () => !gone && !left && stand('waiting'));
  };

  // ---- the bag and the way out ----
  const bagAt = { x: 80, y: footerY };
  keep(plate(scene, bagAt.x, bagAt.y, 100, 100, 'round'));
  const bag = keep(scene.add.image(bagAt.x, bagAt.y - 2, 'ui-ico-stock'), D + 9).setDisplaySize(80, 80);
  const bagScale = bag.scale;
  let exit = keep(button(scene, 424, footerY, 520, t('common.close'), () => close(), { h: 92, style: 'wood' }));

  // ---- what flies ----
  const coins = (n: number) => {
    if (calm()) return;
    const to = { x: 360, y: line - 70 };
    for (let i = 0; i < n; i++) {
      const c = keep(scene.add.image(PURSE.x, PURSE.y, coinTexture(scene)).setDisplaySize(46, 46), FX + 2);
      const mid = { x: 120 + Math.random() * 260, y: 120 + Math.random() * 180 };
      tweens.push(scene.tweens.addCounter({
        from: 0, to: 1, duration: 460, delay: i * 55, ease: 'Quad.easeIn',
        onUpdate: tw => {
          if (!c.scene) return;
          const k = tw.getValue() ?? 0;
          const u = 1 - k;
          c.setPosition(u * u * PURSE.x + 2 * u * k * mid.x + k * k * to.x, u * u * PURSE.y + 2 * u * k * mid.y + k * k * to.y);
        },
        onComplete: () => {
          c.destroy();
          if (!gone) fx.sparks(to.x, to.y, 4, PALETTE.none, { speed: 260, size: 0.3 });
        },
      }));
    }
  };
  const toBag = (id: string, x: number, y: number) => {
    const bounce = () => {
      if (gone) return;
      scene.tweens.add({ targets: bag, scale: { from: bagScale * 1.45, to: bagScale }, duration: 240, ease: 'Back.easeOut' });
    };
    if (calm()) return;
    const g = keep(fit(scene.add.image(x, y, art(`mat-${id}`)), 96), FX + 1);
    const k = g.scale;
    tweens.push(scene.tweens.addCounter({
      from: 0, to: 1, duration: 420, ease: 'Sine.easeIn',
      onUpdate: tw => {
        if (!g.scene) return;
        const p = tw.getValue() ?? 0;
        g.setPosition(x + (bagAt.x - x) * p, y + (bagAt.y - y) * p - Math.sin(p * Math.PI) * 150).setScale(k * (1.15 - 0.6 * p)).setAngle(p * 260);
      },
      onComplete: () => {
        g.destroy();
        bounce();
        if (!gone) fx.sparks(bagAt.x, bagAt.y, 10, PALETTE.none, { speed: 340, size: 0.4 });
      },
    }));
  };

  const shake = (o: Phaser.GameObjects.Container) => {
    if (calm()) return;
    const x = o.getData('x') as number;
    scene.tweens.add({ targets: o, x: { from: x - 10, to: x }, duration: 260, ease: 'Elastic.easeOut' });
  };
  const poor = (o: Phaser.GameObjects.Container) => {
    sfx('tap');
    shake(o);
    mood('bargaining', 'poor', 2200);
  };

  // ---- the goods ----
  const item = (id: string) => getState().pedlar.stall?.goods.find(g => g.id === id);
  const emptied = () => getState().pedlar.stall?.goods.every(g => !g.left);

  const buy = (card: Card, n: number) => {
    const price = pedlarPrice(card.id);
    const have = item(card.id)?.left ?? 0;
    const count = Math.min(n, have, Math.floor(getState().coins / price));
    if (count < 1) return;
    act(s => buyFromPedlar(s, card.id, count));
    const now = scene.time.now;
    if (now - coinAt > 110) {
      sfx('coin');
      coinAt = now;
      coins(hold?.tally ? 2 : 5);
    }
    toBag(card.id, card.box.x - 92, card.box.y + 14);
    if (!calm()) fx.sparks(card.box.x - 92, card.box.y + 14, 8, PALETTE.none, { speed: 420, size: 0.4 });
    mood('delighted', emptied() ? 'empty' : 'buy');
  };

  const endHold = () => {
    const h = hold;
    hold = null;
    h?.tally?.destroy();
  };

  function makeCard(id: string, x: number, y: number): Card {
    const w = 336;
    const tier = material(id).tier;
    const bg = plate(scene, 0, 0, w, cardH, 'wood');
    const name = fitText(txt(scene, 0, -cardH / 2 + 30, t(`mat.${id}`), 32, INK.cream, { weight: 700, stroke: true }), w - 36);
    const halo = scene.add.image(-92, 14, 'fx-dot').setDisplaySize(170, 170).setTint(TIER_COLOR[tier - 1]!).setBlendMode('ADD').setAlpha(0.5);
    const frame = plate(scene, -92, 14, 122, 122, 'round');
    const picture = fit(scene.add.image(-92, 14, art(`mat-${id}`)), 94);
    const stock = txt(scene, 66, -cardH / 2 + 68, '', 30, INK.gold, { weight: 700, stroke: true });
    const owned = txt(scene, 66, -cardH / 2 + 98, '', 22, INK.dim);
    const tagY = cardH / 2 - 46;
    const tag = plate(scene, 66, tagY, 176, 70, 'gold');
    const coin = scene.add.image(14, tagY, coinTexture(scene)).setDisplaySize(40, 40);
    const price = fitText(txt(scene, 84, tagY - 2, money(pedlarPrice(id)), 38, INK.gold, { weight: 700, stroke: true }), 92);
    const stamp = scene.add.container(66, tagY, [
      plate(scene, 0, 0, 170, 68, 'slot'),
      txt(scene, 0, -2, t('pedlar.soldout'), 34, INK.red, { weight: 700, stroke: true }),
    ]).setAngle(-9);
    const box = keep(scene.add.container(x, y, [bg, halo, name, frame, picture, stock, owned, tag, coin, price, stamp])).setData('x', x);
    const card: Card = {
      id, box,
      update: () => {
        const s = getState();
        owned.setText(t('forge.owned', { n: s.materials[id] ?? 0 }));
        // once he has gone the card keeps what it last showed
        if (!s.pedlar.stall) return;
        const have = item(id)?.left ?? 0;
        stock.setText(t('pedlar.left', { n: have }));
        const sold = have === 0;
        stamp.setVisible(sold);
        for (const o of [tag, coin, price]) o.setVisible(!sold);
        const short = s.coins < pedlarPrice(id);
        price.setColor(short ? INK.red : INK.gold);
        tag.setTint(short ? 0x8d8078 : 0xffffff);
        stock.setVisible(!sold);
        if (sold) {
          bg.setTint(0x8a7a70);
          picture.setTint(0x555058).setAlpha(0.8);
          halo.setVisible(false);
        }
      },
    };
    tappable(box, w, cardH, () => {
      // letting go of a card that has been buying is not one more tap
      if (hold?.tally || left || !item(id)?.left) return;
      if (getState().coins < pedlarPrice(id)) return poor(box);
      buy(card, 1);
    });
    box.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!hold && !left) hold = { id, pointer, count: createHoldBuy(), got: 0, rang: 0, tally: null };
    });
    card.update();
    return card;
  }

  const signature = () => getState().pedlar.stall?.goods.map(g => g.id).join() ?? '';
  let shown = '';
  const layGoods = () => {
    for (const c of cards) c.box.destroy();
    shown = signature();
    const ids = getState().pedlar.stall?.goods.map(g => g.id) ?? [];
    cards = ids.map((id, i) => {
      const alone = i === ids.length - 1 && i % 2 === 0;
      return makeCard(id, alone ? 360 : 360 + (i % 2 ? 172 : -172), gridTop + cardH / 2 + Math.floor(i / 2) * (cardH + 10));
    });
    const missing = matKeys(ids).filter(k => !scene.textures.exists(k));
    if (!missing.length) return;
    lazyArt(scene, missing);
    scene.load.once('complete', () => !gone && !left && layGoods());
    scene.load.start();
  };
  layGoods();

  // ---- the riddle ----
  const riddleBox = keep(scene.add.container(360, riddleY, [])).setData('x', 360);
  let riddleKey = '';
  let revealing = false;
  const drawRiddle = () => {
    const s = getState();
    if (!s.pedlar.stall || revealing) return;
    const price = riddlePrice(s);
    const sold = !s.pedlar.stall.riddle;
    const key = `${sold}:${price}:${price !== null && s.coins >= price}`;
    if (key === riddleKey) return;
    riddleKey = key;
    for (const o of riddleBox.list) scene.tweens.killTweensOf(o);
    riddleBox.removeAll(true);
    const sale = price !== null;
    riddleBox.add(plate(scene, 0, 0, 676, 128, sale ? 'gold' : 'slot'));
    const scroll = scene.add.image(-242, 0, scrollKey(scene)).setScale(0.96);
    if (sale) {
      const glow = scene.add.image(-242, 0, 'fx-dot').setDisplaySize(240, 180).setTint(0xb07aff).setBlendMode('ADD').setAlpha(0.45);
      riddleBox.add(glow);
      if (!calm()) {
        scene.tweens.add({ targets: glow, alpha: 0.9, duration: 800, yoyo: true, repeat: -1 });
        scene.tweens.add({ targets: scroll, angle: { from: -5, to: 5 }, y: { from: 3, to: -5 }, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      }
    } else scroll.setTint(0x6a6068);
    riddleBox.add(scroll);
    const title = t(sold ? 'pedlar.riddle.sold' : sale ? 'pedlar.riddle' : 'pedlar.riddle.none');
    riddleBox.add(fitText(txt(scene, -144, sale || sold ? -22 : 0, title, 34, sale ? INK.gold : INK.dim, { weight: 700, stroke: true, origin: [0, 0.5] }), sale ? 270 : 450));
    if (sale || sold) riddleBox.add(fitText(txt(scene, -144, 24, t(sold ? 'pedlar.riddle.where' : 'pedlar.riddle.sub'), 26, sale ? INK.cream : INK.dim, { origin: [0, 0.5] }), sale ? 270 : 450));
    if (price !== null) {
      const short = s.coins < price;
      riddleBox.add([
        plate(scene, 232, 0, 190, 96, 'light').setTint(short ? 0x8d8078 : 0xffffff),
        scene.add.image(178, 0, coinTexture(scene)).setDisplaySize(46, 46),
        fitText(txt(scene, 256, -2, money(price), 42, short ? INK.red : INK.gold, { weight: 700, stroke: true }), 100),
      ]);
    }
  };
  drawRiddle();
  tappable(riddleBox, 676, 128, () => {
    const s = getState();
    const price = riddlePrice(s);
    if (left || revealing || price === null) return;
    if (s.coins < price) return poor(riddleBox);
    revealing = true;
    const had = s.alchemy.riddles.length;
    const next = act(buyPedlarRiddle);
    const id = next.alchemy.riddles[had];
    sfx('coin');
    coins(8);
    mood('delighted', 'riddle', 3000);
    reveal(id);
  });

  /** The seal breaks over the stall, then the words are read out as every new riddle is. */
  function reveal(id: string | undefined): void {
    const done = () => {
      revealing = false;
      if (!gone) drawRiddle();
    };
    const tell = () => {
      if (!id) return done();
      goddessPopup(scene, 'tease', t('alch.riddle.title'), t(`riddle.${id}`), done);
    };
    if (calm()) return tell();
    const cy = line - 40;
    const shade = keep(scene.add.rectangle(width / 2, height / 2, width, height, C.ink, 0).setInteractive(), FX + 3);
    const light = keep(rays(scene, 360, riddleY, 760, 0xc9a0ff, FX + 4).setScale(0), FX + 4);
    const scroll = keep(scene.add.image(118, riddleY, scrollKey(scene)), FX + 5);
    scene.tweens.add({ targets: shade, fillAlpha: 0.75, duration: 250 });
    scene.tweens.add({ targets: [scroll, light], x: 360, y: cy, duration: 420, ease: 'Cubic.easeOut' });
    scene.tweens.add({ targets: scroll, scale: 3, duration: 420, ease: 'Back.easeOut' });
    scene.tweens.add({ targets: light, scale: 1.6, angle: 120, duration: 1300 });
    scene.tweens.add({
      targets: scroll, angle: { from: -7, to: 7 }, delay: 430, duration: 70, yoyo: true, repeat: 3,
      onComplete: () => {
        if (gone) return;
        sfx('impact');
        sfx('success');
        fx.flash(0xf4e4ff, 0.8, 260);
        fx.shockRing(360, cy, 420, 0xc9a0ff);
        fx.sparks(360, cy, 60, PALETTE.none, { speed: 900, size: 0.7 });
        fx.shards(360, cy, 16, 0xc8362a);
        scene.tweens.add({
          targets: scroll, scaleX: 4.4, scaleY: 4.4, alpha: 0, duration: 260, ease: 'Quad.easeOut',
          onComplete: () => {
            for (const o of [shade, light, scroll]) o.destroy();
            if (!gone) tell();
          },
        });
      },
    });
  }

  // ---- time, and the goodbye ----
  const goodbye = () => {
    left = true;
    endHold();
    moodEnd?.remove();
    time.setText(timeLeft(0));
    stand('delighted', true);
    say('bye');
    sfx('success');
    for (const c of cards) {
      c.update();
      c.box.setAlpha(0.45);
    }
    riddleBox.setAlpha(0.45);
    const note = keep(scene.add.container(360, line - 150, [
      plate(scene, 0, 0, 520, 90, 'wood'),
      txt(scene, 0, -2, t('pedlar.gone'), 36, INK.gold, { weight: 700, stroke: true }),
    ]), D + 8).setAlpha(calm() ? 1 : 0);
    breath?.remove();
    if (calm()) man.setVisible(false);
    else {
      // he shoulders his pack and walks off
      scene.tweens.add({ targets: man, x: width + 320, delay: 900, duration: 1100, ease: 'Cubic.easeIn' });
      scene.tweens.add({ targets: man, y: man.y - 14, delay: 900, duration: 140, yoyo: true, repeat: 3 });
      scene.tweens.add({ targets: note, alpha: 1, delay: 1700, duration: 300 });
    }
    exit.destroy();
    exit = keep(button(scene, 424, footerY, 520, t('pedlar.bye'), () => close(), { h: 92 }));
  };

  const tick = () => {
    if (gone || left) return;
    const s = getState();
    if (!s.pedlar.stall) return goodbye();
    // another tab or a synced save: a different stall
    if (signature() !== shown) layGoods();
    time.setText(timeLeft(s.pedlar.ms));
    const soon = s.pedlar.ms <= 30_000;
    time.setColor(soon ? INK.red : INK.gold);
    if (soon && !warned) {
      warned = true;
      say('soon');
    }
    if (soon && !calm()) scene.tweens.add({ targets: timeBox, scale: { from: 1.14, to: 1 }, duration: 300, ease: 'Quad.easeOut' });
    for (const c of cards) c.update();
    drawRiddle();
  };

  /** Buys on and on, faster and faster, while a card is held. */
  const holding = (delta: number) => {
    const h = hold;
    if (!h) return;
    if (!h.pointer.isDown || h.pointer.getDistance() > (h.tally ? HOLD_SLIP : DRAG_PX)) return endHold();
    const card = cards.find(c => c.id === h.id);
    const have = item(h.id)?.left ?? 0;
    if (!card || !have) return void (h.tally && endHold());
    if (getState().coins < pedlarPrice(h.id)) {
      // a press that never got going leaves the word to the tap
      if (!h.tally) return;
      endHold();
      return poor(card.box);
    }
    const n = Math.min(h.count.advance(delta), have);
    if (n < 1) return;
    if (!h.tally) h.tally = keep(txt(scene, card.box.x + 66, card.box.y - cardH / 2 - 4, '', 40, INK.green, { weight: 700, stroke: true }), FX + 1);
    h.got += Math.min(n, Math.floor(getState().coins / pedlarPrice(h.id)));
    h.tally.setText(`+${h.got}`);
    if (!calm()) scene.tweens.add({ targets: h.tally, scale: { from: 1.4, to: 1 }, duration: 150 });
    buy(card, n);
  };

  const step = () => {
    const now = performance.now();
    const delta = now - last;
    last = now;
    fx.update(Math.min(50, delta));
    holding(delta);
  };
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, step);
  const off = onChange(tick);
  // a call or another app in the middle of a hold: the finger may never be seen to lift
  for (const name of [Phaser.Core.Events.BLUR, Phaser.Core.Events.HIDDEN]) scene.game.events.on(name, endHold);

  function destroy(): void {
    if (gone) return;
    gone = true;
    off();
    stopArt();
    moodEnd?.remove();
    breath?.remove();
    for (const name of [Phaser.Core.Events.BLUR, Phaser.Core.Events.HIDDEN]) scene.game.events.off(name, endHold);
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, step);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, destroy);
    for (const it of tweens) it.remove();
    for (const o of [...parts, ...fxParts]) {
      if (!o.scene) continue;
      scene.tweens.killTweensOf(o);
      o.destroy();
    }
  }
  function close(): void {
    destroy();
    onClose();
  }
  onShutdown(scene, destroy);
  tick();
  return { destroy };
}
