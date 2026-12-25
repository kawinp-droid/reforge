import { ShopGrowScene } from './scenes/ShopGrowScene';
import { PathOpenScene } from './scenes/PathOpenScene';
import { StagePassScene } from './scenes/StagePassScene';
import { FinishScene } from './scenes/FinishScene';
import '@fontsource/kanit/thai-400.css';
import '@fontsource/kanit/thai-600.css';
import '@fontsource/kanit/thai-700.css';
import '@fontsource/kanit/latin-400.css';
import '@fontsource/kanit/latin-600.css';
import '@fontsource/kanit/latin-700.css';
import Phaser from 'phaser';
import { account } from './net/account';
import { AccountScene } from './scenes/AccountScene';
import { AlchemyResultScene } from './scenes/AlchemyResultScene';
import { AlchemyScene } from './scenes/AlchemyScene';
import { BootScene } from './scenes/BootScene';
import { ClockScene } from './scenes/ClockScene';
import { ForgeResultScene } from './scenes/ForgeResult';
import { ForgeScene } from './scenes/ForgeScene';
import { HuntPickScene } from './scenes/HuntPickScene';
import { HuntScene } from './scenes/HuntScene';
import { IntroScene, TitleScene } from './scenes/IntroScene';
import { MinigameScene } from './scenes/MinigameScene';
import { NotebookScene } from './scenes/NotebookScene';
import { ReturnScene } from './scenes/ReturnScene';
import { ShopScene } from './scenes/ShopScene';
import { StockScene } from './scenes/StockScene';
import { StoryScene } from './scenes/StoryScene';
import { TownScene } from './scenes/TownScene';
import { act, getState, replaceState } from './store';
import { keepFiles } from './view/fileUrl';
import { gameSize } from './view/layout';

const size = gameSize(window.innerWidth, window.innerHeight);

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: size.width,
  height: size.height,
  backgroundColor: '#1a1210',
  // sound is ours (src/audio.ts)
  audio: { noAudio: true },
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [BootScene, TitleScene, IntroScene, ShopScene, ForgeScene, MinigameScene, ForgeResultScene, StockScene, TownScene, ReturnScene, ClockScene, AlchemyScene, AlchemyResultScene, NotebookScene, AccountScene, HuntPickScene, HuntScene, ShopGrowScene, PathOpenScene, StagePassScene, FinishScene, StoryScene],
});

keepFiles();

// before anything can change the save
account.watch();

// for checks in the browser, on this computer only: never on the public page
if (import.meta.env.DEV || (location.search.includes('debug=1') && ['localhost', '127.0.0.1'].includes(location.hostname))) {
  Object.assign(window, { __reforge: { game, getState, act, replaceState, account } });
}
