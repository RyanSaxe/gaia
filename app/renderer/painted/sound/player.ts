// The instrument: it plays the recordings that the ear asks for, each in its seat.

import { type Singing, SINGERS } from "./birds.ts";
import type { Air, Instrument } from "./ear.ts";
import type { Creak } from "./gates.ts";
import { type Leaves, RUSTLES } from "./leaves.ts";
import {
  CUTS,
  type Loop,
  type Recordings,
  type SheetName,
  type SoundSheet,
} from "./recordings.ts";
import { EVEN, Room, Seat } from "./seats.ts";
import { type Heard, loud } from "./space.ts";
import type { Footfall } from "./steps.ts";
import { DIPS, type Swimming } from "./swim.ts";
import { type Beginning, PARTS, type Part, type Tune } from "./tune.ts";
import { type Running, WATERS, WATER_KINDS, type WaterKind } from "./waters.ts";
import { VOICES } from "./wind.ts";

/** How loud each kind of sound is as a whole, in dB. These are set by ear on long walks. */
const TRIM = {
  steps: -4.5,
  wind: -7.5,
  leaves: 0,
  birds: 9,
  gate: 7,
  brook: 0,
  lake: -17,
  sea: -6,
  water: 2,
  tune: -4.5,
} as const;
/** How far each foot is from the middle, and how much of a step the land gives back. */
const FEET = 0.14;
const ANSWER = 0.1;
/** How far the voices of the wind stand round the head. */
const WIND_WIDE = 0.85;
/** The parts of a tune need a moment to be laid out before they begin together, in seconds. */
const TOGETHER = 0.05;

/** A rustle in its seat, and the filter that makes it thin. */
interface TreeSeat {
  readonly seat: Seat;
  readonly thin: BiquadFilterNode;
}

/** Moves all seats whose sound goes on. Those that begin now are in their places already. */
function follow(
  seats: readonly Seat[],
  slots: readonly (Heard | undefined)[],
  begins: readonly { readonly slot: number }[],
): void {
  for (const [k, heard] of slots.entries()) {
    if (heard === undefined || begins.some(({ slot }) => slot === k)) continue;
    seats[k]?.move(heard);
  }
}

/** Everything is made at once at the start, so that no frame ever has to. */
export class Player implements Instrument {
  readonly #room: Room;
  readonly #recordings: Recordings;
  readonly #feet: readonly [left: GainNode, right: GainNode];
  readonly #winds: readonly {
    readonly level: GainNode;
    readonly pan: StereoPannerNode;
  }[];
  readonly #trees: readonly TreeSeat[];
  readonly #birds: readonly Seat[];
  readonly #gate: Seat;
  readonly #waters: Readonly<Record<WaterKind, readonly Seat[]>>;
  readonly #dips: readonly Seat[];
  readonly #slide: GainNode;
  readonly #tune: Readonly<Record<Part, Seat>>;

  constructor(ctx: BaseAudioContext, recordings: Recordings, out: AudioNode) {
    const room = new Room(ctx, recordings.sheets.spaces, out);
    this.#room = room;
    this.#recordings = recordings;
    this.#feet = [this.#foot(-FEET), this.#foot(FEET)];
    this.#winds = VOICES.map(({ sound, from }) => {
      const pan = new StereoPannerNode(ctx);
      pan.connect(room.out);
      const level = room.gain(0, pan);
      this.#goes(`wind-${sound}`, from, level);
      return { level, pan };
    });
    this.#trees = room.seats(RUSTLES, TRIM.leaves).map((seat) => {
      const thin = new BiquadFilterNode(ctx, { type: "highpass", Q: -3 });
      thin.connect(seat.into);
      return { seat, thin };
    });
    this.#birds = room.seats(SINGERS, TRIM.birds);
    this.#gate = new Seat(room, TRIM.gate);
    this.#waters = Object.fromEntries(
      WATER_KINDS.map((kind) => [kind, this.#water(kind)]),
    ) as unknown as Record<WaterKind, readonly Seat[]>;
    this.#dips = room.seats(DIPS, TRIM.water);
    // The water that slides along a swimmer is that of a lake.
    this.#slide = room.gain(0, room.out);
    this.#goes("lake", 0.4, this.#slide);
    this.#tune = Object.fromEntries(
      PARTS.map((part) => [part, new Seat(room, TRIM.tune)]),
    ) as Record<Part, Seat>;
  }

  #foot(side: number): GainNode {
    const { ctx, out, land } = this.#room;
    const pan = new StereoPannerNode(ctx, { pan: side });
    pan.connect(out);
    const foot = this.#room.gain(EVEN * loud(TRIM.steps), pan);
    foot.connect(this.#room.gain(ANSWER, land));
    return foot;
  }

  #water(kind: WaterKind): readonly Seat[] {
    const { voices } = WATERS[kind];
    const seats = this.#room.seats(voices, TRIM[kind]);
    for (const [k, seat] of seats.entries()) {
      this.#goes(kind, k / voices, seat.into);
    }
    return seats;
  }

  /** Lets a recording go round from now on. It begins at a share `from` of it. */
  #goes(loop: Loop, from: number, to: AudioNode): void {
    const [a, b] = CUTS.loops[loop];
    const source = new AudioBufferSourceNode(this.#room.ctx, {
      buffer: this.#recordings.loops[loop],
      loop: true,
      loopStart: a,
      loopEnd: b,
    });
    source.connect(to);
    source.start(0, a + from * (b - a));
  }

  /** Plays a piece of a file once. Afterward there is nothing left of it. */
  #once(
    { buffer, tick }: SoundSheet,
    [from, long]: readonly [from: number, long: number, peak?: number],
    to: AudioNode,
    when = this.#room.ctx.currentTime,
  ): void {
    const source = new AudioBufferSourceNode(this.#room.ctx, { buffer });
    source.connect(to);
    source.start(when, tick + from, long);
    source.addEventListener("ended", () => source.disconnect());
  }

  #cut(
    sheet: SheetName,
    cut: readonly [number, number, number?] | undefined,
    to: AudioNode,
    wait = 0,
  ): void {
    if (cut === undefined) throw new Error(`No such recording in ${sheet}.`);
    const when = this.#room.ctx.currentTime + wait;
    this.#once(this.#recordings.sheets[sheet], cut, to, when);
  }

  step({ ground, cut, dB, side }: Footfall): void {
    const foot = this.#feet[side === -1 ? 0 : 1];
    this.#cut(
      "steps",
      CUTS.steps[ground][cut],
      this.#room.gain(loud(dB), foot),
    );
  }

  air({ levels, heading, crowns }: Air): void {
    const { settings } = this.#room;
    for (const [k, { level, pan }] of this.#winds.entries()) {
      const share = levels[k] ?? 0;
      const toward = VOICES[k]?.toward ?? 0;
      settings.glide(level.gain, EVEN * loud(TRIM.wind) * share);
      settings.glide(pan.pan, WIND_WIDE * Math.sin(toward - heading));
    }
    this.#room.close(crowns);
  }

  leaves({ begins, slots }: Leaves): void {
    for (const { slot, cut, thin: lowest } of begins) {
      const { seat, thin } = this.#trees[slot] as TreeSeat;
      thin.frequency.setValueAtTime(lowest, this.#room.ctx.currentTime);
      seat.begin(slots[slot]);
      this.#cut("leaves", CUTS.leaves[cut], thin);
    }
    const seats = this.#trees.map(({ seat }) => seat);
    follow(seats, slots, begins);
  }

  birds({ begins, slots }: Singing): void {
    for (const { slot, choir, cut } of begins) {
      const seat = this.#birds[slot] as Seat;
      seat.begin(slots[slot]);
      this.#cut("birds", CUTS.birds[choir][cut], seat.into);
    }
    follow(this.#birds, slots, begins);
  }

  gate({ begins, slot }: Creak): void {
    if (begins === undefined) {
      if (slot !== undefined) this.#gate.move(slot);
      return;
    }
    this.#gate.begin(slot);
    this.#cut("gate", CUTS.gate[begins], this.#gate.into);
  }

  waters(now: Running): void {
    for (const kind of WATER_KINDS) {
      for (const [k, heard] of now[kind].entries()) {
        this.#waters[kind][k]?.move(heard);
      }
    }
  }

  swim({ begins, slots, glide }: Swimming): void {
    this.#room.settings.glide(this.#slide.gain, glide);
    for (const { slot, of, cut, wait } of begins) {
      const seat = this.#dips[slot] as Seat;
      seat.begin(slots[slot]);
      this.#cut("water", CUTS.water[of][cut], seat.into, wait);
    }
    follow(this.#dips, slots, begins);
  }

  tune({ begins, parts }: Tune): void {
    if (parts === undefined) return;
    if (begins === undefined) {
      for (const part of PARTS) this.#tune[part].move(parts[part]);
      return;
    }
    void this.#play(begins, parts);
  }

  /** Unpacks the parts of a band, and lets all of them begin at one moment. */
  async #play(
    { band, hasBell }: Beginning,
    heard: Readonly<Record<Part, Heard>>,
  ): Promise<void> {
    const { parts, dB } = CUTS.bands[band];
    const all: readonly Part[] = hasBell ? [...parts, "bell"] : parts;
    const sheets = await Promise.all(all.map(this.#recordings.part));
    const when = this.#room.ctx.currentTime + TOGETHER;
    for (const [k, part] of all.entries()) {
      const seat = this.#tune[part];
      seat.begin(heard[part]);
      const to = this.#room.gain(loud(dB), seat.into);
      this.#once(sheets[k] as SoundSheet, CUTS.tune[part], to, when);
    }
  }
}
