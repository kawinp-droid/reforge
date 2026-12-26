// The stages of a dungeon for the play check: a newcomer's greeting, the question before a deadly sale, the first and
// second stage claimed, the last stage of the last dungeon, and what a stage keeps shut. Each runs in a browser of its
// own, all at the same time. Numbers come from config.ts, so that a new balance does not break them.
import assert from 'node:assert/strict';

const ALL = ['meadow', 'mine', 'firecave', 'swamp', 'ruins'];
const HEIGHT = 844;

/**
 * A player for the hunt: the stick is held by a real finger and pushed along the way that the rules themselves give.
 * He is kept on his feet: this checks the screen and the run, not the balance (the tests of the core do that).
 */
export function hunter({ page, finger, at, way, shot }) {
  const maps = new Map();
  const read = async () => {
    const now = await page.evaluate(known => {
      const s = window.__reforge.game.scene.getScene('Hunt');
      const { run } = s;
      const h = run.hero;
      if (h.hp > 0) h.hp = Math.max(50, h.hp);
      const far = o => Math.hypot(o.x - h.x, o.y - h.y);
      const near = list => list.sort((a, b) => far(a) - far(b))[0];
      const awake = near(run.mobs.filter(m => m.hp > 0 && m.awake));
      const pack = near(run.packs.filter(k => !k.cleared && !k.lair).map(k => run.map.rooms[k.room]));
      const to = awake ?? (run.sealed ? pack : run.map.rooms[run.map.lair]);
      return {
        phase: run.phase, floor: run.floor, cleared: run.cleared, sealed: run.sealed, held: !!s.held, meeting: !!s.meeting, x: h.x, y: h.y,
        to: to && { x: to.x, y: to.y }, close: !!awake && far(awake) < 105, map: run.floor === known ? null : run.map,
      };
    }, [...maps.keys()][0] ?? 0);
    if (now.map) {
      maps.clear();
      maps.set(now.floor, now.map);
    }
    return { ...now, map: maps.get(now.floor) };
  };
  /** Plays on until `done` says so, or the floor ends; `pictures`: { fight, meet }. */
  const play = async (done, pictures = {}, ms = 150000) => {
    const rest = await at(360, 1350);
    const taken = new Set();
    const once = async what => {
      if (!pictures[what] || taken.has(what)) return;
      taken.add(what);
      await shot(pictures[what]);
    };
    let last = await read();
    let walked = 0;
    let down = false;
    const lift = async () => {
      if (down) await finger('touchEnd');
      down = false;
    };
    for (const end = Date.now() + ms; Date.now() < end; ) {
      const now = await read();
      walked += Math.min(60, Math.hypot(now.x - last.x, now.y - last.y));
      last = now;
      if (done(now) || now.phase === 'clear' || now.phase === 'beaten') break;
      if (now.meeting) {
        // the scene before the lair: its picture once the name is up, then a tap skips it
        await lift();
        await page.waitForTimeout(1300);
        await once('meet');
        const p = await at(120, 700);
        await page.touchscreen.tap(p.x, p.y);
        await page.waitForFunction(() => !window.__reforge.game.scene.getScene('Hunt').meeting, null, { timeout: 5000 });
        continue;
      }
      if (!down) {
        await finger('touchStart', rest);
        down = true;
      }
      const next = now.to && way(now.map, now, now.to);
      const [dx, dy] = next ? [next.x - now.x, (next.y - now.y) * 0.7] : [0, 0];
      const k = now.close ? 0 : 38 / (Math.hypot(dx, dy) || 1);
      await finger('touchMove', { x: rest.x + dx * k, y: rest.y + dy * k });
      if (now.close) await once('fight');
      await page.waitForTimeout(50);
    }
    await lift();
    return { ...last, walked };
  };
  const started = floor => page.waitForFunction(floor => {
    const s = window.__reforge.game.scene.getScene('Hunt');
    return s.run?.floor === floor && s.run.phase === 'fight' && !s.held;
  }, floor);
  return {
    /** Clears this many packs of a floor. */
    packs: async (floor, n, pictures) => {
      await started(floor);
      const end = await play(now => now.cleared >= n, pictures);
      assert.ok(end.cleared >= n, `floor ${floor}: ${n} packs were cleared (${end.cleared}, ${end.phase})`);
      assert.ok(end.walked > 60, `he walked where the finger went (${Math.round(end.walked)})`);
    },
    /** Clears the whole floor, its lair too. */
    floor: async (floor, pictures) => {
      await started(floor);
      const end = await play(() => false, pictures);
      assert.equal(end.phase, 'clear', `floor ${floor} was cleared`);
    },
  };
}

/** @returns the pictures of all of them: [{ name, png }] */
export async function playStages({ browser, url, blank, key, save, t, config, way, inside, watch, only }) {
  const { STAGE, STAGES } = config;
  const floors = STAGE.floors[2];
  if (only) return (await Promise.all([deepest, wide].filter(f => only.includes(f.name)).map(run))).flat();
  // the greeting runs on its own clock, so it goes first, with the machine to itself
  const taken = [await run(greetings), ...(await Promise.all([question, firstStage, secondStage, lastStage, shut, deepest].map(run))), await run(wide)];
  return taken.flat();

  async function run(play) {
    const context = await browser.newContext({ viewport: { width: 390, height: HEIGHT }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    try {
      await context.route('**/*supabase.co/**', route => route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(60000);
      watch(page, `stages ${play.name}`);
      const pictures = [];
      const shot = async name => pictures.push({ name, png: await page.screenshot() });
      const touch = await context.newCDPSession(page);
      const finger = (type, p) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
      const state = () => page.evaluate(() => window.__reforge.getState());
      const scene = k => page.waitForFunction(k => window.__reforge?.game.scene.isActive(k), k);
      /** A logical point of the 720-wide game, in page pixels. */
      const at = (x, y) => page.evaluate(([x, y]) => {
        const g = window.__reforge.game;
        const box = g.canvas.getBoundingClientRect();
        const z = box.width / g.scale.width;
        return { x: box.left + x * z, y: box.top + y * z };
      }, [x, y]);
      /** Where a line of text stands, once it has stopped moving; in page pixels. */
      const where = async (k, words) => (await page.waitForFunction(([k, words]) => {
        const game = window.__reforge?.game;
        if (!game?.scene.isActive(k)) return null;
        let found = null;
        const walk = list => {
          for (const o of list) {
            if (!o.visible || o.alpha < 0.2) continue;
            if (o.type === 'Container') walk(o.list);
            else if (o.type === 'Text' && o.text === words) found = o;
          }
        };
        walk(game.scene.getScene(k).children.list);
        const c = found?.getBounds();
        // the hunt has a moving camera: what stands on its ground, or is carried along with it, is seen less the scroll
        if (c) {
          let top = found;
          while (top.parentContainer) top = top.parentContainer;
          const cam = game.scene.getScene(k).cameras.main;
          c.x -= cam.scrollX * top.scrollFactorX;
          c.y -= cam.scrollY * top.scrollFactorY;
        }
        const last = window.__last;
        window.__last = c && { x: c.centerX, y: c.centerY, words, n: last?.words === words && Math.hypot(last.x - c.centerX, last.y - c.centerY) < 3 ? last.n + 1 : 0 };
        if (!c || window.__last.n < 6) return null;
        const box = game.canvas.getBoundingClientRect();
        const z = box.width / game.scale.width;
        return { x: box.left + c.centerX * z, y: box.top + c.centerY * z };
      }, [k, words], { polling: 'raf' }).catch(e => {
        throw new Error(`${play.name}: no "${words}" in ${k}: ${e.message}`);
      })).jsonValue();
      const showing = (k, words) => page.evaluate(([k, words]) => {
        const has = list => list.some(o => o.visible && o.alpha >= 0.2 && (o.type === 'Container' ? has(o.list) : o.type === 'Text' && o.text === words));
        return has(window.__reforge.game.scene.getScene(k).children.list);
      }, [k, words]);
      const tap = p => page.touchscreen.tap(p.x, p.y);
      const tapText = async (k, words) => tap(await where(k, words));

      /** The game's save with these changes, started and brought to the shop. */
      const start = async change => {
        const seeded = structuredClone(save);
        Object.assign(seeded, {
          introDone: true, tutorial: 99, orders: [], visitor: null, nextVisitorIn: 1e9, returned: [], shelf: [], hunt: null, forgeSet: '',
          paths: [], stage: { n: 1, given: false, levels: false }, finished: false, cleared: {}, bosses: [], floors: {}, stories: [], coins: 1000,
          pedlar: { ms: 900_000, stall: null, riddles: 0 }, town: seeded.town.map(a => ({ ...a, trip: null, restUntil: 0, met: true })),
        });
        change(seeded);
        await page.goto(blank);
        await page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, JSON.stringify(seeded)]);
        await page.goto(url);
        await scene('Title');
        if (await page.evaluate(() => !!window.__reforge.game.scene.getScene('Title').act)) await tap(await at(360, 640));
        await tapText('Title', t('title.start'));
        await scene('Shop');
      };
      const toPath = async () => {
        await tapText('Shop', t('nav.town'));
        await scene('Town');
        await tapText('Town', t('town.dungeons'));
        await page.waitForTimeout(600);
      };

      await play({ page, shot, state, scene, at, where, showing, tap, tapText, finger, start, toPath });
      return pictures;
    } finally {
      await context.close();
    }
  }

  function weapon(x, power, type = 'sword', quality = 'good') {
    const recipe = { type, metal: 'iron', core: 'bone', grip: 'leather' };
    return { id: x.nextId++, recipe, quality, stats: { power, durability: 400, beauty: 20 }, element: null, pair: null, name: null, wear: 0 };
  }

  /** Someone at the counter, on the way to `dungeon`. */
  function visit(x, a, dungeon) {
    x.visitor = { kind: 'adventurer', adventurerId: a.id, dungeon, order: null };
  }

  async function greetings({ page, shot, state, scene, at, where, showing, tap, start }) {
    let id;
    const newcomer = x => {
      const a = x.town[0];
      a.met = false;
      id = a.id;
      visit(x, a, 'meadow');
    };
    const met = () => page.waitForFunction(id => window.__reforge.getState().town.find(a => a.id === id).met, id);
    // left alone: it ends by itself, and only then are they known
    await start(newcomer);
    await where('Shop', t('greet.new'));
    assert.equal((await state()).town.find(a => a.id === id).met, false, 'not met while the greeting plays');
    await page.waitForTimeout(1200);
    await shot('greet');
    await met();
    assert.equal(await showing('Shop', t('greet.new')), false, 'the greeting is gone');
    await where('Shop', t('shop.sell'));
    await shot('greet-after');
    // one tap goes on
    await start(newcomer);
    await where('Shop', t('greet.new'));
    const before = Date.now();
    await tap(await at(360, 640));
    await met();
    assert.ok(Date.now() - before < 1500, 'the tap ended it, not its own clock');
    await where('Shop', t('shop.sell'));
    assert.equal((await state()).visitor?.adventurerId, id, 'they are still at the counter');
  }

  async function question({ page, shot, state, where, tapText, start }) {
    let who;
    // a blunt blade for the worst place there is
    await start(x => {
      who = x.town[0];
      visit(x, who, 'ruins');
      x.shelf = [weapon(x, 1)];
    });
    await tapText('Shop', t('shop.sell'));
    await tapText('Shop', t('sell.do'));
    await where('Shop', t('sell.sure.title', { name: who.name }));
    await page.waitForTimeout(500);
    await shot('sell-sure');
    await tapText('Shop', t('sell.sure.no'));
    await page.waitForTimeout(400);
    let s = await state();
    assert.deepEqual([s.shelf.length, s.visitor?.adventurerId, s.town.find(a => a.id === who.id).trip], [1, who.id, null], '"choose another" sells nothing');
    await tapText('Shop', t('sell.do'));
    await tapText('Shop', t('sell.sure.yes'));
    await page.waitForFunction(() => window.__reforge.getState().shelf.length === 0);
    s = await state();
    assert.equal(s.town.find(a => a.id === who.id).trip?.dungeon, 'ruins', '"sell this" sells it, and they leave');
  }

  async function claim({ page, shot, scene, where, tapText }, name) {
    await shot(`${name}-ready`);
    await tapText('Town', t('path.claim'));
    await scene('StagePass');
    // left to play to its end: after that a tap anywhere closes it, so none is made before the button
    await where('StagePass', t('path.passed.ok'));
    await page.waitForTimeout(1500);
    await shot(`${name}-passed`);
    await tapText('StagePass', t('path.passed.ok'));
    await page.waitForFunction(() => !window.__reforge.game.scene.isActive('StagePass'));
    await scene('Town');
    await page.waitForTimeout(900);
    await shot(`${name}-next`);
  }

  async function firstStage(kit) {
    await kit.start(x => {
      x.cleared = { meadow: STAGES.meadow.explore.trips };
      x.stage.given = true;
    });
    const before = await kit.state();
    await kit.toPath();
    await claim(kit, 'stage-1');
    const s = await kit.state();
    const sum = m => Object.values(m).reduce((a, b) => a + b, 0);
    assert.deepEqual(s.stage, { n: 2, given: false, levels: false }, 'the second stage has begun');
    assert.equal(sum(s.materials) - sum(before.materials), STAGE.materials, 'the materials of the first stage');
  }

  async function secondStage(kit) {
    const { people, level } = STAGES.meadow.miniboss;
    await kit.start(x => {
      while (x.town.length < people) x.town.push({ ...x.town[0], id: x.nextId++, look: x.town.length, name: `${x.town[0].name} ${x.town.length}` });
      x.town.forEach((a, i) => i < people && (a.level = level));
      // as the game latches it the moment they reach the level
      x.stage = { n: 2, given: false, levels: true };
      x.floors = { meadow: STAGE.floors[1] };
    });
    const before = await kit.state();
    await kit.toPath();
    await claim(kit, 'stage-2');
    const s = await kit.state();
    const { cost } = STAGES.meadow.boss;
    assert.deepEqual(s.stage, { n: 3, given: false, levels: false }, 'the third stage has begun');
    assert.equal(s.coins - before.coins, cost ? Math.round(cost * STAGE.coinShare) : STAGE.lastCoins, 'the coins of the second stage');
  }

  async function lastStage({ page, shot, state, scene, where, tapText, start, toPath }) {
    const ask = STAGES.ruins.boss;
    await start(x => {
      x.paths = ALL.slice(1);
      x.stage = { n: 3, given: true, levels: false };
      x.cleared = { ruins: ask.trips };
      x.floors = Object.fromEntries(ALL.map(d => [d, floors]));
      x.bosses = [...ALL];
      x.stories = [...ALL];
      x.coins = ask.cost + 100;
    });
    await toPath();
    await shot('finish-ready');
    await tapText('Town', ask.cost ? t('path.finish', { n: ask.cost }) : t('path.finish'));
    await scene('Finish');
    assert.equal((await state()).finished, true, 'finished before it is shown');
    await shot('finish-show');
    await where('Finish', t('finish.ok'));
    await page.waitForTimeout(1500);
    await shot('finish');
    await tapText('Finish', t('finish.ok'));
    await scene('Shop');
    await page.waitForTimeout(900);
    assert.equal((await state()).finished, true);
    await tapText('Shop', t('nav.town'));
    await scene('Town');
    await where('Town', t('finish.rank'));
    await page.waitForTimeout(900);
    await shot('town-rank');
    await tapText('Town', t('town.dungeons'));
    await where('Town', t('path.finished'));
    await page.waitForTimeout(600);
    await shot('town-finished');
  }

  async function shut({ page, shot, state, scene, where, tap, tapText, start }) {
    const chosen = () => page.evaluate(() => {
      const s = window.__reforge.game.scene.getScene('HuntPick');
      return [s.place, s.floor];
    });
    /** A toast for a tap, gone again before the next; nothing chosen by it. */
    const refused = async (words, toast, name) => {
      const before = await chosen();
      await tapText('HuntPick', words);
      await where('HuntPick', toast);
      if (name) await shot(name);
      assert.deepEqual(await chosen(), before, `${name ?? words}: the chosen floor stays`);
      await page.waitForFunction(toast => {
        const has = list => list.some(o => o.visible && (o.type === 'Container' ? has(o.list) : o.type === 'Text' && o.text === toast));
        return !has(window.__reforge.game.scene.getScene('HuntPick').children.list);
      }, toast);
    };
    const toMap = async (n, cleared) => {
      await start(x => {
        x.shelf = [weapon(x, 200)];
        x.stage.n = n;
        x.floors = { meadow: cleared };
      });
      await tapText('Shop', t('nav.town'));
      await scene('Town');
      await tapText('Town', t('hunt.enter'));
      await scene('HuntPick');
      await where('HuntPick', t('hunt.map.go', { n: cleared }));
      await page.waitForTimeout(600);
    };
    const first = STAGE.floors[0];
    await toMap(1, first);
    await shot('shut-floor-1');
    await refused(String(first + 1), t('hunt.next.explore', { floor: first + 1 }), 'shut-floor-toast');
    // the next dungeon names what its way still asks; one further off, the dungeon before it
    const lockedWords = t('hunt.locked', { name: t('dungeon.mine'), left: '\u0000' }).split('\u0000')[0];
    const before = await chosen();
    await tapText('HuntPick', t('dungeon.mine'));
    await page.waitForFunction(head => {
      const has = list => list.some(o => o.visible && (o.type === 'Container' ? has(o.list) : o.type === 'Text' && o.text.startsWith(head)));
      return has(window.__reforge.game.scene.getScene('HuntPick').children.list);
    }, lockedWords);
    await page.waitForTimeout(300);
    await shot('shut-dungeon-next');
    assert.deepEqual(await chosen(), before, 'a locked dungeon changes nothing');
    await page.waitForTimeout(3500);
    await refused(t('dungeon.firecave'), t('path.later', { prev: t('dungeon.mine') }), 'shut-dungeon-later');
    const second = STAGE.floors[1];
    await toMap(2, second);
    await refused(String(second + 1), t('hunt.next.levels', { floor: second + 1, level: STAGES.meadow.miniboss.level, n: STAGES.meadow.miniboss.people }), 'shut-floor-toast-2');
  }

  async function deepest({ page, shot, state, scene, at, where, showing, tap, tapText, finger, start }) {
    const floor = STAGE.floors[0];
    await start(x => {
      x.shelf = [weapon(x, 200)];
      x.floors = { meadow: floor - 1 };
    });
    await tapText('Shop', t('nav.town'));
    await scene('Town');
    await tapText('Town', t('hunt.enter'));
    await scene('HuntPick');
    await where('HuntPick', t('hunt.map.go', { n: floor }));
    await page.waitForTimeout(900);
    await tapText('HuntPick', t('hunt.map.go', { n: floor }));
    await where('HuntPick', t('hunt.go'));
    await page.waitForTimeout(600);
    await tapText('HuntPick', t('hunt.go'));
    await scene('Hunt');
    await hunter({ page, finger, at, way, shot }).floor(floor);
    await where('Hunt', t('hunt.clear', { n: floor }));
    await page.waitForTimeout(1200);
    const loot = (await state()).hunt.loot.length;
    const home = await where('Hunt', t('hunt.home.all', { n: loot }));
    await shot('deepest-floor');
    assert.equal((await state()).floors.meadow, floor);
    assert.ok(await showing('Hunt', t('hunt.next.explore', { floor: floor + 1 })), 'it says why there is no further down');
    assert.equal(await showing('Hunt', t('hunt.clear.go', { n: floor + 1 })), false, 'only the way home');
    await tap(home);
    await page.waitForFunction(() => window.__reforge.getState().hunt === null);
  }

  /** The wide floors of all five places: a floor's start, a hall, behind a tall prop, a champion's room, the lair's scene, the boss. */
  async function wide({ page, shot, start }) {
    await start(x => {
      x.shelf = [weapon(x, 60)];
    });
    for (const place of ALL) {
      // the running scenes go first: one of them would answer the new save by going to the shop
      await page.evaluate(() => {
        const { game } = window.__reforge;
        for (const x of game.scene.getScenes(true)) game.scene.stop(x.sys.settings.key);
      });
      await page.waitForTimeout(400);
      await page.evaluate(([place, all]) => {
        const { game, getState, replaceState } = window.__reforge;
        const s = structuredClone(getState());
        Object.assign(s, { hunt: null, coins: 100000, finished: true, stories: [...all], bosses: [...all], paths: [...all], floors: Object.fromEntries(all.map(d => [d, 10])), stage: { ...s.stage, n: 3 } });
        const arm = s.shelf[0] ?? window.__arm;
        window.__arm = structuredClone(arm);
        s.shelf = [{ ...arm, wear: 0, stats: { ...arm.stats, durability: 900 } }];
        replaceState(s);
        for (const x of game.scene.getScenes(true)) game.scene.stop(x.sys.settings.key);
        game.scene.start('Hunt', { weaponId: arm.id, dungeon: place, supplies: ['potion'], floor: 10 });
      }, [place, ALL]);
      await page.waitForFunction(place => {
        const s = window.__reforge.game.scene.getScene('Hunt');
        return s.sys.isActive() && s.place === place && s.run?.phase === 'fight' && s.barrier && !s.held;
      }, place);
      // he goes for the nearest monster that is awake, and stays on his feet
      await page.evaluate(() => {
        const s = window.__reforge.game.scene.getScene('Hunt');
        s.hud.teach('done');
        const steer = (window.__steer ??= s.hud.constructor.prototype.steer);
        window.__bot = false;
        window.__walk = null;
        s.hud.steer = o => {
          steer.call(s.hud, o);
          const h = s.run.hero;
          h.hp = Math.max(60, h.hp);
          if (window.__walk) [o.dx, o.dy] = window.__walk;
          if (!window.__bot) return;
          const far = m => Math.hypot(m.x - h.x, m.y - h.y);
          const m = s.run.mobs.filter(m => m.hp > 0 && m.awake).sort((a, b) => far(a) - far(b))[0];
          if (m) [o.dx, o.dy] = far(m) > 105 ? [(m.x - h.x) / far(m), (m.y - h.y) / far(m)] : [0, 0];
        };
        window.__put = (x, y) => {
          Object.assign(s.run.hero, { x, y });
          s.look(0, true);
        };
      });
      await page.waitForTimeout(250);
      await shot(`wide-${place}-start`);

      const map = await page.evaluate(() => window.__reforge.game.scene.getScene('Hunt').run.map);
      const lair = map.rooms[map.lair];
      const main = i => map.rooms[i].kind !== 'side' && i !== map.lair;
      const hall = map.halls.find(e => main(e.a) && main(e.b));
      const [a, b] = [map.rooms[hall.a], map.rooms[hall.b]];
      const put = (x, y) => page.evaluate(([x, y]) => window.__put(x, y), [x, y]);
      await put((a.x + b.x) / 2, (a.y + b.y) / 2);
      await page.waitForTimeout(500);
      await shot(`wide-${place}-hall`);

      // behind a tall prop: it goes see-through
      let best = null;
      for (const r of map.rooms) {
        if (r === lair) continue;
        await put(r.x, r.y);
        await page.waitForTimeout(250);
        const tall = await page.evaluate(() => window.__reforge.game.scene.getScene('Hunt').ground.live.map(l => ({ x: l.at.x, y: l.at.y, w: l.at.w, h: l.at.h })).filter(l => l.h >= 150));
        for (const l of tall) for (const dx of [-0.2, 0, 0.2]) for (let up = 20; up < Math.min(120, l.h - 60); up += 12) {
          const p = { x: l.x + dx * l.w, y: (l.y - up) / 0.7, up };
          if (up > (best?.up ?? 0) && inside(map, p.x, p.y, 20)) best = p;
        }
      }
      assert.ok(best, `${place}: a place behind a tall prop`);
      await put(best.x, best.y);
      await page.waitForFunction(() => window.__reforge.game.scene.getScene('Hunt').ground.live.some(l => l.alpha < 0.6), null, { timeout: 5000 });
      await page.waitForTimeout(400);
      await shot(`wide-${place}-behind`);

      await page.evaluate(() => {
        const { run } = window.__reforge.game.scene.getScene('Hunt');
        const pack = run.packs.find(q => q.champion && !q.lair && !q.cleared) ?? run.packs.find(q => !q.lair && !q.cleared);
        const r = run.map.rooms[pack.room];
        window.__put(r.x, r.y + r.r * 0.45);
        window.__bot = true;
      });
      await page.waitForTimeout(1500);
      await shot(`wide-${place}-champion`);

      await page.evaluate(() => {
        const s = window.__reforge.game.scene.getScene('Hunt');
        s.run.sealed = false;
        window.__bot = false;
        const l = s.run.map.rooms[s.run.map.lair];
        const { x, y } = s.barrier.at;
        const d = Math.hypot(x - l.x, y - l.y);
        window.__put(x + (x - l.x) / d * 60, y + (y - l.y) / d * 60);
        window.__walk = [(l.x - x) / d, (l.y - y) / d];
      });
      await page.waitForFunction(() => window.__reforge.game.scene.getScene('Hunt').meeting);
      await page.waitForTimeout(1500);
      await shot(`wide-${place}-lair`);
      await page.evaluate(() => {
        window.__walk = null;
        window.__bot = true;
      });
      const p = await page.evaluate(() => {
        const r = window.__reforge.game.canvas.getBoundingClientRect();
        return { x: r.left + r.width * 0.2, y: r.top + r.height * 0.45 };
      });
      await page.touchscreen.tap(p.x, p.y);
      await page.waitForFunction(() => !window.__reforge.game.scene.getScene('Hunt').meeting);
      await page.waitForTimeout(2500);
      await shot(`wide-${place}-boss`);
    }
  }
}
