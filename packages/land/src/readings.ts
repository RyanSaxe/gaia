// What a piece of the ground is made from, as plain data. A piece notes which of these
// it has read (`Notes`), and it can be used again where all of them say the same.
// Every table of a measured land that is read while a piece is painted has to be told of
// here, or a piece would stay as it was when that table changes.

import {
  type Files,
  type Placed,
  PATCH,
  type Read,
  drawerIn,
  cellPlace,
  stretchOf,
} from "@gaia/plan";
import type { MeasuredLand } from "./held.ts";
import { isHouse } from "./care.ts";
import { calmCells } from "./relief/calm.ts";
import { floorFiles } from "./relief/floors.ts";
import { treadAt } from "./relief/treads.ts";
import { waterThingAt } from "./relief/waterside.ts";
import { yardNumber } from "./yards/packed.ts";

/** A square raster round the middle of the land. Its first cell begins at `min`. */
interface Raster {
  readonly n: number;
  readonly step: number;
  readonly min: number;
  readonly tables: readonly ArrayLike<number>[];
}

/** Cells past a patch that a point in it is read from. */
const BESIDE = 3;

const clampTo = (n: number, i: number): number =>
  Math.min(n - 1, Math.max(0, i));

/** The numbers of all tables of a raster over a patch, and a few cells past it. */
function cellsOver(
  { n, step, min, tables }: Raster,
  a: number,
  b: number,
): Float64Array {
  const first = (at: number): number =>
    Math.floor((at * PATCH - min) / step) - BESIDE;
  const [i0, j0] = [first(a), first(b)];
  const across = Math.ceil(PATCH / step) + 2 * BESIDE + 1;
  const numbers = new Float64Array(across * across * tables.length);
  let at = 0;
  for (const table of tables) {
    for (let j = j0; j < j0 + across; j++) {
      const row = clampTo(n, j) * n;
      for (let i = i0; i < i0 + across; i++) {
        numbers[at++] = table[row + clampTo(n, i)] as number;
      }
    }
  }
  return numbers;
}

/** Everything in the drawers over a patch, drawer by drawer, since what lies in one is added up in its order. */
function filedOver(
  files: Files,
  a: number,
  b: number,
  told: (things: Int32Array) => unknown,
): unknown[] {
  const { size, starts, things } = files;
  const from = (at: number): number => Math.floor((at * PATCH) / size);
  const to = (at: number): number =>
    Math.floor(((at + 1) * PATCH - 1e-6) / size);
  const out: unknown[] = [];
  for (let row = from(b); row <= to(b); row++) {
    for (let column = from(a); column <= to(a); column++) {
      const drawer = drawerIn(files, column, row);
      const own = things.subarray(starts[drawer], starts[drawer + 1]);
      out.push(told(own));
    }
  }
  return out;
}

const each =
  (one: (thing: number) => unknown) =>
  (things: Int32Array): unknown =>
    Array.from(things, one);

/** What the ground hears of a thing that stands on it. The rest of its code may change without the ground being another one. */
const standing = (thing: Placed): readonly unknown[] => [
  thing.x,
  thing.z,
  thing.turn,
  thing.foot,
  thing.reach,
  thing.seat,
  thing.entity.quality,
];

export interface Readings {
  /** What every piece is made from. A change of it changes the whole ground. */
  readonly all: unknown;
  /** What lies behind a note. */
  readonly of: (what: Read, number: number) => unknown;
}

/** `land` is one that makes no notes. */
export function readingsOf(land: MeasuredLand): Readings {
  const { plan, held } = land;
  const { seed, size, drawn, regions, placed, ground } = plan;
  const { rasters, palettes, calm, care, floors, speakers } = held;
  const { tracks, treads, waterside, wild, yardFiles, yards } = held;
  const { region, base, toWater, landforms } = rasters;
  const { n, step, min } = ground.grid;
  const grids: readonly Raster[] = [
    {
      n,
      step,
      min,
      tables: [
        region,
        base,
        toWater,
        ...landforms.map(({ share }) => share),
        palettes.toHouses,
        ...palettes.shares.flatMap(({ wide, broad }) => [wide, broad]),
      ],
    },
    { ...calmCells(plan), tables: [calm.near, calm.feet] },
    {
      n: care.n,
      step: care.span / care.first,
      min: (-care.span / 2) * (care.n / care.first),
      tables: [care.quality],
    },
  ];
  const houses = placed.filter(isHouse);
  const floorsBy = floorFiles(floors);
  const isInOrchard = ({ x, z }: Placed): boolean =>
    regions[land.regions(x, z).a]?.palette === "orchard";
  const speaker = (i: number): unknown => {
    const place = ground.places[i];
    if (place !== undefined) {
      return [place.gathering, place.x, place.z, place.radius];
    }
    const thing = placed[i - ground.places.length] as Placed;
    return [
      ...standing(thing),
      thing.stature,
      thing.stature === "crown" && isInOrchard(thing),
    ];
  };
  const yardAt = new Map(
    yards.places.map((place, i) => [yardNumber(place), i]),
  );
  const patch = (number: number): unknown => {
    const [a, b] = cellPlace(number);
    const filed = (
      files: Files,
      told: (things: Int32Array) => unknown,
    ): unknown => filedOver(files, a, b, told);
    return [
      grids.map((grid) => cellsOver(grid, a, b)),
      filed(
        floorsBy,
        each((i) => floors[i]),
      ),
      filed(
        treads.files,
        each((i) => treadAt(treads, i)),
      ),
      filed(
        waterside.files,
        each((i) => waterThingAt(waterside, i)),
      ),
      filed(
        care.houses,
        each((i) => standing(houses[i] as Placed)),
      ),
      filed(speakers, each(speaker)),
      filed(
        yardFiles,
        each((i) => yards.places[i]?.id),
      ),
      // There are hundreds of these in a drawer.
      filed(tracks.near, (things) => [
        things.map((i) => tracks.pieces.way[i] as number),
        things.map((i) => tracks.pieces.end[i] as number),
      ]),
    ];
  };
  const way = (id: number): unknown => {
    const [from, to] = [tracks.starts[id], tracks.starts[id + 1]];
    return [
      tracks.half[id],
      tracks.stepping[id],
      tracks.x.subarray(from, to),
      tracks.z.subarray(from, to),
    ];
  };
  const yard = (number: number): unknown => {
    const i = yardAt.get(number);
    if (i === undefined) return undefined;
    const own = yards.numbers.subarray(yards.starts[i], yards.starts[i + 1]);
    return [yards.places[i], own];
  };
  const square = (number: number): unknown => {
    const [i, j] = cellPlace(number);
    return land.laid(i, j);
  };
  return {
    all: {
      seed,
      size,
      drawn,
      grid: { n, step, min },
      regions: regions.map(({ chosen, palette }) => ({ chosen, palette })),
      landforms: landforms.map(({ name }) => name),
      palettes: palettes.shares.map(({ name }) => name),
      waters: ground.waters,
      streams: ground.streams,
      crossings: [ground.crossings, tracks.crossings],
    },
    of: (what, number): unknown => {
      switch (what) {
        case "patch":
          return patch(number);
        case "rim":
          // Where no sea is, the land lies open over the lowest stretch of the whole rim.
          return [wild.rim[number], land.wild.open];
        case "hill":
          return stretchOf(wild.hill, number);
        case "square":
          return square(number);
        case "way":
          return way(number);
        case "yard":
          return yard(number);
        default:
          return what satisfies never;
      }
    },
  };
}
