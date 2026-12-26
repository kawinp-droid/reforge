import Phaser from 'phaser';
import { duck, hush, music, sfx, speak } from '../audio';
import { endStory } from '../core/stories';
import { t } from '../i18n';
import { act } from '../store';
import { artFailed, lazyArt } from '../view/art';
import { Fx } from '../view/fx/Fx';
import { letterbox } from '../view/fx/cinema';
import { Timeline } from '../view/fx/Timeline';
import { takeData } from '../view/sceneData';
import { STAGINGS, setOf, storyArt, storyFailed, type StoryData } from '../view/story';
import { Speech, lineMs } from '../view/story/speech';
import type { Tale, Told } from '../view/story/tale';
import { Hint, type Touch } from '../view/story/touch';
import { Unlock } from '../view/story/unlock';
import { voiceMs } from '../view/story/voiceMs';
import { button, calm } from '../view/ui';

const LAYER = { fx: 20, veil: 30, bars: 40, words: 50, skip: 60 } as const;
/** How much faster it runs after a tap, up to the next line. */
const RUSH = 7;
const TAP_GUARD_MS = 250;
/** Whoever was tapping away is not to hurry what comes of it. */
const AFTER_TOUCH_MS = 1200;

/** Tells a master's story, gives his forge set, and goes on to the scene that was asked for. */
export class StoryScene extends Phaser.Scene {
  private story!: StoryData;
  private tl!: Timeline;
  private fx!: Fx;
  private told: Told | null = null;
  private unlock: Unlock | null = null;
  private speech: Speech | null = null;
  private marks: number[] = [];
  private holds: [number, number][] = [];
  private rushTo = 0;
  private tapped = 0;
  /** The moment that is in the player's hands now. */
  private touch: { part: Touch; hint: Hint; idle: number; down: boolean; begun: boolean } | null = null;
  private lost = false;
  private over = false;
  private skip: Phaser.GameObjects.Container | null = null;

  constructor() {
    super('Story');
  }

  init(data: StoryData): void {
    this.story = takeData(data);
  }

  preload(): void {
    this.lost = false;
    const mine = STAGINGS[this.story.dungeon].art;
    // without its pictures it is not told: it waits for another time
    this.load.on('loaderror', (file: Phaser.Loader.File) => {
      if (mine.includes(file.key)) this.lost = true;
      artFailed(file.key);
    });
    lazyArt(this, storyArt(this.story.dungeon));
  }

  create(): void {
    this.told = this.unlock = this.speech = this.skip = this.touch = null;
    this.marks = [];
    this.holds = [];
    this.rushTo = this.tapped = 0;
    this.over = false;
    if (this.lost || STAGINGS[this.story.dungeon].art.some(k => !this.textures.exists(k))) {
      storyFailed(this.story.dungeon);
      this.over = true;
      return this.leave();
    }
    const { width, height } = this.scale;
    this.tl = new Timeline();
    this.fx = new Fx(this, LAYER.fx, 0.5);
    const veil = this.add.rectangle(width / 2, height / 2, width * 1.4, height * 1.4, 0).setDepth(LAYER.veil);
    const bars = letterbox(this, LAYER.bars, 96);
    const tale: Tale = {
      scene: this,
      tl: this.tl,
      fx: this.fx,
      bars,
      calm: calm(),
      set: setOf(this.story.dungeon),
      veil: (color, alpha) => void veil.setFillStyle(color, 1).setAlpha(alpha),
      say: (at, who, words, more = 0) => {
        // long enough to be read, and never cut off before it has been heard
        const end = at + Math.max(lineMs(t(words)), voiceMs(words) + 450) + more;
        this.tl.at(at, () => {
          this.speech?.destroy();
          this.speech = new Speech(this, t(who), t(words), calm(), LAYER.words);
          this.fx.pin(this.speech.box);
          speak(words);
        });
        this.tl.at(end, () => this.hush());
        this.marks.push(end);
        return end;
      },
      mark: at => void this.marks.push(at),
      hold: (from, to) => void this.holds.push([from, to]),
      play: (at, part) => {
        this.marks.push(at);
        this.tl.at(at, () => this.open(part));
      },
    };
    // before the set dresses the buttons
    this.skip = button(this, width - 104, 78, 164, t('intro.skip'), () => {
      sfx('tap');
      this.stop();
    }, { style: 'wood', h: 88, size: 32 }).setDepth(LAYER.skip);
    this.fx.pin(this.skip as Phaser.GameObjects.Container);
    this.unlock = new Unlock(tale);
    this.told = STAGINGS[this.story.dungeon].tell(tale);
    const title = this.unlock.tell(this.told.end);
    this.tl.at(title, () => this.reward());
    this.marks.sort((a, b) => a - b);
    this.events.once('shutdown', hush);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: unknown[]) => {
      if (!this.touch) return this.tap();
      if (over.length) return;
      this.touch.idle = 0;
      this.touch.down = this.touch.begun = true;
      this.touch.part.down?.(p);
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.touch?.down) return;
      this.touch.idle = 0;
      this.touch.part.move?.(p);
    });
    const up = () => {
      if (!this.touch?.down) return;
      this.touch.idle = 0;
      this.touch.down = false;
      this.touch.part.up?.();
    };
    this.input.on('pointerup', up);
    this.input.on('pointerupoutside', up);
    this.input.on('gameout', up);
  }

  /** The story waits, and the finger does what the hint says. */
  private open(part: Touch): void {
    this.rushTo = 0;
    this.hush();
    const hint = new Hint(this, part, calm(), LAYER.words);
    this.fx.pin(hint.sign);
    this.touch = { part, hint, idle: 0, down: false, begun: false };
    part.open?.();
  }

  private close(): void {
    this.touch?.hint.destroy();
    this.touch = null;
    this.tapped = this.time.now + AFTER_TOUCH_MS;
  }

  private hush(): void {
    hush();
    this.speech?.destroy();
    this.speech = null;
  }

  /** A tap ends the line, and then goes on to the next thing that is said. */
  private tap(): void {
    if (this.over || this.time.now - this.tapped < TAP_GUARD_MS) return;
    this.tapped = this.time.now;
    if (this.speech && !this.speech.said) return this.speech.finish();
    const now = this.tl.clock;
    if (this.holds.some(([a, b]) => now >= a && now < b)) return;
    const stops = [...this.marks, ...this.holds.map(h => h[0])].filter(m => m > now + 20);
    this.rushTo = stops.length ? Math.min(...stops) : 0;
  }

  private stop(): void {
    if (this.over) return;
    if (this.story.replay) {
      this.over = true;
      return this.leave();
    }
    this.close();
    this.tl.clear();
    this.reward();
  }

  /** What the story gives, given and saved together with its having been seen; then the title of it. */
  private reward(): void {
    if (this.over) return;
    this.over = true;
    this.rushTo = 0;
    this.hush();
    this.skip?.destroy();
    this.told?.destroy();
    this.told = null;
    duck(1, 0);
    music('forge');
    if (!this.story.replay) act(s => endStory(s, this.story.dungeon));
    this.unlock?.title(() => this.leave());
  }

  private leave(): void {
    duck(1, 0);
    this.scene.start(this.story.next, this.story.data ?? {});
  }

  update(_time: number, delta: number): void {
    if (!this.unlock) return;
    const dt = Math.min(delta, 50);
    // hurried in small steps, so that nothing is jumped over
    const steps = this.rushTo > this.tl.clock ? RUSH : 1;
    for (let i = 0; i < steps && (i === 0 || this.rushTo > this.tl.clock); i++) this.step(dt);
  }

  private step(dt: number): void {
    const seen = this.fx.update(dt);
    const touch = this.over ? null : this.touch;
    if (touch) {
      if (!touch.down) touch.idle += dt;
      touch.hint.update(dt, touch.begun ? touch.idle : Infinity);
      if (touch.part.update(seen, touch.idle)) this.close();
    } else if (!this.over) this.tl.update(seen);
    this.told?.update(seen);
    this.unlock?.update(seen);
    this.speech?.update(seen);
  }
}
