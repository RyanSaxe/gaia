// From the air all land is green and blue, and a dry field is lost in it. This takes
// that light off the land as far as it is dry, so that a neglected region is found on
// the map. How dry it is says the land itself, so the map never claims what a walker
// does not find.

import { clamp } from "@gaia/numbers";
import type { Plan } from "@gaia/plan";
import { type Eye, type HeightAt, groundUnder } from "./eye.ts";
import { type Pixels, between, lightnessAt } from "./pixels.ts";

/** Pixels between the spots that are asked. */
const STEP = 6;
/** The colors of dry and of dead land, as shares of how light a spot is. */
const STRAW = [1.16, 1.02, 0.6] as const;
const ASH = [1.07, 1.02, 0.9] as const;

export interface DryLand {
  readonly height: HeightAt;
  /** How dry the land is, 0 to 1. */
  readonly dryness: (x: number, z: number) => number;
  /** Whether water stands or runs there, or close by. */
  readonly isWet: (x: number, z: number) => boolean;
}

/** Warms one pixel. What is warm already stays as it is. */
function warmAt(data: Uint8ClampedArray, at: number, dry: number): void {
  const light = lightnessAt(data, at);
  const leaf = (data[at + 1] as number) - (data[at] as number);
  const green = clamp((4 * leaf) / Math.max(12, light) + 0.1);
  const straw = 0.68 * clamp(2 * dry) * green;
  const dead = 0.62 * clamp(2 * dry - 1);
  for (let c = 0; c < 3; c++) {
    const own = data[at + c] as number;
    const warm = own + (light * (STRAW[c] as number) - own) * straw;
    data[at + c] = warm + (light * (ASH[c] as number) - warm) * dead;
  }
}

/** What the land says at spots that lie `STEP` pixels apart. */
interface Asked {
  readonly columns: number;
  readonly dry: Float32Array;
  readonly wet: Uint8Array;
}

function askedAt({ width, height }: Pixels, eye: Eye, land: DryLand): Asked {
  const columns = Math.ceil(width / STEP) + 1;
  const rows = Math.ceil(height / STEP) + 1;
  const dry = new Float32Array(columns * rows);
  const wet = new Uint8Array(columns * rows);
  for (let k = 0; k < dry.length; k++) {
    const u = ((k % columns) * STEP) / width;
    const v = (Math.floor(k / columns) * STEP) / height;
    const spot = groundUnder(eye, width / height, [u, v], land.height);
    if (spot === undefined) continue;
    const here = land.dryness(spot.x, spot.z);
    dry[k] = here;
    if (here > 0 && land.isWet(spot.x, spot.z)) wet[k] = 1;
  }
  return { columns, dry, wet };
}

/** Warms a picture where the land under it is dry. */
export function warmDryLand(picture: Pixels, eye: Eye, land: DryLand): void {
  const { data, width, height } = picture;
  const { columns, dry, wet } = askedAt(picture, eye, land);
  const isByWater = (k: number): boolean =>
    wet[k] === 1 ||
    wet[k + 1] === 1 ||
    wet[k + columns] === 1 ||
    wet[k + columns + 1] === 1;
  /** Water keeps its color. */
  const isWater = (at: number, first: number): boolean =>
    (data[at + 2] as number) >
    (isByWater(first) ? 0.8 : 1.08) * (data[at + 1] as number);
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / STEP);
    for (let x = 0; x < width; x++) {
      const column = Math.floor(x / STEP);
      const first = row * columns + column;
      const right = x / STEP - column;
      const down = y / STEP - row;
      const here = between(dry, columns, right, down, first);
      const at = (y * width + x) * 4;
      if (here >= 0.02 && !isWater(at, first)) warmAt(data, at, here);
    }
  }
}

/** Whether a lake or a brook of a world is at a place, or its bank. */
export function nearWater({
  waters,
  streams,
}: Pick<Plan["ground"], "waters" | "streams">): DryLand["isWet"] {
  return (x, z) =>
    waters.some(
      ({ at, radius }) => Math.hypot(x - at[0], z - at[1]) < radius * 1.25,
    ) ||
    streams.some(({ points, half }) =>
      points.some(
        ([a, b], i) => Math.hypot(x - a, z - b) < (half[i] as number) + 3,
      ),
    );
}
