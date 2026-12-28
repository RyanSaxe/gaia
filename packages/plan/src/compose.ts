// Turns a code graph into the plan of a world. Pure: the same graph always gives
// the same plan.

import type { ArchitecturalBrief, CodeGraph } from "@gaia/schema";
import type { Block, Catalog, Leaning } from "./blocks.ts";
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
  fixedIn,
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
import { type Land, landsOf, regionDisplayNames } from "./lands.ts";
import { type CodeDir, type CodeModel, dirsOf, modelOf } from "./model.ts";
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
import {
  type Relief,
  type ShoreHit,
  reliefOf,
  shoreProximity,
} from "./waters.ts";
import {
  type DistrictKitChosen,
  type WorldVisionChosen,
  visionOf,
} from "./vision.ts";
import {
  type Paths,
  bentRound,
  roadGuideOf,
  spineWaysOf,
  waysFor,
  waysOf,
} from "./ways.ts";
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
  readonly name: string;
  readonly says: Evidence;
  readonly palette: string;
  readonly chosen: RegionChosen;
  readonly kit: DistrictKitChosen;
  readonly hasWater: boolean;
}

function districtNoteOf(s: Settled): Readonly<Record<string, string>> {
  return {
    district: s.name,
    "district vernacular": s.kit.vernacular,
    "district ecology": s.kit.ecology,
    "district civic theme": s.kit.civicTheme,
  };
}

function charactersFor(
  model: CodeModel,
  d: Divided,
  beside: readonly ReadonlySet<number>[],
  catalog: Catalog,
  judge: Judge,
  known: number,
  brief: PlanBrief,
  vision: WorldVisionChosen,
  engineBrief?: ArchitecturalBrief,
): Settled[] {
  const displayNames = regionDisplayNames(d.regions, model.name);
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
        name: displayNames[index] as string,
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

/** Keeps each hamlet's dry green open before homes settle so neither walls nor ways invade it. */
function reserveGreens(occupied: Occupied, greens: readonly Green[]): void {
  for (const g of greens) {
    if (g.wet) continue;
    occupied.add({
      x: g.x,
      z: g.z,
      foot: 0.88 * g.radius,
      reach: 0,
      as: "green",
    });
  }
}

/** Quiet breathing-meadow budget per region woodland type: [count, radius]. */
const MEADOW_BUDGET: Readonly<
  Record<RegionChosen["woodland"], readonly [number, number]>
> = {
  open: [2, 18],
  "lone-trees": [2, 18],
  copses: [2, 15.5],
  orchard: [2, 15.5],
  "old-wood": [1, 13],
  "pine-stand": [1, 13],
};

function openGreenVistas(
  occupied: Occupied,
  d: Divided,
  greens: readonly Green[],
  foci: readonly Focus[],
): void {
  const add = (x: number, z: number, foot: number): void =>
    occupied.add({ x, z, foot, reach: 0, as: "green" });
  for (const [i, h] of d.hamlets.entries()) {
    const { x, z, radius } = greens[i] as Green;
    add(x, z, 0.94 * radius);
    if (!h.first) continue;
    const { lead } = d.regions[h.region] as RegionDir;
    const mark = foci.find((f) => f.entity === lead.entity) as Focus;
    const far = Math.hypot(mark.x - x, mark.z - z);
    for (let t = 0; t < far - mark.foot; t += 4) {
      const u = far > 1 ? t / far : 0;
      add(
        x + ((mark.x - x) * t) / (far || 1),
        z + ((mark.z - z) * t) / (far || 1),
        4.5 + 4.5 * u,
      );
    }
  }
}

function approachPointFor(
  mark: Focus,
  ways: readonly Way[],
): Point | undefined {
  let best: Point | undefined;
  let bestScore = -Infinity;
  for (const way of ways) {
    for (const p of way.points) {
      const far = Math.hypot(p[0] - mark.x, p[1] - mark.z);
      if (far < mark.foot + 18 || far > mark.foot + 58) continue;
      const score = -Math.abs(far - (mark.foot + 34));
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
  }
  return best;
}

function openRoadVistas(
  occupied: Occupied,
  d: Divided,
  foci: readonly Focus[],
  ways: readonly Way[],
): void {
  for (const r of d.regions) {
    const mark = foci.find((f) => f.entity === r.lead.entity);
    const from = mark === undefined ? undefined : approachPointFor(mark, ways);
    if (mark === undefined || from === undefined) continue;
    const far = Math.hypot(mark.x - from[0], mark.z - from[1]);
    for (let t = 4; t < far - mark.foot - 2; t += 4.5) {
      occupied.add({
        x: from[0] + ((mark.x - from[0]) * t) / far,
        z: from[1] + ((mark.z - from[1]) * t) / far,
        foot: 4.5,
        reach: 0,
        as: "green",
      });
    }
  }
}

function cellsByRegion(d: Divided): number[][] {
  const by = d.regions.map((): number[] => []);
  for (let q = 0; q < d.n * d.n; q++) {
    const ri = d.region[q] as number;
    if (ri >= 0 && (d.plot[q] as number) >= 0) by[ri]?.push(q);
  }
  return by;
}

function reserveOpenPlots(occupied: Occupied, d: Divided): void {
  for (const plot of d.plots) {
    if (!plot.id.startsWith("open:") || plot.cells.length === 0) continue;
    let x = 0;
    let z = 0;
    for (const q of plot.cells) {
      const [px, pz] = pointOf(d, q);
      x += px / plot.cells.length;
      z += pz / plot.cells.length;
    }
    const radius = Math.min(
      24,
      0.62 * Math.sqrt((plot.cells.length * d.step * d.step) / Math.PI),
    );
    if (radius >= 6) {
      occupied.add({ x, z, foot: radius, reach: 0, as: "meadow" });
    }
  }
}

function openBreathingMeadows(
  occupied: Occupied,
  d: Divided,
  chosen: readonly RegionChosen[],
  relief: Relief,
  seeds: CodeModel["seeds"],
): void {
  reserveOpenPlots(occupied, d);
  for (const [ri, cells] of cellsByRegion(d).entries()) {
    const [count, radius] = MEADOW_BUDGET[chosen[ri]?.woodland ?? "copses"];
    const candidates = fixedIn(d, cells, 16)
      .map((q) => {
        const [x, z] = pointOf(d, q);
        const toWall = occupied.toward("walls", x, z, 40);
        const toWater = relief.toWater[q] as number;
        const tie = (seeds(`meadow:${ri}:${q}`) % 1000) / 1000;
        return { x, z, toWall, toWater, score: toWall + 0.15 * toWater + tie };
      })
      .filter((c) => c.toWall > 15 && c.toWater > 7)
      .toSorted((a, b) => b.score - a.score);
    let placed = 0;
    for (const c of candidates) {
      if (placed >= count) break;
      if (occupied.toward("meadow", c.x, c.z, radius * 2.2) < radius * 1.9) {
        continue;
      }
      occupied.add({ x: c.x, z: c.z, foot: radius, reach: 0, as: "meadow" });
      placed++;
    }
  }
}

/**
 * Reserves Triangle-Rule landmark sightline wedges and quiet breathing meadows
 * so landmarks stand proud against the sky and every district keeps restful open grass.
 */
function openVistas(
  occupied: Occupied,
  d: Divided,
  chosen: readonly RegionChosen[],
  relief: Relief,
  greens: readonly Green[],
  foci: readonly Focus[],
  ways: readonly Way[],
  seeds: CodeModel["seeds"],
): void {
  openGreenVistas(occupied, d, greens, foci);
  openRoadVistas(occupied, d, foci, ways);
  openBreathingMeadows(occupied, d, chosen, relief, seeds);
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
  readonly beside: readonly ReadonlySet<number>[];
  readonly occupied: Occupied;
  readonly toWay: Field;
  readonly archetype?: string | undefined;
}

const ROOT_LANDMARK_AFFINITY: Readonly<Record<string, Leaning>> = {
  "pure-library": { keep: 5.8, arcade: 5.0, tower: 4.2, hall: -5.5 },
  "cli-tool": { tower: 6.0, mill: 5.5, keep: 1.5, hall: -5.8 },
  "docs-or-content": { arcade: 6.2, tree: 5.2, tower: 4.2, hall: -5.8 },
  "service-or-api": { mill: 4.5, tower: 4.0, keep: 2.0, hall: -3.5 },
  "engine-and-app-split": { keep: 3.5, mill: 2.5, tower: 1.8, hall: -2.0 },
  "monorepo-platform": { keep: 2.5, arcade: 2.5, mill: 1.8, hall: -1.2 },
  "desktop-or-web-app": { hall: 1.2, arcade: 0.9, mill: 0.6 },
};

const LAND_LANDMARK_FORMS = [
  "tower",
  "mill",
  "keep",
  "arcade",
  "hall",
  "tree",
] as const;

function axisDiversityLeaning(
  regionIdx: number,
  beside: readonly ReadonlySet<number>[],
  byRegion: ReadonlyMap<number, string>,
  used: ReadonlyMap<string, number>,
  share: number,
  countPenalty: number,
  overPenalty: number,
  neighborPenalty: number,
): Record<string, number> {
  const lean: Record<string, number> = {};
  for (const [opt, count] of used) {
    lean[opt] =
      -countPenalty * count - overPenalty * Math.max(0, count - share);
  }
  for (const neighbor of beside[regionIdx] ?? []) {
    const picked = byRegion.get(neighbor);
    if (picked !== undefined) {
      lean[picked] = (lean[picked] ?? 0) - neighborPenalty;
    }
  }
  return lean;
}

function addUnusedLandmarkBoost(
  form: Record<string, number>,
  usedForms: ReadonlyMap<string, number>,
): void {
  for (const opt of LAND_LANDMARK_FORMS) {
    if (!usedForms.has(opt)) {
      form[opt] = (form[opt] ?? 0) + 0.55;
    }
  }
}

function applyLandmarkFormPriors(
  form: Record<string, number>,
  regionIdx: number,
  totalRegions: number,
  formByRegion: ReadonlyMap<number, string>,
  usedForms: ReadonlyMap<string, number>,
  archetype?: string,
): void {
  if (regionIdx === 0 && archetype !== undefined) {
    const affinity = ROOT_LANDMARK_AFFINITY[archetype];
    if (affinity === undefined) return;
    for (const [opt, by] of Object.entries(affinity)) {
      form[opt] = (form[opt] ?? 0) + by;
    }
    return;
  }
  if (totalRegions >= 5 && formByRegion.size >= 3) {
    addUnusedLandmarkBoost(form, usedForms);
  }
}

function landmarkDiversityLeaning(
  regionIdx: number,
  beside: readonly ReadonlySet<number>[],
  totalRegions: number,
  formByRegion: ReadonlyMap<number, string>,
  stoneByRegion: ReadonlyMap<number, string>,
  usedForms: ReadonlyMap<string, number>,
  usedStones: ReadonlyMap<string, number>,
  archetype?: string,
): Readonly<Record<string, Leaning>> {
  const form = axisDiversityLeaning(
    regionIdx,
    beside,
    formByRegion,
    usedForms,
    Math.max(1, Math.floor(totalRegions / 6)),
    0.95,
    2.1,
    2.2,
  );
  applyLandmarkFormPriors(
    form,
    regionIdx,
    totalRegions,
    formByRegion,
    usedForms,
    archetype,
  );
  return {
    form,
    stone: axisDiversityLeaning(
      regionIdx,
      beside,
      stoneByRegion,
      usedStones,
      Math.max(1, Math.ceil(totalRegions / 4)),
      0.4,
      0.7,
      0.9,
    ),
  };
}

const VARIED_BUILDING_KINDS = new Set(["working", "civic", "waterfront"]);

function addCountPenalties(
  target: Record<string, number>,
  counts: ReadonlyMap<string, number> | undefined,
  penalty: number,
): void {
  if (counts === undefined) return;
  for (const [opt, c] of counts) {
    target[opt] = (target[opt] ?? 0) - penalty * c;
  }
}

const MAX_BUILDING_VARIETY_PENALTY = 5.0;

function buildingVarietyLeaning(
  blockId: string,
  regionIdx: number,
  usedInRegion: ReadonlyMap<string, ReadonlyMap<string, number>>,
  usedInWorld: ReadonlyMap<string, ReadonlyMap<string, number>>,
): Readonly<Record<string, Leaning>> | undefined {
  if (!VARIED_BUILDING_KINDS.has(blockId)) return undefined;
  const regMap = usedInRegion.get(`${regionIdx}:${blockId}`);
  const worldMap = usedInWorld.get(blockId);
  if (regMap === undefined && worldMap === undefined) return undefined;
  const kind: Record<string, number> = {};
  const isWaterfront = blockId === "waterfront";
  addCountPenalties(kind, regMap, isWaterfront ? 1.2 : 1.5);
  addCountPenalties(kind, worldMap, isWaterfront ? 0.2 : 0.35);
  for (const [opt, penalty] of Object.entries(kind)) {
    kind[opt] = Math.max(-MAX_BUILDING_VARIETY_PENALTY, penalty);
  }
  return { kind };
}

interface PlacementTrackers {
  readonly formByRegion: Map<number, string>;
  readonly stoneByRegion: Map<number, string>;
  readonly usedForms: Map<string, number>;
  readonly usedStones: Map<string, number>;
  readonly usedBuildingInRegion: Map<string, Map<string, number>>;
  readonly usedBuildingInWorld: Map<string, Map<string, number>>;
}

function recordPlacedVariety(
  placed: Placed,
  isLandmark: boolean,
  focusRegion: number,
  physIndex: number,
  trackers: PlacementTrackers,
): void {
  if (isLandmark) {
    const f = placed.chosen.form;
    if (f !== undefined) {
      trackers.formByRegion.set(focusRegion, f);
      trackers.usedForms.set(f, (trackers.usedForms.get(f) ?? 0) + 1);
    }
    const st = placed.chosen.stone;
    if (st !== undefined) {
      trackers.stoneByRegion.set(focusRegion, st);
      trackers.usedStones.set(st, (trackers.usedStones.get(st) ?? 0) + 1);
    }
    return;
  }
  const k = VARIED_BUILDING_KINDS.has(placed.kind)
    ? placed.chosen.kind
    : undefined;
  if (k === undefined) return;
  const rMap = heldIn(
    trackers.usedBuildingInRegion,
    `${physIndex}:${placed.kind}`,
    () => new Map<string, number>(),
  );
  rMap.set(k, (rMap.get(k) ?? 0) + 1);
  const wMap = heldIn(
    trackers.usedBuildingInWorld,
    placed.kind,
    () => new Map<string, number>(),
  );
  wMap.set(k, (wMap.get(k) ?? 0) + 1);
}

function placeLandmarksInOrder(
  laid: Laid,
  gathered: readonly Gathered[],
  says: Map<string, Evidence>,
  trackers: PlacementTrackers,
  settingOf: (thing: Standing, focus: Focus, phys: Settled) => Setting,
): ReadonlyMap<string, Placed> {
  const { model, judge, regions, beside, archetype } = laid;
  const hearts = gathered
    .filter(
      ({ focus }) => focus.seat === "heart" && focus.block.id === "landmark",
    )
    .toSorted((a, b) => a.focus.region - b.focus.region);
  const prePlaced = new Map<string, Placed>();
  for (const { focus } of hearts) {
    const phys = regions[focus.region] as Settled;
    const from = focus.entity.file ?? focus.entity.directory;
    const extraLean = landmarkDiversityLeaning(
      focus.region,
      beside,
      regions.length,
      trackers.formByRegion,
      trackers.stoneByRegion,
      trackers.usedForms,
      trackers.usedStones,
      archetype,
    );
    const placed = placedAs(
      focus,
      heldIn(says, from, () => blended(phys.says, evidenceOf([from]))),
      phys,
      settingOf(focus, focus, phys),
      judge,
      model.seeds,
      extraLean,
    );
    recordPlacedVariety(placed, true, focus.region, phys.index, trackers);
    prePlaced.set(focus.entity.id, placed);
  }
  return prePlaced;
}

/** Gives every thing of a place its look, settling landmarks from District 0 outward first so root silhouettes lead before neighbors contrast. */
function placedOf(laid: Laid, gathered: readonly Gathered[]): Placed[] {
  const { model, judge, d, relief, regions, occupied, toWay } = laid;
  const says = new Map<string, Evidence>();
  const trackers: PlacementTrackers = {
    formByRegion: new Map(),
    stoneByRegion: new Map(),
    usedForms: new Map(),
    usedStones: new Map(),
    usedBuildingInRegion: new Map(),
    usedBuildingInWorld: new Map(),
  };
  const regionAt = (x: number, z: number, fallback: number): Settled => {
    const q = cellAt(d, x, z);
    const ri = q >= 0 ? (d.region[q] as number) : -1;
    return (regions[ri >= 0 ? ri : fallback] ?? regions[fallback]) as Settled;
  };
  const settingOf = ({ x, z }: Standing, f: Focus, phys: Settled): Setting => ({
    water: relief.toWater[cellAt(d, x, z)] as number,
    home: occupied.toward("walls", x, z, 10),
    way: toWay(x, z),
    gathering: f.gathering,
    woodland: phys.chosen.woodland,
  });
  const preLandmarks = placeLandmarksInOrder(
    laid,
    gathered,
    says,
    trackers,
    settingOf,
  );
  return gathered.flatMap(({ focus, around }) => {
    const ownCountry = regions[focus.region] as Settled;
    return [focus, ...around].map((thing) => {
      if (thing.seat === "heart" && thing.block.id === "landmark") {
        const done = preLandmarks.get(thing.entity.id);
        if (done !== undefined) return done;
      }
      const from = thing.entity.file ?? thing.entity.directory;
      const phys =
        thing.seat === "heart"
          ? ownCountry
          : regionAt(thing.x, thing.z, focus.region);
      const extraLean = buildingVarietyLeaning(
        thing.block.id,
        phys.index,
        trackers.usedBuildingInRegion,
        trackers.usedBuildingInWorld,
      );
      const placed = placedAs(
        thing,
        heldIn(says, from, () => blended(phys.says, evidenceOf([from]))),
        phys,
        settingOf(thing, focus, phys),
        judge,
        model.seeds,
        extraLean,
      );
      recordPlacedVariety(placed, false, focus.region, phys.index, trackers);
      return placed;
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
      name: s.name,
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
  readonly settled: readonly Settled[];
  readonly hearts: ReadonlyMap<string, Block>;
  readonly beside: readonly ReadonlySet<number>[];
  readonly choosing: Choosing;
  readonly choices: Choices;
  readonly draftStands: Stands;
  readonly stands: Stands;
  /** How the land lay the last time. */
  readonly had: Remembered | undefined;
}

/**
 * Road-first layout: landmarks settle first, then arterial spine ways sweep
 * between them around the reserved hamlet greens, then village homes align to
 * those lanes before local connector lanes finish the network.
 */
function pathsFor(
  { model, had }: Given,
  d: Divided,
  relief: Relief,
  settler: Settler,
  occupied: Occupied,
): { readonly homes: readonly Focus[]; readonly paths: Paths } {
  let baseWays: readonly Way[] = [];
  let baseJoined: readonly (readonly [string, string])[] = [];
  if (had === undefined) reserveGreens(occupied, settler.greens);
  const homes = settler.raiseRoadFirst(
    (hearts) => {
      const spine = spineWaysOf(model, d, relief, hearts, settler.greens);
      baseWays = spine.ways;
      baseJoined = spine.joined;
      treadInto(occupied, baseWays);
      return roadGuideOf(baseWays);
    },
    (stood) => {
      baseWays = bentRound(waysFor(had?.ways ?? [], stood), stood);
      baseJoined = (had?.joined ?? []).filter((ends) =>
        ends.every((id) => settler.stayed.has(id)),
      );
      treadInto(occupied, baseWays);
      return roadGuideOf(baseWays);
    },
  );
  const ways = bentRound(baseWays, homes);
  const paths = waysOf(
    model,
    d,
    relief,
    homes,
    { ways, joined: baseJoined },
    settler.greens,
  );
  const trodden = new Set(baseWays.map((way) => way.points));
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
    vision,
    outskirts,
    settled,
    hearts,
    beside,
    choosing,
    choices,
    draftStands,
    stands,
    had,
  } = given;
  const { seeds } = model;
  const { judge } = choosing;
  const d =
    had === undefined
      ? divide(
          model,
          stands,
          catalog.blocks,
          wider,
          outskirts.waters,
          draftStands,
        )
      : divideAgain(model, stands, catalog.blocks, had, wider, draftStands);
  // Whole and positive wherever 32 bits hold it.
  const seed = seeds("world") >>> 1;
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
    hearts,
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
  // Open greens, Triangle-Rule landmark sightlines, and quiet breathing meadows before smaller things gather.
  openVistas(occupied, d, chosen, relief, settler.greens, homes, ways, seeds);
  // What the files hold stands again before anything new looks for ground.
  let again: ReturnType<typeof definitionsAgain> = new Map();
  const foci = [
    ...homes,
    ...settler.rest(homes, toWay, () => {
      if (had === undefined) return;
      again = definitionsAgain(model, had, choosing, occupied);
    }),
  ];
  const quiets = foci.map((f) => {
    const { cells } = d.plots[f.plot] as Plot;
    return quietOf(f, cells.length * d.step * d.step, foci);
  });
  for (const { x, z, radius } of quiets) {
    occupied.add({ x, z, foot: radius, reach: 0, as: "quiet" });
  }

  const shoreAt = (x: number, z: number): ShoreHit =>
    shoreProximity(relief, x, z);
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
            shoreAt,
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
  const laid = {
    model,
    judge,
    d,
    relief,
    regions: settled,
    beside,
    occupied,
    toWay,
    archetype: given.engineBrief?.project.archetype,
  };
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

function preliminaryDivision(
  model: CodeModel,
  catalog: Catalog,
  outskirts: OutskirtsChosen,
  had: Remembered | undefined,
): { readonly draftD: Divided; readonly draftStands: Stands } {
  const draftChoosing = choosingFor(model, catalog.blocks, standIn, had?.at);
  const draftStands: Stands = new Map(
    dirsOf(model.root)
      .flatMap((dir) => [dir, ...dir.files])
      .map((m) => [m.entity.id, draftChoosing.block(m, "plot")]),
  );
  const widest = had === undefined ? WIDEST : WIDEST_AGAIN;
  for (let wider = 0; ; wider++) {
    try {
      const draftD =
        had === undefined
          ? divide(model, draftStands, catalog.blocks, wider, outskirts.waters)
          : divideAgain(model, draftStands, catalog.blocks, had, wider);
      return { draftD, draftStands };
    } catch (error) {
      if (!(error instanceof NoRoom) || wider === widest) throw error;
    }
  }
}

interface RegionPlotMix {
  home: number;
  working: number;
  civic: number;
}

function plotMixLeaningOf(counts: RegionPlotMix): Record<string, number> {
  const blockLean: Record<string, number> = {};
  if (counts.home === 0 && counts.working + counts.civic >= 2) {
    blockLean.home = 1.45;
    blockLean.working = -0.65;
  } else if (counts.working >= 2 && counts.working > counts.home) {
    blockLean.working = -Math.min(1.8, 0.45 * (counts.working - counts.home));
    blockLean.home = 0.55;
  }
  if (counts.civic >= 4) {
    blockLean.civic = -Math.min(2.4, 0.45 * (counts.civic - 3));
  }
  return blockLean;
}

function recordPlotMix(counts: RegionPlotMix, blockId: string): void {
  if (blockId === "home") counts.home++;
  else if (blockId === "working") counts.working++;
  else if (blockId === "civic") counts.civic++;
}

function settlePlotStands(
  model: CodeModel,
  draftD: Divided,
  settled: readonly Settled[],
  hearts: ReadonlyMap<string, Block>,
  choosing: Choosing,
): Stands {
  const regionPlotCounts = new Map<number, RegionPlotMix>();
  const stands = new Map<string, Block>();
  for (const m of dirsOf(model.root).flatMap((dir) => [dir, ...dir.files])) {
    const ri = draftD.regionOf.get(m.entity.id);
    const district =
      ri === undefined ? undefined : districtNoteOf(settled[ri] as Settled);
    const counts =
      ri === undefined
        ? undefined
        : heldIn(regionPlotCounts, ri, () => ({
            home: 0,
            working: 0,
            civic: 0,
          }));
    const blockLean = counts === undefined ? {} : plotMixLeaningOf(counts);
    const chosen = choosing.block(m, "plot", {
      ...(district === undefined ? {} : { district }),
      ...(Object.keys(blockLean).length > 0 ? { blockLean } : {}),
    });
    stands.set(m.entity.id, chosen);
    if (counts !== undefined && !hearts.has(m.entity.id)) {
      recordPlotMix(counts, chosen.id);
    }
  }
  return stands;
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
  // Stage 0: establish cohesive World Vision and Outskirts from the Architectural Brief before districts or plots.
  const worldBrief = worldBriefOf(graph, model, engineBrief);
  const vision = visionOf(model, worldBrief, choices.judge, engineBrief);
  const outskirts = outskirtsOf(model, choices.judge, worldBrief, engineBrief);
  const choosing = choosingFor(model, catalog.blocks, choices.judge, had?.at);
  // Stage 1: settle districts, their architectural/ecological kits, and region hearts before individual hero plots.
  const { draftD, draftStands } = preliminaryDivision(
    model,
    catalog,
    outskirts,
    had,
  );
  const beside = besideEach(draftD);
  const known = had?.regions.length ?? 0;
  const planBrief = briefOf(graph, model, draftD, engineBrief);
  const settled = charactersFor(
    model,
    draftD,
    beside,
    catalog,
    choices.judge,
    known,
    planBrief,
    vision,
    engineBrief,
  );
  const hearts = new Map<string, Block>(
    draftD.regions.map((r, i) => [
      r.lead.entity.id,
      choosing.block(r.lead, "heart", {
        district: districtNoteOf(settled[i] as Settled),
      }),
    ]),
  );
  // Stage 2a: settle plot stands with full settled district kit context and balanced village mix.
  const stands = settlePlotStands(model, draftD, settled, hearts, choosing);
  return {
    graph,
    model,
    catalog,
    engineBrief,
    vision,
    outskirts,
    settled,
    hearts,
    beside,
    choosing,
    choices,
    draftStands,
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
