// The face of rock that ends the walk by the coast: taller than any person can
// climb, and at both ends of the bay it runs out over the beach as a spur. Where
// the shore lies nearer than the face would run there is none, for there the sea
// ends the land.

import { lerp, noise, smooth } from "@gaia/numbers";
import type { Field } from "../facing.ts";
import type { OutskirtsChosen } from "../outskirts.ts";
import { type Coast, type Outline } from "./coast.ts";

/** Meters past the land's edge that the end of the walk runs, inland and by the coast. */
const RUNS = { inland: 60, coast: 66 } as const;
/** How tall a face stands, how much more its crests do, how tall a gully of turf between two faces is, and how wide the slope of each. */
const FACE = {
  tall: [7.5, 11.5],
  crest: 8,
  gully: 10,
  thick: [2.4, 6],
} as const;

/** Meters to the sea where there is none. */
export const NO_SEA: Field = () => 1e6;

/** 1 where a hillside ends the walk, and 0 by the coast, where a cliff does. `d` is meters from the sea. */
export const inlandAt = (d: number): number => smooth(60, 124, d);

export interface Cliffs {
  /** Meters past the land's edge where the walk ends, on the whole. */
  middle(x: number, z: number, d: number): number;
  /** The same with every bend. `short` is how much of its short bends it keeps, which only rock can hold. */
  line(x: number, z: number, d: number, short: number): number;
  /** Meters past that line, square to it, so that the face is as steep where the line bends as where it runs straight. */
  beyond(x: number, z: number, past: number, d: number): number;
  /** Where the face has come down: a gully of steep turf between two stretches of rock, 1 in its middle. None by the water. */
  gap(x: number, z: number, d: number): number;
  /** How high the ground stands `behind` meters past the line. */
  rise(at: Behind): number;
}

export interface Behind {
  readonly x: number;
  readonly z: number;
  readonly d: number;
  readonly behind: number;
  readonly inland: number;
}

const CLIFF_SCALE: Readonly<Record<OutskirtsChosen["shore"], number>> = {
  beaches: 0.82,
  mixed: 1,
  cliffs: 1.32,
  estuary: 0.78,
};

export function cliffsOf(
  { size, edge }: Outline,
  coast: Coast | undefined,
  o: number,
  shore: OutskirtsChosen["shore"] = "mixed",
): Cliffs {
  const cliffScale = CLIFF_SCALE[shore];
  const toSea = coast?.toSea ?? NO_SEA;
  const middle = (x: number, z: number, d: number): number =>
    lerp(RUNS.coast, RUNS.inland, smooth(120, 270, d)) +
    (coast !== undefined && d < 150
      ? 80 * smooth(6, -6, coast.outside(x, z)) * smooth(150, 100, d)
      : 0);
  const line = (x: number, z: number, d: number, short: number): number => {
    const slack = smooth(30, 80, d);
    return (
      middle(x, z, d) +
      9 * short * (noise(x / 37 + o, z / 37 + 70) - 0.5) +
      slack *
        (11 * (noise(x / 96 + 31, z / 96 + o) - 0.5) +
          6 * short * (noise(x / 14 + o, z / 14 + 44) - 0.5))
    );
  };
  const off: Field = (x, z) => edge(x, z) - line(x, z, toSea(x, z), 1);
  // A gully is the same all the way out from the middle of the land, so it is open from its foot to the woods.
  const gap = (x: number, z: number, d: number): number => {
    const k = (0.55 * size) / (Math.hypot(x, z) || 1);
    const u = x * k;
    const v = z * k;
    const beat =
      (Math.atan2(x, z) * 0.55 * size) / 13.5 +
      5 * noise(u / 61 + o, v / 61 + 8);
    // The slow and uneven beat leaves no stretch of rock without an end.
    return (
      Math.max(
        smooth(0.56, 0.76, noise(u / 23 + 60, v / 23 + o)),
        smooth(0.7, 0.92, 0.5 + 0.5 * Math.sin(beat)),
      ) * smooth(26, 46, d)
    );
  };
  return {
    middle,
    line,
    beyond: (x, z, past, d): number => {
      const by = past - line(x, z, d, 1);
      const far = smooth(8, 14, Math.abs(by));
      if (far === 1) return by;
      const e = 1.5;
      const climbs = Math.hypot(
        off(x + e, z) - off(x - e, z),
        off(x, z + e) - off(x, z - e),
      );
      return by / lerp(Math.max(0.12, climbs / (2 * e)), 1, far);
    },
    gap,
    rise: ({ x, z, d, behind, inland }): number => {
      // A gully would be a way up where the cliffs go over into the bank.
      const broken = inland < 0.2 ? gap(x, z, d) * smooth(0.2, 0, inland) : 0;
      const thick = lerp(FACE.thick[0], FACE.thick[1], broken);
      // By the coast the hills fall away beside it, so there it stands higher.
      const crest =
        FACE.crest *
        smooth(0.42, 0.76, noise(x / 27 + 5, z / 27 + o)) *
        smooth(0.5, 0, inland);
      const face =
        lerp(FACE.tall[0], FACE.tall[1], noise(x / 64 + o, z / 64 + 11)) +
        crest;
      const gully =
        FACE.gully + 0.5 * crest + 3 * noise(x / 34 + 77, z / 34 + o);
      const tall =
        (lerp(face, gully, broken) + 4 * (1 - smooth(120, 270, d))) *
        cliffScale;
      return tall * smooth(-thick, thick, behind);
    },
  };
}
