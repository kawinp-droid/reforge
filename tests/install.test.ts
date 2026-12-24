import { describe, expect, it } from 'vitest';
import { installWay, shouldAsk } from '../src/view/install';

const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';
const way = (ua: string, o = {}) => installWay({ ua, touch: 5, standalone: false, offered: false, ...o });

describe('how the game gets onto the device', () => {
  it('is one tap where the browser offers it, and its menu where it does not', () => {
    expect(way(ANDROID, { offered: true })).toBe('prompt');
    expect(way(ANDROID)).toBe('menu');
  });
  it('is the share menu on an iPhone and on an iPad that says it is a Mac', () => {
    expect(way(IPHONE)).toBe('ios');
    expect(way(MAC)).toBe('ios');
    expect(way(MAC, { touch: 0 })).toBeNull();
  });
  it('leaves a chat app first', () => {
    expect(way(`${ANDROID} Line/14.0.0`, { offered: true })).toBe('line');
    expect(way(`${IPHONE} [FBAN/FBIOS]`)).toBe('chat');
  });
  it('is over once the installed game is open', () => {
    expect(way(ANDROID, { standalone: true, offered: true })).toBeNull();
    expect(way(`${IPHONE} Line/14.0.0`, { standalone: true })).toBeNull();
  });
});

describe('when the title asks', () => {
  const day = 24 * 3600 * 1000;
  const now = 100 * day;
  it('asks the first time, then leaves it for seven days', () => {
    expect(shouldAsk('prompt', 5, null, now)).toBe(true);
    expect(shouldAsk('ios', 5, String(now - 6.9 * day), now)).toBe(false);
    expect(shouldAsk('ios', 5, String(now - 7 * day), now)).toBe(true);
  });
  it('never asks a computer, or a phone that may have the game already', () => {
    expect(shouldAsk('prompt', 0, null, now)).toBe(false);
    expect(shouldAsk('menu', 5, null, now)).toBe(false);
    expect(shouldAsk(null, 5, null, now)).toBe(false);
  });
  it('is not silenced by a broken note or a clock that was set back', () => {
    expect(shouldAsk('ios', 5, 'x', now)).toBe(true);
    expect(shouldAsk('ios', 5, String(now + 30 * day), now)).toBe(true);
  });
});
