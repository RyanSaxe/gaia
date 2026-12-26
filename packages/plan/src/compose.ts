// Turns a code graph into the plan of a world. Pure: the same graph always gives
// the same plan.

import type { CodeGraph } from "@gaia/schema";
import type { Catalog } from "./blocks.ts";
import { type RegionChosen, charactersOf } from "./character.ts";
import { type Choosing, choosingFor } from "./choosing.ts";
import { type Gathered, gatherCompanies } from "./companies.ts";
import {
  type Divided,
  type Plot,
  type RegionDir,
  type Stands,
  cellAt,
  divide,
  pointOf,
} from "./divide.ts";
import type { Green, Field } from "./facing.ts";
import { type Focus, NoRoom } from "./focus.ts";
import { gather, quietOf } from "./gather.ts";
import { type Evidence, blended, evidenceOf } from "./ideas.ts";
import { type Judge, standIn } from "./judge.ts";
import { landOf } from "./land/index.ts";
import { type Land, landsOf } from "./lands.ts";
import {
  type CodeDir,
  type CodeModel,
  type Member,
  dirsOf,
  isFile,
  modelOf,
} from "./model.ts";
import { cents, heldIn } from "./numbers.ts";
import { Occupied } from "./occupied.ts";
import { distances } from "./raster.ts";
import { Settler } from "./settle.ts";
import {
  type Country,
  type Setting,
  type Standing,
  placedAs,
} from "./thing.ts";
import { type Relief, reliefOf } from "./waters.ts";
import { waysOf } from "./ways.ts";
import {
  type Place,
  type Placed,
  type Plan,
  type Point,
  type Quiet,
  type Region,
  type Way,
  wayHalf,
} from "./world.ts";

/** By this many steps a world may become wider before something is wrong with more than its width. */
const WIDEST = 12;

/** What the names of a region's own code say: its path, and the files and directories in it that belong to no deeper region. */
function namesIn(r: RegionDir, d: Divided): Evidence {
  const isOwn = (dir: CodeDir): boolean =>
    d.regionOf.get(dir.entity.id) === r.index;
  const namesOf = (dir: CodeDir): string[] =>
    isOwn(dir)
      ? [
          dir.entity.name,
          ...dir.files.map((f) => f.entity.name),
          ...dir.dirs.flatMap(namesOf),
        ]
      : [];
  return evidenceOf([
    r.lead.path,
    r.lead.entity.name,
    ...r.files.map((f) => f.entity.name),
    ...r.dirs.flatMap(namesOf),
  ]);
}

/** The regions that lie beside each region. */
function besideEach(d: Divided): ReadonlySet<number>[] {
  const { n, region, regions } = d;
  const beside = regions.map(() => new Set<number>());
  const meet = (q: number, p: number): void => {
    const a = region[q] as number;
    const b = region[p] ?? -1;
    if (a < 0 || b < 0 || a === b) return;
    beside[a]?.add(b);
    beside[b]?.add(a);
  };
  for (let q = 0; q < n * n; q++) {
    if ((q + 1) % n !== 0) meet(q, q + 1);
    meet(q, q + n);
  }
  return beside;
}

/** A region with its character, and what a judge is told of it. */
interface Settled extends Country {
  readonly says: Evidence;
  readonly palette: string;
  readonly chosen: RegionChosen;
}

function charactersFor(
  model: CodeModel,
  d: Divided,
  catalog: Catalog,
  judge: Judge,
): Settled[] {
  const beside = besideEach(d);
  const lands = landsOf(model, d, beside);
  const asked = d.regions.map((r, i) => ({
    key: r.key,
    ...(lands[i] as Land),
    seed: model.seeds(`region:${r.key}`),
    says: namesIn(r, d),
    importance: r.lead.entity.importance,
    quality: r.quality,
    neighbors: [...(beside[i] as ReadonlySet<number>)].toSorted(
      (a, b) => a - b,
    ),
  }));
  const palettes = {
    ask: "Which palette colors this land?",
    options: Object.fromEntries(catalog.palettes.map((p) => [p.id, p.doc])),
  };
  return charactersOf(asked, palettes, judge).map((character, index) => {
    const { told, rests, seed, says } = asked[index] as (typeof asked)[number];
    return { index, told, rests, seed, says, ...character };
  });
}

/** Marks the water of a world as taken. */
function floodInto(occupied: Occupied, d: Divided, relief: Relief): void {
  const add = (x: number, z: number, foot: number): void =>
    occupied.add({ x, z, foot, reach: 0, as: "water" });
  for (const { points, half } of relief.streams) {
    for (const [i, [x, z]] of points.entries()) {
      add(x, z, (half[i] as number) + 0.9);
    }
  }
  for (const { at, radius, shore } of relief.waters) {
    for (let q = 0; q < d.n * d.n; q++) {
      if (relief.toWater[q] !== 0) continue;
      const [x, z] = pointOf(d, q);
      if (Math.hypot(x - at[0], z - at[1]) <= radius) add(x, z, 0.75 * d.step);
    }
    for (const [x, z] of shore) add(x, z, 1.6);
  }
}

/** Marks the ways as taken, with a disc at each point and one halfway to the next. */
function treadInto(occupied: Occupied, ways: readonly Way[]): void {
  for (const { points, weight } of ways) {
    const add = (x: number, z: number): void =>
      occupied.add({ x, z, foot: wayHalf(weight), reach: 0, as: "way" });
    for (const [i, [x, z]] of points.entries()) {
      add(x, z);
      const next = points[i + 1];
      if (next !== undefined) add((x + next[0]) / 2, (z + next[1]) / 2);
    }
  }
}

/** Keeps each hamlet's green open, and the view from a region's first green to its landmark. */
function openGreens(
  occupied: Occupied,
  d: Divided,
  greens: readonly Green[],
  foci: readonly Focus[],
): void {
  const add = (x: number, z: number, foot: number): void =>
    occupied.add({ x, z, foot, reach: 0, as: "green" });
  for (const [i, h] of d.hamlets.entries()) {
    const { x, z, radius } = greens[i] as Green;
    add(x, z, 0.85 * radius);
    if (!h.first) continue;
    const { lead } = d.regions[h.region] as RegionDir;
    const mark = foci.find((f) => f.entity === lead.entity) as Focus;
    const far = Math.hypot(mark.x - x, mark.z - z);
    for (let t = 0; t < far - mark.foot; t += 4) {
      add(x + ((mark.x - x) * t) / far, z + ((mark.z - z) * t) / far, 2);
    }
  }
}

/** How many of each block every house keeps for other files. */
function keptBy(
  foci: readonly Focus[],
): ReadonlyMap<string, ReadonlyMap<string, number>> {
  const kept = new Map<string, Map<string, number>>();
  for (const { keeper, block } of foci) {
    if (keeper === undefined) continue;
    const of = heldIn(kept, keeper, () => new Map<string, number>());
    of.set(block.id, (of.get(block.id) ?? 0) + 1);
  }
  return kept;
}

/** Everything that is settled before the things of a world get their looks. */
interface Laid {
  readonly model: CodeModel;
  readonly judge: Judge;
  readonly d: Divided;
  readonly relief: Relief;
  readonly regions: readonly Settled[];
  readonly occupied: Occupied;
  readonly toWay: Field;
}

/** Gives every thing of a place its look, the focus first. */
function placedOf(
  { model, judge, d, relief, regions, occupied, toWay }: Laid,
  gathered: readonly Gathered[],
): Placed[] {
  const says = new Map<string, Evidence>();
  const settingOf = ({ x, z }: Standing, f: Focus): Setting => ({
    water: relief.toWater[cellAt(d, x, z)] as number,
    home: occupied.toward("walls", x, z, 10),
    way: toWay(x, z),
    gathering: f.gathering,
    woodland: (regions[f.region] as Settled).chosen.woodland,
  });
  return gathered.flatMap(({ focus, around }) => {
    const country = regions[focus.region] as Settled;
    return [focus, ...around].map((thing) => {
      const { file, directory } = thing.entity;
      const from = file ?? directory;
      return placedAs(
        thing,
        heldIn(says, from, () => blended(country.says, evidenceOf([from]))),
        country,
        settingOf(thing, focus),
        judge,
        model.seeds,
      );
    });
  });
}

function placeOf({ focus: f, around, lent }: Gathered, quiet: Quiet): Place {
  const far = around
    .filter((s) => !lent.has(s.entity.id))
    .map((s) => Math.hypot(s.x - f.x, s.z - f.z) + 1);
  return {
    entity: f.entity.id,
    region: f.region,
    gathering: f.gathering,
    x: f.x,
    z: f.z,
    radius: cents(Math.max(f.reach, ...far)),
    quiet,
  };
}

/** A folder called `src` says nothing about its region, so the folder that holds it gives the name. */
function nameOf(lead: Member): string {
  const { name, of } = lead.entity;
  if (isFile(lead)) return name.replace(/(?<=.)\.[^.]*$/, "");
  if (of === "package") return name;
  const telling = lead.path
    .split("/")
    .findLast((s) => s !== "src" && s !== "lib");
  return telling === undefined || telling === "" ? name : telling;
}

function regionsIn(d: Divided, settled: readonly Settled[]): Region[] {
  const cells = d.regions.map((): Point[] => []);
  for (const [q, region] of d.region.entries()) {
    const [x, z] = pointOf(d, q);
    cells[region]?.push([cents(x), cents(z)]);
  }
  return d.regions.map((r, i) => ({
    lead: r.lead.entity.id,
    directory: r.dir.path,
    name: nameOf(r.lead),
    quality: r.quality,
    importance: r.lead.entity.importance,
    palette: (settled[i] as Settled).palette,
    chosen: (settled[i] as Settled).chosen,
    cells: cells[i] as Point[],
  }));
}

function laidOut(
  model: CodeModel,
  catalog: Catalog,
  choosing: Choosing,
  stands: Stands,
  wider: number,
): Plan {
  const { seeds } = model;
  const { judge } = choosing;
  const d = divide(model, stands, catalog.blocks, wider);
  // Whole and positive wherever 32 bits hold it.
  const seed = seeds("world") >>> 1;
  const settled = charactersFor(model, d, catalog, judge);
  const chosen = settled.map((s) => s.chosen);
  const relief = reliefOf(d, chosen, seeds);

  // Water comes first, then what each place centers on, then the ways between them, then everything that gathers around.
  const occupied = new Occupied();
  floodInto(occupied, d, relief);
  const height = landOf(d, chosen, relief, seed);
  const settler = new Settler({
    model,
    d,
    chosen,
    relief,
    height,
    choosing,
    stands,
    occupied,
  });
  const homes = settler.raise();
  const { ways, crossings } = waysOf(model, d, relief, homes);
  treadInto(occupied, ways);
  // Meters to the nearest way, from the middle of each cell. Everything small asks this many times.
  const trodden = new Set(
    ways.flatMap((w) => w.points.map(([x, z]) => cellAt(d, x, z))),
  );
  const field = distances(d.n, d.step, (q) => trodden.has(q));
  const toWay: Field = (x, z) => field[cellAt(d, x, z)] ?? 1e6;
  const foci = [...homes, ...settler.rest(homes, toWay)];
  openGreens(occupied, d, settler.greens, foci);
  const quiets = foci.map((f) => {
    const { cells } = d.plots[f.plot] as Plot;
    return quietOf(f, cells.length * d.step * d.step, foci);
  });
  for (const { x, z, radius } of quiets) {
    occupied.add({ x, z, foot: radius, reach: 0, as: "quiet" });
  }

  const kept = keptBy(foci);
  const gathered = foci.map((focus, i): Gathered => {
    const { file, region } = focus;
    const around =
      file === undefined
        ? []
        : gather(d, occupied, toWay, choosing, {
            focus: { ...focus, file },
            quiet: quiets[i] as Quiet,
            woodland: (chosen[region] as RegionChosen).woodland,
            kept: kept.get(focus.entity.id) ?? new Map(),
          });
    return { focus, around, lent: new Set() };
  });
  gatherCompanies(gathered, settler.greens, d, relief, occupied, toWay, seeds);
  const laid = { model, judge, d, relief, regions: settled, occupied, toWay };
  return {
    name: model.name,
    seed,
    size: d.size,
    regions: regionsIn(d, settled),
    placed: placedOf(laid, gathered),
    ways,
    ground: {
      grid: {
        step: d.step,
        n: d.n,
        min: d.min,
        region: [...d.region],
        base: Array.from(relief.base, cents),
      },
      waters: relief.waters,
      streams: relief.streams,
      crossings,
      places: gathered.map((g, i) => placeOf(g, quiets[i] as Quiet)),
      pads: homes.map((f) => ({
        entity: f.entity.id,
        x: f.x,
        z: f.z,
        radius: cents(f.foot + 0.8),
        blend: cents(3 + 0.6 * f.foot),
      })),
    },
  };
}

/** Lays out the world of a code graph. `judge` chooses which block stands for what, and everything else that is open. Left out, the stand-in guesses. */
export function compose(
  graph: CodeGraph,
  catalog: Catalog,
  judge: Judge = standIn,
): Plan {
  const model = modelOf(graph);
  const choosing = choosingFor(model, catalog.blocks, judge);
  const stands: Stands = new Map(
    dirsOf(model.root)
      .flatMap((dir) => [dir, ...dir.files])
      .map((m) => [m.entity.id, choosing.block(m, "plot")]),
  );
  // Whether everything finds room is only known once it all stands, so a world that turns out too narrow is laid out again a step wider.
  for (let wider = 0; ; wider++) {
    try {
      return laidOut(model, catalog, choosing, stands, wider);
    } catch (error) {
      if (!(error instanceof NoRoom) || wider === WIDEST) throw error;
    }
  }
}
