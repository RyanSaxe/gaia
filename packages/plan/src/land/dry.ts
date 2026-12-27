// The land as it would lie without any water in it, if it went on for ever: the
// broad heights of the plan with each region's landform on them, folds and terraces.

import type { Notes } from "./notes.ts";
import { lerp, noise, smooth } from "@gaia/numbers";
import type { Landform } from "../character.ts";
import type { Field } from "../facing.ts";
import { byText } from "../numbers.ts";
import { distances } from "../raster.ts";
import { tallnessOf } from "../waters.ts";
import type { Water } from "../world.ts";
import type { Reach } from "./brooks.ts";
import { FORMS } from "./forms.ts";
import { type Cells, Sheet, carriedOut, softly } from "./sheet.ts";

/** What the land is read from. Any thread that is given it has the same land at once. */
export interface LandRasters {
  /** Each cell's region and broad height, carried out past the land's edge. */
  readonly region: Int16Array;
  readonly base: Float64Array;
  /** Meters from each cell to the nearest water. */
  readonly toWater: Float64Array;
  /** How much of each landform a cell has. */
  readonly landforms: readonly {
    readonly name: Landform;
    readonly share: Float64Array;
  }[];
}

export interface Bare extends Cells {
  readonly region: ArrayLike<number>;
  readonly base: ArrayLike<number>;
  /** The landform of each region. */
  readonly landforms: readonly Landform[];
  readonly brooks: readonly (readonly Reach[])[];
  readonly waters: readonly Water[];
}

function toWaterOf({ n, step, min, brooks, waters }: Bare): Float64Array {
  const wet = new Uint8Array(n * n);
  const mark = (x: number, z: number): void => {
    const i = Math.floor((x - min) / step);
    const j = Math.floor((z - min) / step);
    if (i >= 0 && j >= 0 && i < n && j < n) wet[j * n + i] = 1;
  };
  for (const brook of brooks) for (const { x, z } of brook) mark(x, z);
  for (const { shore, at } of waters) {
    for (const [x, z] of shore) mark(x, z);
    mark(...at);
  }
  return distances(n, step, (q) => wet[q] === 1);
}

export function rastersOf(bare: Bare): LandRasters {
  const region = Int16Array.from(bare.region);
  const base = Float64Array.from(bare.base);
  carriedOut(bare.n, region, base);
  const { landforms } = bare;
  return {
    region,
    base,
    toWater: toWaterOf(bare),
    landforms: [...new Set(landforms)].toSorted(byText).map((name) => ({
      name,
      share: softly(bare, (q) => landforms[region[q] as number] === name, 9),
    })),
  };
}

/** How near a place is to where people are, 0 to 1. */
export interface Calm {
  /** With the trees among them: no crag stands within a stride of a door, a path or a trunk. */
  readonly near: Field;
  /** Without the trees. A trunk stands in a fold as well as beside it, and round one that were spared the land would be cut away and leave it on a plinth. */
  readonly feet: Field;
}

/** `o` shifts every noise, so that no two worlds are alike. */
export function dryOf(
  cells: Cells & { readonly size: number },
  { base, toWater, landforms }: LandRasters,
  o: number,
  notes: Notes,
  calm?: Calm,
): Field {
  const { size, drawn } = cells;
  const wide = drawn ?? size;
  const tall = tallnessOf(wide);
  const sheet = new Sheet(cells, notes);
  const forms = landforms.map(({ name, share }) => ({
    form: FORMS[name],
    in: share,
  }));
  const baseAt = (x: number, z: number): number => {
    sheet.aim(x, z);
    return sheet.read(base);
  };
  /** The broad heights with the landforms on them. */
  const formed = (x: number, z: number, quiet: number): number => {
    const east = baseAt(x + 4, z);
    const south = baseAt(x, z + 4);
    const b = baseAt(x, z);
    const slope = Math.hypot(east - b, south - b) / 4;
    let gentle = 0;
    let crag = 0;
    let all = 0;
    for (const { form, in: raster } of forms) {
      const share = sheet.read(raster);
      if (share < 0.01) continue;
      all += share;
      const by = form({ x: x + o, z, base: b, slope, share, tall, quiet });
      gentle += share * by.gentle;
      crag += share * by.crag * (share > 0.5 ? 1 : share * 2);
    }
    let rise = all > 0 ? gentle / all + crag / all : 0;
    const near = sheet.read(toWater);
    if (rise < -0.15) rise = lerp(-0.15, rise, smooth(10, 40, near));
    if (rise > 0) rise *= smooth(2, 34, near);
    return b + rise;
  };
  /** How deep a fold runs down the hill here. None is on level ground, for they come of the slope itself. */
  const foldAt = (x: number, z: number, h: number, quiet: number): number => {
    const u = x / 31 + o;
    const v = z / 31 + 17;
    const bent = 0.5 * (noise(x / 9 + 4, z / 9 + o) - 0.5);
    const n = noise(u + bent, v - bent) - 0.5;
    if (Math.abs(n) >= 0.18) return 0;
    const gx = (formed(x + 3, z, quiet) - h) / 3;
    const gz = (formed(x, z + 3, quiet) - h) / 3;
    const g = Math.hypot(gx, gz);
    if (g <= 0.05) return 0;
    const q = 0.06;
    const nx = noise(u + bent + q, v - bent) - 0.5 - n;
    const nz = noise(u + bent, v - bent + q) - 0.5 - n;
    const steep = Math.hypot(nx, nz) + 1e-6;
    const along = (nx * gx + nz * gz) / (steep * g);
    // A narrow fold is a shallow one, or its side would be a dark hole in the grass.
    const half = (0.18 * 31 * q) / steep;
    return (
      Math.min(2.1, 0.3 * half) *
      smooth(0.05, 0.24, g) *
      smooth(0.9, 0.35, Math.abs(along)) *
      smooth(0.18, 0, Math.abs(n))
    );
  };
  // What rain and beasts have made of the hills, so that no slope runs long and round: folds that run down them and soft terraces along them. Neither is close to where people live.
  return (x, z) => {
    const quiet = calm?.near(x, z) ?? 0;
    const h = formed(x, z, quiet);
    const free = 1 - smooth(0.25, 0.9, calm?.feet(x, z) ?? 0);
    if (free <= 0) return h;
    const fold = foldAt(x, z, h, quiet);
    const rise = 3.1;
    const t = (h + 1.6 * (noise(x / 23 + 9, z / 23 + o) - 0.5)) / rise;
    const f = t - Math.floor(t);
    sheet.aim(x, z);
    const near = sheet.read(toWater);
    const tread =
      0.9 *
      rise *
      (smooth(0.08, 0.92, f) - f) *
      smooth(0.36, 0.54, noise(x / 62 + o, z / 62 + 33)) *
      smooth(2, 20, near);
    return (
      h + free * Math.min(1, wide / 300) * (tread - fold * smooth(6, 26, near))
    );
  };
}
