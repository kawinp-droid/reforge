/**
 * WebAudio, no library. Nothing is made before the first tap; files are fetched when wanted and after that
 * tap, never during the start. A file that is missing or will not decode is silent.
 */
import { getState, onChange } from './store';
import { fileUrl } from './view/fileUrl';

export type SfxName = 'tap' | 'hammer' | 'fire' | 'bellows' | 'quench' | 'door' | 'knock' | 'coin' | 'loot' | 'success' | 'injured' | 'farewell' | 'levelup' | 'cast' | 'alchemy' | 'explode'
  | 'whoosh' | 'impact' | 'charge' | 'slash' | 'cutin' | 'clang' | 'ignite' | 'horn'
  | 'voice-hero' | 'voice-goddess';
export type Track = 'shop' | 'forge' | null;

/** The one place a sound's address is built. */
export const soundUrl = (name: string): string => fileUrl(`audio/${name}.mp3`);

/** Loop points in seconds: the files carry wrap-around audio outside them, so the whole file is never looped. */
const LOOPS: Record<string, [start: number, end: number]> = {
  fire: [0.5, 10.5],
  'music-shop': [0.5, 36.5],
  'music-forge': [0.5, 31.804354],
};

const SHORT = [
  'tap', 'hammer-1', 'hammer-2', 'hammer-3', 'hammer-4', 'bellows', 'quench', 'door', 'knock', 'coin',
  'loot-1', 'loot-2', 'loot-3', 'loot-4', 'loot-5', 'success', 'injured', 'farewell', 'levelup', 'cast', 'alchemy', 'explode', 'fire',
  'whoosh', 'impact', 'charge', 'slash', 'cutin', 'clang', 'ignite', 'horn', 'voice-hero', 'voice-goddess',
];

const MUSIC_GAIN = 0.4;
const FIRE_GAIN = 0.3;
/** The forge room: only these ring in it. */
const ROOMY = /^(hammer|impact|success)/;
const ROOM_SECONDS = 1;
const ROOM_SEND = 0.18;

interface Loop { name: string; source: AudioBufferSourceNode; gain: GainNode }

let ctx: AudioContext | null = null;
let musicBus: GainNode;
let sfxBus: GainNode;
let room: GainNode;
let wanted: Track = null;
let level = 1;
let tune: Loop | null = null;
let fire: Loop | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();

function load(name: string): Promise<AudioBuffer | null> {
  let p = buffers.get(name);
  if (!p) {
    p = fetch(soundUrl(name))
      .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.statusText))))
      .then(data => ctx!.decodeAudioData(data))
      .catch(() => null);
    buffers.set(name, p);
  }
  return p;
}

const ramp = (gain: GainNode, to: number, seconds: number): void => {
  const now = ctx!.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(gain.gain.value, now);
  gain.gain.linearRampToValueAtTime(to, now + seconds);
};

function stop(loop: Loop | null): null {
  if (loop && ctx) {
    ramp(loop.gain, 0, 0.4);
    loop.source.stop(ctx.currentTime + 0.45);
  }
  return null;
}

/** Everything leaves through a gentle limiter, so blows on top of music do not crackle. */
function master(c: AudioContext): AudioNode {
  const limiter = c.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 4;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.2;
  // the node adds make-up gain of its own (about 2.5 dB at these settings); take it off again
  const trim = c.createGain();
  trim.gain.value = 0.745;
  limiter.connect(trim).connect(c.destination);
  return limiter;
}

/** A small dark stone room, made here rather than shipped: fading noise with the top taken off. */
function reverb(c: AudioContext, out: AudioNode): GainNode {
  const length = Math.round(c.sampleRate * ROOM_SECONDS);
  const impulse = c.createBuffer(2, length, c.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    let low = 0;
    for (let i = 0; i < length; i++) {
      low += 0.25 * (Math.random() * 2 - 1 - low);
      data[i] = low * Math.exp((-6.9 * i) / length);
    }
  }
  const convolver = c.createConvolver();
  convolver.buffer = impulse;
  const send = c.createGain();
  send.gain.value = ROOM_SEND;
  send.connect(convolver).connect(out);
  return send;
}

/** Starts a looping file; `keep` says whether it is still wanted once it has arrived. */
function start(name: string, out: GainNode, volume: number, keep: () => boolean, done: (loop: Loop) => void): void {
  void load(name).then(buffer => {
    if (!buffer || !ctx || !keep()) return;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    const [from, to] = LOOPS[name];
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = from;
    source.loopEnd = to;
    gain.gain.value = 0;
    source.connect(gain).connect(out);
    source.start(0, from);
    ramp(gain, volume, 0.6);
    done({ name, source, gain });
  });
}

/** Brings the loops in line with the screen and the settings. */
function refresh(): void {
  if (!ctx) return;
  const { settings } = getState();
  const name = settings.music && wanted ? `music-${wanted}` : null;
  if (tune?.name !== name) {
    tune = stop(tune);
    if (name) {
      start(name, musicBus, MUSIC_GAIN, () => !tune && name === (getState().settings.music && wanted ? `music-${wanted}` : null), l => (tune = l));
    }
  }
  const burning = () => wanted === 'forge' && getState().settings.sfx;
  if (!burning()) fire = stop(fire);
  else if (!fire) start('fire', sfxBus, FIRE_GAIN, () => !fire && burning(), l => (fire = l));
}

export function music(track: Track): void {
  wanted = track;
  duck(1, 0.5);
  refresh();
}

/** Turns the music down (0 to 1) and back. */
export function duck(to: number, seconds = 0.6): void {
  level = to;
  if (ctx) ramp(musicBus, to, seconds);
}

/** `n`: for `hammer` the streak of perfect hits so far (a heavier blow), for `loot` the tier 1-5. */
export function sfx(name: SfxName, n = 0, volume = 1): void {
  if (!ctx || ctx.state !== 'running' || !getState().settings.sfx) return;
  let file: string = name;
  let rate = 1;
  if (name === 'hammer') {
    file = `hammer-${Math.min(4, 1 + Math.floor(n / 2))}`;
    // never a climbing pitch, only enough that two blows are not the same
    rate = 0.97 + Math.random() * 0.06;
  } else if (name === 'loot') file = `loot-${Math.min(5, Math.max(1, n))}`;
  const asked = performance.now();
  void load(file).then(buffer => {
    // late is worse than silent
    if (!buffer || !ctx || performance.now() - asked > 600) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(sfxBus);
    if (ROOMY.test(name)) gain.connect(room);
    if (name === 'fire') {
      // the file is a loop: a burst takes a short piece of it
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0.9, now);
      gain.gain.linearRampToValueAtTime(0, now + 1.3);
      source.start(now, LOOPS.fire[0], 1.3);
    } else source.start();
  });
}

let spoken: AudioBufferSourceNode | null = null;
/** Counts the lines, so that one which arrives after it was cut off stays quiet. */
let lineNo = 0;

/** Cuts off whoever is speaking. */
export function hush(): void {
  lineNo++;
  spoken?.stop();
  spoken = null;
}

/** A cutscene line by its words' key (`intro.1` is read from `voice-intro-1.mp3`); only one at a time. */
export function speak(line: string): void {
  hush();
  if (!ctx || ctx.state !== 'running' || !getState().settings.sfx) return;
  const mine = lineNo;
  void load(`voice-${line.replace(/\./g, '-')}`).then(buffer => {
    if (!buffer || !ctx || mine !== lineNo) return;
    spoken = ctx.createBufferSource();
    spoken.buffer = buffer;
    spoken.connect(sfxBus);
    spoken.start();
  });
}

function unlock(): void {
  if (!ctx) {
    try {
      ctx = new AudioContext();
    } catch {
      return;
    }
    musicBus = ctx.createGain();
    sfxBus = ctx.createGain();
    musicBus.gain.value = level;
    const out = master(ctx);
    musicBus.connect(out);
    sfxBus.connect(out);
    room = reverb(ctx, sfxBus);
    refresh();
    // one at a time, so they do not get in the way of the picture on screen
    void SHORT.reduce<Promise<unknown>>((chain, name) => chain.then(() => load(name)), Promise.resolve());
  }
  if (ctx.state !== 'running' && !document.hidden) void ctx.resume();
}

if (typeof window !== 'undefined') {
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) window.addEventListener(type, unlock, { capture: true });
  document.addEventListener('visibilitychange', () => {
    if (ctx) void (document.hidden ? ctx.suspend() : ctx.resume());
  });
  onChange(refresh);
}
