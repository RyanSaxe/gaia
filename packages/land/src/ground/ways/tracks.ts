// The ways feet have made between places, as even lines of points, and where they
// meet water. They are found once, and kept as numbers for all threads.

import { evenly } from "@gaia/forms";
import {
  type Files,
  type Plan,
  type Point,
  boxAbout,
  filed,
  wayHalf,
} from "@gaia/plan";
import { wholeness } from "../../care.ts";
import type { Land } from "../../relief/land.ts";

/** Meters between two samples of a way. */
export const STEP = 0.3;
/** Meters across one drawer of the files that say which ways and fords are near. */
const DRAWER = 3;
/** How far past its edge a way has a say about the ground, in meters. */
export const BESIDE = 1.6;

/** Every way, one after another. */
export interface Tracks {
  /** Half the width of each way, in meters. Over 0.8 it is a cart road with grass between two ruts. */
  readonly half: Float64Array;
  /** 1 for single stones through the grass, and 0 for trodden earth. */
  readonly stepping: Int32Array;
  /** Where the samples of each way begin, and at last how many there are. */
  readonly starts: Int32Array;
  readonly x: Float64Array;
  readonly z: Float64Array;
  /** The pieces between two samples: the way of each, and the sample it ends at, counted along that way. */
  readonly pieces: { readonly way: Int32Array; readonly end: Int32Array };
  /** Which pieces are near a place. */
  readonly near: Files;
  readonly crossings: readonly Crossing[];
  /** Which crossings are near a place. */
  readonly fords: Files;
}

/** Where a way meets water: planks laid across, or flat stones to walk on. */
export interface Crossing {
  readonly x: number;
  readonly z: number;
  readonly turn: number;
  /** Half the water's width along the way. */
  readonly half: number;
  /** Half the width of the way. */
  readonly halfWay: number;
  /** The height of the water. */
  readonly level: number;
  readonly by: "planks" | "stones";
}

type Span = Pick<Crossing, "x" | "z" | "turn" | "half">;

/** Where a way passes through water, followed along the way itself, since it may meet a brook at a slant: from the last wet place on one side to that on the other. */
function spanOf(
  points: readonly Point[],
  { x, z }: Pick<Span, "x" | "z">,
  isWet: (x: number, z: number) => boolean,
): Span | undefined {
  const line = evenly(
    points.map(([px, pz]) => [px, 0, pz]),
    (long) => Math.max(2, Math.ceil(long / 0.15)),
  );
  const away = line.map((p) => Math.hypot(p[0] - x, p[2] - z));
  const near = away.indexOf(Math.min(...away));
  /** The last wet point one way along it. A few dry ones between do not end the water. */
  const bank = (step: 1 | -1): (typeof line)[number] => {
    let last = near;
    for (let i = near; Math.abs(i - last) <= 5 && Math.abs(i - near) < 90;) {
      const p = line[i];
      if (p === undefined) break;
      if (isWet(p[0], p[2])) last = i;
      i += step;
    }
    return line[last] as (typeof line)[number];
  };
  const [ax, , az] = bank(-1);
  const [bx, , bz] = bank(1);
  const long = Math.hypot(bx - ax, bz - az);
  if (long < 0.3) return undefined;
  return {
    x: (ax + bx) / 2,
    z: (az + bz) / 2,
    turn: Math.atan2(bx - ax, bz - az),
    half: long / 2,
  };
}

function crossingsOf(land: Land): Crossing[] {
  const { ways, ground } = land.plan;
  const isWet = (x: number, z: number): boolean =>
    (land.water(x, z)?.depth ?? 0) > 0;
  return ground.crossings.map((c): Crossing => {
    const way = ways[c.way] as Plan["ways"][number];
    const span = spanOf(way.points, c, isWet);
    const { points, half, surface } = ground.streams[
      c.stream
    ] as Plan["ground"]["streams"][number];
    const away = points.map(([x, z]) => Math.hypot(x - c.x, z - c.z));
    const near = away.indexOf(Math.min(...away));
    const { x, z, turn } = span ?? c;
    const wide = span === undefined ? (half[near] as number) : span.half;
    const water = land.water(x, z) ?? land.water(c.x, c.z);
    return {
      x,
      z,
      turn,
      halfWay: c.width / 2,
      half: wide + 0.15,
      level: water?.level ?? (surface[near] as number),
      by: wide < 4 ? "planks" : "stones",
    };
  });
}

/** A way feet have made. */
export interface Track {
  readonly points: readonly Point[];
  /** Half its width, in meters. */
  readonly half: number;
  /** Whether it is single stones through the grass. */
  readonly isStepping: boolean;
}

/** The ways of a plan as they lie in the land. */
export function wayTracks(land: Land): Track[] {
  const { plan } = land;
  const walked = plan.ways.filter((w) => w.points.length > 1);
  const light =
    walked.map((w) => w.weight).toSorted((a, b) => a - b)[
      Math.floor(walked.length / 3)
    ] ?? 0;
  /** The lightest third of the ways, where they cross tended turf or meadow, are single stones for one person going to one door. */
  const isLight = ({ points, weight }: Plan["ways"][number]): boolean => {
    if (weight > light) return false;
    const [x, z] = points[Math.floor(points.length / 2)] as Point;
    const { quality, chosen } = plan.regions[
      land.regions(x, z).a
    ] as Plan["regions"][number];
    const isTurf =
      chosen.ground === "short-turf" || chosen.ground === "tall-meadow";
    return isTurf && wholeness(quality) > 0.35;
  };
  return walked.map((way): Track => {
    const isStepping = isLight(way);
    const half = isStepping ? 0.5 : wayHalf(way.weight);
    return { points: way.points, half, isStepping };
  });
}

/** Follows every way and finds where those of the plan cross water. */
export function tracksOf(land: Land, tracks: readonly Track[]): Tracks {
  const lines = tracks.map(({ points }) =>
    evenly(
      points.map(([x, z]) => [x, 0, z]),
      (long) => Math.max(1, Math.round(long / STEP)),
      Math.max(200, points.length * 24),
    ),
  );
  const starts = [0];
  for (const { length } of lines) {
    starts.push((starts.at(-1) as number) + length);
  }
  const pieces = lines.flatMap((line, way) =>
    line.slice(1).map((p, i) => ({ p, way, end: i + 1 })),
  );
  const crossings = crossingsOf(land);
  return {
    half: Float64Array.from(tracks, (t) => t.half),
    stepping: Int32Array.from(tracks, (t) => Number(t.isStepping)),
    starts: Int32Array.from(starts),
    x: Float64Array.from(lines.flat(), (p) => p[0]),
    z: Float64Array.from(lines.flat(), (p) => p[2]),
    pieces: {
      way: Int32Array.from(pieces, (p) => p.way),
      end: Int32Array.from(pieces, (p) => p.end),
    },
    near: filed(
      DRAWER,
      pieces.map(({ p, way }) =>
        boxAbout(p[0], p[2], (tracks[way] as Track).half + BESIDE),
      ),
    ),
    crossings,
    fords: filed(
      DRAWER,
      crossings.map((c) => boxAbout(c.x, c.z, c.half + c.halfWay * 2.5 + 1.2)),
    ),
  };
}
