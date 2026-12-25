// The finished shape of the land before anything stands on it, so that a home is
// set where its front really looks out and never into a bank.
//
// Order: the broad heights of the plan, each region's landform, folds and
// terraces, the passage into the wild, brooks and still water.

import { clamp, lerp, noise, smooth, streamOf } from "@gaia/numbers";
import { pastTheEdge } from "@gaia/terrain";
import type { RegionChosen } from "../character.ts";
import type { Divided } from "../divide.ts";
import type { Field } from "../facing.ts";
import { byText } from "../numbers.ts";
import { distances } from "../raster.ts";
import { type Relief, tallnessOf } from "../waters.ts";
import type { Stream, Water } from "../world.ts";
import { type Reach, brooksOf } from "./brooks.ts";
import { FORMS } from "./forms.ts";
import { REACHES, type Run, brimOf, brinksOf, runningOf } from "./running.ts";
import { type Cells, Sheet, carriedOut, softly } from "./sheet.ts";
import { RIM, type Shore, shoresOf } from "./still.ts";
import { wildOf } from "./wild.ts";

/** The heights of the plan are drawn for a map. Walked at eye height they are twice too steep, so every height keeps this share of itself, water and earth alike, and nothing that ran downhill stops doing so. */
const EASE = 0.52;

const loweredStream = (s: Stream): Stream => ({
  ...s,
  surface: s.surface.map((h) => h * EASE),
});
const loweredWater = (w: Water): Water => ({ ...w, level: w.level * EASE });

/** Meters from each cell to the nearest water. */
function toWaterOf(
  { n, step, min }: Cells,
  brooks: readonly (readonly Reach[])[],
  waters: readonly Water[],
): Float64Array {
  const wet = new Uint8Array(n * n);
  const mark = (x: number, z: number): void => {
    const i = Math.floor((x - min) / step);
    const j = Math.floor((z - min) / step);
    if (i >= 0 && j >= 0 && i < n && j < n) wet[j * n + i] = 1;
  };
  for (const { x, z } of brooks.flat()) mark(x, z);
  for (const { shore, at } of waters) {
    for (const [x, z] of shore) mark(x, z);
    mark(...at);
  }
  return distances(n, step, (q) => wet[q] === 1);
}

/** The land as it would lie without any water in it, if it went on for ever. */
function dryOf(
  cells: Cells & { readonly size: number },
  region: Int16Array,
  base: Float64Array,
  toWater: Float64Array,
  chosen: readonly RegionChosen[],
  o: number,
): Field {
  const { size } = cells;
  const tall = tallnessOf(size);
  const sheet = new Sheet(cells);
  const landforms = [...new Set(chosen.map((c) => c.landform))]
    .toSorted(byText)
    .map((name) => ({
      form: FORMS[name],
      in: softly(
        cells,
        (q) => chosen[region[q] as number]?.landform === name,
        9,
      ),
    }));

  const baseAt = (x: number, z: number): number => {
    sheet.aim(x, z);
    return sheet.read(base);
  };
  /** The broad heights with the landforms on them. */
  const formed: Field = (x, z) => {
    const east = baseAt(x + 4, z);
    const south = baseAt(x, z + 4);
    const b = baseAt(x, z);
    const slope = Math.hypot(east - b, south - b) / 4;
    let gentle = 0;
    let crag = 0;
    let all = 0;
    for (const { form, in: raster } of landforms) {
      const share = sheet.read(raster);
      if (share < 0.01) continue;
      all += share;
      const by = form({ x: x + o, z, base: b, slope, share, tall });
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
  const foldAt = (x: number, z: number, h: number): number => {
    const u = x / 31 + o;
    const v = z / 31 + 17;
    const bent = 0.5 * (noise(x / 9 + 4, z / 9 + o) - 0.5);
    const n = noise(u + bent, v - bent) - 0.5;
    if (Math.abs(n) >= 0.18) return 0;
    const gx = (formed(x + 3, z) - h) / 3;
    const gz = (formed(x, z + 3) - h) / 3;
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
  // What rain and beasts have made of the hills, so that no slope runs long and round: folds that run down them and soft terraces along them.
  return (x, z) => {
    const h = formed(x, z);
    const fold = foldAt(x, z, h);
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
    return h + Math.min(1, size / 300) * (tread - fold * smooth(6, 26, near));
  };
}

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

/** Beside water its banks stand over it, or its sheet would lie out over the grass. */
function heldIn(run: Run, { water, d }: Shore, ground: number): number {
  let h = ground;
  if (run.d > 0 && run.d < 18) h = brimmed(h, run.brim, run.d);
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

/** Meters above the lake at any point of the land, or NaN past its edge. */
export function landOf(
  d: Divided,
  chosen: readonly RegionChosen[],
  relief: Relief,
  seed: number,
): Field {
  const { n, step, min, size } = d;
  const o = streamOf(`${seed}/land`).range(0, 900);
  const waters = relief.waters.map(loweredWater);
  const brooks = brooksOf(relief.streams.map(loweredStream), seed);
  const region = Int16Array.from(d.region);
  const base = relief.base.map((h) => h * EASE);
  carriedOut(n, region, base);
  const toWater = toWaterOf(d, brooks, waters);
  const dry = wildOf(
    { size, edge: (x, z) => pastTheEdge({ size }, x, z) },
    dryOf(d, region, base, toWater, chosen, o),
    waters[0] as Water,
    seed,
  );
  const running = runningOf(brooks, o);
  const shores = shoresOf(waters);
  const brinks = brinksOf(brooks);

  const heightAt: Field = (x, z) => {
    const run = running(x, z);
    const shore = shores(x, z);
    const temper = noise(x / 21 + o, z / 21 + 60);
    const wetted = (h: number): number =>
      byStill(
        shore,
        shore.water === waters[0],
        run,
        temper,
        byBrook(run, temper, h),
      );
    const h = heldIn(run, shore, wetted(dry(x, z)));
    // In the water nothing beside it draws the bed down, or there would be a step of earth right at the waterline. Under a fall it is scoured out.
    const bedded =
      run.d < 0
        ? Math.max(
            Math.min(h, run.level + bed(-run.d, 0.3, slantOf(run))),
            wetted(run.level),
          ) -
          0.6 * smooth(0.5, 0.95, run.rush) * smooth(0, 0.5, -run.d)
        : h;
    return Math.min(bedded, brinks(x, z));
  };

  // Each point is read at the middle of its cell, when it is first asked for.
  const known = new Float64Array(n * n).fill(NaN);
  return (x, z) => {
    const i = Math.floor((x - min) / step);
    const j = Math.floor((z - min) / step);
    const q = j * n + i;
    if (i < 0 || j < 0 || i >= n || j >= n || (d.region[q] as number) < 0) {
      return NaN;
    }
    if (Number.isNaN(known[q])) {
      known[q] = heightAt(min + (i + 0.5) * step, min + (j + 0.5) * step);
    }
    return known[q] as number;
  };
}
