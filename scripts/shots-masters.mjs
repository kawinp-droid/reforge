// The other four masters for the play check: each story played by a real finger that follows the hint, the set
// that comes with it, and a forging with that set. The four run at the same time, each in a browser of its own.
import assert from 'node:assert/strict';

const ALL = ['meadow', 'mine', 'firecave', 'swamp', 'ruins'];
const PLAN = [
  { dungeon: 'mine', set: 'ice', height: 640, at: [6000, 15000, 24000, 33000] },
  { dungeon: 'firecave', set: 'dragon', height: 800, at: [6000, 15000, 24000, 33000] },
  { dungeon: 'swamp', set: 'moon', height: 640, at: [6000, 15000, 24000, 33000] },
  { dungeon: 'ruins', set: 'dwarf', height: 800, at: [6000, 15000, 24000, 33000, 42000, 51000] },
];

/** @returns the pictures of all four, in the order of the dungeons: [{ name, png }] */
export async function playMasters({ browser, url, blank, key, save, t, watch }) {
  const taken = await Promise.all(PLAN.map(plan => master(plan)));
  return taken.flat();

  async function master({ dungeon, set, height, at }) {
    const context = await browser.newContext({ viewport: { width: 360, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    try {
      await context.route('**/*supabase.co/**', route => route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(60000);
      watch(page, `story ${dungeon}`);
      const pictures = [];
      const shot = async name => pictures.push({ name, png: await page.screenshot() });
      const touch = await context.newCDPSession(page);
      const finger = (type, p) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
      const state = () => page.evaluate(() => window.__reforge.getState());
      const scene = k => page.waitForFunction(k => window.__reforge?.game.scene.isActive(k), k);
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
        const last = window.__last;
        window.__last = c && { x: c.centerX, y: c.centerY, words, n: last?.words === words && Math.hypot(last.x - c.centerX, last.y - c.centerY) < 3 ? last.n + 1 : 0 };
        if (!c || window.__last.n < 6) return null;
        const box = game.canvas.getBoundingClientRect();
        const z = box.width / game.scale.width;
        return { x: box.left + c.centerX * z, y: box.top + c.centerY * z };
      }, [k, words], { polling: 'raf' }).catch(e => {
        throw new Error(`${dungeon}: no "${words}" in ${k}: ${e.message}`);
      })).jsonValue();
      const tap = p => page.touchscreen.tap(p.x, p.y);
      const tapText = async (k, words) => tap(await where(k, words));

      // the boss of this dungeon has just fallen; the stories before it have been seen
      const before = ALL.slice(0, ALL.indexOf(dungeon));
      const seeded = {
        ...save, bosses: [...before, dungeon], stories: before, forgeSet: '', orders: [], visitor: null, nextVisitorIn: 100000, returned: [], shelf: [],
        floors: { ...save.floors, ...Object.fromEntries([...before, dungeon].map(d => [d, 10])) },
        pedlar: { ms: 900_000, stall: null, riddles: 0 }, town: save.town.map(a => ({ ...a, trip: null })),
        materials: { ...save.materials, iron: 5, bone: 5, leather: 5 },
      };
      await page.goto(blank);
      await page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, JSON.stringify(seeded)]);
      await page.goto(url);
      await scene('Title');
      if (await page.evaluate(() => !!window.__reforge.game.scene.getScene('Title').act)) await tap({ x: 180, y: height / 2 });
      await tapText('Title', t('title.start'));
      // the master comes at the next change of place, whichever it is
      await page.waitForFunction(() => ['Shop', 'Story'].some(k => window.__reforge.game.scene.isActive(k)));
      if (!(await page.evaluate(() => window.__reforge.game.scene.isActive('Story')))) await tapText('Shop', t('nav.town'));
      await scene('Story');

      // the finger does what the hint shows, and nothing else
      let begun = 0;
      let played = 0;
      let next = 0;
      for (;;) {
        const now = await page.evaluate(ms => {
          const g = window.__reforge.game;
          const s = g.scene.getScene('Story');
          const box = g.canvas.getBoundingClientRect();
          const z = box.width / g.scale.width;
          const h = s.touch?.part.hand(ms);
          return { clock: s.tl?.clock ?? 0, over: !!s.told && s.tl.clock >= s.told.end, hand: h && { x: box.left + h.x * z, y: box.top + h.y * z, down: h.down } };
        }, begun ? Date.now() - begun : 0);
        if (now.hand && !begun) {
          begun = Date.now();
          await page.waitForTimeout(700);
          await shot(`story-${dungeon}-hint`);
          let down = false;
          let middle = false;
          for (;;) {
            const h = await page.evaluate(ms => {
              const g = window.__reforge.game;
              const h = g.scene.getScene('Story').touch?.part.hand(ms);
              const box = g.canvas.getBoundingClientRect();
              const z = box.width / g.scale.width;
              return h ? { x: box.left + h.x * z, y: box.top + h.y * z, down: h.down > 0.6 } : null;
            }, Date.now() - begun);
            if (!h) break;
            if (h.down !== down) await finger(h.down ? 'touchStart' : 'touchEnd', h.down ? h : null);
            else if (down) await finger('touchMove', h);
            down = h.down;
            if (!middle && Date.now() - begun > 2600) {
              middle = true;
              await shot(`story-${dungeon}-touch`);
            }
            await page.waitForTimeout(16);
          }
          if (down) await finger('touchEnd');
          played = Date.now() - begun;
          await page.waitForTimeout(500);
          await shot(`story-${dungeon}-done`);
          continue;
        }
        if (now.over) break;
        if (next < at.length && now.clock >= at[next]) await shot(`story-${dungeon}-${at[next++] / 1000}`);
        await page.waitForTimeout(60);
      }
      assert.ok(begun && played < 25000, `${dungeon}: the touch part ends by the finger (${played} ms)`);
      const go = await where('Story', t('unlock.go'));
      await page.waitForTimeout(900);
      await shot(`story-${dungeon}-unlock`);
      let s = await state();
      assert.deepEqual([s.stories, s.forgeSet], [[...before, dungeon], set], `${dungeon}: the set comes with the end of the story`);
      await tap(go);
      await page.waitForFunction(() => !window.__reforge.game.scene.isActive('Story'));
      const here = await (await page.waitForFunction(() => ['Shop', 'Town'].find(k => window.__reforge.game.scene.isActive(k)))).jsonValue();
      await tapText(here, t('nav.forge'));
      await scene('Forge');
      await page.waitForTimeout(1800);
      await shot(`set-${set}-forge`);
      if (dungeon === 'ruins') {
        const medal = await page.evaluate(() => {
          const g = window.__reforge.game;
          const o = g.scene.getScene('Forge').children.list.find(o => o.type === 'Container' && /^skin:round:96x96/.test(o.list[0]?.texture?.key));
          const z = g.canvas.getBoundingClientRect().width / g.scale.width;
          return { x: o.x * z, y: o.y * z };
        });
        await tap(medal);
        for (const x of ['first', 'village', 'ice', 'dragon', 'moon', 'dwarf']) await where('Forge', t(`set.${x}`));
        await page.waitForTimeout(900);
        await shot('set-chooser-six');
        await tapText('Forge', t('set.dwarf'));
        await page.waitForTimeout(900);
      }

      // a whole forging with the set
      for (const id of ['iron', 'bone', 'leather']) {
        await tapText('Forge', t(`mat.${id}`));
        await page.waitForTimeout(400);
      }
      await tapText('Forge', t('forge.start'));
      await scene('Minigame');
      const mini = () => page.evaluate(() => {
        const s = window.__reforge.game.scene.getScene('Minigame');
        return { phase: s.phase, temp: s.heat.temp, progress: s.heat.progress };
      });
      const pump = await where('Minigame', t('mini.pump'));
      let down = false;
      let seen = false;
      for (let m = await mini(); m.phase === 'heat'; m = await mini()) {
        const want = m.temp < (down ? 0.75 : 0.66);
        if (want !== down) await finger(want ? 'touchStart' : 'touchEnd', want ? pump : null);
        down = want;
        if (!seen && m.progress > 0.3) {
          seen = true;
          await shot(`set-${set}-heat`);
        }
        await page.waitForTimeout(30);
      }
      if (down) await finger('touchEnd');
      await page.waitForFunction(() => window.__reforge.game.scene.getScene('Minigame').phase === 'hit');
      const middle = { x: 180, y: height * 0.6 };
      const beat = (i, ms) => page.waitForFunction(([i, ms]) => {
        const s = window.__reforge.game.scene.getScene('Minigame');
        return s.phase !== 'hit' || s.hits.length !== i || s.now() - s.step.beat >= ms;
      }, [i, ms], { polling: 'raf' });
      const pictured = new Set();
      for (;;) {
        const b = await page.evaluate(() => {
          const s = window.__reforge.game.scene.getScene('Minigame');
          const b = s.phase === 'hit' && s.step.current;
          return b ? { i: s.hits.length, kind: b.kind, last: s.hits.length === s.step.plan.length - 1 } : null;
        });
        if (!b) break;
        const picture = async () => {
          if (pictured.has(b.kind) || !['tap', 'heavy'].includes(b.kind)) return;
          pictured.add(b.kind);
          await shot(`set-${set}-hammer-${b.kind}`);
        };
        // the main run plays every kind of blow well; here a drawn one may miss, the pictures are what counts
        if (b.kind === 'heavy') {
          if (b.last) await page.waitForFunction(() => window.__reforge.game.scene.getScene('Minigame').step.open, null, { polling: 'raf' });
          else await beat(b.i, -480);
          await finger('touchStart', middle);
          await picture();
          await beat(b.i, -30);
          await finger('touchEnd');
        } else if (b.kind === 'rush') {
          await beat(b.i, 0);
          while (await page.evaluate(i => window.__reforge.game.scene.getScene('Minigame').hits.length === i, b.i)) await tap(middle);
        } else {
          await beat(b.i, -330);
          await picture();
          await beat(b.i, -30);
          await tap(middle);
        }
        await page.waitForFunction(i => window.__reforge.game.scene.getScene('Minigame').hits.length > i, b.i);
      }
      await page.waitForFunction(() => window.__reforge.game.scene.getScene('Minigame').step.changed, null, { polling: 'raf' });
      await shot(`set-${set}-quench`);
      await tap(middle);
      await scene('ForgeResult');
      await page.waitForFunction(() => window.__reforge.game.scene.getScene('ForgeResult').finished);
      await page.waitForTimeout(700);
      await shot(`set-${set}-result`);
      s = await state();
      assert.ok(s.shelf.length === 1 && s.forgeSet === set, `${dungeon}: a weapon was forged with the set`);
      return pictures;
    } catch (e) {
      throw new Error(`${dungeon}: ${e.message}`);
    } finally {
      await context.close();
    }
  }
}
