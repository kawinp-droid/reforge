// The play check: builds the game, serves it, plays it on a phone-sized screen with real taps, then
// offline. Saves screenshots/NN-name.png. Exits non-zero on any console error or failed check.
// The ?debug=1 handle is used to read the game and to time taps; the only writes are two seeded saves.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { build, createServer, preview } from 'vite';
import { playInstall } from './shots-install.mjs';
import { playMasters } from './shots-masters.mjs';
import { hunter, playStages } from './shots-stages.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
// REFORGE_OUT=<folder>: build and save the pictures there, and leave dist/ and screenshots/ alone
const OUT = process.env.REFORGE_OUT;
const SHOTS = OUT ? `${OUT}/shots` : `${ROOT}screenshots`;
const DIST = OUT ? `${OUT}/dist` : `${ROOT}dist`;
const target = OUT ? { build: { outDir: DIST, emptyOutDir: true } } : {};
const SAVE_KEY = 'reforge.save';
const started = Date.now();

// the game's own words, so that buttons are found by what they say
const loader = await createServer({ root: ROOT, configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false } });
const { t } = await loader.ssrLoadModule('/src/i18n.ts');
// and its own numbers, so that a new balance does not break the check
const config = await loader.ssrLoadModule('/src/core/config.ts');
const { upgradeCost } = await loader.ssrLoadModule('/src/core/game.ts');
const { way, inside } = await loader.ssrLoadModule('/src/core/huntMap.ts');
const { newGame } = await loader.ssrLoadModule('/src/core/game.ts');
const { HELPERS, SHOP_SIZE, STAGE, STAGES } = config;
const price = n => n.toLocaleString('en-US');
await loader.close();

await build({ root: ROOT, logLevel: 'warn', ...target });
const port = await new Promise(resolve => {
  const probe = netServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});
const server = await preview({ root: ROOT, logLevel: 'warn', ...target, preview: { host: '127.0.0.1', port, strictPort: true } });
let serving = true;
const stopServer = () => {
  if (!serving) return;
  serving = false;
  server.httpServer.closeAllConnections();
  server.httpServer.close();
};
const BASE = `http://127.0.0.1:${port}/reforge/`;
const GAME = `${BASE}?debug=1`;

// drawn by the graphics card where there is one: at the few frames a second of software drawing, no tap is on time
const gpu = ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
const browser = await chromium.launch({ args: ['--mute-audio', ...gpu] });
const errors = [];
const requests = [];
let step = 'start';
let page;

try {
  mkdirSync(SHOTS, { recursive: true });
  for (const name of readdirSync(SHOTS)) if (/^\d{2,3}-.*\.png$/.test(name)) unlinkSync(`${SHOTS}/${name}`);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await context.route('**/*supabase.co/**', route => route.abort());
  context.on('request', r => requests.push(r.url()));
  const loading = new Set();
  context.on('request', r => loading.add(r));
  for (const over of ['requestfinished', 'requestfailed']) context.on(over, r => loading.delete(r));
  page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on('console', m => m.type() === 'error' && errors.push(`console [${step}]: ${m.text()} ${m.location().url ?? ''}`));
  page.on('pageerror', e => errors.push(`page [${step}]: ${e.stack ?? e.message}`));
  const touch = await context.newCDPSession(page);
  const finger = (type, p) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });

  let shots = 0;
  const shot = async name => {
    await page.screenshot({ path: `${SHOTS}/${String(++shots).padStart(2, '0')}-${name}.png` });
    step = `after ${name}`;
  };

  const state = () => page.evaluate(() => window.__reforge.getState());
  const scene = key => page.waitForFunction(k => window.__reforge?.game.scene.isActive(k), key);

  /** A logical point of the 720-wide game, in page pixels. */
  const at = (x, y) => page.evaluate(([x, y]) => {
    const box = window.__reforge.game.canvas.getBoundingClientRect();
    const k = box.width / window.__reforge.game.scale.width;
    return { x: box.left + x * k, y: box.top + y * k };
  }, [x, y]);

  /** Where a visible line of text stands in a scene, once it has stopped moving. */
  async function where(key, pattern) {
    const source = pattern instanceof RegExp ? pattern.source : `^${pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;
    const handle = await page.waitForFunction(([key, source]) => {
      const game = window.__reforge?.game;
      if (!game?.scene.isActive(key)) return null;
      const match = new RegExp(source);
      let found = null;
      const walk = list => {
        for (const o of list) {
          if (!o.visible || o.alpha < 0.2) continue;
          if (o.type === 'Container') walk(o.list);
          else if (o.type === 'Text' && match.test(o.text)) found = o;
        }
      };
      walk(game.scene.getScene(key).children.list);
      if (!found) return (window.__seen = null);
      const c = found.getBounds();
      // the hunt has a moving camera: what stands on its ground, or is carried along with it, is seen less the scroll
      let top = found;
      while (top.parentContainer) top = top.parentContainer;
      const cam = game.scene.getScene(key).cameras.main;
      const p = { x: c.centerX - cam.scrollX * top.scrollFactorX, y: c.centerY - cam.scrollY * top.scrollFactorY };
      // the same place for a few frames running
      const last = window.__seen;
      window.__seen = { key: source, ...p, n: last?.key === source && Math.hypot(last.x - p.x, last.y - p.y) < 3 ? last.n + 1 : 0 };
      window.__seenText = found.text;
      return window.__seen.n >= 6 ? p : null;
    }, [key, source], { polling: 'raf' }).catch(e => {
      throw new Error(`no "${pattern}" in ${key}: ${e.message}`);
    });
    const p = await handle.jsonValue();
    await page.evaluate(() => (window.__seen = null));
    return at(p.x, p.y);
  }
  /** Whether a line of text is on the screen now. */
  const showing = (key, words) => page.evaluate(([key, words]) => {
    const has = list => list.some(o => o.visible && o.alpha >= 0.2 && (o.type === 'Container' ? has(o.list) : o.type === 'Text' && o.text === words));
    return has(window.__reforge.game.scene.getScene(key).children.list);
  }, [key, words]);
  const tap = async (p) => page.touchscreen.tap(p.x, p.y);
  const tapText = async (key, pattern) => tap(await where(key, pattern));
  const tapAt = async (x, y) => tap(await at(x, y));
  const nav = async (from, tab, to) => {
    await tapText(from, t(`nav.${tab}`));
    await scene(to);
  };
  /** From a fresh page to the shop. */
  const open = async () => {
    await scene('Title');
    // the first visit of a day opens with a show, which a tap ends
    if (await page.evaluate(() => !!window.__reforge.game.scene.getScene('Title').act)) await tapAt(360, 640);
    await tapText('Title', t('title.start'));
  };
  /** Nothing has been loading for two seconds. */
  const settled = async () => {
    for (let quiet = 0, i = 0; quiet < 20 && i < 200; i++) {
      quiet = loading.size ? 0 : quiet + 1;
      await page.waitForTimeout(100);
    }
  };
  const reload = async () => {
    await page.reload();
    await open();
    await scene('Shop');
  };
  /** Writes a changed save while the game is not running, then starts it. */
  const seed = async change => {
    const save = await state();
    change(save);
    await page.goto(`${BASE}icons/icon-192.png`);
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [SAVE_KEY, JSON.stringify(save)]);
    await page.goto(GAME);
    await open();
    await scene('Shop');
  };
  const held = s => ['iron', 'bone', 'leather'].map(id => s.materials[id] ?? 0);

  async function pickMaterials() {
    for (const id of ['iron', 'bone', 'leather']) {
      await tapText('Forge', t(`mat.${id}`));
      // the next one may lie in the same place, and a double tap there is ignored (tapGuard)
      await page.waitForTimeout(400);
    }
  }
  async function startForging() {
    await pickMaterials();
    await tapText('Forge', t('forge.start'));
    await scene('Minigame');
  }

  const mini = () => page.evaluate(() => {
    const s = window.__reforge.game.scene.getScene('Minigame');
    return { phase: s.phase, temp: s.heat.temp, progress: s.heat.progress, hits: s.hits.length };
  });

  async function heat(until) {
    const pump = await where('Minigame', t('mini.pump'));
    let down = false;
    for (let m = await mini(); m.phase === 'heat' && !until(m); m = await mini()) {
      const want = m.temp < (down ? 0.75 : 0.66);
      if (want !== down) await finger(want ? 'touchStart' : 'touchEnd', want ? pump : null);
      down = want;
      await page.waitForTimeout(30);
    }
    if (down) await finger('touchEnd');
  }

  /** Every kind of blow that was played. */
  const kinds = new Set();

  /** Plays the whole minigame and leaves from the result to the shop. */
  async function playForge(prefix) {
    await where('Minigame', t('mini.pump'));
    if (prefix) await shot(`${prefix}heat`);
    await heat(() => false);
    const middle = await at(360, 800);
    /** Waits until `ms` from the beat of blow `i`, on the game's own clock. */
    const beat = (i, ms) => page.waitForFunction(([i, ms]) => {
      const s = window.__reforge.game.scene.getScene('Minigame');
      return s.phase !== 'hit' || s.hits.length !== i || s.now() - s.step.beat >= ms;
    }, [i, ms], { polling: 'raf' });
    await page.waitForFunction(() => window.__reforge.game.scene.getScene('Minigame').phase === 'hit');
    let scored = 0;
    for (;;) {
      const blow = await page.evaluate(() => {
        const s = window.__reforge.game.scene.getScene('Minigame');
        const b = s.phase === 'hit' && s.step.current;
        return b ? { i: s.hits.length, kind: b.kind, dir: b.dir ?? 0, last: s.hits.length === s.step.plan.length - 1 } : null;
      });
      if (!blow) break;
      const { i, kind, dir, last } = blow;
      if (kind === 'heavy') {
        // the finisher has no beat until the finger is down
        if (last) await page.waitForFunction(() => window.__reforge.game.scene.getScene('Minigame').step.open, null, { polling: 'raf' });
        else await beat(i, -480);
        await finger('touchStart', middle);
        if (prefix && i > 0) await shot(`${prefix}hammer-${i + 1}`);
        await beat(i, -30);
        await finger('touchEnd');
      } else if (kind === 'draw') {
        await beat(i, -160);
        await finger('touchStart', middle);
        await beat(i, -30);
        const a = (dir * Math.PI) / 180;
        for (const px of [30, 70]) await finger('touchMove', { x: middle.x + Math.cos(a) * px, y: middle.y + Math.sin(a) * px });
        await finger('touchEnd');
      } else if (kind === 'rush') {
        await beat(i, 0);
        // stops as soon as the blow is done, so no tap falls on the next one
        while ((await mini()).hits === i) await tap(middle);
      } else {
        await beat(i, -300);
        if (prefix && i === 0) await shot(`${prefix}hammer`);
        await beat(i, -30);
        await tap(middle);
      }
      await page.waitForFunction(i => window.__reforge.game.scene.getScene('Minigame').hits.length > i, i);
      scored += await page.evaluate(i => window.__reforge.game.scene.getScene('Minigame').hits[i], i) > 0 ? 1 : 0;
      kinds.add(kind);
    }
    assert.ok(scored >= 3, `the automatic smith lands most blows (${scored})`);
    await page.waitForFunction(() => window.__reforge.game.scene.getScene('Minigame').phase === 'quench');
    if (prefix === 'set-') await shot('set-quench');
    if (prefix.startsWith('tub-')) await shot(`${prefix}quench`);
    await page.waitForFunction(() => window.__reforge.game.scene.getScene('Minigame').step.changed, null, { polling: 'raf' });
    if (prefix.startsWith('tub-')) await shot(`${prefix}quench-turned`);
    await tap(middle);
    await scene('ForgeResult');
    if (prefix) {
      await page.waitForTimeout(900);
      await shot(`${prefix}reveal`);
    }
    // a masterpiece asks for a name before the buttons come
    await page.waitForFunction(() => window.__reforge.game.scene.getScene('ForgeResult').finished);
    await page.waitForTimeout(400);
    if (await page.locator('.rf-form').count()) await page.locator('.rf-form button').tap();
    // good blows may bring the next blessing: its scene comes first
    const next = await where('ForgeResult', new RegExp(`^(${t('level.tap')}|${t('result.shop')})$`));
    if ((await page.evaluate(() => window.__seenText)) === t('level.tap')) {
      if (prefix) await shot(`${prefix}blessing`);
      // the first tap ends its motion if it is still playing, the next closes it
      for (let i = 0; i < 3 && await showing('ForgeResult', t('level.tap')); i++) {
        await tap(next);
        await page.waitForTimeout(700);
      }
    }
    const toShop = await where('ForgeResult', t('result.shop'));
    if (prefix) await shot(`${prefix}result`);
    await tap(toShop);
    await scene('Shop');
  }

  // ---- intro to the first return ----
  step = 'title';
  await page.goto(GAME);
  await scene('Title');
  await where('Title', t('title.start'));
  await shot('title');
  await open();
  await scene('Intro');
  await where('Intro', t('intro.1'));
  await page.waitForTimeout(400);
  await shot('intro');
  for (let line = 2; line <= 8; line++) {
    await page.waitForTimeout(300);
    await tapAt(360, 700);
    await where('Intro', t(`intro.${line}`));
  }
  await page.waitForTimeout(300);
  await tapAt(360, 700);
  await page.locator('.rf-form').waitFor();
  await shot('names');
  await page.locator('.rf-form button').tap();
  await scene('Shop');
  await where('Shop', t('tut.0'));
  await shot('shop-tutorial');

  await nav('Shop', 'forge', 'Forge');
  const before = held(await state());
  await startForging();
  await shot('forge-minigame-start');

  // ---- reload in the middle of the minigame ----
  await heat(m => m.progress > 0.3);
  assert.equal((await mini()).phase, 'heat');
  await reload();
  let s = await state();
  assert.deepEqual(held(s), before, 'materials are intact after a reload mid-minigame');
  assert.equal(s.shelf.length, 0, 'nothing was made');
  await nav('Shop', 'forge', 'Forge');
  await pickMaterials();
  await where('Forge', t('forge.start'));
  await shot('forge');
  await tapText('Forge', t('forge.start'));
  await scene('Minigame');
  await playForge('first-');
  s = await state();
  assert.equal(s.shelf.length, 1, 'one weapon made');
  assert.deepEqual(held(s), before.map(n => n - 1), 'materials spent once');

  // ---- sell, then reload while they are away ----
  const coins = s.coins;
  await tapText('Shop', t('shop.sell'));
  const sellButton = await where('Shop', t('sell.do'));
  await shot('sell');
  await tap(sellButton);
  await page.waitForFunction(() => window.__reforge.getState().shelf.length === 0);
  s = await state();
  assert.ok(s.coins > coins, 'the sale paid');
  const gone = s.town.find(a => a.trip);
  assert.ok(gone, 'someone set off');
  await reload();
  s = await state();
  assert.equal(s.town.find(a => a.id === gone.id).trip?.endsAt, gone.trip.endsAt, 'the trip survives a reload');
  assert.equal(s.returned.length, 0);
  await shot('trip');
  await page.waitForFunction(() => window.__reforge.getState().returned.length === 1, null, { timeout: 20000 });
  await reload();
  assert.equal((await state()).returned.length, 1, 'one return is waiting after a reload');
  await where('Shop', t('shop.door.open'));
  await shot('door');
  await tapText('Shop', t('shop.door.open'));
  await scene('Return');
  const pattern = ['ret.buy', 'ret.buy.part', 'ret.buy.free']
    .map(key => t(key).replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '\\d+')).join('|');
  const buy = await where('Return', new RegExp(`^(${pattern})$`));
  await page.waitForTimeout(600); // the buttons arm a moment after they appear
  await shot('return');
  const materials = JSON.stringify((await state()).materials);
  await tap(buy);
  await scene('Shop');
  s = await state();
  assert.equal(s.returned.length, 0, 'the return is closed');
  assert.notEqual(JSON.stringify(s.materials), materials, 'the loot reached the store room');
  await reload();
  s = await state();
  const back = s.town.find(a => a.id === gone.id);
  assert.equal(s.returned.length, 0, 'it does not come back a second time');
  assert.equal(back.wins + back.fails, 1, 'one trip counted');
  assert.equal(s.tutorial, 6, 'the tutorial is done');

  // ---- the alchemy table and the other screens ----
  await seed(save => {
    save.blessing = { level: 2, xp: 0 };
    Object.assign(save.materials, { iron: 4, bone: 4, leather: 5, salt: 2 });
    save.coins = 500;
  });
  await nav('Shop', 'forge', 'Forge');
  await tapText('Forge', t('alch.tab.alchemy'));
  await scene('Alchemy');
  await tapText('Alchemy', t('common.ok'));
  await tapText('Alchemy', t('mat.leather'));
  await page.waitForTimeout(150);
  await tapText('Alchemy', t('mat.salt'));
  const cast = await where('Alchemy', t('alch.cast'));
  await shot('alchemy');
  await tap(cast);
  const dots = await (await page.waitForFunction(() => window.__reforge.game.scene.getScene('Alchemy').trace?.dots)).jsonValue();
  const points = [];
  for (const d of dots) points.push(await at(d.x, d.y));
  await finger('touchStart', points[0]);
  for (let i = 1; i < points.length; i++) {
    for (let k = 1; k <= 4; k++) {
      const [a, b] = [points[i - 1], points[i]];
      await finger('touchMove', { x: a.x + ((b.x - a.x) * k) / 4, y: a.y + ((b.y - a.y) * k) / 4 });
    }
    if (i === 2) await shot('rune-trace');
  }
  await finger('touchEnd');
  await scene('AlchemyResult');
  s = await state();
  assert.ok(s.materials.tanned >= 1, 'the recipe made its product');
  assert.equal(s.materials.salt, 1, 'the reagent was spent once');
  const again = await where('AlchemyResult', t('alch.again'));
  await shot('alchemy-result');
  await tap(again);
  await tapText('Alchemy', t('alch.notebook'));
  await where('Notebook', t('alch.note.back'));
  await page.waitForTimeout(300);
  await shot('notebook');
  await tapText('Notebook', t('alch.note.back'));
  await nav('Alchemy', 'stock', 'Stock');
  await page.waitForTimeout(500);
  await shot('stock');
  await nav('Stock', 'town', 'Town');
  await page.waitForTimeout(500);
  await shot('town');
  await nav('Town', 'shop', 'Shop');
  await tapAt(656, 174);
  const close = await where('Shop', t('common.close'));
  await shot('settings');
  await tap(close);

  // ---- special orders ----
  step = 'orders';
  await seed(save => {
    save.shelf = [];
    save.returned = [];
    save.orders = [];
    save.nextVisitorIn = 100000;
    for (const a of save.town) a.trip = null;
    for (const id of ['iron', 'bone', 'leather']) save.materials[id] = 3;
    const order = { id: save.nextId++, look: 1, name: save.town[0].name, type: 'sword', element: null, minQuality: 'normal', gift: 'slime' };
    save.visitor = { kind: 'client', adventurerId: null, dungeon: null, order };
  });
  const client = (await state()).visitor.order.name;
  const see = await where('Shop', t('order.see'));
  await page.waitForTimeout(600);
  await shot('order-client');
  await tap(see);
  const accept = await where('Shop', t('order.accept'));
  await page.waitForTimeout(500);
  await shot('order-sheet');
  await tap(accept);
  await page.waitForFunction(() => window.__reforge.getState().orders.length === 1);
  await page.waitForTimeout(2500);
  await shot('order-note');
  await reload();
  assert.equal((await state()).orders.length, 1, 'the order is still open after a reload');
  await nav('Shop', 'forge', 'Forge');
  await tapText('Forge', t('type.sword'));
  await page.waitForTimeout(500);
  await shot('order-forge-strip');
  await startForging();
  await playForge('order-');
  await page.waitForTimeout(800);
  // the note on the wall opens the board
  const noteY = await page.evaluate(() => window.__reforge.game.scene.getScene('Shop').stage.line - 68);
  await tapAt(84, noteY);
  const give = await where('Shop', t('order.give'));
  await page.waitForTimeout(500);
  await shot('order-board');
  const unpaid = (await state()).coins;
  await tap(give);
  await page.waitForFunction(() => window.__reforge.getState().orders.length === 0);
  await page.waitForTimeout(1100);
  await shot('order-handover');
  s = await state();
  assert.equal(s.shelf.length, 0, 'the weapon went to the client');
  assert.ok(s.coins > unpaid, `${client} paid`);
  await page.waitForTimeout(2500);

  // ---- the hunt: walked with a finger, the weapon strikes by itself ----
  step = 'hunt';
  const armed = (power, durability) => save => {
    save.orders = [];
    save.visitor = null;
    save.nextVisitorIn = 100000;
    save.hunt = null;
    save.coins = 5000;
    const recipe = { type: 'sword', metal: 'copper', core: 'bone', grip: 'oak' };
    save.shelf = [{ id: save.nextId++, recipe, quality: 'good', stats: { power, durability, beauty: 30 }, element: 'fire', pair: null, name: null, wear: 0 }];
  };
  const enterHunt = async () => {
    await nav('Shop', 'town', 'Town');
    await tapText('Town', t('hunt.enter'));
    await scene('HuntPick');
    await settled();
    await page.waitForTimeout(400);
  };
  await seed(x => {
    armed(40, 40)(x);
    x.floors = {};
    x.bosses = [];
    x.stories = [];
    x.stage = { n: 1, given: false, levels: false };
  });
  const gear = (await state()).shelf[0];
  await enterHunt();
  await where('HuntPick', t('hunt.map.go', { n: 1 }));
  await settled();
  await shot('hunt-map-fresh');
  await tapText('HuntPick', t('hunt.map.go', { n: 1 }));
  // a potion bought with the departure
  await tap(await where('HuntPick', t('supply.potion')));
  await page.waitForTimeout(500);
  const go = await where('HuntPick', t('hunt.go'));
  await shot('hunt-pick');
  const purse = (await state()).coins;
  await tap(go);
  await scene('Hunt');
  s = await state();
  assert.equal(s.shelf.length, 0, 'the weapon left the shelf');
  assert.deepEqual(s.hunt.supplies, ['potion']);
  assert.ok(s.coins < purse, 'the potion is paid for');
  assert.ok(s.hunt.weapon.wear > gear.wear, 'the wear is taken at the door');
  const hunt = hunter({ page, finger, at, way, shot });
  await where('Hunt', t('hunt.floor', { n: 1 }));
  // the name lands a moment after its plaque
  await page.waitForTimeout(350);
  await shot('hunt-floor-start');
  await hunt.packs(1, 1, { fight: 'hunt-fight' });
  await hunt.floor(1, { meet: 'hunt-lair' });
  await where('Hunt', t('hunt.clear', { n: 1 }));
  await page.waitForTimeout(300);
  await shot('hunt-floor-cleared');
  const onward = await where('Hunt', t('hunt.clear.go', { n: 2 }));
  await page.waitForTimeout(900);
  await shot('hunt-choice');
  s = await state();
  assert.equal(s.floors.meadow, 1, 'the floor is saved at once');
  await tap(onward);
  await where('Hunt', t('hunt.floor', { n: 2 }));
  // the name lands a moment after its plaque
  await page.waitForTimeout(350);
  await shot('hunt-floor-2');
  await hunt.packs(2, 1);
  await page.waitForTimeout(600);
  const kept = (await state()).hunt.loot;
  assert.ok(kept.length > 0, 'each cleared pack is saved');
  const stored = (await state()).materials;
  // closing the game in the middle brings him home with that loot, once
  await reload();
  await reload();
  s = await state();
  assert.equal(s.hunt, null);
  assert.deepEqual(s.shelf.map(w => w.id), [gear.id], 'the weapon is back');
  const sum = m => Object.values(m).reduce((a, b) => a + b, 0);
  assert.equal(sum(s.materials), sum(stored) + kept.length, 'the loot came home once');

  // the way down as it fills, then the boss at the bottom of it
  const camp = STAGE.floors[1];
  await seed(x => {
    armed(40, 40)(x);
    x.floors = { meadow: camp - 1 };
    x.stage = { n: 2, given: false, levels: false };
  });
  await enterHunt();
  await where('HuntPick', t('hunt.map.go', { n: camp }));
  await settled();
  await shot('hunt-map-mid');
  await seed(x => {
    armed(40, 40)(x);
    x.floors = { meadow: 10 };
    x.bosses = ['meadow'];
    x.stories = ['meadow'];
    x.stage = { n: 3, given: false, levels: false };
  });
  await enterHunt();
  await where('HuntPick', t('hunt.map.go', { n: 10 }));
  await settled();
  await shot('hunt-map-done');
  // the boss alone opens nothing: the next dungeon says what its path still needs
  assert.deepEqual((await state()).paths, []);
  await tapText('HuntPick', t('dungeon.mine'));
  await where('HuntPick', new RegExp(t('hunt.need.weapon')));
  await page.waitForTimeout(350);
  await shot('hunt-locked');
  await page.waitForTimeout(3500);
  await where('HuntPick', t('hunt.map.go', { n: 10 }));
  await seed(x => {
    armed(200, 400)(x);
    x.floors = { meadow: 9 };
    x.bosses = [];
    x.stories = [];
  });
  await enterHunt();
  await tapText('HuntPick', t('hunt.map.go', { n: 10 }));
  await where('HuntPick', t('hunt.go'));
  await page.waitForTimeout(600);
  await tapText('HuntPick', t('hunt.go'));
  await scene('Hunt');
  await where('Hunt', t('hunt.floor', { n: 10 }));
  // the name lands a moment after its plaque
  await page.waitForTimeout(350);
  await shot('hunt-floor-10');
  await hunt.floor(10, { meet: 'hunt-boss-banner', fight: 'hunt-fight-10' });
  await where('Hunt', t('hunt.conquered'));
  await page.waitForTimeout(900);
  await shot('hunt-conquered');
  await where('Hunt', t('hunt.end.again'));
  await page.waitForTimeout(900);
  await shot('hunt-result');
  s = await state();
  assert.equal(s.floors.meadow, 10);
  assert.deepEqual(s.bosses, ['meadow'], 'the boss is beaten');
  await tapText('Hunt', t('hunt.end.again'));
  await scene('Story'); // the master's story comes before the next hunt
  await seed(x => {
    x.floors = {};
    x.bosses = [];
    x.stage = { n: 1, given: false, levels: false };
  });

  // ---- the six upgrades: material steps, the cauldron's refund and a better tub, short and tall screens ----
  step = 'upgrades';
  const beforeUpgrades = await state();
  const toUpgrades = async () => {
    await nav('Shop', 'town', 'Town');
    await tapText('Town', t('town.upgrades'));
    await settled();
    await page.waitForTimeout(500);
  };
  const scrollDown = async () => {
    const [from, to] = [await at(360, 900), await at(360, 260)];
    await finger('touchStart', from);
    for (let k = 1; k <= 8; k++) await finger('touchMove', { x: from.x, y: from.y + ((to.y - from.y) * k) / 8 });
    await finger('touchEnd');
    await page.waitForTimeout(400);
  };
  for (const [tall, height] of [[1600, 867], [1280, 693], ['', 844]]) {
    const tag = tall ? `-${tall}` : '';
    await page.setViewportSize({ width: 390, height });
    await seed(x => {
      Object.assign(x, { tutorial: 99, coins: 1500, visitor: null, nextVisitorIn: 100000, orders: [], returned: [] });
      x.blessing = { level: 6, xp: 0 };
      x.upgrades = { furnace: 4, anvil: 4, shelf: 2, tub: 2, cauldron: 1, bag: 5 };
      Object.assign(x.materials, { ember: 12, blacksteel: 3, slime: 4 });
    });
    await toUpgrades();
    await shot(`upgrades${tag}`);
    await scrollDown();
    await shot(`upgrades-low${tag}`);
    await scrollDown();
    await shot(`upgrades-end${tag}`);
  }
  // short of a material: the dimmed button says what is missing
  await seed(x => Object.assign(x, { coins: 1500 }));
  await toUpgrades();
  await tapText('Town', t('town.up.cost', { n: price(upgradeCost('furnace', 4)) }));
  await page.waitForTimeout(400);
  await shot('upgrade-missing');
  // enough of both: bought, and the hammer comes down
  await seed(x => {
    x.coins = 5000;
    Object.assign(x.upgrades, { furnace: 4, anvil: 1 });
    x.materials.ember = 12;
  });
  await toUpgrades();
  await tapText('Town', t('town.up.cost', { n: price(upgradeCost('furnace', 4)) }));
  await page.waitForTimeout(450);
  await shot('upgrade-forged');
  s = await state();
  assert.deepEqual([s.upgrades.furnace, s.materials.ember], [5, 2], 'the step took its materials');
  // the cauldron catches part of a failed mix (the rule is tested in vitest; here its screen)
  await page.evaluate(() => window.__reforge.game.scene.getScene('Town').scene.start('AlchemyResult', {
    ids: ['leather', 'salt', 'iron'], product: null, count: 0, newRecipe: false, smoke: 'black', levelsGained: 0, riddles: [], saved: ['leather', 'iron'],
  }));
  await where('AlchemyResult', t('alch.again'));
  await page.waitForTimeout(900);
  await shot('cauldron-saved');
  // the best tub marks the most of the gauge
  await seed(x => {
    x.upgrades.tub = 5;
    Object.assign(x.materials, { iron: 6, bone: 6, leather: 6 });
  });
  await nav('Shop', 'forge', 'Forge');
  await startForging();
  await playForge('tub-');
  // the steps after this one find the game as it was
  await seed(x => Object.assign(x, beforeUpgrades, { savedAt: x.savedAt }));

  // ---- the recipe book over the forge: the pairs, the weapons made before, and one put back in the pot ----
  step = 'recipes';
  const beforeBook = await state();
  await seed(x => {
    x.blessing.level = 12;
    x.pairs = x.pairs.length ? x.pairs : ['lava'];
    x.bestQuality = { 'sword:iron:bone:leather': 'superb', 'bow:iron:bone:oak': 'good', 'axe:iron:bone:leather': 'normal' };
    Object.assign(x.materials, { iron: 3, bone: 3, leather: 3, oak: 0 });
  });
  await nav('Shop', 'forge', 'Forge');
  const openBook = async tab => {
    await tapText('Forge', t('recipes.open'));
    await where('Forge', t('recipes.title'));
    await settled();
    await tapText('Forge', t(`recipes.tab.${tab}`));
    await page.waitForTimeout(500);
  };
  await openBook('pairs');
  await shot('recipes-pairs');
  await tapText('Forge', t('recipes.tab.made'));
  await where('Forge', t('recipes.short', { names: t('mat.oak') }));
  await page.waitForTimeout(400);
  await shot('recipes-made');
  await tapText('Forge', t('recipes.use'));
  await page.waitForTimeout(2600);
  await shot('recipes-used');
  assert.deepEqual(held(await state()), [3, 3, 3], 'the book only fills the places');
  await tapText('Forge', t('forge.start'));
  await scene('Minigame');
  await seed(x => Object.assign(x, beforeBook, { savedAt: x.savedAt }));

  // ---- the three helpers: their cards and hiring, the cat at the counter, the dwarf at the anvil, the rabbit's load ----
  step = 'helpers';
  const beforeHelpers = await state();
  const blade = { type: 'sword', metal: 'iron', core: 'bone', grip: 'leather' };
  const stock = n => Array.from({ length: n }, (_, i) => ({ id: 9100 + i, recipe: blade, quality: 'good', stats: { power: 12, durability: 12, beauty: 8 }, wear: 0, element: null, pair: null, name: null }));
  const crew = x => ({
    cat: { level: 2, on: true, waited: 0, sold: 0, earned: 0, last: null },
    dwarf: { level: 2, on: true, recipe: blade, ms: 40000, made: 0, last: null },
    rabbit: { level: 2, on: true, due: Date.now() + 750000, load: null },
    ...x,
  });
  const hall = (x, more = {}) => {
    Object.assign(x, { introDone: true, tutorial: 99, shopSize: 4, coins: 30000, visitor: null, nextVisitorIn: 1e9, orders: [], returned: [], shelf: stock(2), showcase: [], helpers: crew() }, more);
    x.bestQuality = { ...x.bestQuality, 'sword:iron:bone:leather': 'good', 'dagger:iron:bone:leather': 'normal' };
    Object.assign(x.materials, { iron: 9, bone: 9, leather: 9 });
  };
  const idle = { cat: { level: 0, on: false, waited: 0, sold: 0, earned: 0, last: null }, dwarf: { level: 0, on: false, recipe: null, ms: 0, made: 0, last: null }, rabbit: { level: 0, on: false, due: 0, load: null } };
  const toHelpers = async () => {
    await nav('Shop', 'town', 'Town');
    await tapText('Town', t('town.helpers'));
    await settled();
    await page.waitForTimeout(600);
  };
  for (const [tall, height] of [[1600, 867], [1280, 693]]) {
    const tag = `-${tall}`;
    await page.setViewportSize({ width: 390, height });
    await seed(x => hall(x, { shopSize: 1, helpers: idle }));
    await toHelpers();
    await shot(`helpers-locked${tag}`);
    await seed(x => hall(x, { shopSize: 3, helpers: crew({ dwarf: idle.dwarf, rabbit: idle.rabbit }) }));
    await toHelpers();
    await shot(`helpers-some${tag}`);
    await tapText('Town', t('helper.hire', { n: price(HELPERS.dwarf.hire) }));
    await page.waitForTimeout(900);
    await shot(`helper-hired${tag}`);
    await tapAt(360, 640);
    await page.waitForTimeout(700);
    await shot(`helpers-after${tag}`);

    // the shop: at the counter, a sale of the cat's, asleep, the rabbit away and back
    await seed(x => hall(x, { visitor: { kind: 'villager', adventurerId: null, dungeon: null, order: null } }));
    await settled();
    await page.waitForTimeout(1200);
    await shot(`shop-cat${tag}`);
    await page.waitForFunction(() => window.__reforge.getState().helpers.cat.sold > 0, null, { timeout: 15000 });
    await page.waitForTimeout(350);
    await shot(`shop-cat-sell${tag}`);
    await page.waitForTimeout(450);
    await shot(`shop-cat-happy${tag}`);
    await page.waitForTimeout(10000);
    await shot(`shop-cat-doze${tag}`);
    await seed(x => hall(x, { helpers: crew({ rabbit: { level: 3, on: true, due: 0, load: ['iron', 'bone', 'leather', 'iron', 'ember', 'bone', 'leather', 'iron', 'bone', 'slime'] } }) }));
    await settled();
    await page.waitForTimeout(900);
    await shot(`shop-rabbit-back${tag}`);
    const had = (await state()).materials.iron;
    await tapAt(150, (tall === 1600 ? 898 : 738) - 90);
    await page.waitForTimeout(1500);
    await shot(`shop-rabbit-give${tag}`);
    s = await state();
    assert.deepEqual([s.helpers.rabbit.load, s.materials.iron], [null, had + 3], 'the load was taken once');
    await page.waitForTimeout(3500);
    await shot(`shop-rabbit-gone${tag}`);

    // the load at the door with someone at the counter, someone behind the door, and the showcase's arrow up
    const bag = { rabbit: { level: 3, on: true, due: 0, load: ['iron', 'bone', 'leather', 'ember', 'bone'] } };
    const crowd = x => {
      hall(x, { helpers: crew({ cat: idle.cat, ...bag }), visitor: { kind: 'adventurer', adventurerId: x.town[0].id, dungeon: 'meadow', order: null } });
      for (const a of x.town) a.trip = null;
      x.town[1].trip = { dungeon: 'meadow', startedAt: Date.now() - 90000, endsAt: Date.now() - 1000, success: true, lost: false, loot: ['iron'], breaks: false, firstTrip: false };
    };
    await seed(crowd);
    await page.waitForFunction(() => window.__reforge.getState().returned.length === 1, null, { timeout: 20000 });
    await settled();
    await page.waitForTimeout(1500);
    await shot(`shop-rabbit-crowd${tag}`);
    await page.evaluate(() => Object.keys(localStorage).filter(k => k.includes('showcase.told')).forEach(k => localStorage.removeItem(k)));
    await nav('Shop', 'town', 'Town');
    await nav('Town', 'shop', 'Shop');
    await page.waitForTimeout(1500);
    await shot(`shop-rabbit-arrow${tag}`);

    // the forge: at work, just finished, stopped, and his recipes
    await seed(x => hall(x));
    await nav('Shop', 'forge', 'Forge');
    await settled();
    await page.waitForTimeout(900);
    await shot(`forge-dwarf${tag}`);
    await seed(x => hall(x, { helpers: crew({ dwarf: { level: 2, on: true, recipe: blade, ms: 129000, made: 0, last: null } }) }));
    await nav('Shop', 'forge', 'Forge');
    await page.waitForFunction(() => window.__reforge.getState().helpers.dwarf.made > 0, null, { timeout: 15000 });
    await page.waitForTimeout(600);
    await shot(`forge-dwarf-done${tag}`);
    await seed(x => {
      hall(x);
      x.materials.leather = 0;
    });
    await nav('Shop', 'forge', 'Forge');
    await settled();
    await page.waitForTimeout(700);
    await shot(`forge-dwarf-short${tag}`);
    await tapText('Forge', t('dwarf.change'));
    await page.waitForTimeout(900);
    await shot(`forge-dwarf-recipes${tag}`);

    // sold while the player was elsewhere: one short note on coming back
    await seed(x => hall(x, { helpers: crew({ dwarf: idle.dwarf, rabbit: idle.rabbit }) }));
    await nav('Shop', 'town', 'Town');
    await page.evaluate(() => window.__reforge.act(x => ({ ...x, visitor: { kind: 'villager', adventurerId: null, dungeon: null, order: null } })));
    await page.waitForFunction(() => window.__reforge.getState().helpers.cat.sold > 0, null, { timeout: 15000 });
    await nav('Town', 'shop', 'Shop');
    await page.waitForTimeout(1200);
    await shot(`helper-note${tag}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  // the steps after this one find the game as it was
  await seed(x => Object.assign(x, beforeHelpers, { savedAt: x.savedAt }));

  // ---- the bigger shop and its showcase ----
  step = 'bigger shop';
  await seed(x => {
    x.coins = SHOP_SIZE.costs[0];
    x.tutorial = 99;
  });
  await nav('Shop', 'town', 'Town');
  await tapText('Town', t('town.upgrades'));
  await settled();
  await shot('town-size');
  await tapText('Town', t('grow.buy', { n: price(SHOP_SIZE.costs[0]) }));
  await scene('ShopGrow');
  assert.equal((await state()).shopSize, 2, 'paid before it is shown');
  await page.waitForTimeout(900);
  await shot('grow-work');
  await tapAt(360, 640);
  await page.waitForTimeout(1300);
  await shot('grow-new-room');
  await tapText('ShopGrow', t('grow.ok'));
  await scene('Town');
  await nav('Town', 'shop', 'Shop');
  await settled();
  await shot('shop-size-2');
  await tapAt(20, 300);
  await nav('Shop', 'stock', 'Stock');
  await tapText('Stock', t('case.open', { n: 0, max: 1 }));
  await page.waitForTimeout(600);
  await shot('showcase-empty');

  // ---- the third stage: the guild's weapon, the camp money, and the way to the next dungeon opening ----
  step = 'path';
  const unpathed = await state();
  const last = STAGES.meadow.boss;
  const asked = last.weapon;
  await seed(x => {
    // nobody still out: a trip that ends by now would add a clear of its own to the count
    for (const a of x.town) a.trip = null;
    Object.assign(x, {
      tutorial: 99, visitor: null, nextVisitorIn: 100000, orders: [], returned: [], cleared: { meadow: Math.floor(last.trips / 2) }, bosses: [], floors: {}, paths: [],
      stage: { n: 3, given: false, levels: false }, finished: false, coins: Math.floor(last.cost / 4), shelf: [],
    });
  });
  await nav('Shop', 'town', 'Town');
  await tapText('Town', t('town.dungeons'));
  await settled();
  await page.waitForTimeout(600);
  await shot('path-card');
  await tapText('Town', t('path.give.look'));
  await where('Town', t('guild.none'));
  await page.waitForTimeout(500);
  await shot('path-guild-none');
  await tapText('Town', t('common.close'));
  await seed(x => {
    const recipe = { type: asked.type, metal: 'iron', core: 'bone', grip: 'leather' };
    const made = power => ({ id: x.nextId++, recipe, quality: asked.quality, stats: { power, durability: 40, beauty: 10 }, element: null, pair: null, name: null, wear: 0 });
    for (const a of x.town) a.trip = null;
    Object.assign(x, {
      returned: [], cleared: { meadow: last.trips }, bosses: ['meadow'], floors: { meadow: STAGE.floors[2] }, stories: ['meadow'],
      coins: last.cost + 1500, shelf: [made(asked.power), made(asked.power + 14)],
    });
  });
  await nav('Shop', 'town', 'Town');
  await tapText('Town', t('town.dungeons'));
  await settled();
  await tapText('Town', t('path.give'));
  await where('Town', t('guild.confirm'));
  await page.waitForTimeout(500);
  await shot('path-guild-pick');
  await tapText('Town', t('guild.confirm'));
  await page.waitForFunction(() => window.__reforge.getState().stage.given);
  assert.equal((await state()).shelf.length, 1, 'the guild keeps one weapon');
  await page.waitForTimeout(2300);
  await shot('path-ready');
  await tapText('Town', t('path.open', { n: last.cost }));
  await scene('PathOpen');
  s = await state();
  assert.deepEqual([s.paths, s.coins, s.stage], [['mine'], 1500, { n: 1, given: false, levels: false }], 'paid and opened before it is shown');
  assert.equal(s.alchemy.riddles.length, unpathed.alchemy.riddles.length + 1, 'one riddle with the new dungeon');
  await page.waitForTimeout(1150);
  await shot('path-chains');
  await page.waitForTimeout(2600);
  await shot('path-open');
  await tapText('PathOpen', t('path.scene.ok'));
  await scene('Town');
  await page.waitForTimeout(900);
  await shot('path-next');
  await seed(x => Object.assign(x, unpathed));

  // ---- the travelling pedlar ----
  step = 'pedlar';
  const stallOf = goods => ({ goods: goods.map(([id, left]) => ({ id, left })), riddle: true });
  await seed(x => {
    x.coins = 9000;
    x.blessing.level = Math.max(x.blessing.level, 12);
    x.pedlar = { ms: 230_000, stall: stallOf([['mithril', 2], ['spiritwood', 3], ['frost', 1], ['ivory', 3]]), riddles: 0 };
  });
  const clockWords = /^\d:\d\d$/;
  await where('Shop', clockWords);
  await settled();
  await shot('pedlar-shop-sign');
  await tapAt(20, 300);
  await tapText('Shop', clockWords);
  await where('Shop', t('pedlar.title'));
  await settled();
  await shot('pedlar-stall');
  const inBag = async id => (await state()).materials[id] ?? 0;
  const [mithril, spirit] = [await inBag('mithril'), await inBag('spiritwood')];
  await tapText('Shop', t('mat.mithril'));
  await page.waitForTimeout(220);
  await shot('pedlar-bought');
  assert.equal(await inBag('mithril'), mithril + 1, 'a tap buys one from the pedlar');
  await finger('touchStart', await where('Shop', t('mat.spiritwood')));
  await page.waitForTimeout(1400);
  await finger('touchEnd');
  assert.ok(await inBag('spiritwood') >= spirit + 2, 'holding goes on buying');
  await where('Shop', t('pedlar.soldout'));
  await shot('pedlar-sold-out');
  await tapText('Shop', t('pedlar.riddle'));
  const ok = await where('Shop', t('common.ok'));
  await settled();
  await shot('pedlar-riddle');
  assert.equal((await state()).pedlar.stall.riddle, false, 'his riddle is sold once');
  await tap(ok);
  await where('Shop', t('pedlar.riddle.sold'));
  // he leaves while the sheet is open
  const bought = await inBag('mithril');
  await page.evaluate(() => window.__reforge.act(s => ({ ...s, pedlar: { ...s.pedlar, ms: 300 } })));
  await where('Shop', t('pedlar.gone'));
  await shot('pedlar-leaving');
  assert.equal(await inBag('mithril'), bought, 'what was bought is kept');
  await tapText('Shop', t('pedlar.bye'));
  await page.evaluate(stall => window.__reforge.act(s => ({ ...s, pedlar: { ...s.pedlar, ms: 200_000, stall } })),
    stallOf([['mithril', 1], ['ivory', 2], ['silver', 2]]));
  await nav('Shop', 'town', 'Town');
  await where('Town', t('pedlar.here'));
  await settled();
  await shot('pedlar-town-sign');
  await tapText('Town', t('pedlar.here'));
  await where('Town', t('pedlar.title'));
  await settled();
  await shot('pedlar-town-stall');
  await tapText('Town', t('common.close'));
  await tapText('Town', t('town.dungeons'));
  await settled();
  await page.waitForTimeout(700);
  await shot('pedlar-town-dungeons');
  await page.evaluate(() => window.__reforge.act(s => ({ ...s, pedlar: { ...s.pedlar, ms: 600_000, stall: null } })));
  await nav('Town', 'shop', 'Shop');

  // ---- the first master's story, his forge set, and a new game ----
  step = 'story';
  const untold = await state();
  await seed(x => {
    Object.assign(x, { bosses: ['meadow'], stories: ['meadow'], forgeSet: '', orders: [], visitor: null, nextVisitorIn: 100000, returned: [], shelf: [] });
    x.pedlar = { ms: 900_000, stall: null, riddles: 0 };
    for (const a of x.town) a.trip = null;
    for (const id of ['iron', 'bone', 'leather']) x.materials[id] = 5;
  });
  // the boss has just fallen: the next time the player walks into town, the chief is there
  await page.evaluate(() => window.__reforge.act(x => ({ ...x, stories: [] })));
  await tapText('Shop', t('nav.town'));
  await scene('Story');
  const told = ms => page.waitForFunction(ms => (window.__reforge.game.scene.getScene('Story').tl?.clock ?? 0) >= ms, ms, { polling: 'raf' });
  for (const [ms, name] of [[4500, 'chief'], [10800, 'street'], [15000, 'smithy-door'], [18500, 'smith'], [24800, 'raised'], [25440, 'blow'], [28500, 'quiet'], [34800, 'hammer'], [37700, 'forge-changes']]) {
    await told(ms);
    await shot(`story-${name}`);
  }
  assert.deepEqual((await state()).stories, [], 'nothing is given before the end');
  await where('Story', t('unlock.go'));
  await page.waitForTimeout(900);
  await shot('story-unlock');
  s = await state();
  assert.deepEqual([s.stories, s.forgeSet], [['meadow'], 'village'], 'the set comes with the end of the story');
  await tapText('Story', t('unlock.go'));
  await scene('Town');
  await nav('Town', 'forge', 'Forge');
  await settled();
  await page.waitForTimeout(700);
  await shot('set-forge');
  /** The medal by the pot. */
  const medal = async () => {
    const p = await page.evaluate(() => {
      const box = window.__reforge.game.scene.getScene('Forge').children.list.find(o => o.type === 'Container' && /^skin:round:96x96/.test(o.list[0]?.texture?.key));
      return { x: box.x, y: box.y };
    });
    await tapAt(p.x, p.y);
    await where('Forge', t('set.first'));
  };
  await medal();
  await page.waitForTimeout(900);
  await shot('set-chooser');
  await tapText('Forge', t('set.first'));
  await page.waitForFunction(() => window.__reforge.getState().forgeSet === '');
  await settled();
  await page.waitForTimeout(600);
  await shot('set-first-again');
  await medal();
  await page.waitForTimeout(600);
  await tapText('Forge', t('set.village'));
  await page.waitForFunction(() => window.__reforge.getState().forgeSet === 'village');
  await settled();
  await page.waitForTimeout(600);
  await startForging();
  await playForge('set-');

  step = 'the other masters';
  const watch = (p, name) => {
    p.on('console', m => m.type() === 'error' && errors.push(`console [${name}]: ${m.text()}`));
    p.on('pageerror', e => errors.push(`page [${name}]: ${e.stack ?? e.message}`));
    p.on('request', r => requests.push(r.url()));
  };
  const masters = await playMasters({ browser, url: GAME, blank: `${BASE}icons/icon-192.png`, key: SAVE_KEY, save: await state(), t, watch });
  step = 'the stages';
  // from a new game of their own: what the run above has left its adventurers holding would send them off on their own
  masters.push(...await playStages({ browser, url: GAME, blank: `${BASE}icons/icon-192.png`, key: SAVE_KEY, save: newGame(Date.now(), 7), t, config, way, inside, watch }));
  step = 'the offer to install';
  masters.push(...await playInstall({ browser, url: GAME, save: await state(), t, watch }));
  for (const { name, png } of masters) writeFileSync(`${SHOTS}/${String(++shots).padStart(2, '0')}-${name}.png`, png);

  step = 'new game';
  // with every story seen, each has its place in the settings
  const five = ['meadow', 'mine', 'firecave', 'swamp', 'ruins'];
  await page.evaluate(five => window.__reforge.act(x => ({ ...x, bosses: five, stories: five })), five);
  await tapAt(656, 174);
  for (const d of five) await where('Shop', t(`replay.${d}`));
  await settled();
  await where('Shop', t('reset.open'));
  await shot('settings-story');
  await tapText('Shop', t('reset.open'));
  const holding = await where('Shop', t('reset.hold'));
  await settled();
  await shot('reset');
  await finger('touchStart', holding);
  await page.waitForTimeout(900);
  await shot('reset-held');
  await finger('touchEnd');
  await page.waitForTimeout(700);
  assert.ok((await state()).introDone, 'letting go early changes nothing');
  await finger('touchStart', holding);
  await scene('Title');
  await finger('touchEnd');
  s = await state();
  assert.deepEqual([s.introDone, s.bosses, s.stories, s.coins, s.shopSize], [false, [], [], 100, 1], 'a brand-new game');
  await page.waitForTimeout(1200);
  assert.ok(await page.evaluate(() => !!window.__reforge.game.scene.getScene('Title').act), 'the opening plays, and lifting the finger does not end it');
  await shot('reset-opening');
  await seed(x => Object.assign(x, untold));

  // ---- an update arrives while the game is open ----
  step = 'update';
  assert.ok(!readFileSync(`${DIST}/registerSW.js`, 'utf8').includes('reload'), 'the page never reloads itself');
  const worker = readFileSync(`${DIST}/sw.js`, 'utf8');
  // one that comes while files are loading may wait for the next start: the old worker is still busy with them
  await settled();
  try {
    writeFileSync(`${DIST}/sw.js`, `${worker}\n// a new version`);
    await page.evaluate(async () => {
      window.__open = true;
      const changed = new Promise((resolve, reject) => {
        navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true });
        setTimeout(() => reject(new Error('the new version did not take over')), 20000);
      });
      await (await navigator.serviceWorker.ready).update();
      await changed;
    });
    await page.waitForTimeout(1000);
    assert.ok(await page.evaluate(() => window.__open), 'an update did not reload the page');
  } finally {
    writeFileSync(`${DIST}/sw.js`, worker);
  }

  // ---- offline ----
  step = 'going offline';
  await page.waitForFunction(async () => {
    const cache = await caches.open('reforge-files');
    const used = performance.getEntriesByType('resource').map(e => e.name).filter(u => /\.(webp|mp3)\?v=/.test(u));
    return used.length && (await Promise.all(used.map(u => cache.match(u)))).every(Boolean);
  }, null, { polling: 500 });
  const cached = await page.evaluate(async () => {
    const all = [];
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) all.push(r.url);
    return all;
  });
  assert.ok(!cached.some(u => u.includes('supabase')), 'the login client is not stored for a guest');
  // no server and no network
  stopServer();
  await context.setOffline(true);
  step = 'offline';
  await reload();
  s = await state();
  const owned = held(s);
  const shelf = s.shelf.length;
  await shot('offline-shop');
  await nav('Shop', 'forge', 'Forge');
  await startForging();
  await playForge('offline-');
  s = await state();
  assert.equal(s.shelf.length, shelf + 1, 'forged offline');
  assert.deepEqual(held(s), owned.map(n => n - 1));
  const art = await page.evaluate(() => ['bg-shop', 'bg-forge', 'hero', 'wpn-sword-1', 'mat-iron'].filter(k => !window.__reforge.game.textures.exists(k)));
  assert.deepEqual(art, [], 'pictures are there offline');

  assert.deepEqual(requests.filter(u => u.includes('supabase')), [], 'nothing went to Supabase and its client was not fetched');
  assert.deepEqual(requests.filter(u => /^https?:/.test(u) && !u.startsWith(`http://127.0.0.1:${port}/`)), [], 'no outside requests');
  assert.deepEqual([...kinds].sort(), ['draw', 'heavy', 'rush', 'tap'], 'every kind of blow was played');
  // someone who first calls while there is no network: their poses cannot load and the old portrait stands in
  const stranger = e => /^console \[(offline|after offline).*ERR_\w+ \S+\/assets\/(adv|villager)-\d+-\w+(-fist)?\.webp/.test(e);
  assert.deepEqual(errors.filter(e => !stranger(e)), [], 'no console or page errors');
  console.log(`play check passed: ${shots} screenshots, ${cached.length} cached files, ${Math.round((Date.now() - started) / 1000)} s`);
} catch (e) {
  process.exitCode = 1;
  console.error(`play check failed (${step}):`, e.message);
  for (const line of errors) console.error(line);
  await page?.screenshot({ path: `${SHOTS}/99-failure.png` }).catch(() => {});
} finally {
  await browser.close();
  stopServer();
}
