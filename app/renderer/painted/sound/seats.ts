// The room in which everything is heard: where each sound sits round the head, and how
// the wood or the open land gives it back. It uses only what a browser brings along, so
// all of it runs outside the page's own thread.

import { type Heard, loud } from "./space.ts";
import { CUTS, type SoundSheet, type Space } from "./recordings.ts";

/** A sound that is as loud on both sides of a panner loses so much, which is given back here. */
export const EVEN = Math.SQRT2;
/** The rate at which the answers of the land were made, and how much louder than they are. */
const MADE = { rate: 48000, louder: 4 } as const;
/** The filters pass on what they let through without a bump at their edge. */
const FLAT = -3;
/** Settings move toward their value within some three times so many seconds. */
const GLIDE = 0.12;

/** How the land answers, at the rate of the context, which a convolver wants. */
function answerOf(
  ctx: BaseAudioContext,
  { buffer, tick }: SoundSheet,
  space: Space,
): AudioBuffer {
  const [from, long] = CUTS.spaces[space];
  const start = (from + tick) * buffer.sampleRate;
  const step = buffer.sampleRate / ctx.sampleRate;
  const end = Math.min(long * buffer.sampleRate, buffer.length - 1 - start);
  const length = Math.floor(end / step);
  const answer = new AudioBuffer({
    numberOfChannels: 2,
    length,
    sampleRate: ctx.sampleRate,
  });
  // An answer has to be as loud at every rate.
  const by = MADE.rate / (MADE.louder * ctx.sampleRate);
  for (const channel of [0, 1]) {
    const x = buffer.getChannelData(channel);
    const y = answer.getChannelData(channel);
    for (let k = 0; k < length; k++) {
      const at = start + k * step;
      const i = Math.floor(at);
      const [a, b] = [x[i] as number, x[i + 1] as number];
      y[k] = (a + (b - a) * (at - i)) * by;
    }
  }
  return answer;
}

/** Moves settings gently. */
export class Settings {
  readonly #ctx: BaseAudioContext;
  readonly #told = new Map<AudioParam, number>();

  constructor(ctx: BaseAudioContext) {
    this.#ctx = ctx;
  }

  /** What would hardly change a setting is left out, because every call has to wait for the sound that is being made. */
  glide(param: AudioParam, to: number): void {
    const was = this.#told.get(param);
    const least = 0.015 * Math.abs(was ?? 0) + 1e-4;
    if (was !== undefined && Math.abs(to - was) < least) return;
    this.#told.set(param, to);
    param.setTargetAtTime(to, this.#ctx.currentTime, GLIDE);
  }

  set(param: AudioParam, to: number): void {
    this.#told.set(param, to);
    param.setValueAtTime(to, this.#ctx.currentTime);
  }
}

/** A seat for one sound out in the world: what comes straight, dulled by the way it has come, and what the land gives back. */
export class Seat {
  readonly into: BiquadFilterNode;
  readonly #room: Room;
  readonly #trim: number;
  readonly #level: GainNode;
  readonly #pan: StereoPannerNode;
  readonly #answer: GainNode;

  constructor(room: Room, dB: number) {
    const { ctx, out, land } = room;
    this.#room = room;
    this.#trim = loud(dB);
    this.#pan = new StereoPannerNode(ctx);
    this.#pan.connect(out);
    this.#level = room.gain(0, this.#pan);
    this.#answer = room.gain(0, land);
    this.into = new BiquadFilterNode(ctx, { type: "lowpass", Q: FLAT });
    this.into.frequency.automationRate = "k-rate";
    this.into.connect(this.#level);
    this.into.connect(this.#answer);
  }

  /** Moves the sound gently to where it is heard now. Without a place it falls silent. */
  move(heard: Heard | undefined): void {
    this.#place(heard, "glide");
  }

  /** Puts a sound that begins in its place at once. */
  begin(heard: Heard | undefined): void {
    this.#place(heard, "set");
  }

  #place(heard: Heard | undefined, how: "glide" | "set"): void {
    const { settings } = this.#room;
    const { level = 0, answer = 0 } = heard ?? {};
    settings[how](this.#level.gain, EVEN * this.#trim * level);
    settings[how](this.#answer.gain, this.#trim * answer);
    if (heard === undefined) return;
    settings[how](this.into.frequency, heard.top);
    settings[how](this.#pan.pan, heard.side);
  }
}

export class Room {
  readonly ctx: BaseAudioContext;
  readonly settings: Settings;
  /** Takes what is heard straight, and what the land is to give back. */
  readonly out: AudioNode;
  readonly land: AudioNode;
  readonly #wood: GainNode;
  readonly #open: GainNode;

  constructor(ctx: BaseAudioContext, spaces: SoundSheet, out: AudioNode) {
    this.ctx = ctx;
    this.settings = new Settings(ctx);
    // Nothing out of doors goes lower.
    const all = new BiquadFilterNode(ctx, {
      type: "highpass",
      frequency: 35,
      Q: FLAT,
    });
    all.connect(out);
    this.out = all;
    this.#wood = this.#space(spaces, "wood", 0);
    this.#open = this.#space(spaces, "open", 1);
    const land = this.gain(1, this.#wood);
    land.connect(this.#open);
    this.land = land;
  }

  #space(spaces: SoundSheet, space: Space, value: number): GainNode {
    const { ctx } = this;
    const node = new ConvolverNode(ctx, {
      disableNormalization: true,
      buffer: answerOf(ctx, spaces, space),
    });
    node.connect(this.out);
    return this.gain(value, node);
  }

  /** `crowns` 0 open sky to 1 closed wood. A few crowns already answer like a wood. */
  close(crowns: number): void {
    const closed = Math.min(1, 1.4 * crowns);
    this.settings.glide(this.#wood.gain, closed);
    this.settings.glide(this.#open.gain, 1 - closed);
  }

  gain(value: number, to: AudioNode): GainNode {
    const node = new GainNode(this.ctx, { gain: value });
    node.connect(to);
    return node;
  }

  seats(count: number, dB: number): readonly Seat[] {
    return Array.from({ length: count }, () => new Seat(this, dB));
  }
}
