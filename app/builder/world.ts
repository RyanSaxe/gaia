// Which pieces a world is made of, and in which order. Everything goes row by row
// over the land, and a cell is joined for afar as soon as all that stands in it is
// there. So only what one row needs has to be held.

import {
  CHUNK,
  type Footing,
  type Land,
  type LandPlan,
  type Measured,
  type YardPlace,
  landOf,
} from "@gaia/land";
import {
  Box,
  Growing,
  type Look,
  type Stand,
  type Use,
  numbered,
} from "@gaia/pieces";
import { type Placed, buildOf } from "@gaia/plan";
import { type Job, job } from "./pool.ts";
import {
  type BuiltIn,
  CELL,
  type ClumpsRecord,
  type HillsRecord,
  type LandRecord,
  type WaterRecord,
  type WoodsRecord,
  type WorldRecord,
} from "./records.ts";
import type { Afar, CellMade, CellOrder } from "./work/afar.ts";
import type {
  CoverCell,
  CoverMade,
  CoverOrder,
  WoodsOrder,
} from "./work/cover.ts";
import type { ThingMade, ThingOrder } from "./work/form.ts";
import type {
  HillsOrder,
  SquareMade,
  SquareOrder,
  WaterMade,
  WaterOrder,
} from "./work/ground.ts";
import { bytesIn } from "./work/memory.ts";
import { regionPalette } from "./work/palettes.ts";
import type { NewPart } from "./work/site.ts";
import type { Surveyed } from "./work/survey.ts";
import type { YardMade, YardOrder } from "./work/yard.ts";

/** The file that is read before all others: where everything stands, and the parts that all marks point at. */
const FIRST = "first";

/** What every thread is given of a world. */
export interface WorldData {
  readonly plan: LandPlan;
  readonly held: Measured;
}

/** A thing of the plan where it stands. */
export interface Stood {
  readonly thing: Placed;
  readonly footing: Footing;
  readonly stand: Stand;
}

/** Where the records go. */
export interface Files {
  /** Puts a record into a file. `FIRST` and `land` hold what the page reads before it opens, and the others what it reads when a person comes near. */
  readonly put: (record: WorldRecord, file?: string) => Promise<void>;
  /** Says that nothing more goes into these. */
  readonly close: (files: readonly string[]) => Promise<void>;
}

/** Every shared part that a thread has painted. They are numbered in the order in which their first users are taken. */
class Parts {
  readonly #painted = new Map<string, Float32Array>();
  readonly #library = new Growing();

  take(parts: readonly NewPart[]): void {
    for (const [id, numbers] of parts) {
      if (this.#painted.has(id)) continue;
      this.#painted.set(id, numbers);
      this.#library.add(id, numbers);
    }
  }

  /** The parts that are used, as painted. */
  of(uses: readonly Use[]): NewPart[] {
    const ids = new Set(uses.map(({ id }) => id));
    return [...ids].map((id) => [id, this.#painted.get(id) as Float32Array]);
  }

  /** The same record, its parts named by the numbers they have in the world. */
  numbered<Record extends { readonly look: Look }>(record: Record): Record {
    const { placements } = record.look;
    if (placements === undefined) return record;
    const own = numbered(placements, this.#library);
    return { ...record, look: { ...record.look, placements: own } };
  }

  record(): WorldRecord {
    const { marks, heads } = this.#library.library;
    return { type: "parts", marks, heads };
  }
}

/** One build of the plan, held until the last cell it stands in is joined. */
class Build {
  readonly name: string;
  readonly job: Job;
  #left = 0;
  #afar: Afar | undefined;

  constructor(
    name: string,
    { thing, footing }: Stood,
    take: (made: ThingMade) => Promise<void>,
  ) {
    this.name = name;
    this.job = job<ThingMade>({
      order: (): ThingOrder => ({ type: "thing", thing, footing }),
      take: (made) => {
        this.#afar = made.afar;
        return take(made);
      },
    });
  }

  /** Says that one more cell needs it. */
  expect(): void {
    this.#left++;
  }

  /** What a cell needs of it. After the last one it is let go. */
  give(): Afar {
    const afar = this.#afar;
    if (afar === undefined) {
      throw new Error(`${this.name} is asked for before it is there.`);
    }
    if (--this.#left === 0) this.#afar = undefined;
    return afar;
  }
}

/** How much memory the parts of a build take that are read when a person comes near. */
function sizes({
  near,
  clumps,
}: ThingMade): Pick<BuiltIn, "near" | "own" | "fine"> {
  const bytes: { near?: number; own?: number; fine?: number } = {};
  if (near) bytes.near = bytesIn(near);
  for (const { range, ...set } of clumps) {
    if (range !== "coarse") bytes[range] = bytesIn(set);
  }
  return bytes;
}

/** One cell of the land, with all that stands and lies in it. */
class Cell {
  readonly i: number;
  readonly j: number;
  readonly #parts: Parts;
  readonly #files: Files;
  readonly #things: { readonly build: Build; readonly stand: Stand }[] = [];
  readonly #jobs: Job[] = [];
  /** The builds that have something in the files of this cell. */
  readonly filed: BuiltIn[] = [];
  #ground: Use[] = [];

  constructor(i: number, j: number, parts: Parts, files: Files) {
    this.i = i;
    this.j = j;
    this.#parts = parts;
    this.#files = files;
  }

  /** The file of what is read when a person is so near. */
  #file(sort: "near" | "trees" | "fine"): string {
    return `${sort}_${this.i}_${this.j}`;
  }

  /** The build of a thing, which is made in this cell. */
  make(name: string, first: Stood): Build {
    const files = this.#files;
    const fileOf = ({ range }: ClumpsRecord): string | undefined => {
      if (range === "coarse") return undefined;
      return this.#file(range === "own" ? "trees" : "fine");
    };
    const build = new Build(name, first, async (made) => {
      this.#parts.take(made.parts);
      await files.put(this.#parts.numbered(made.record));
      if (made.near) await files.put(made.near, this.#file("near"));
      for (const own of made.clumps) await files.put(own, fileOf(own));
      if (made.near || made.clumps.length > 0) {
        this.filed.push({ build: name, i: this.i, j: this.j, ...sizes(made) });
      }
    });
    this.#jobs.push(build.job);
    return build;
  }

  stand(build: Build, stand: Stand): void {
    build.expect();
    this.#things.push({ build, stand });
  }

  /** A yard. All of them have to come before the squares, whose parts lie on the ground after theirs. */
  yard(place: YardPlace): void {
    this.#jobs.push(
      job<YardMade>({
        order: (): YardOrder => ({ type: "yard", place }),
        take: async ({ record, parts, uses }) => {
          this.#parts.take(parts);
          this.#ground.push(...uses);
          if (record) await this.#files.put(this.#parts.numbered(record));
        },
      }),
    );
  }

  square(i: number, j: number): void {
    this.#jobs.push(
      job<SquareMade>({
        order: (): SquareOrder => ({ type: "square", i, j }),
        take: ({ record, parts, uses }) => {
          this.#parts.take(parts);
          this.#ground.push(...uses);
          return this.#files.put(this.#parts.numbered(record));
        },
      }),
    );
  }

  cover(cells: readonly CoverCell[]): void {
    this.#jobs.push(
      job<CoverMade>({
        order: (): CoverOrder => ({
          type: "cover",
          i: this.i,
          j: this.j,
          cells,
        }),
        take: async (made) => {
          this.#parts.take(made.parts);
          for (const cell of made.cells) {
            await this.#files.put(this.#parts.numbered(cell));
          }
          if (made.tile) await this.#files.put(made.tile);
        },
      }),
    );
  }

  /** All that belongs here is there, and is sent to be joined. */
  #order(): CellOrder {
    const things = this.#things.map(({ build, stand }) => ({
      build: build.name,
      stand,
      afar: build.give(),
    }));
    const ground = this.#ground;
    this.#ground = [];
    const uses = things.flatMap(({ afar }) => afar.uses ?? []);
    const parts = this.#parts.of([...uses, ...ground]);
    return { type: "cell", i: this.i, j: this.j, things, ground, parts };
  }

  /** The jobs of all that belongs here, and the one that joins it for afar. */
  get jobs(): readonly Job[] {
    const after = [
      ...this.#jobs,
      ...this.#things.map(({ build }) => build.job),
    ];
    const own = job<CellMade>({
      after,
      order: () => this.#order(),
      take: async ({ record, fine }) => {
        if (record) {
          await this.#files.put({
            ...record,
            ...(fine && { fine: bytesIn(fine) }),
          });
        }
        if (fine) await this.#files.put(fine, this.#file("fine"));
        const all = ["near", "trees", "fine"] as const;
        await this.#files.close(all.map((sort) => this.#file(sort)));
      },
    });
    return [...this.#jobs, own];
  }
}

/** The cells of the land, by rows. */
class Cells {
  readonly #all = new Map<string, Cell>();
  readonly #parts: Parts;
  readonly #files: Files;

  constructor(parts: Parts, files: Files) {
    this.#parts = parts;
    this.#files = files;
  }

  at(x: number, z: number): Cell {
    const [i, j] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    const had = this.#all.get(`${i},${j}`);
    if (had !== undefined) return had;
    const cell = new Cell(i, j, this.#parts, this.#files);
    this.#all.set(`${i},${j}`, cell);
    return cell;
  }

  get byRows(): readonly Cell[] {
    return [...this.#all.values()].toSorted((a, b) => a.j - b.j || a.i - b.i);
  }
}

/** Puts every thing into its cell. Each build is made in the first one that needs it. */
function furnish(cells: Cells, stood: readonly Stood[]): void {
  // Things that share a build may come from different seeds. The first of the plan decides, wherever it stands.
  const firsts = new Map(
    stood.toReversed().map((one) => [buildOf(one.thing).name, one]),
  );
  const builds = new Map<string, Build>();
  const row = ({ thing }: Stood): number => Math.floor(thing.z / CELL);
  const column = ({ thing }: Stood): number => Math.floor(thing.x / CELL);
  const byRows = stood.toSorted(
    (a, b) => row(a) - row(b) || column(a) - column(b),
  );
  for (const one of byRows) {
    const { name } = buildOf(one.thing);
    const cell = cells.at(one.thing.x, one.thing.z);
    const build =
      builds.get(name) ?? cell.make(name, firsts.get(name) as Stood);
    builds.set(name, build);
    cell.stand(build, one.stand);
  }
}

/** Puts the cells of ground cover into the cells of the land, whose tiles they make. */
function sow(cells: Cells, cover: readonly CoverCell[]): void {
  const tiles = new Map<Cell, CoverCell[]>();
  for (const one of cover) {
    const cell = cells.at(one.x, one.z);
    const own = tiles.get(cell) ?? [];
    tiles.set(cell, own);
    own.push(one);
  }
  for (const [cell, own] of tiles) cell.cover(own);
}

/** The jobs of all waters. They take the palette of the region under the middle of them all, so they are written when the last one is there. */
function waterJobs(
  count: number,
  land: Land,
  put: (record: WaterRecord) => Promise<void>,
): readonly Job[] {
  const made: WaterMade[] = [];
  const paint = async (): Promise<void> => {
    const box = new Box();
    for (const { sheet } of made) {
      box.hold(...sheet.low);
      box.hold(...sheet.high);
    }
    const { a } = land.regions(
      (box.low[0] + box.high[0]) / 2,
      (box.low[2] + box.high[2]) / 2,
    );
    const palette = regionPalette(land.plan, a);
    for (const { sheet, ...water } of made) {
      await put({ ...water, sheet: { ...sheet, palette } });
    }
  };
  return Array.from({ length: count }, (_, number) =>
    job<WaterMade>({
      order: (): WaterOrder => ({ type: "water", number }),
      take: async (water) => {
        made.push(water);
        if (made.length === count) await paint();
      },
    }),
  );
}

/** The jobs that make a world. Its records go into `files` in the order of the jobs, and last where everything stands and the shared parts. */
export function worldJobs(
  { plan, held, maps, start, stood, squares, waters, cover, yards }: Surveyed,
  files: Files,
): {
  readonly jobs: readonly Job[];
  readonly finish: () => Promise<void>;
} {
  const parts = new Parts();
  const cells = new Cells(parts, files);
  for (const yard of yards) cells.at(yard.x, yard.z).yard(yard);
  for (const [i, j] of squares) {
    cells.at((i + 0.5) * CHUNK, (j + 0.5) * CHUNK).square(i, j);
  }
  sow(cells, cover);
  furnish(cells, stood);
  const take = (record: WorldRecord): Promise<void> => files.put(record);
  const water = waterJobs(waters, landOf(plan, held), take);
  const hills = job<HillsRecord>({
    order: (): HillsOrder => ({ type: "hills" }),
    take,
  });
  const woods = job<WoodsRecord>({
    order: (): WoodsOrder => ({ type: "woods" }),
    take,
  });
  return {
    jobs: [
      woods,
      hills,
      ...water,
      ...cells.byRows.flatMap((cell) => cell.jobs),
    ],
    finish: async (): Promise<void> => {
      const things = stood.map(({ thing, stand }) => ({
        id: thing.entity.id,
        build: buildOf(thing).name,
        stand,
      }));
      const builds = cells.byRows.flatMap(({ filed }) => filed);
      const { rasters, palettes, calm, wild, floors, treads } = held;
      const tables = { rasters, palettes, calm, wild, floors, treads };
      const land: LandRecord = {
        type: "land",
        start,
        plan,
        tables,
        ...maps,
        things,
        builds,
      };
      await files.put(land, FIRST);
      await files.put(parts.record(), FIRST);
    },
  };
}
