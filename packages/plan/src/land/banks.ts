// What water does to the ground about it: a bed under it, and banks that stand over
// it and climb to the land's height.

import { clamp, lerp, noise, smooth } from "@gaia/numbers";
import type { Water } from "../world.ts";
import type { Reach } from "./brooks.ts";
import {
  type Brinks,
  REACHES,
  type Run,
  brimOf,
  brinksOf,
  runningOf,
} from "./running.ts";
import { RIM, type Shore, shoresOf } from "./still.ts";

/** The slant in which earth and bed run through a waterline, so its edge is a clean curve whatever the size of the mesh. */
const SLANT = 0.44;
const bed = (d: number, deep: number, slant = SLANT): number =>
  -deep * (1 - Math.exp((-slant * d) / deep));
/** How steeply a brook's bank enters the water: a shelf of gravel on the inside of a bend, and cut turf elsewhere. */
const slantOf = ({ gravel }: Run): number => lerp(0.95, 0.24, gravel);

interface Bank {
  /** The water's level, and how steeply its bank enters it. */
  readonly level: number;
  readonly slant: number;
  /** Meters over which the bank climbs to the land's height. */
  readonly reach: number;
  /** From 0 to 1: a beach, a green slope or a cliff. */
  readonly temper: number;
}

/** How a bank climbs from the water to the land's height `h`, `d` meters from the waterline. */
function bank(
  { level, slant, reach, temper }: Bank,
  h: number,
  d: number,
): number {
  const up = h - level;
  const lip = 0.35 * (1 - Math.exp((-slant * d) / 0.35));
  if (up < 0.35) return level + lerp(lip, up, smooth(1.5, reach, d));
  // A low bank is a soft slope. A high one is cut: a foot of shingle, a steep face, a turf lip.
  const cut = smooth(5.6, 6.6, up) * smooth(0.5, 0.62, temper);
  const soft = smooth(0, 1, d / (reach * lerp(0.62, 1, smooth(0.3, 2.5, up))));
  const face = smooth(0, 1, clamp((d - 0.7) / (2 + up * 0.36)));
  return level + lip + (up - 0.35) * lerp(soft, face, cut);
}

/** The ground `h` as a brook leaves it. */
function byBrook(run: Run, temper: number, h: number): number {
  const { d, level } = run;
  if (d >= REACHES - 2) return h;
  const slant = slantOf(run);
  if (d < 0) {
    const deep = 0.12 + lerp(0.5, 0.14, run.rush) * smooth(0.2, 0.9, run.half);
    return level + bed(-d, deep, slant);
  }
  const reach = clamp(6 + 5 * (h - level), 7, REACHES - 4);
  return lerp(
    bank({ level, slant, reach, temper }, h, d),
    h,
    smooth(reach, reach + 3, d),
  );
}

/** The ground `h` as still water leaves it. */
function byStill(
  { water, d }: Shore,
  isLake: boolean,
  run: Run,
  temper: number,
  h: number,
): number {
  if (water === undefined || d >= RIM - 6) return h;
  const { level, depth } = water;
  const big = isLake ? 1 : 0.6;
  if (d < 0) {
    const shelf = level + bed(-d, 0.9 * big);
    const deeper =
      Math.max(0, depth - 0.9 * big) * smooth(2.5 * big, 20 * big, -d);
    return Math.min(h, shelf - deeper);
  }
  if (h < level + 0.3 && run.d < 6) return h;
  const reach = Math.min(
    RIM - 6,
    Math.max(lerp(17, 9, smooth(0.35, 0.6, temper)) * big + 3, 4 * (h - level)),
  );
  return lerp(
    bank({ level, slant: SLANT, reach, temper }, Math.max(h, level + 0.3), d),
    h,
    smooth(reach, reach + 6, d),
  );
}

/** Lifts the ground to the brim it needs beside water, and farther off comes down to it little by little. */
const brimmed = (h: number, brim: number, d: number): number =>
  lerp(h, Math.max(h, brim), smooth(18, 7, d));

/** How far a place is out on still water, 0 on land and 1 from the shore on. A brook has no banks there, or the one round its end would dam it off. */
const outOn = ({ water, d }: Shore): number =>
  water === undefined ? 0 : smooth(1.5, 0, d);

/** Beside water its banks stand over it, or its sheet would lie out over the grass. A way keeps its height at a ford. */
function heldIn(run: Run, shore: Shore, ground: number, ford: number): number {
  const { water, d } = shore;
  let h = ground;
  if (run.d > 0 && run.d < 18) {
    h = lerp(brimmed(h, run.brim, run.d), h, Math.max(ford, outOn(shore)));
  }
  if (water !== undefined && d > 0 && d < 18 && run.d > 1) {
    h = brimmed(h, brimOf(water.level, d), d);
  }
  // Beside a brink the banks stand higher, to hold the upper pool.
  return run.d > 0 && run.d < 5 && run.rush > 0.4
    ? h +
        0.5 *
          smooth(0.45, 0.95, run.rush) *
          smooth(0, 1.7, run.d) *
          smooth(6, 2, run.d)
    : h;
}

export interface Waters {
  /** The nearest brook. */
  readonly run: (x: number, z: number) => Run;
  /** The nearest still water. */
  readonly shore: (x: number, z: number) => Shore;
  readonly brinks: Brinks;
  /** The ground `h` with beds and banks in it. */
  readonly wetted: (x: number, z: number, h: number) => number;
  /** The same ground once people have built and walked on it. Water has the last word: a brook keeps an open bed, and under a fall it is scoured out. `ford` is how much of a place is one, 0 to 1. */
  carved(x: number, z: number, h: number, ford: number): number;
}

/** `waters` holds the lake first. */
export function watersOn(
  brooks: readonly (readonly Reach[])[],
  waters: readonly Water[],
  o: number,
): Waters {
  const run = runningOf(brooks, o);
  const shore = shoresOf(waters);
  const brinks = brinksOf(brooks);
  const wetted = (x: number, z: number, h: number): number => {
    const brook = run(x, z);
    const still = shore(x, z);
    const isBeside =
      brook.d < REACHES - 2 || (still.water !== undefined && still.d < RIM - 6);
    if (!isBeside) return h;
    const temper = noise(x / 21 + o, z / 21 + 60);
    return byStill(
      still,
      still.water === waters[0],
      brook,
      temper,
      byBrook(brook, temper, h),
    );
  };
  return {
    run,
    shore,
    brinks,
    wetted,
    carved: (x, z, ground, ford): number => {
      const brook = run(x, z);
      const h = heldIn(brook, shore(x, z), ground, ford);
      // In the water nothing beside it draws the bed down, or there would be a step of earth right at the waterline.
      const bedded =
        brook.d < 0
          ? Math.max(
              Math.min(h, brook.level + bed(-brook.d, 0.3, slantOf(brook))),
              wetted(x, z, brook.level),
            ) -
            0.6 * smooth(0.5, 0.95, brook.rush) * smooth(0, 0.5, -brook.d)
          : h;
      return Math.min(bedded, brinks.most(x, z));
    },
  };
}
