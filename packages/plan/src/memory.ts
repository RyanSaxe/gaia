// Where a world's land lay when it was last laid out. It goes into the next layout
// and comes out of it again as plain data, so what a person knows stays where it is
// while the code changes. The same code with the same memory gives the same plan.

import type { Seat } from "./blocks.ts";
import type { Green } from "./facing.ts";
import type { OutskirtsChosen } from "./outskirts.ts";
import type { WorldVisionChosen } from "./vision.ts";
import type { Answers, Gathering, Point, Stream, Water, Way } from "./world.ts";

/** Raised whenever an older memory can no longer be read. A world without one that fits is laid out from nothing. */
export const MEMORY_VERSION = 1;

/** The choices that were only guessed, by name. What somebody who read the code says about one later counts for more. */
export type Guessed = readonly string[];

/** What stood for a piece of code, and how it looked. Many things share one. */
export interface LookKept {
  /** The id of its block. `guessed` names this choice `stands`. */
  readonly is: string;
  readonly seat: Seat;
  readonly chosen: Answers;
  readonly guessed: Guessed;
}

/** What is only true of some things. */
export interface More {
  /** Its name through every rename, where that no longer follows from its id. */
  readonly lineage?: string;
  /** The id it had when it was first put here (`Entity`). */
  readonly born?: string;
  /** Whether it left its file for a company. */
  readonly lent?: true;
  /** The middle of its own place, where the thing in that middle left it. */
  readonly from?: Point;
  /** Its scale, where its neighbors leave it no more. */
  readonly scale?: number;
  /** The house whose garden it stands in, for a whole file that stands there. */
  readonly keeper?: string;
  /** The block it would be on ground of its own, for what stands in a garden or as a landmark. Whether a file is a home hangs on that. */
  readonly plot?: string;
  /** Which of its other choices were only guessed, by the names of the questions. */
  readonly guessed?: Guessed;
}

/** Where something stands, which of the `looks` it has, and what else there is to say. */
export type StandKept = readonly [
  x: number,
  z: number,
  turn: number,
  look: number,
  more?: More,
];

/** A file or folder and what it holds, each definition by its id after the `#`. */
export interface PlaceKept {
  readonly id: string;
  readonly at: StandKept;
  /** Absent for a folder. */
  readonly gathering?: Gathering;
  readonly holds: readonly (readonly [name: string, ...at: StandKept])[];
}

/** A region. Its key and its place in the list never change. */
export interface RegionKept {
  readonly key: string;
  readonly directory: string;
  /** The entity whose landmark stands in it, or the folder above where all of its code is gone. */
  readonly lead: string;
  readonly palette: string;
  readonly chosen: Answers;
  readonly guessed: Guessed;
}

/** The ground of a file, a folder's lot, open ground or the lake, or ground that lies bare since its code is gone. */
export interface PlotKept {
  readonly id: string;
  readonly region: number;
  readonly hamlet?: number;
  readonly sites: readonly Point[];
}

export interface HamletKept {
  readonly region: number;
  /** Whether it holds its region's landmark and open ground. */
  readonly first: boolean;
  readonly green: Green;
}

/** Two places that can be reached from each other, by a way of their own or over those of others. */
export type Joined = readonly [from: string, to: string];

/** The palette of all lakes and brooks. Whoever paints the land chooses it once, by the plan with this name. */
export interface WaterKept {
  readonly palette: string;
  readonly plan: string;
}

export interface OutskirtsKept {
  readonly chosen: OutskirtsChosen;
  readonly guessed: Guessed;
}

export interface VisionKept {
  readonly chosen: WorldVisionChosen;
  readonly guessed: Guessed;
}

export interface Memory {
  readonly version: typeof MEMORY_VERSION;
  /** The project whose land it is. */
  readonly project: string;
  readonly size: number;
  /** The width that its heights were drawn for. Land that is won later rises no higher. */
  readonly drawn: number;
  readonly step: number;
  readonly n: number;
  readonly outskirts?: OutskirtsKept;
  readonly vision?: VisionKept;
  readonly regions: readonly RegionKept[];
  readonly hamlets: readonly HamletKept[];
  readonly plots: readonly PlotKept[];
  /** The lake first. */
  readonly waters: readonly Water[];
  readonly streams: readonly Stream[];
  readonly ways: readonly Way[];
  readonly joined: readonly Joined[];
  readonly looks: readonly LookKept[];
  readonly places: readonly PlaceKept[];
  /** Absent until a world with water was painted. */
  readonly water?: WaterKept;
}

/** The lineage that the engine gives a node it has not seen before: FNV-1a over its id. */
export function freshLineage(id: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(id)) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, "0");
}
