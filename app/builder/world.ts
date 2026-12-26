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
import { Box, Growing, type Stand, type Use, numbered } from "@gaia/pieces";
import { type Placed, buildOf } from "@gaia/plan";
import { EARSHOT } from "./earshot.ts";
import { type Job, job } from "./pool.ts";
import { type LaidRecord, type Near, laid, withPlacements } from "./laid.ts";
import { type BuiltIn, CELL } from "./records.ts";
import type { Afar, CellMade, CellOrder } from "./work/afar.ts";
import type {
  CoverCell,
  CoverMade,
  CoverOrder,
  WoodsOrder,
} from "./work/cover.ts";
import type { EarshotOrder } from "./work/earshot/index.ts";
import type { ThingMade, ThingOrder } from "./work/form.ts";
import type {
  HillsOrder,
  SquareMade,
  SquareOrder,
  WaterMade,
  WaterOrder,
} from "./work/ground.ts";
import { regionPalette } from "./work/palettes.ts";
import type { NewPart } from "./work/site.ts";
import type { Surveyed } from "./work/survey.ts";
import type { Watched } from "./watched.ts";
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
  readonly put: (record: LaidRecord, file?: string) => Promise<void>;
  /** Says that nothing more goes into these. */
  readonly close: (files: readonly string[]) => Promise<void>;
}

/** About how long each piece takes, in tenths of a second. The page paints a picture by these while a person waits, so they only have to be right to each other. */
const EFFORT = {
  cell: 7,
  cover: 19,
  earshot: 60,
  hills: 15,
  square: 5,
  water: 2,
  woods: 25,
  yard: 15,
} as const;
/** The same for the kinds of things, and for all that aren't named. */
const EFFORTS: Readonly<Record<string, number>> = {
  home: 42,
  landmark: 104,
  rock: 6,
  tree: 5,
};
const USUAL = 1.5;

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

  /** The parts with these names, as painted. */
  of(names: readonly string[]): NewPart[] {
    const ids = new Set(names);
    return [...ids].map((id) => [id, this.#painted.get(id) as Float32Array]);
  }

  /** The same record, its parts named by the numbers they have in the world. */
  numbered(record: LaidRecord): LaidRecord {
    if (record.placements === undefined) return record;
    const own = numbered(record.placements, this.#library);
    return withPlacements(record, own);
  }

  record(): LaidRecord {
    const { marks, heads } = this.#library.library;
    return laid({ type: "parts", marks, heads });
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
      effort: EFFORTS[thing.kind] ?? USUAL,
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

/** What a build has in each file of its cell, as the land's record names it. */
const FILED = { near: "near", trees: "own", fine: "fine" } as const;

/** How much memory the parts of a build take that are read when a person comes near. */
const sizes = (
  records: readonly LaidRecord[],
): Pick<BuiltIn, "near" | "own" | "fine"> =>
  Object.fromEntries(
    records.flatMap(({ near, bytes }) =>
      near === undefined ? [] : [[FILED[near], bytes]],
    ),
  );

/** Where all goes that is taken from the threads. */
interface Taking {
  readonly parts: Parts;
  readonly files: Files;
  readonly watched: Watched;
}

/** One cell of the land, with all that stands and lies in it. */
class Cell {
  readonly #watched: Watched;
  readonly i: number;
  readonly j: number;
  readonly #parts: Parts;
  readonly #files: Files;
  readonly #things: { readonly build: Build; readonly stand: Stand }[] = [];
  readonly #jobs: Job[] = [];
  /** The builds that have something in the files of this cell. */
  readonly filed: BuiltIn[] = [];
  #ground: Use[] = [];

  constructor(i: number, j: number, { parts, files, watched }: Taking) {
    this.#watched = watched;
    this.i = i;
    this.j = j;
    this.#parts = parts;
    this.#files = files;
  }

  /** The file of what is read when a person is so near. */
  #file(near: Near): string {
    return `${near}_${this.i}_${this.j}`;
  }

  async #put(records: readonly LaidRecord[]): Promise<void> {
    for (const record of records) {
      const file = record.near && this.#file(record.near);
      await this.#files.put(this.#parts.numbered(record), file);
    }
  }

  readonly #partsOf = (names: readonly string[]): readonly NewPart[] =>
    this.#parts.of(names);

  /** The build of a thing, which is made in this cell. */
  make(name: string, first: Stood): Build {
    const build = new Build(name, first, ({ parts, records }) => {
      this.#parts.take(parts);
      if (records.some(({ near }) => near)) {
        this.filed.push({
          build: name,
          i: this.i,
          j: this.j,
          ...sizes(records),
        });
      }
      this.#watched.finish(name, records[0] as LaidRecord, this.#partsOf);
      return this.#put(records);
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
        effort: EFFORT.yard,
        order: (): YardOrder => ({ type: "yard", place }),
        take: ({ records, parts, uses }) => {
          this.#parts.take(parts);
          this.#ground.push(...uses);
          this.#watched.finishYard(place.id, records[0], this.#partsOf);
          return this.#put(records);
        },
      }),
    );
  }

  square(i: number, j: number): void {
    this.#jobs.push(
      job<SquareMade>({
        effort: EFFORT.square,
        order: (): SquareOrder => ({ type: "square", i, j }),
        take: ({ records, parts, uses }) => {
          this.#parts.take(parts);
          this.#ground.push(...uses);
          return this.#put(records);
        },
      }),
    );
  }

  cover(cells: readonly CoverCell[]): void {
    this.#jobs.push(
      job<CoverMade>({
        effort: EFFORT.cover,
        order: (): CoverOrder => ({
          type: "cover",
          i: this.i,
          j: this.j,
          cells,
        }),
        take: ({ parts, records }) => {
          this.#parts.take(parts);
          return this.#put(records);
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
    const parts = this.#parts.of([...uses, ...ground].map(({ id }) => id));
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
      effort: EFFORT.cell,
      order: () => this.#order(),
      take: async ({ records }) => {
        await this.#put(records);
        const all = ["near", "trees", "fine"] as const;
        await this.#files.close(all.map((sort) => this.#file(sort)));
      },
    });
    return [...this.#jobs, own];
  }
}

/** The job after which a cell is done. */
export interface Joining {
  readonly i: number;
  readonly j: number;
  readonly job: Job;
}

/** The cells of the land, by rows. */
class Cells {
  readonly #all = new Map<string, Cell>();
  readonly #taking: Taking;

  constructor(taking: Taking) {
    this.#taking = taking;
  }

  at(x: number, z: number): Cell {
    const [i, j] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    const had = this.#all.get(`${i},${j}`);
    if (had !== undefined) return had;
    const cell = new Cell(i, j, this.#taking);
    this.#all.set(`${i},${j}`, cell);
    return cell;
  }

  /** The jobs of all cells, and the last one of each. */
  get jobs(): {
    readonly all: readonly Job[];
    readonly last: readonly Joining[];
  } {
    const cells = this.byRows.map(({ i, j, jobs }) => ({ i, j, jobs }));
    return {
      all: cells.flatMap(({ jobs }) => jobs),
      last: cells.map(({ i, j, jobs }) => ({ i, j, job: jobs.at(-1) as Job })),
    };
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
  put: (record: LaidRecord) => Promise<void>,
): readonly Job[] {
  const made: WaterMade[] = [];
  const paint = async (): Promise<void> => {
    const box = new Box();
    for (const { low, high } of made) {
      box.hold(...low);
      box.hold(...high);
    }
    const { a } = land.regions(
      (box.low[0] + box.high[0]) / 2,
      (box.low[2] + box.high[2]) / 2,
    );
    const palette = regionPalette(land.plan, a);
    for (const { record } of made) {
      const { sheet, ...water } = record.list as { readonly sheet: object };
      const list = { ...water, sheet: { ...sheet, palette } };
      await put({ ...record, list });
    }
  };
  return Array.from({ length: count }, (_, number) =>
    job<WaterMade>({
      effort: EFFORT.water,
      order: (): WaterOrder => ({ type: "water", number }),
      take: async (water) => {
        made.push(water);
        if (made.length === count) await paint();
      },
    }),
  );
}

function again(
  places: readonly Stood[],
  {
    yards,
    parts,
    watched,
  }: Pick<Surveyed, "yards"> & Pick<Taking, "parts" | "watched">,
): readonly Job[] {
  const partsOf = (names: readonly string[]): readonly NewPart[] =>
    parts.of(names);
  const { thing, footing } = places[0] as Stood;
  const ids = new Set(places.map((place) => place.thing.entity.id));
  return [
    job<ThingMade>({
      order: (): ThingOrder => ({ type: "thing", thing, footing }),
      take: ({ records }) =>
        watched.finish(buildOf(thing).name, records[0] as LaidRecord, partsOf),
    }),
    ...yards
      .filter(({ id }) => ids.has(id))
      .map((place) =>
        job<YardMade>({
          order: (): YardOrder => ({ type: "yard", place }),
          take: ({ records }) =>
            watched.finishYard(place.id, records[0], partsOf),
        }),
      ),
  ];
}

export interface WorldJobs {
  readonly jobs: readonly Job[];
  readonly cells: readonly Joining[];
  /** Makes a build and the yards at all its places once more for whoever watches, after they were finished. */
  readonly again: (places: readonly Stood[]) => readonly Job[];
  /** Writes what is only known after all jobs. */
  readonly finish: () => Promise<void>;
}

/** The jobs that make a world. Its records go into `files` in the order of the jobs, and last where everything stands and the shared parts. */
export function worldJobs(
  { plan, held, maps, start, stood, squares, waters, cover, yards }: Surveyed,
  files: Files,
  watched: Watched,
): WorldJobs {
  const parts = new Parts();
  const cells = new Cells({ parts, files, watched });
  for (const yard of yards) cells.at(yard.x, yard.z).yard(yard);
  for (const [i, j] of squares) {
    cells.at((i + 0.5) * CHUNK, (j + 0.5) * CHUNK).square(i, j);
  }
  sow(cells, cover);
  furnish(cells, stood);
  const take = (record: LaidRecord): Promise<void> => files.put(record);
  const water = waterJobs(waters, landOf(plan, held), take);
  const hills = job<LaidRecord>({
    effort: EFFORT.hills,
    order: (): HillsOrder => ({ type: "hills" }),
    take,
  });
  const woods = job<LaidRecord>({
    effort: EFFORT.woods,
    order: (): WoodsOrder => ({ type: "woods" }),
    take,
  });
  const earshot = job<LaidRecord>({
    effort: EFFORT.earshot,
    order: (): EarshotOrder => ({ type: "earshot" }),
    take: (record) => files.put(record, EARSHOT),
  });
  const { all, last } = cells.jobs;
  return {
    // It takes longest by itself, so no other piece is left waiting for it at the end.
    jobs: [earshot, woods, hills, ...water, ...all],
    cells: last,
    again: (places) => again(places, { yards, parts, watched }),
    finish: async (): Promise<void> => {
      const things = stood.map(({ thing, stand }) => ({
        id: thing.entity.id,
        build: buildOf(thing).name,
        stand,
      }));
      const builds = cells.byRows.flatMap(({ filed }) => filed);
      const { rasters, palettes, calm, wild, floors, treads } = held;
      const tables = { rasters, palettes, calm, wild, floors, treads };
      const land = laid({
        type: "land",
        start,
        plan,
        tables,
        ...maps,
        things,
        builds,
      });
      await files.put(land, FIRST);
      await files.put(parts.record(), FIRST);
    },
  };
}
