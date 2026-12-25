// Part of the play check: the offer to install the game, as each kind of phone sees it. The phone's own
// question cannot be shown in a test browser, so a stand-in for Chrome's offer answers it.
import assert from 'node:assert/strict';

const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const TALL = { width: 390, height: 844 };
const SHORT = { width: 414, height: 736 };

export async function playInstall({ browser, url, save, t, watch }) {
  const pictures = [];
  const phone = async (name, { ua, offer = false, size = TALL, save = null, standalone = false }, play) => {
    const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: ua });
    await context.route('**/*supabase.co/**', route => route.abort());
    await context.addInitScript(([offer, standalone, save]) => {
      // the day's opening show has been seen
      localStorage.setItem('reforge.opening', new Date().toDateString());
      if (save && !localStorage.getItem('reforge.save')) localStorage.setItem('reforge.save', save);
      if (standalone) Object.defineProperty(navigator, 'standalone', { value: true });
      if (offer) addEventListener('DOMContentLoaded', () => {
        const e = new Event('beforeinstallprompt', { cancelable: true });
        window.__asked = 0;
        e.prompt = async () => void window.__asked++;
        e.userChoice = Promise.resolve({ outcome: offer });
        dispatchEvent(e);
        window.__held = e.defaultPrevented;
      });
    }, [offer, standalone, save]);
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    watch(page, name);
    /** Page pixels of a line of text in a scene, or null. */
    const find = (key, words) => page.evaluate(([key, words]) => {
      const game = window.__reforge?.game;
      if (!game?.scene.isActive(key)) return null;
      let found = null;
      const walk = list => list.forEach(o => {
        if (!o.visible || o.alpha < 0.2) return;
        if (o.type === 'Container') walk(o.list);
        else if (o.type === 'Text' && o.text === words) found = o.getBounds();
      });
      walk(game.scene.getScene(key).children.list);
      if (!found) return null;
      const box = game.canvas.getBoundingClientRect();
      const k = box.width / game.scale.width;
      return { x: box.left + found.centerX * k, y: box.top + found.centerY * k };
    }, [key, words]);
    const see = async (key, words) => {
      for (let i = 0; i < 150; i++) {
        if (await find(key, words)) {
          await page.waitForTimeout(1500);
          return find(key, words);
        }
        await page.waitForTimeout(100);
      }
      throw new Error(`${name}: no "${words}" in ${key}`);
    };
    const tap = async (key, words) => {
      const p = await see(key, words);
      await page.touchscreen.tap(p.x, p.y);
      await page.waitForTimeout(500);
    };
    const shot = async what => void pictures.push({ name: `install-${what}`, png: await page.screenshot() });
    const load = async () => {
      await page.goto(url);
      await see('Title', t('title.start'));
    };
    const quiet = async why => {
      await page.waitForTimeout(5000);
      assert.equal(await find('Title', t('install.title')), null, `${name}: ${why}`);
    };
    await load();
    await play({ page, find, see, tap, shot, load, quiet });
    await context.close();
  };
  const played = JSON.stringify(save);

  await Promise.all([
    phone('android', { ua: ANDROID, offer: 'dismissed' }, async p => {
      await p.see('Title', t('install.yes'));
      assert.ok(await p.page.evaluate(() => window.__held), 'the browser shows no offer of its own');
      await p.shot('android');
      await p.tap('Title', t('install.yes'));
      assert.equal(await p.page.evaluate(() => window.__asked), 1, 'the phone asks once');
      assert.equal(await p.find('Title', t('install.title')), null, 'the sheet closes');
      await p.load();
      await p.quiet('"no" holds for a week');
    }),
    phone('android yes', { ua: ANDROID, offer: 'accepted', size: SHORT }, async p => {
      await p.see('Title', t('install.yes'));
      await p.shot('android-short');
      await p.tap('Title', t('install.yes'));
      assert.ok(await p.find('Title', t('install.done')), 'says that it is on its way');
      await p.quiet('nothing more is asked');
    }),
    phone('iphone', { ua: IPHONE, size: SHORT, save: played }, async p => {
      await p.see('Title', t('install.got'));
      await p.shot('iphone');
      assert.ok(await p.find('Title', t('install.apart')), 'a player is told that the save stays');
      await p.tap('Title', t('install.got'));
      await p.tap('Title', t('title.start'));
      await p.see('Shop', t('nav.town'));
      await p.page.evaluate(() => {
        const box = window.__reforge.game.canvas.getBoundingClientRect();
        window.__k = [box.left, box.top, box.width / 720];
      });
      const [left, top, k] = await p.page.evaluate(() => window.__k);
      await p.page.touchscreen.tap(left + 656 * k, top + 174 * k);
      await p.see('Shop', t('install.settings'));
      await p.shot('settings');
      await p.tap('Shop', t('install.settings'));
      await p.tap('Shop', t('install.got'));
      await p.see('Shop', t('settings.title'));
    }),
    phone('line', { ua: `${IPHONE} Line/14.0.0` }, async p => {
      await p.see('Title', t('install.open'));
      await p.shot('line');
      await p.tap('Title', t('install.open'));
      await p.page.waitForURL(/\?openExternalBrowser=1$/);
    }),
    phone('chat', { ua: `${ANDROID} [FB_IAB/FB4A;FBAV/500.0]`, save: played, size: SHORT }, async p => {
      await p.see('Title', t('install.copy'));
      await p.shot('chat');
      await p.tap('Title', t('install.later'));
      await p.load();
      await p.quiet('"not now" holds for a week');
    }),
    phone('installed', { ua: IPHONE, standalone: true }, p => p.quiet('an installed game does not ask')),
    phone('player of an earlier version', { ua: IPHONE, standalone: true, size: SHORT, save: JSON.stringify({ ...save, v: 6 }) }, async p => {
      const stored = key => p.page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
      await p.tap('Title', t('title.start'));
      await p.see('Title', t('restart.take'));
      await p.shot('restart');
      await p.tap('Title', t('restart.take'));
      await p.page.waitForFunction(() => window.__reforge.game.scene.isActive('Intro'));
      const now = await stored('reforge.save');
      assert.deepEqual([now.v, now.restarted, now.introDone, now.coins], [7, false, false, 250], 'a new game with the gift');
      assert.equal((await stored('reforge.save.old')).coins, save.coins, 'the old save is kept on the phone');
      await p.load();
      await p.tap('Title', t('title.start'));
      await p.page.waitForFunction(() => window.__reforge.game.scene.isActive('Intro'));
      assert.equal(await p.find('Title', t('restart.take')), null, 'the news comes once');
    }),
    phone('android without an offer', { ua: ANDROID, save: played }, async p => {
      await p.quiet('it may be installed already');
      await p.tap('Title', t('title.start'));
      await p.see('Shop', t('nav.town'));
      const [left, top, k] = await p.page.evaluate(() => {
        const box = window.__reforge.game.canvas.getBoundingClientRect();
        return [box.left, box.top, box.width / 720];
      });
      await p.page.touchscreen.tap(left + 656 * k, top + 174 * k);
      await p.tap('Shop', t('install.settings'));
      await p.see('Shop', t('install.got'));
      await p.shot('menu');
    }),
  ]);
  return pictures.sort((a, b) => a.name.localeCompare(b.name));
}
