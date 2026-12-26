// The recordings of a painted world, unpacked. `assets/ORIGIN.md` says where each comes
// from, and `assets/cuts.json` where the single sounds lie in their files, in seconds.

import birds from "./assets/birds.m4a";
import brook from "./assets/brook.m4a";
import cuts from "./assets/cuts.json";
import gate from "./assets/gate.m4a";
import lake from "./assets/lake.m4a";
import leaves from "./assets/leaves.m4a";
import sea from "./assets/sea.m4a";
import spaces from "./assets/spaces.m4a";
import steps from "./assets/steps.m4a";
import alone from "./assets/tune-alone.m4a";
import bell from "./assets/tune-bell.m4a";
import harp from "./assets/tune-harp.m4a";
import strings from "./assets/tune-strings.m4a";
import voices from "./assets/tune-voices.m4a";
import worn from "./assets/tune-worn.m4a";
import water from "./assets/water.m4a";
import windDry from "./assets/wind-dry.m4a";
import windSoft from "./assets/wind-soft.m4a";
import windSwish from "./assets/wind-swish.m4a";
import type { Choir } from "./birds.ts";
import type { Recorded } from "./ear.ts";
import type { Ground } from "./steps.ts";
import type { Splash, SplashCut } from "./swim.ts";
import type { Band, Part } from "./tune.ts";

/** Where a sound begins in its file, counted from the tick before all of them, and how long it is. */
export type Cut = readonly [from: number, long: number];

interface Cuts {
  readonly steps: Readonly<Record<Ground, readonly Cut[]>>;
  readonly leaves: readonly Cut[];
  readonly birds: Readonly<Record<Choir, readonly Cut[]>>;
  readonly gate: readonly Cut[];
  /** A stroke also has the moment at which it is loudest. There is no recording of strokes yet, so nobody hears a swimmer's hands, or a fall into deep water. */
  readonly water: Readonly<
    Record<
      Splash,
      readonly (readonly [from: number, long: number, peak?: number])[]
    >
  >;
  /** Recordings that go round, from a second to another one. */
  readonly loops: Readonly<Record<Loop, readonly [from: number, to: number]>>;
  readonly spaces: Readonly<Record<Space, Cut>>;
  /** The parts of the tune, which all begin together. */
  readonly tune: Readonly<Record<Part, Cut>>;
  /** Which parts play in a band, and what makes every band as loud as one player. */
  readonly bands: Readonly<
    Record<Band, { readonly parts: readonly Part[]; readonly dB: number }>
  >;
}
export const CUTS: Cuts = {
  ...(cuts as unknown as Omit<Cuts, "water">),
  water: {
    wave: cuts.water.wave as unknown as readonly Cut[],
    calm: [],
    fast: [],
  },
};

const LOOPS = {
  "wind-soft": windSoft,
  "wind-swish": windSwish,
  "wind-dry": windDry,
  brook,
  lake,
  sea,
} as const;
export type Loop = keyof typeof LOOPS;
/** Files of many single sounds. */
const SHEETS = { steps, leaves, birds, gate, water, spaces } as const;
export type SheetName = keyof typeof SHEETS;
/** How a closed wood and the open land answer. */
export type Space = "wood" | "open";
const TUNE: Readonly<Record<Part, string>> = {
  voices,
  alone,
  strings,
  harp,
  worn,
  bell,
};

/** A file of single sounds. */
export interface SoundSheet {
  readonly buffer: AudioBuffer;
  /** Where its tick lies, in seconds. It is never played. Some decoders leave in the silence that a coder puts before a recording, so it isn't always the same. */
  readonly tick: number;
}

export interface Recordings {
  readonly sheets: Readonly<Record<SheetName, SoundSheet>>;
  readonly loops: Readonly<Record<Loop, AudioBuffer>>;
  /** The tune is long and rare, so a part of it is unpacked only when it is about to be played. */
  readonly part: (part: Part) => Promise<SoundSheet>;
}

/** The tick is the loudest moment in the first tenth of a second. */
function sheetOf(buffer: AudioBuffer): SoundSheet {
  const { sampleRate: rate } = buffer;
  const first = buffer.getChannelData(0).subarray(0, 0.09 * rate + 2200);
  let tick = 0;
  for (const [k, value] of first.entries()) {
    if (Math.abs(value) > Math.abs(first[tick] as number)) tick = k;
  }
  return { buffer, tick: tick / rate };
}

/** What little lies above 12 kHz in the recordings nobody misses out of doors, and they take half the room without it. */
const RATE = 24000;

async function unpacked(url: string): Promise<AudioBuffer> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} answered with ${answer.status}.`);
  const decoder = new OfflineAudioContext(1, 1, RATE);
  return decoder.decodeAudioData(await answer.arrayBuffer());
}

async function each<Name extends string, Made>(
  urls: Readonly<Record<Name, string>>,
  make: (buffer: AudioBuffer) => Made,
): Promise<Readonly<Record<Name, Made>>> {
  const all = Object.entries<string>(urls).map(
    async ([name, url]) => [name, make(await unpacked(url))] as const,
  );
  return Object.fromEntries(await Promise.all(all)) as Record<Name, Made>;
}

export async function loadRecordings(): Promise<Recordings> {
  const [sheets, loops] = await Promise.all([
    each(SHEETS, sheetOf),
    each(LOOPS, (buffer) => buffer),
  ]);
  return {
    sheets,
    loops,
    part: async (part) => sheetOf(await unpacked(TUNE[part])),
  };
}

const longs = (all: readonly Cut[]): number[] => all.map(([, long]) => long);

const splashes = (all: Cuts["water"][Splash]): SplashCut[] =>
  all.map(([, long, peak]) => ({
    long,
    ...(peak === undefined ? {} : { peak }),
  }));

/** What the ear knows of them. */
export const RECORDED: Recorded = {
  steps: Object.fromEntries(
    Object.entries(CUTS.steps).map(([on, all]) => [on, all.length]),
  ) as Record<Ground, number>,
  leaves: longs(CUTS.leaves),
  gate: longs(CUTS.gate),
  birds: { day: longs(CUTS.birds.day), dusk: longs(CUTS.birds.dusk) },
  water: {
    wave: splashes(CUTS.water.wave),
    calm: splashes(CUTS.water.calm),
    fast: splashes(CUTS.water.fast),
  },
};
