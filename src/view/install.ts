import { inAppBrowser } from '../net/account';
import { readFlag, writeFlag } from './flags';

/** Chrome's own offer to install; index.html keeps it, as it may come before the game's code does. */
interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
declare global {
  interface Window { __install?: InstallEvent | null }
}

/**
 * How the game gets onto this device: one tap (`prompt`), the share menu of an iPhone or iPad (`ios`),
 * the browser's own menu (`menu`), or first out of a chat app's browser (`line` opens a real one by itself,
 * `chat` cannot). Null: it is installed and open, or there is no way.
 */
export type InstallWay = 'prompt' | 'ios' | 'menu' | 'line' | 'chat';

export interface Device { ua: string; touch: number; standalone: boolean; offered: boolean }

export function installWay(d: Device): InstallWay | null {
  if (d.standalone) return null;
  if (/Line\//i.test(d.ua)) return 'line';
  if (inAppBrowser(d.ua)) return 'chat';
  if (d.offered) return 'prompt';
  // an iPad calls itself a Mac, but no Mac has a touch screen
  if (/iPhone|iPad|iPod/.test(d.ua) || (/Macintosh/.test(d.ua) && d.touch > 1)) return 'ios';
  return /Android/.test(d.ua) ? 'menu' : null;
}

const WAIT_MS = 7 * 24 * 3600 * 1000;

/** Whether the title asks by itself. `later`: when "not now" was last said. */
export function shouldAsk(way: InstallWay | null, touch: number, later: string | null, now: number): boolean {
  // `menu`: a phone that makes no offer may well have the game already
  if (!way || way === 'menu' || !touch) return false;
  const since = now - Number(later);
  // a clock that was set back must not silence it for good
  return !later || !(since >= 0 && since < WAIT_MS);
}

const LATER = 'install.later';

const device = (): Device => ({
  ua: navigator.userAgent,
  touch: navigator.maxTouchPoints,
  standalone: ['standalone', 'fullscreen'].some(m => matchMedia(`(display-mode: ${m})`).matches) || !!(navigator as { standalone?: boolean }).standalone,
  offered: !!window.__install,
});

export const wayNow = (): InstallWay | null => installWay(device());
export const askNow = (): boolean => shouldAsk(wayNow(), navigator.maxTouchPoints, readFlag(LATER), Date.now());
export const notNow = (): void => writeFlag(LATER, String(Date.now()));

/** Shows the phone's own question; true when the player said yes. It can be asked only once per offer. */
export async function askPhone(): Promise<boolean> {
  const offer = window.__install;
  window.__install = null;
  if (!offer) return false;
  await offer.prompt();
  return (await offer.userChoice).outcome === 'accepted';
}

/** This page in the phone's real browser: LINE reads the word in the address and opens it there. */
export const outsideLine = (): string => `${location.origin}${location.pathname}?openExternalBrowser=1`;
export const gameLink = (): string => `${location.origin}${location.pathname}`;
