import Phaser from 'phaser';
import { STORIES } from '../core/stories';
import type { GameState } from '../core/types';
import { t } from '../i18n';
import { account, inAppBrowser } from '../net/account';
import { act, getState } from '../store';
import { fit, lazyArt } from '../view/art';
import { setPart } from '../view/forgeSet';
import { tellStory } from '../view/story';
import { wayNow } from '../view/install';
import { openInstall } from './InstallSheet';
import { openReset } from './ResetSheet';
import { INK, button, fitText, panel, plate, popup, tappable, toast, txt } from '../view/ui';
import type { AccountScene } from './AccountScene';

type Switch = keyof GameState['settings'];

/** A row of the sheet, drawn centred on `y`; it adds its parts to `layer`. */
type Row = (scene: Phaser.Scene, layer: Phaser.GameObjects.Container, y: number) => void;

const toggle = (key: Switch): Row => (scene, layer, y) => {
  const x = scene.scale.width / 2;
  const label = () => t(getState().settings[key] ? 'settings.on' : 'settings.off');
  const draw = () => {
    const on = getState().settings[key];
    const b = button(scene, x + 176, y, 180, label(), () => {
      act(s => ({ ...s, settings: { ...s.settings, [key]: !s.settings[key] } }));
      b.destroy();
      draw();
    }, { style: on ? 'gold' : 'wood', h: 92 });
    layer.add(b);
  };
  layer.add(txt(scene, x - 250, y, t(`settings.${key}`), 34, INK.cream, { weight: 600, origin: [0, 0.5] }));
  draw();
};

const GAP = 120;

/** The opening and the story panels again, for the eyes only. */
const replayRow: Row = (scene, layer, y) => {
  layer.add(button(scene, scene.scale.width / 2, y, 500, t('settings.replay'), () => {
    scene.scene.start('Title', { opening: true, replay: true });
  }, { style: 'wood', h: 92, size: 32 }));
};

const TILE = { w: 176, h: 122, gap: 12 };

/** The goddess's opening and every master's story that has been seen, each behind its own picture: the goddess, or that master's hammer. */
const replayTiles: Row = (scene, layer, y) => {
  const seen = STORIES.filter(x => getState().stories.includes(x.dungeon));
  const all = [
    { key: 'cutin-goddess', name: t('replay.opening'), go: () => void scene.scene.start('Title', { opening: true, replay: true }) },
    ...seen.map(({ dungeon, set }) => ({
      key: setPart(set, 'hammer'), name: t(`replay.${dungeon}`), go: () => tellStory(scene, { dungeon, next: 'Shop', data: { settings: true }, replay: true }),
    })),
  ];
  const mid = scene.scale.width / 2;
  const top = y - GAP / 2;
  layer.add(txt(scene, mid, top + 14, t('replay.title'), 30, INK.gold, { weight: 700, stroke: true }));
  const missing: string[] = [];
  all.forEach(({ key, name, go }, i) => {
    const row = Math.floor(i / 3);
    const inRow = Math.min(3, all.length - row * 3);
    const box = scene.add.container(mid + ((i % 3) - (inRow - 1) / 2) * (TILE.w + TILE.gap), top + 44 + TILE.h / 2 + row * (TILE.h + TILE.gap), [
      plate(scene, 0, 0, TILE.w, TILE.h, 'slot'),
      fitText(txt(scene, 0, 36, name, 25, INK.cream, { weight: 700, stroke: true }), TILE.w - 24),
    ]);
    const put = () => {
      if (!box.scene || !scene.textures.exists(key)) return;
      const pic = scene.add.image(0, -15, key);
      if (i) fit(pic, 112).setFlipX(true).setAngle(-28);
      else {
        // her face alone, as wide as the tile's window
        const k = Math.max(152 / pic.width, 78 / pic.height);
        pic.setScale(k).setCrop((pic.width - 152 / k) / 2, (pic.height - 78 / k) / 2, 152 / k, 78 / k);
      }
      box.addAt(pic, 1);
    };
    if (scene.textures.exists(key)) put();
    else {
      missing.push(key);
      scene.load.once('complete', put);
    }
    tappable(box, TILE.w, TILE.h, go);
    layer.add(box);
  });
  if (missing.length) {
    lazyArt(scene, missing);
    if (!scene.load.isLoading()) scene.load.start();
  }
};

/** Where the sounds and the voices come from; a tap opens their page. */
function thanks(scene: Phaser.Scene, y: number): Phaser.GameObjects.Container {
  const box = scene.add.container(scene.scale.width / 2, y, [txt(scene, 0, 0, t('settings.thanks'), 26, INK.gold)]);
  tappable(box, 500, 88, () => void window.open('https://soundza.com', '_blank', 'noopener'));
  return box;
}

/** How much room the replays take: rows of three under a heading. */
const tilesTall = (n: number): number => 44 + Math.ceil(n / 3) * (TILE.h + TILE.gap) + 10;

/** Google login: the button, or who is logged in and how the cloud save is doing. */
const accountRow: Row = (scene, layer, y) => {
  const x = scene.scale.width / 2;
  const top = y - 46;
  const redraw = () => {
    layer.destroy();
    openSettings(scene);
  };
  const line = (dy: number, text: string, color: string) => layer.add(txt(scene, x, top + dy, text, 26, color, { wrap: 540 }));
  void account.accountEmail().then(email => {
    // the sheet may be gone by now
    if (!layer.scene) return;
    if (email === null) {
      const blocked = inAppBrowser();
      layer.add(button(scene, x, top + 50, 500, t('account.login'), () => {
        if (!navigator.onLine) return toast(scene, t('account.offline'));
        account.loginGoogle().catch(() => toast(scene, t('account.failed')));
      }, { h: 92, enabled: !blocked }));
      line(150, t(blocked ? 'account.inapp' : 'account.guest'), blocked ? INK.red : INK.dim);
      return;
    }
    const who = txt(scene, x, top + 12, email, 28, INK.cream, { weight: 600 });
    who.setScale(Math.min(1, 540 / who.width));
    layer.add(who);
    const sync = scene.scene.get('Account') as AccountScene;
    const waiting = account.pending() !== null;
    const problem = waiting ? 'account.unchosen' : sync.problem;
    line(68, t(problem ?? 'account.synced'), problem ? INK.red : INK.green);
    const out = () => void account.logout().then(() => layer.scene && redraw());
    if (waiting) {
      layer.add(button(scene, x - 135, top + 162, 250, t('account.pick'), () => {
        layer.destroy();
        sync.choose();
      }, { h: 92, size: 32 }));
    }
    layer.add(button(scene, waiting ? x + 135 : x, top + 162, waiting ? 250 : 320, t('account.logout'), out, { h: 92, size: 32, style: 'wood' }));
  });
};

export function openSettings(scene: Phaser.Scene): void {
  const { width, height } = scene.scale;
  const layer = popup(scene);
  const stories = STORIES.filter(x => getState().stories.includes(x.dungeon)).length;
  const login = account.loginEnabled();
  const rows: { row: Row; tall: number }[] = [
    { row: toggle('music'), tall: GAP },
    { row: toggle('sfx'), tall: GAP },
    stories ? { row: replayTiles, tall: tilesTall(stories + 1) } : { row: replayRow, tall: GAP },
    ...(login ? [{ row: accountRow, tall: 240 }] : []),
  ];
  const h = 470 + rows.reduce((sum, r) => sum + r.tall, 0);
  const top = (height - h) / 2;
  layer.add([
    panel(scene, width / 2, height / 2, 620, h, 'wood'),
    txt(scene, width / 2, top + 66, t('settings.title'), 44, INK.gold, { weight: 700 }),
    txt(scene, width / 2, top + h - 218, t('title.version', { v: __VERSION__ }), 26, INK.dim),
    thanks(scene, top + h - 170),
  ]);
  let y = top + 170;
  for (const { row, tall } of rows) {
    row(scene, layer, y);
    y += tall;
  }
  // the way out of the whole game: last, small, red and behind a line of its own
  const line = scene.add.graphics();
  line.lineStyle(3, 0x120906, 0.8).lineBetween(width / 2 - 250, top + h - 350, width / 2 + 250, top + h - 350);
  line.lineStyle(2, 0xb5542e, 0.6).lineBetween(width / 2 - 250, top + h - 347, width / 2 + 250, top + h - 347);
  const install = wayNow() !== null;
  layer.add([line, button(scene, width / 2 + (install ? 138 : 0), top + h - 290, install ? 260 : 320, t('reset.open'), () => {
    layer.destroy();
    openReset(scene, () => openSettings(scene));
  }, { style: 'red', h: 90, size: 30 })]);
  if (install) {
    layer.add(button(scene, width / 2 - 138, top + h - 290, 260, t('install.settings'), () => {
      layer.destroy();
      openInstall(scene, () => openSettings(scene));
    }, { h: 90, size: 30 }));
  }
  layer.add(button(scene, width / 2, top + h - 80, 340, t('common.close'), () => layer.destroy()));
}
