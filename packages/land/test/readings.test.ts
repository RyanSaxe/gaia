import { Parts } from "@gaia/forms";
import {
  type Measured,
  landOf,
  measured,
  paintsOf,
  readingsOf,
  yardNumber,
} from "@gaia/land";
import {
  type Files,
  Notebook,
  PATCH,
  type Read,
  cellNumber,
  cellPlace,
} from "@gaia/plan";
import { beforeAll, describe, expect, it } from "vitest";
import { planOf } from "./world.ts";

/** Laying out a world and its ground takes some seconds, and many times that on a busy machine. */
const SLOW = 120_000;

type Notes = Readonly<Record<Read, ReadonlySet<number>>>;
type Paints = ReturnType<typeof paintsOf>;
type Piece = (paints: Paints) => unknown;

const plan = planOf(60);
const held = measured(plan);
const { step } = plan.ground.grid;

/** Paints one piece of a land that starts with nothing remembered, and says what it was made from. */
function painted(
  own: Measured,
  piece: Piece,
): { readonly text: string; readonly notes: Notes } {
  const notebook = new Notebook();
  const paints = paintsOf(landOf(plan, own, notebook), new Parts());
  const notes = {
    patch: new Set<number>(),
    rim: new Set<number>(),
    hill: new Set<number>(),
    square: new Set<number>(),
    way: new Set<number>(),
    yard: new Set<number>(),
  };
  const made = notebook.of(
    (of, number) => void notes[of].add(number),
    () => piece(paints),
  );
  return { text: JSON.stringify(made), notes };
}

/** Whether a place lies in a patch that was read, or so few meters beside one that it was read with it. */
const nearNoted =
  (notes: Notes, beside: number) =>
  (x: number, z: number): boolean =>
    Array.from(notes.patch, cellPlace).some(
      ([a, b]) =>
        x > a * PATCH - beside &&
        x < (a + 1) * PATCH + beside &&
        z > b * PATCH - beside &&
        z < (b + 1) * PATCH + beside,
    );

/** Cells of a raster that are read with a patch on every side of it. */
const BESIDE = 4;

/** The same table with nothing left of it where nobody has read. */
function spoiled<T extends Float64Array | Float32Array>(
  table: T,
  cell: number,
  notes: Notes,
): T {
  const n = Math.sqrt(table.length);
  const isKept = nearNoted(notes, BESIDE * cell);
  const middle = (i: number): number => (i + 0.5 - n / 2) * cell;
  return table.map((v: number, k: number) =>
    isKept(middle(k % n), middle(Math.floor(k / n))) ? v : NaN,
  ) as T;
}

/** A measured land of which only what the notes tell of is left. */
function leftOf(notes: Notes): Measured {
  const raster = (table: Float64Array): Float64Array =>
    spoiled(table, step, notes);
  const isNear = nearNoted(notes, 0);
  const { rasters, palettes, calm, care, tracks, yards, wild } = held;
  const isWay = Float64Array.from(tracks.x, () => NaN);
  const samples = (of: Float64Array): Float64Array => {
    const own = isWay.slice();
    for (const id of notes.way) {
      const [from, to] = [tracks.starts[id], tracks.starts[id + 1]];
      own.set(of.subarray(from, to), from);
    }
    return own;
  };
  return {
    ...held,
    rasters: {
      ...rasters,
      base: raster(rasters.base),
      toWater: raster(rasters.toWater),
      landforms: rasters.landforms.map(({ name, share }) => ({
        name,
        share: raster(share),
      })),
    },
    palettes: {
      toHouses: raster(palettes.toHouses),
      shares: palettes.shares.map(({ name, wide, broad }) => ({
        name,
        wide: raster(wide),
        broad: raster(broad),
      })),
    },
    calm: {
      near: spoiled(calm.near, 2.5, notes),
      feet: spoiled(calm.feet, 2.5, notes),
    },
    care: {
      ...care,
      quality: spoiled(care.quality, care.span / care.first, notes),
    },
    floors: held.floors.map((floor) =>
      isNear(floor.x, floor.z) || notes.square.size > 0
        ? floor
        : { ...floor, height: NaN },
    ),
    tracks: { ...tracks, x: samples(tracks.x), z: samples(tracks.z) },
    yards:
      notes.yard.size > 0
        ? yards
        : { ...yards, numbers: yards.numbers.map(() => NaN) },
    wild: {
      ...wild,
      rim: Array.from(wild.rim, (h, k) => (notes.rim.has(k) ? h : NaN)),
    },
  };
}

const cover: Piece = ({ cell }) => cell({ x: 16, z: 16, size: 32, detail: 1 });
const yard: Piece = (paints) => paints.yard(held.yards.places[0]?.id ?? "", 0);

describe("what a piece of the ground is made from", () => {
  it.each<readonly [string, Piece]>([
    ["a square of ground", ({ square }): unknown => square(0, 0, 0)],
    ["another one", ({ square }): unknown => square(-1, 0, 0)],
    ["a patch of cover", cover],
    ["a yard", yard],
  ])(
    "is all noted for %s, so nothing else of the land changes it",
    (_, piece) => {
      const { text, notes } = painted(held, piece);
      expect(notes.patch.size + notes.square.size).toBeGreaterThan(0);
      expect(painted(leftOf(notes), piece).text).toBe(text);
    },
    SLOW,
  );
});

/** What the notes of a land say about some patches in its middle and those of a floor and a thing, and all that is told as a whole. */
function told(own: Measured, planned = plan): string[] {
  const { of } = readingsOf(landOf(planned, own));
  const middle = Array.from({ length: 16 }, (_, k) => ({
    x: ((k % 4) - 2) * PATCH,
    z: (Math.floor(k / 4) - 2) * PATCH,
  }));
  const patches = [...middle, held.floors[0], plan.placed[0]].map((place) =>
    cellNumber(
      Math.floor((place?.x ?? 0) / PATCH),
      Math.floor((place?.z ?? 0) / PATCH),
    ),
  );
  return [
    ...patches.map((number) => of("patch", number)),
    ...Array.from(held.wild.rim, (_, k) => of("rim", k)),
    ...Array.from(held.tracks.half, (_, id) => of("way", id)),
    ...held.yards.places.map((place) => of("yard", yardNumber(place))),
    of("square", cellNumber(0, 0)),
  ].map((one) => JSON.stringify(one));
}

/** The table with another number in its middle. */
function other<T extends Float64Array | Float32Array>(table: T): T {
  const own = table.slice() as T;
  const n = Math.sqrt(table.length);
  own[Number.isInteger(n) ? (n / 2 + 0.5) * n : 7] = 0.123;
  return own;
}
const emptied = (files: Files): Files => ({
  ...files,
  starts: files.starts.map(() => 0),
});

describe("what is told of a land", () => {
  const { rasters, palettes, calm, care, floors, treads, tracks } = held;
  const { waterside, wild, yards, squares, speakers, yardFiles } = held;
  /** One change of every table. A new table needs one too, and has to be told of. */
  const changes: Readonly<Record<keyof Measured, Partial<Measured>>> = {
    rasters: { rasters: { ...rasters, base: other(rasters.base) } },
    palettes: { palettes: { ...palettes, toHouses: other(palettes.toHouses) } },
    calm: { calm: { ...calm, near: other(calm.near) } },
    care: { care: { ...care, quality: other(care.quality) } },
    floors: { floors: floors.map((floor) => ({ ...floor, height: 9 })) },
    treads: { treads: { ...treads, files: emptied(treads.files) } },
    tracks: { tracks: { ...tracks, x: other(tracks.x) } },
    waterside: { waterside: { ...waterside, files: emptied(waterside.files) } },
    wild: { wild: { ...wild, rim: Array.from(wild.rim, () => 1) } },
    yards: { yards: { ...yards, numbers: other(yards.numbers) } },
    yardFiles: { yardFiles: emptied(yardFiles) },
    speakers: { speakers: emptied(speakers) },
    squares: {
      squares: { ...squares, heights: squares.heights.map((h) => h + 1) },
    },
  };
  let before: readonly string[] = [];
  beforeAll(() => {
    before = told(held);
  }, SLOW);

  it.each(Object.entries(changes))(
    "changes with its %s",
    (_, changed) => {
      expect(told({ ...held, ...changed })).not.toEqual(before);
    },
    SLOW,
  );

  it(
    "changes with what stands on it, but not with code that changes nothing of that",
    () => {
      const [first, ...rest] = plan.placed;
      if (first === undefined) throw new Error("Nothing stands here.");
      const named = { ...first, entity: { ...first.entity, name: "another" } };
      expect(told(held, { ...plan, placed: [named, ...rest] })).toEqual(before);
      const wider = { ...first, foot: first.foot + 1 };
      const changed = told(held, { ...plan, placed: [wider, ...rest] });
      expect(changed).not.toEqual(before);
    },
    SLOW,
  );
});
