// The broad shape of the land: how high each region stands, the lake and ponds,
// and the brooks that drain to them. Nothing here knows where a home will stand,
// so homes can be drawn to the water.

import { clamp, smooth } from "@gaia/numbers";
import { pastTheEdge } from "./ground/index.ts";
import { RISE, type RegionChosen } from "./character.ts";
import {
  type Divided,
  LAKE,
  type Plot,
  type RegionDir,
  cellAt,
  fixedIn,
  openId,
  pointOf,
} from "./divide.ts";
import { byText, cents, mostOf, sumOf } from "./numbers.ts";
import {
  Least,
  distances,
  eachAround,
  isIn,
  meander,
  nearestOn,
  smoothLine,
  softened,
  wander,
} from "./raster.ts";
import type { Memory } from "./memory.ts";
import type { OutskirtsChosen } from "./outskirts.ts";
import type { Seeds } from "./seeds.ts";
import type { Point, Stream, Water } from "./world.ts";

export interface Relief {
  /** The broad height of each cell. */
  readonly base: Float64Array;
  readonly waters: readonly Water[];
  readonly streams: readonly Stream[];
  /** Meters from each cell to the nearest water. */
  readonly toWater: Float64Array;
}

/** How high the land of a world rises, against one of ordinary size. A small world has hills to match, or it would be all slope; a broad country climbs higher so distant ridges still read across the sky. */
export const tallnessOf = (size: number): number =>
  size < 300
    ? (0.85 * size) / 300
    : clamp(0.85 * (size / 300) ** 0.65, 0.85, 2.5);

/** Averages each reach along a shore with those beside it. */
const evened = (reach: readonly number[]): number[] => {
  const n = reach.length;
  return reach.map(
    (r, k) =>
      ((reach[(k + n - 1) % n] as number) +
        2 * r +
        (reach[(k + 1) % n] as number)) /
      4,
  );
};

/** How a shore lies in its plot: how far inside, and the widest it may be. */
interface ShoreRule {
  readonly inset: number;
  readonly most: number;
  readonly seed: number;
}

type Outline = Pick<Water, "at" | "radius" | "shore">;

/** How far a plot runs from a point in one direction. */
function runOf(
  d: Divided,
  plot: number,
  [cx, cz]: Point,
  angle: number,
  { inset, most }: ShoreRule,
): number {
  // The shore keeps to whole strides, so a border that shifts by a meter does not shift it, and with it the height of all the land that rises from it.
  const stride = most > 100 ? 6 : 3;
  const whole = (r: number): number => Math.round(r / stride) * stride;
  for (let r = d.step; ; r += d.step / 2) {
    const x = cx + Math.cos(angle) * r;
    const z = cz + Math.sin(angle) * r;
    const q = cellAt(d, x, z);
    if (q < 0 || d.plot[q] !== plot) {
      return Math.min(most, Math.max(2.5, whole(r - inset)));
    }
    if (pastTheEdge(d, x, z) > -16) return Math.max(2.5, whole(r));
  }
}

/** Draws a smooth shore just inside a plot: how far the plot runs in each direction, evened out, with small coves. */
function shoreIn(d: Divided, plot: number, rule: ShoreRule): Outline {
  const { cells } = d.plots[plot] as Plot;
  const rays = clamp(
    Math.round((2 * Math.sqrt(cells.length * Math.PI) * d.step) / 3.5),
    48,
    180,
  );
  const edge = distances(
    d.n,
    d.step,
    (q) => d.plot[q] !== plot || pastTheEdge(d, ...pointOf(d, q)) > -12,
  );
  const deepest = mostOf(fixedIn(d, cells, 10), (q) =>
    Math.round((edge[q] as number) / 3),
  );
  const at = pointOf(d, deepest);
  const angleOf = (k: number): number => (k / rays) * Math.PI * 2;
  let reach = Array.from({ length: rays }, (_, k) =>
    runOf(d, plot, at, angleOf(k), rule),
  );
  for (let t = 0; t < rays / 5; t++) reach = evened(reach);
  // Coves and points come in two sizes, set against the water's own width.
  const wide = sumOf(reach, (r) => r) / rays;
  const cove = Math.max(5, wide / 3);
  const onRay = (k: number, r: number): Point => [
    at[0] + Math.cos(angleOf(k)) * r,
    at[1] + Math.sin(angleOf(k)) * r,
  ];
  reach = reach.map((r, k) => {
    const [x, z] = onRay(k, r);
    const deep =
      0.9 * cove * wander(rule.seed, x / cove, z / cove) +
      0.5 * cove * wander(rule.seed + 1, (2.6 * x) / cove, (2.6 * z) / cove);
    return Math.max(2, r - Math.min(0.42 * r, deep));
  });
  for (let t = 0; t < 2; t++) reach = evened(reach);
  const shore = reach.map((r, k): Point => {
    const [x, z] = onRay(k, r);
    return [cents(x), cents(z)];
  });
  const radius = Math.max(
    ...shore.map(([x, z]) => Math.hypot(x - at[0], z - at[1])),
  );
  return { at, radius, shore };
}

/** What the steps of making a relief share. */
interface Country {
  readonly d: Divided;
  readonly chosen: readonly RegionChosen[];
  readonly seeds: Seeds;
  readonly seed: number;
  readonly plotOf: ReadonlyMap<string, number>;
  readonly lake: Water;
  readonly inLake: Uint8Array;
  readonly toLake: Float64Array;
}

const isLand = (d: Divided, q: number): boolean => (d.plot[q] as number) >= 0;

function broadHeights({
  d,
  chosen,
  seed,
  lake,
  inLake,
  toLake,
}: Country): Float64Array {
  const tall = tallnessOf(d.drawn);
  const riseOf = (region: number): number =>
    region < 0 ? 0 : RISE[(chosen[region] as RegionChosen).landform] * tall;
  const broad = softened(
    d.n,
    Float64Array.from(d.region, riseOf),
    (q) => isLand(d, q),
    Math.max(1, Math.round((13 + 10 * Math.max(0, tall - 1)) / d.step)),
  );
  // The land climbs from a round lake as wide as they mostly are in a world of this size, and not from every cove. So a cove that shifts by a stride only changes the height of its own bank.
  const wide = 0.15 * Math.min(1400, d.drawn);
  return broad.map((h, q) => {
    if (inLake[q] === 1) return 0;
    const [x, z] = pointOf(d, q);
    const away = Math.max(0, Math.hypot(x - lake.at[0], z - lake.at[1]) - wide);
    const bank = smooth(0, 36, toLake[q] as number);
    const ease = smooth(0, 90, away) * bank;
    return (
      0.5 +
      h * ease +
      0.028 * Math.min(600, away) * bank * tall +
      1.6 * ease * (wander(seed, x / 60, z / 60) - 0.5)
    );
  });
}

/** Levels the land in `base` round a pond. */
function levelRound(d: Divided, pond: Water, base: Float64Array): void {
  for (let q = 0; q < base.length; q++) {
    const [x, z] = pointOf(d, q);
    const out = Math.hypot(x - pond.at[0], z - pond.at[1]) - pond.radius;
    if (!isLand(d, q) || out >= 14) continue;
    const t = Math.max(0, out) / 14;
    base[q] =
      (base[q] as number) * t * t * (3 - 2 * t) +
      (pond.level + 0.3) * (1 - t * t * (3 - 2 * t));
  }
}

const POND_SCALE: Readonly<Record<OutskirtsChosen["waters"], number>> = {
  spare: 0.85,
  balanced: 1,
  abundant: 1.2,
};

/** Lays a pond in the open ground of a region that chose one, and levels the land in `base` around it. */
function layPond(
  { d, chosen, seeds, plotOf }: Country,
  { key, index }: RegionDir,
  base: Float64Array,
  waters: OutskirtsChosen["waters"],
): Water | null {
  const { water } = chosen[index] as RegionChosen;
  if (water !== "pool" && water !== "marsh") return null;
  const plot = plotOf.get(openId(key));
  if (plot === undefined) return null;
  const { cells } = d.plots[plot] as Plot;
  if (cells.length < 12) return null;
  const scale = clamp(d.drawn / 450, 1, 2.2) * POND_SCALE[waters];
  const outline = shoreIn(d, plot, {
    inset: 5,
    most: Math.round((water === "pool" ? 13 : 20) * scale),
    seed: seeds(openId(key)),
  });
  const wet = cells.filter((q) => isIn(outline, ...pointOf(d, q)));
  if (wet.length === 0) return null;
  const pond = {
    region: index,
    level: Math.max(0.4, Math.min(...wet.map((q) => base[q] as number)) - 0.3),
    depth: water === "pool" ? 2.6 : 0.7,
    ...outline,
  };
  levelRound(d, pond, base);
  return pond;
}

/** Meters from each cell to the nearest border between two regions. */
function toBorders({ n, step, region }: Divided): Float64Array {
  const isOther = (q: number, p: number): boolean => {
    const beside = region[p] as number;
    return beside >= 0 && beside !== region[q];
  };
  return distances(
    n,
    step,
    (q) =>
      (region[q] as number) >= 0 &&
      (((q % n) + 1 < n && isOther(q, q + 1)) ||
        (q + n < n * n && isOther(q, q + n))),
  );
}

/** The way water takes from every cell to the lake. */
interface Drainage {
  readonly cost: Float64Array;
  /** The next cell on the way down, or -1. */
  readonly down: Int32Array;
  readonly border: Float64Array;
  readonly isLot: (q: number) => boolean;
}

/** Grows one least-cost tree outward from the lake. Every brook follows it down, so brooks meet as real ones do. */
function drainageOf(
  { d, seed, inLake }: Country,
  base: Float64Array,
): Drainage {
  const { n, step } = d;
  const border = toBorders(d);
  const lots = new Set(
    d.plots.flatMap((p, i) => (p.id.startsWith("lot:") ? [i] : [])),
  );
  const isLot = (q: number): boolean => lots.has(d.plot[q] as number);
  const cost = new Float64Array(n * n).fill(Infinity);
  const down = new Int32Array(n * n).fill(-1);
  const queue = new Least();
  for (let q = 0; q < n * n; q++) {
    if (inLake[q] !== 1) continue;
    cost[q] = 0;
    queue.push(0, q);
  }
  const strideOver = (p: number): number => {
    const [x, z] = pointOf(d, p);
    const wild = wander(seed + 7, x / 26, z / 26);
    return (
      0.5 +
      2.6 * wild * wild +
      Math.min(2, (border[p] as number) / 16) +
      (isLot(p) ? 14 : 0) +
      (pastTheEdge(d, x, z) > -24 ? 5 : 0)
    );
  };
  while (queue.size > 0) {
    const [c, q] = queue.pop();
    if (c > (cost[q] as number)) continue;
    eachAround(n, q, (p, far) => {
      if (!isLand(d, p) || inLake[p] === 1) return;
      const climb = Math.max(0, (base[q] as number) - (base[p] as number));
      const next = c + far * step * strideOver(p) + 9 * climb;
      if (next >= (cost[p] as number)) return;
      cost[p] = next;
      down[p] = q;
      queue.push(next, p);
    });
  }
  return { cost, down, border, isLot };
}

/** The regions a brook rises in. A world with no brook of its own still drains: its highest region feeds the lake. */
function brooksIn({ d, chosen }: Country): RegionDir[] {
  const own = d.regions
    .filter((r) => (chosen[r.index] as RegionChosen).water === "brook")
    .toSorted((a, b) => byText(a.key, b.key));
  return own.length > 0
    ? own
    : [
        mostOf(
          d.regions,
          (r) => RISE[(chosen[r.index] as RegionChosen).landform],
        ),
      ];
}

/** The cell each brook rises from, by region. */
function springsOf(
  { d, seed, toLake }: Country,
  base: Float64Array,
  { cost, border, isLot }: Drainage,
  brooks: readonly RegionDir[],
): ReadonlyMap<number, number> {
  const rising = new Set(brooks.map((r) => r.index));
  const springs = new Map<number, number>();
  const worthOf = (p: number): number =>
    Math.round(
      ((base[p] as number) * 3 +
        Math.min(260, toLake[p] as number) * 0.12 -
        (border[p] as number) * 0.15) /
        6,
    ) *
      6 +
    wander(seed, ...pointOf(d, p));
  const canRise = (q: number): boolean =>
    rising.has(d.region[q] as number) &&
    cost[q] !== Infinity &&
    (toLake[q] as number) >= 60 &&
    !isLot(q) &&
    pastTheEdge(d, ...pointOf(d, q)) <= -20;
  const all = Array.from(d.region, (_, q) => q);
  for (const q of fixedIn(d, all, 24)) {
    if (!canRise(q)) continue;
    const region = d.region[q] as number;
    const had = springs.get(region);
    if (had === undefined || worthOf(q) > worthOf(had)) springs.set(region, q);
  }
  return springs;
}

/** A brook while others may still join it. */
interface Running {
  points: Point[];
  half: number[];
  surface: number[];
  joins: number;
}

/** The cells a brook runs over, down to still water or to the brook it joins. */
function courseFrom(
  spring: number,
  down: Int32Array,
  inLake: Uint8Array,
  owner: Int32Array,
): { readonly path: number[]; readonly joins: number } {
  const path: number[] = [];
  for (let q = spring; q >= 0; q = down[q] as number) {
    path.push(q);
    if (inLake[q] === 1) break;
    const joins = owner[q] as number;
    if (joins >= 0) return { path, joins };
  }
  return { path, joins: -1 };
}

/** The height of a brook's water at each point. It never rises, holds level over a pond, and ends at `last`. */
function surfaceOf(
  d: Divided,
  base: Float64Array,
  waters: readonly Water[],
  line: readonly Point[],
  last: number,
): number[] {
  const cellOf = (v: number): number =>
    Math.min(d.n - 1, Math.floor((v - d.min) / d.step));
  let high = Infinity;
  const surface = line.map(([x, z]) => {
    const pond = waters.find((w) => w.level > 0 && isIn(w, x, z));
    const here = base[cellOf(z) * d.n + cellOf(x)] as number;
    high = Math.max(last, Math.min(high, pond?.level ?? here - 0.55));
    return high;
  });
  surface[surface.length - 1] = last;
  // Even out the fall, so it runs in riffles and not in one step. Averaging a falling line keeps it falling.
  let even = surface;
  for (let t = 0; t < 6; t++) {
    even = even.map((h, i, all) => {
      const before = all[i - 1];
      const after = all[i + 1];
      return before === undefined || after === undefined
        ? h
        : (before + 2 * h + after) / 4;
    });
  }
  return even.map(cents);
}

function streamsOf(
  country: Country,
  base: Float64Array,
  waters: readonly Water[],
): Stream[] {
  const { d, seeds, seed, inLake } = country;
  const drainage = drainageOf(country, base);
  const brooks = brooksIn(country);
  const springs = springsOf(country, base, drainage, brooks);
  const streams: Running[] = [];
  const owner = new Int32Array(d.n * d.n).fill(-1);
  for (const { index, key } of brooks) {
    const spring = springs.get(index);
    if (spring === undefined) continue;
    const { path, joins } = courseFrom(spring, drainage.down, inLake, owner);
    if (path.length * d.step < 35) continue;
    const id = streams.length;
    for (const p of path) if ((owner[p] as number) < 0) owner[p] = id;
    const swing = { sway: 6.5, wave: 26, seed: seeds(`brook:${key}`) };
    const line = meander(
      smoothLine(
        path.map((p) => pointOf(d, p)),
        8,
        3.2,
      ),
      3.2,
      swing,
    );
    let last = 0;
    const main = streams[joins];
    if (main !== undefined) {
      const k = nearestOn(main.points, line.at(-1) as Point);
      line[line.length - 1] = main.points[k] as Point;
      last = main.surface[k] as number;
      main.half = main.half.map((half, i) =>
        i < k ? half : Math.min(3.4, half + 0.45),
      );
    }
    streams.push({
      points: line,
      half: line.map(
        (_, i) =>
          0.7 +
          0.9 * Math.sqrt((i * 3.2) / 260) +
          0.25 * wander(seed + 3, i / 5, id),
      ),
      surface: surfaceOf(d, base, waters, line, last),
      joins,
    });
  }
  return streams;
}

function lakeIn(d: Divided, plot: number, seed: number): Water {
  const shaped = shoreIn(d, plot, { inset: 4, most: 1e4, seed });
  return {
    region: 0,
    level: 0,
    depth: Math.min(7, 2 + shaped.radius / 14),
    ...shaped,
  };
}

export function reliefOf(
  d: Divided,
  chosen: readonly RegionChosen[],
  seeds: Seeds,
  had?: Pick<Memory, "waters" | "streams" | "regions">,
  waterMood: OutskirtsChosen["waters"] = "balanced",
): Relief {
  const { n, step } = d;
  const seed = seeds("relief");
  const plotOf = new Map(d.plots.map((p, i) => [p.id, i]));
  const lake = had?.waters[0] ?? lakeIn(d, plotOf.get(LAKE) as number, seed);
  const inLake = Uint8Array.from(d.plot, (plot, q) =>
    plot >= 0 && isIn(lake, ...pointOf(d, q)) ? 1 : 0,
  );
  const toLake = distances(n, step, (q) => inLake[q] === 1);
  const country = { d, chosen, seeds, seed, plotOf, lake, inLake, toLake };
  const base = broadHeights(country);
  const ponds = d.regions.flatMap((r) => {
    if (had?.regions[r.index] === undefined) {
      return layPond(country, r, base, waterMood) ?? [];
    }
    const pond = had.waters.slice(1).find((w) => w.region === r.index);
    if (pond === undefined) return [];
    levelRound(d, pond, base);
    return [pond];
  });
  const waters = [lake, ...ponds];
  const streams = had?.streams ?? streamsOf(country, base, waters);
  const wet = Uint8Array.from(d.plot, (_, q) =>
    waters.some((w) => isIn(w, ...pointOf(d, q))) ? 1 : 0,
  );
  for (const [x, z] of streams.flatMap((s) => s.points)) {
    const q = cellAt(d, x, z);
    if (q >= 0) wet[q] = 1;
  }
  return {
    base,
    waters,
    streams,
    toWater: distances(n, step, (q) => wet[q] === 1),
  };
}

/** Maximum meters from a lake/pond shore or wide brook for waterfront structures. */
export const WATERFRONT_REACH = 3.5;
/** Minimum brook half-width in meters to host a waterfront structure. */
export const WIDE_BROOK_HALF = 1.8;

/** Nearest qualifying shoreline (lake/pond shore or wide brook) from a point. */
export interface ShoreHit {
  /** Meters to the nearest lake/pond shore point or wide-brook centerline point. */
  readonly distance: number;
  /** Nearest water shoreline point, used to orient waterfront structures toward the water. */
  readonly wx: number;
  readonly wz: number;
  /** Whether the point lies inside any lake, pond, or brook channel. */
  readonly inWater: boolean;
}

/** Measures shoreline proximity and water-facing direction from `(x, z)` to lakes, ponds, or wide brooks (`half >= 1.8m`). */
export function shoreProximity(
  relief: Pick<Relief, "waters" | "streams">,
  x: number,
  z: number,
): ShoreHit {
  let distance = Infinity;
  let wx = x;
  let wz = z;
  let inWater = false;
  for (const water of relief.waters) {
    if (isIn(water, x, z)) inWater = true;
    for (const [sx, sz] of water.shore) {
      const d = Math.hypot(x - sx, z - sz);
      if (d < distance) {
        distance = d;
        wx = sx;
        wz = sz;
      }
    }
  }
  for (const stream of relief.streams) {
    for (let i = 0; i < stream.points.length; i++) {
      const [px, pz] = stream.points[i] as Point;
      const half = stream.half[i] as number;
      const dc = Math.hypot(x - px, z - pz);
      if (dc < half + 0.25) inWater = true;
      if (half < WIDE_BROOK_HALF) continue;
      if (dc < distance) {
        distance = dc;
        wx = px;
        wz = pz;
      }
    }
  }
  return { distance, wx, wz, inWater };
}
