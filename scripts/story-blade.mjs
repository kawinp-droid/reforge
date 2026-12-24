// The old smith's tongs hide the grip of the sword he holds, so the sheet has only half a sword. This paints the
// rest behind the tongs, and lifts the whole sword off for when it lies on the anvil alone: the same one in both.
import sharp from 'sharp';

/** In the pixels of `smith1-tongs`, 594 wide. The side of the guard the tongs hold, from its top to its low end. */
const GUARD = [[400, 431], [398, 442], [394, 449], [388, 454], [383, 461], [380.5, 468], [378.5, 475], [378.5, 484], [377, 491], [374, 497], [370.5, 504], [371.5, 508.5]];
/** Round the rest of the sword, through empty picture. */
const REST = [[382, 514], [398, 497], [424, 505], [594, 541], [594, 518], [445, 460], [411, 453], [417, 430], [408, 427], [400, 427]];
const INK = '#1a0f10';
const line = pts => pts.map(p => p.join(',')).join(' ');

const GRIP = `<g transform="translate(384 472) rotate(15.2)" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a8643c"/><stop offset=".45" stop-color="#7d4229"/><stop offset="1" stop-color="#49231b"/></linearGradient>
  <linearGradient id="m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a08286"/><stop offset=".5" stop-color="#6b5054"/><stop offset="1" stop-color="#3b2a2f"/></linearGradient></defs>
  <path d="M4 -8 L-24 -7 Q-34 -8 -46 -6.5 L-46 6.5 Q-34 8 -24 7 L4 8 Z" fill="url(#g)"/>
  <path d="M-7 -7.5 L-12 7.5 M-16 -7.3 L-21 7.2 M-25 -7 L-30 7.4 M-34 -7.4 L-39 7" stroke-width="1.7" fill="none"/>
  <rect x="-49" y="-8.5" width="5.5" height="17" rx="2" fill="url(#m)"/>
  <circle cx="-56" cy="0" r="9.5" fill="url(#m)"/>
  <path d="M-61 -3 Q-57 -7.5 -52 -5.5" stroke="#d5b8b4" stroke-width="1.6" fill="none"/>
</g>`;

/** `png`: the picture of him with the tongs. Returns it with the grip in it, and the sword alone on an equal canvas. */
export async function wholeBlade(png) {
  const { width, height } = await sharp(png).metadata();
  const svg = inner => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${inner}</svg>`);
  const tongs = await sharp(png).composite([{ input: svg(GRIP), blend: 'dest-over' }]).png().toBuffer();
  const steel = await sharp(png).composite([{ input: svg(`<polygon points="${line([...GUARD, ...REST])}"/>`), blend: 'dest-in' }]).png().toBuffer();
  const edge = svg(`<polyline points="${line(GUARD)}" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`);
  const blade = await sharp(svg(GRIP)).composite([{ input: steel }, { input: edge }]).png().toBuffer();
  return { tongs, blade };
}
