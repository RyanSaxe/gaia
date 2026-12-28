// Turns a code graph into the plan of a world. Pure: the same graph always gives
// the same plan.

import type { ArchitecturalBrief, CodeGraph } from "@gaia/schema";
import type { Catalog } from "./blocks.ts";
import {
  type PlanBrief,
  briefOf,
  clusterForDir,
  worldBriefOf,
} from "./brief.ts";
import { type RegionChosen, charactersOf } from "./character.ts";
import { Choices } from "./choices.ts";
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
import { WIDEST_AGAIN, divideAgain } from "./again.ts";
import { gather, quietOf } from "./gather.ts";
import {
  type Evidence,
  blended,
  briefEvidenceOf,
  combinedEvidence,
  evidenceOf,
} from "./ideas.ts";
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
import type { Memory } from "./memory.ts";
import { cents, heldIn } from "./numbers.ts";
import { Occupied } from "./occupied.ts";
import { type OutskirtsChosen, outskirtsOf } from "./outskirts.ts";
import { distances } from "./raster.ts";
import { memoryOf } from "./remember.ts";
import { type Remembered, rememberedBy } from "./remembered.ts";
import { Settler } from "./settle.ts";
import { definitionsAgain, smallThings } from "./stay.ts";
import {
  type Country,
  type Setting,
  type Standing,
  placedAs,
} from "./thing.ts";
import { type Relief, reliefOf } from "./waters.ts";
import {
  type DistrictKitChosen,
  type WorldVisionChosen,
  visionOf,
} from "./vision.ts";
import { type Paths, bentRound, waysFor, waysOf } from "./ways.ts";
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

/** A region with its character, coherent architectural/ecological kit, and what a judge is told of it. */
interface Settled extends Country {
  readonly says: Evidence;
  readonly palette: string;
  readonly chosen: RegionChosen;
  readonly kit: DistrictKitChosen;
  readonly hasWater: boolean;
}

function charactersFor(
  model: CodeModel,
  d: Divided,
  catalog: Catalog,
  judge: Judge,
  known: number,
  brief: PlanBrief,
  vision: WorldVisionChosen,
  engineBrief?: ArchitecturalBrief,
): Settled[] {
  const beside = besideEach(d);
  const lands = landsOf(model, d, beside, brief);
  const asked = d.regions.map((r, i) => {
    const baseSays = namesIn(r, d);
    const cluster =
      engineBrief === undefined
        ? undefined
        : clusterForDir(engineBrief, r.dir.path);
    const says =
      engineBrief === undefined
        ? baseSays
        : combinedEvidence(baseSays, briefEvidenceOf(engineBrief, cluster));
    return {
      key: r.key,
      ...(lands[i] as Land),
      seed: model.seeds(`region:${r.key}`),
      says,
      importance: r.lead.entity.importance,
      quality: r.quality,
      isKnown: i < known,
      neighbors: [...(beside[i] as ReadonlySet<number>)].toSorted(
        (a, b) => a - b,
      ),
    };
  });
  const palettes = {
    ask: "Which palette colors this land?",
    options: Object.fromEntries(catalog.palettes.map((p) => [p.id, p.doc])),
  };
  return charactersOf(asked, palettes, judge, vision).map(
    (character, index) => {
      const { told, rests, seed, says } = asked[
        index
      ] as (typeof asked)[number];
      return {
        index,
        told,
        rests,
        seed,
        says,
        ...character,
        hasWater: character.chosen.water !== "dry",
      };
    },
  );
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

/** Local terrain grade (rise/run) sampled from the bare heightfield. */
function slopeField(height: Field, step: number): Field {
  const e = Math.max(1.5, step * 0.5);
  return (x, z) => {
    const h = height(x, z);
    if (Number.isNaN(h)) return 10;
    const hpx = height(x + e, z);
    const hmx = height(x - e, z);
    const hpz = height(x, z + e);
    const hmz = height(x, z - e);
    if (
      Number.isNaN(hpx) ||
      Number.isNaN(hmx) ||
      Number.isNaN(hpz) ||
      Number.isNaN(hmz)
    ) {
      return 10;
    }
    return Math.hypot(hpx - hmx, hpz - hmz) / (2 * e);
  };
}

/** Stamps cliff and scarp cells into `occupied` with a downhill extrusion buffer so rock outcrops never swallow buildings or garden beds. */
function cliffInto(
  occupied: Occupied,
  d: Divided,
  relief: Relief,
  height: Field,
): void {
  const e = 2;
  for (let q = 0; q < d.n * d.n; q++) {
    if ((d.region[q] as number) < 0 || (relief.toWater[q] as number) < 4) {
      continue;
    }
    const [x, z] = pointOf(d, q);
    const gx = (height(x + e, z) - height(x - e, z)) / (2 * e);
    const gz = (height(x, z + e) - height(x, z - e)) / (2 * e);
    const g = Math.hypot(gx, gz);
    if (Number.isNaN(g) || g < 0.48) continue;
    const dx = gx / g;
    const dz = gz / g;
    const rise = Math.abs(
      height(x + dx * 3, z + dz * 3) - height(x - dx * 3, z - dz * 3),
    );
    if (g <= 0.54 && (Number.isNaN(rise) || rise <= 3.6)) continue;
    occupied.add({ x, z, foot: 3.2, reach: 0, as: "cliff" });
    // Downhill margin accounts for 3D cliff extrusion in `@gaia/land` rock meshes.
    occupied.add({
      x: x - dx * 2.2,
      z: z - dz * 2.2,
      foot: 2.8,
      reach: 0,
      as: "cliff",
    });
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
    add(x, z, 0.92 * radius);
    if (!h.first) continue;
    const { lead } = d.regions[h.region] as RegionDir;
    const mark = foci.find((f) => f.entity === lead.entity) as Focus;
    const far = Math.hypot(mark.x - x, mark.z - z);
    for (let t = 0; t < far - mark.foot; t += 4) {
      add(x + ((mark.x - x) * t) / far, z + ((mark.z - z) * t) / far, 4);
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
  return d.regions.map((r, i) => {
    const s = settled[i] as Settled;
    return {
      lead: r.lead.entity.id,
      directory: r.dir.path,
      name: nameOf(r.lead),
      quality: r.quality,
      importance: r.lead.entity.importance,
      palette: s.palette,
      chosen: { ...s.chosen, ...s.kit },
      cells: cells[i] as Point[],
    };
  });
}

/** What a world is laid out from. */
interface Given {
  readonly graph: CodeGraph;
  readonly model: CodeModel;
  readonly catalog: Catalog;
  readonly engineBrief?: ArchitecturalBrief | undefined;
  readonly vision: WorldVisionChosen;
  readonly outskirts: OutskirtsChosen;
  readonly choosing: Choosing;
  readonly choices: Choices;
  readonly stands: Stands;
  /** How the land lay the last time. */
  readonly had: Remembered | undefined;
}

/** Lays ways between homes. Those that were there come first, and every house keeps clear of them. */
function pathsFor(
  { model, had }: Given,
  d: Divided,
  relief: Relief,
  settler: Settler,
  occupied: Occupied,
): { readonly homes: readonly Focus[]; readonly paths: Paths } {
  let there: readonly Way[] = [];
  const homes = settler.raise((stood) => {
    there = bentRound(waysFor(had?.ways ?? [], stood), stood);
    treadInto(occupied, there);
  });
  const joined = (had?.joined ?? []).filter((ends) =>
    ends.every((id) => settler.stayed.has(id)),
  );
  const ways = bentRound(there, homes);
  const paths = waysOf(model, d, relief, homes, { ways, joined });
  const trodden = new Set(there.map((way) => way.points));
  treadInto(
    occupied,
    paths.ways.filter((way) => !trodden.has(way.points)),
  );
  return { homes, paths };
}

function laidOut(given: Given, wider: number): Composed {
  const {
    graph,
    model,
    catalog,
    engineBrief,
    vision,
    outskirts,
    choosing,
    choices,
    stands,
    had,
  } = given;
  const { seeds } = model;
  const { judge } = choosing;
  const d =
    had === undefined
      ? divide(model, stands, catalog.blocks, wider, outskirts.waters)
      : divideAgain(model, stands, catalog.blocks, had, wider);
  // Whole and positive wherever 32 bits hold it.
  const seed = seeds("world") >>> 1;
  const known = had?.regions.length ?? 0;
  const brief = briefOf(graph, model, d, engineBrief);
  const settled = charactersFor(
    model,
    d,
    catalog,
    judge,
    known,
    brief,
    vision,
    engineBrief,
  );
  const chosen = settled.map((s) => s.chosen);
  const relief = reliefOf(d, chosen, seeds, had, outskirts.waters);

  // Water and cliffs come first, then what each place centers on, then the ways between them, then everything that gathers around.
  const occupied = new Occupied();
  floodInto(occupied, d, relief);
  const height = landOf(d, chosen, relief, seed, outskirts);
  cliffInto(occupied, d, relief, height);
  const slope = slopeField(height, d.step);
  const settler = new Settler({
    model,
    d,
    chosen,
    relief,
    height,
    slope,
    choosing,
    stands,
    occupied,
    had: had?.at ?? new Map(),
    greens: (had?.hamlets ?? []).map((h) => h.green),
    small: smallThings(had, catalog),
  });
  const { homes, paths } = pathsFor(given, d, relief, settler, occupied);
  const { ways, crossings, joined } = paths;
  // Meters to the nearest way, from the middle of each cell. Everything small asks this many times.
  const trodden = new Set(
    ways.flatMap((w) => w.points.map(([x, z]) => cellAt(d, x, z))),
  );
  const field = distances(d.n, d.step, (q) => trodden.has(q));
  const toWay: Field = (x, z) => field[cellAt(d, x, z)] ?? 1e6;
  // What the files hold stands again before anything new looks for ground.
  let again: ReturnType<typeof definitionsAgain> = new Map();
  const foci = [
    ...homes,
    ...settler.rest(homes, toWay, () => {
      if (had === undefined) return;
      again = definitionsAgain(model, had, choosing, occupied);
    }),
  ];
  openGreens(occupied, d, settler.greens, foci);
  const quiets = foci.map((f) => {
    const { cells } = d.plots[f.plot] as Plot;
    return quietOf(f, cells.length * d.step * d.step, foci);
  });
  for (const { x, z, radius } of quiets) {
    occupied.add({ x, z, foot: radius, reach: 0, as: "quiet" });
  }

  const toWater: Field = (x, z) => relief.toWater[cellAt(d, x, z)] ?? 1e6;
  const kept = keptBy(foci);
  const gathered = foci.map((middle, i): Gathered => {
    const { file, region } = middle;
    const { id } = middle.entity;
    const stood = again.get(id) ?? [];
    const around =
      file === undefined
        ? []
        : gather(d, occupied, toWay, choosing, {
            focus: { ...middle, file },
            quiet: quiets[i] as Quiet,
            woodland: (chosen[region] as RegionChosen).woodland,
            toWater,
            slope,
            kept: kept.get(id) ?? new Map(),
            stood,
            isCrowded: had !== undefined,
          });
    const was = settler.stayed.has(id) ? had?.at.get(id) : undefined;
    const isLent = (one: string): boolean => had?.at.get(one)?.lent === true;
    const stayed = stood.map((s) => s.entity.id);
    if (was !== undefined) stayed.push(id);
    return {
      focus:
        was?.from === undefined ? middle : { ...middle, x: was.x, z: was.z },
      around,
      lent: new Set(stayed.filter(isLent)),
      stayed: new Set(stayed),
    };
  });
  gatherCompanies(
    gathered,
    settler.greens,
    d,
    chosen,
    relief,
    occupied,
    toWay,
    slope,
    seeds,
  );
  const laid = { model, judge, d, relief, regions: settled, occupied, toWay };
  const regions = regionsIn(d, settled);
  const placed = placedOf(laid, gathered);
  const plan: Plan = {
    name: model.name,
    seed,
    size: d.size,
    ...(d.drawn === d.size ? {} : { drawn: d.drawn }),
    outskirts,
    vision,
    regions,
    placed,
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
  const memory = memoryOf({
    graph,
    seeds,
    choices,
    d,
    outskirts,
    vision,
    relief,
    greens: settler.greens,
    regions,
    ways,
    joined,
    stands,
    foci,
    gathered,
    placed,
  });
  return { plan, memory };
}

function givenFor(
  graph: CodeGraph,
  catalog: Catalog,
  judge: Judge,
  memory: Memory | undefined,
  engineBrief: ArchitecturalBrief | undefined,
): Given {
  const had = memory === undefined ? undefined : rememberedBy(graph, memory);
  const born = (had?.places ?? []).flatMap((p) =>
    p.born === undefined ? [] : [[p.id, p.born] as const],
  );
  const model = modelOf(graph, new Map(born));
  const choices = new Choices(judge, had?.chosen ?? new Map());
  // Stage 0: establish cohesive World Vision and Outskirts from the Architectural Brief before plots or districts.
  const worldBrief = worldBriefOf(graph, model, engineBrief);
  const vision = visionOf(model, worldBrief, choices.judge, engineBrief);
  const outskirts = outskirtsOf(model, choices.judge, worldBrief, engineBrief);
  const choosing = choosingFor(model, catalog.blocks, choices.judge, had?.at);
  const stands: Stands = new Map(
    dirsOf(model.root)
      .flatMap((dir) => [dir, ...dir.files])
      .map((m) => [m.entity.id, choosing.block(m, "plot")]),
  );
  return {
    graph,
    model,
    catalog,
    engineBrief,
    vision,
    outskirts,
    choosing,
    choices,
    stands,
    had,
  };
}

/** A plan, and what the next one is to know of it. */
export interface Composed {
  readonly plan: Plan;
  readonly memory: Memory;
}

/**
 * Lays out the world of a code graph. `judge` chooses which block stands for what,
 * and everything else that is open. Left out, the stand-in guesses. With the memory
 * of an earlier plan everything stays where it was as far as it can. Without one the
 * land is laid out from nothing.
 */
export function compose(
  graph: CodeGraph,
  catalog: Catalog,
  judge: Judge = standIn,
  memory?: Memory,
  brief?: ArchitecturalBrief,
): Composed {
  const given = givenFor(graph, catalog, judge, memory, brief);
  const widest = given.had === undefined ? WIDEST : WIDEST_AGAIN;
  // Whether everything finds room is only known once it all stands, so a world that turns out too narrow is laid out again a step wider.
  for (let wider = 0; ; wider++) {
    try {
      return laidOut(given, wider);
    } catch (error) {
      if (!(error instanceof NoRoom) || wider === widest) throw error;
    }
  }
}
