// The plan of a painted world: which piece of code stands where, as what, and
// the ground it stands on. It is plain JSON data, so a process can post it and a
// file can keep it. Lengths are in meters, x to the east and z to the south, and
// the land is centered on the origin.

import type { Seat, Stature } from "./blocks.ts";
import type { OutskirtsChosen } from "./outskirts.ts";
import type { WorldVisionChosen } from "./vision.ts";

/** A place on the land: x and z. */
export type Point = readonly [number, number];

/** One piece of code that stands in the world, by its id in the code graph. */
export interface Entity {
  readonly id: string;
  /** The id it had when it was first put in the world, where it has been renamed since. */
  readonly born?: string;
  readonly name: string;
  readonly of: "directory" | "package" | "file" | "definition";
  /** Absent for a directory. */
  readonly file?: string;
  readonly directory: string;
  /** From 0 to 1, for laying out and painting it. What Jev has not judged takes a stand-in from its surroundings. */
  readonly importance: number;
  readonly quality: number;
  /** What Jev judged, from 0 to 1, and null for what he has not. Whoever shows a number shows this one. */
  readonly judged: {
    readonly importance: number | null;
    readonly quality: number | null;
  };
  /** Where its importance ranks among everything in the project, from 0 to 1. */
  readonly rank: number;
  readonly lines: number;
  /** What its language calls it, and the line it starts on. */
  readonly role: string;
  readonly line?: number;
}

/** What the seeds of a piece of code come from, so it looks the same under every name it is given. */
export const bornAs = ({ id, born }: Pick<Entity, "id" | "born">): string =>
  born ?? id;

/** What a chooser answered, by the name of the choice. */
export type Answers = Readonly<Record<string, string>>;

export interface Placed {
  readonly entity: Entity;
  /** The id of its block. */
  readonly kind: string;
  readonly seat: Seat;
  readonly stature: Stature;
  /** Meters of solid ground and of spread. */
  readonly foot: number;
  readonly reach: number;
  /** The house whose garden it stands in, by the id of its entity. */
  readonly keeper?: string;
  /** The region whose code it is, by index. */
  readonly region: number;
  readonly chosen: Answers;
  /** Names the exact build. Things with the same name share one. */
  readonly build: string;
  readonly x: number;
  readonly z: number;
  readonly turn: number;
  readonly scale: number;
}

/** A directory's land, or a stretch of a large one. A directory may hold several. */
export interface Region {
  /** The entity whose landmark stands in it, by id. Where all of its code is gone it is the folder above, whose landmark stands elsewhere. */
  readonly lead: string;
  readonly directory: string;
  readonly name: string;
  readonly quality: number;
  readonly importance: number;
  readonly palette: string;
  readonly chosen: Answers;
  readonly cells: readonly Point[];
}

/** A path between two places. */
export interface Way {
  readonly from: string;
  readonly to: string;
  readonly weight: number;
  readonly points: readonly Point[];
}

/** A square raster over the land. Cell (i, j) is at index j * n + i, and its center is at min + (i + 0.5) * step. */
export interface Grid {
  readonly step: number;
  readonly n: number;
  readonly min: number;
  /** Each cell's region by index, or -1 past the land's edge, in the wild. */
  readonly region: readonly number[];
  /** Each cell's broad height above the lake. The land adds its landform's detail to this. */
  readonly base: readonly number[];
}

/** Still water: the lake is first, then ponds. */
export interface Water {
  readonly region: number;
  /** The height of its surface. */
  readonly level: number;
  readonly at: Point;
  readonly radius: number;
  readonly depth: number;
  /** A closed outline, drawn as rays from the middle at even angles. */
  readonly shore: readonly Point[];
}

/** A brook from its spring to still water. */
export interface Stream {
  readonly points: readonly Point[];
  /** Half its width at each point. */
  readonly half: readonly number[];
  /** The height of its water at each point, which never rises along it. */
  readonly surface: readonly number[];
  /** The stream it joins, by index, or -1 when it reaches still water. */
  readonly joins: number;
}

/** Level ground under a home or landmark. Inside `radius` it is flat, and it meets the slope by `radius + blend`. */
export interface Pad {
  readonly entity: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly blend: number;
}

/** Where a way meets a stream: a ford of flat stones, `turn` along the way. */
export interface Crossing {
  readonly way: number;
  readonly stream: number;
  readonly x: number;
  readonly z: number;
  readonly turn: number;
  readonly width: number;
}

/** How a place gathers what belongs to it. */
export const GATHERINGS = {
  garden:
    "flowers and shrubs close around a home, a tree or two behind it, and an open front",
  grove:
    "trees standing close in odd groups, with shrubs and flowers at the sunny edge",
  hedge:
    "a line of shrubs and small trees curving along one side of open ground",
  stones:
    "a group of rocks leaning together, with flowers and low shrubs between them",
  orchard: "small trees in loose, uneven rows over short grass",
  drift:
    "flowers running in long drifts through open meadow, with a shrub or a rock here and there",
} as const;
export type Gathering = keyof typeof GATHERINGS;

/** Open ground, kept free of anything taller than flowers unless its place runs out of room. */
export interface Quiet {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/** One file or directory with everything that belongs to it. */
export interface Place {
  /** The entity at its focus, by id. */
  readonly entity: string;
  readonly region: number;
  readonly gathering: Gathering;
  readonly x: number;
  readonly z: number;
  /** Holds everything that belongs to the place. */
  readonly radius: number;
  readonly quiet: Quiet;
}

export interface Ground {
  readonly grid: Grid;
  readonly waters: readonly Water[];
  readonly streams: readonly Stream[];
  readonly crossings: readonly Crossing[];
  readonly places: readonly Place[];
  readonly pads: readonly Pad[];
}

export interface Plan {
  readonly name: string;
  readonly seed: number;
  /** The width of the land. */
  readonly size: number;
  /** The width its heights were drawn for, where it has grown since. */
  readonly drawn?: number;
  readonly outskirts?: OutskirtsChosen;
  readonly vision?: WorldVisionChosen;
  readonly regions: readonly Region[];
  readonly placed: readonly Placed[];
  readonly ways: readonly Way[];
  readonly ground: Ground;
}

/** Half a way's width. A footpath has weight 0, and a way many imports share is a cart road. */
export const wayHalf = (weight: number): number =>
  0.5 + 0.17 * Math.min(4.5, Math.sqrt(weight));
