export type Ease = (k: number) => number;

export const EASE = {
  line: (k: number) => k,
  /** Starts slow, arrives at full speed: something thrown or falling. */
  fall: (k: number) => k * k,
  fast: (k: number) => k * k * k,
  /** Leaves at full speed and settles. */
  out: (k: number) => 1 - (1 - k) ** 3,
  soft: (k: number) => k * k * (3 - 2 * k),
  /** Goes past the end and comes back. */
  back: (k: number) => 1 + 2.9 * (k - 1) ** 3 + 1.9 * (k - 1) ** 2,
};

interface Cue { at: number; run: () => void; seen: boolean }
interface Span { from: number; ms: number; run: (k: number) => void; ease: Ease }

/**
 * A show written down in advance and played by the picture's own time, so a hit stop holds all of it.
 * `skip` leaves everything exactly where it would have ended.
 */
export class Timeline {
  clock = 0;
  private cues: Cue[] = [];
  private spans: Span[] = [];

  /** Must happen, also when the show is skipped. */
  at(ms: number, run: () => void): this {
    this.cues.push({ at: this.clock + ms, run, seen: false });
    return this;
  }

  /** Only something to see or hear: left out when skipped. */
  show(ms: number, run: () => void): this {
    this.cues.push({ at: this.clock + ms, run, seen: true });
    return this;
  }

  /** `run` gets 0 to 1 over `ms`, and always a last 1. */
  span(delay: number, ms: number, run: (k: number) => void, ease: Ease = EASE.line): this {
    this.spans.push({ from: this.clock + delay, ms, run, ease });
    return this;
  }

  update(dt: number): void {
    this.clock += dt;
    this.step(false);
  }

  private step(skipping: boolean): void {
    for (;;) {
      let next: Cue | null = null;
      for (const c of this.cues) if (c.at <= this.clock && (!next || c.at < next.at)) next = c;
      if (!next) break;
      const cue = next;
      this.cues = this.cues.filter(c => c !== cue);
      if (!skipping || !cue.seen) cue.run();
    }
    for (const s of this.spans.slice()) {
      const k = (this.clock - s.from) / s.ms;
      if (k < 0 || !this.spans.includes(s)) continue;
      if (k >= 1) this.spans = this.spans.filter(x => x !== s);
      s.run(k >= 1 ? 1 : s.ease(k));
    }
  }

  get done(): boolean {
    return !this.cues.length && !this.spans.length;
  }

  skip(): void {
    // what has ended may have written down something more; in the order it would have come
    for (let i = 0; i < 50 && !this.done; i++) {
      const ends = [...this.cues.map(c => c.at), ...this.spans.map(s => s.from + s.ms)];
      this.clock = Math.max(this.clock, Math.min(...ends)) + 0.01;
      this.step(true);
    }
  }

  clear(): void {
    this.cues = [];
    this.spans = [];
  }
}
