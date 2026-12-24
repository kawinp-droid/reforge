// Paints the picture shown when the game's link is sent in a chat: public/share/card.jpg, 1200x630.
// Everything that must be read stays in the middle 630 px, as some chats cut the picture to a square.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const file = (path, type) => `data:${type};base64,${readFileSync(new URL(`../${path}`, import.meta.url)).toString('base64')}`;
const pic = name => file(`public/assets/${name}.webp`, 'image/webp');
const font = (set, weight) => `@font-face{font-family:K;font-weight:${weight};src:url(${file(`node_modules/@fontsource/kanit/files/kanit-${set}-${weight}-normal.woff2`, 'font/woff2')});unicode-range:${set === 'thai' ? 'U+0E00-0E7F' : 'U+0000-00FF,U+2013'}}`;

const html = `<style>
${['thai', 'latin'].map(s => font(s, 700)).join('')}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;overflow:hidden;position:relative;background:#1a1210;font:700 30px K}
body>*{position:absolute}
.bg{inset:-20px;background:url(${pic('bg-forge')}) 50% 42%/cover;filter:blur(2px) saturate(1.15)}
.rays{inset:-300px;background:repeating-conic-gradient(from 4deg at 50% 46%,#ffd27a55 0 5deg,transparent 5deg 15deg);-webkit-mask:radial-gradient(circle at 50% 46%,#000 0,transparent 55%)}
.dark{inset:0;background:radial-gradient(ellipse at 50% 42%,#ffae4a55,transparent 45%),linear-gradient(#0a050455 40%,#0a0504cc)}
.who{filter:drop-shadow(0 0 3px #1a0d07) drop-shadow(0 0 22px #ffb04a99)}
.logo{left:0;right:0;top:150px;text-align:center;font-size:138px;line-height:1;color:#ffd97f;-webkit-text-stroke:22px #2a130a;paint-order:stroke fill;filter:drop-shadow(0 8px 0 #120805)}
.sign{left:50%;transform:translateX(-50%);white-space:nowrap;border:26px solid;border-image:url(${pic('ui-sign')}) 40 fill/26px;color:#fff3d6;text-shadow:0 2px 0 #000,0 0 6px #000;text-align:center}
.sub{top:316px;font-size:34px;padding:0 16px}
.line{top:478px;font-size:33px;padding:4px 14px;line-height:1.4}
.spark{width:7px;height:7px;border-radius:9px;background:#ffe7a0;box-shadow:0 0 12px 4px #ff9a2e}
</style>
<div class="bg"></div><div class="rays"></div><div class="dark"></div>
${Array.from({ length: 26 }, (_, i) => `<i class="spark" style="left:${(i * 197) % 1200}px;top:${(i * 131 + 40) % 610}px;scale:${0.4 + (i % 4) * 0.2}"></i>`).join('')}
<img class="who" style="left:-44px;top:36px;height:760px" src="${pic('hero-windup')}">
<img class="who" style="right:-46px;top:14px;height:690px" src="${pic('goddess-shock')}">
<div class="logo">Re:Forge</div>
<div class="sign sub">Goddess's Blessing</div>
<div class="sign line">โดนทั่งเทพธิดาหล่นใส่<br>เลยต้องมาเปิดร้านตีเหล็กในต่างโลก!</div>`;

const browser = await chromium.launch({ args: ['--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: 'public/share/card.jpg', type: 'jpeg', quality: 86 });
await browser.close();
