// Works out what the ear needs to know of every place in a world. It asks the same land
// that is painted, so a step on a path is heard where one sees the path.

import { type MeasuredLand, UNDERFOOT, footfallOn, gatesOf } from "@gaia/land";
import { smooth } from "@gaia/numbers";
import { type Placed, type Point, wholeness } from "@gaia/plan";
import type { EarshotLists, Sheet } from "../../earshot.ts";
import { type LaidRecord, laid } from "../../laid.ts";
import type { Site } from "../site.ts";
import { drawersOf } from "./drawers.ts";
import { greatness, healthFrom, sizeOf, weightFrom } from "./mood.ts";
import { byte, patchesOf, sheetOf } from "./sheets.ts";
import { type Block, viewsOver } from "./view.ts";

export interface EarshotOrder {
  readonly type: "earshot";
}

/** Meters between the points of each sheet. */
const FOOT = 0.5;
const CROWNS = 2;
const LARGE = 4;
/** Meters between two points along a brook, a shore and the sea. */
const BROOK = 5.5;
const SHORE = 6;
const COAST = 12;

/** Points along a line, `apart` meters from each other. */
function along(points: readonly Point[], apart: number): Point[] {
  const out: Point[] = [];
  let wait = apart / 2;
  for (const [k, [bx, bz]] of points.entries()) {
    if (k === 0) continue;
    const [ax, az] = points[k - 1] as Point;
    const long = Math.hypot(bx - ax, bz - az);
    let at = wait;
    for (; at < long; at += apart) {
      const t = at / long;
      out.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
    wait = at - long;
  }
  return out;
}

/** Points along the sea, if the world has one, as far as it is heard. */
function coastOf({ wild, plan }: MeasuredLand): Point[] {
  const { seaward, toSea } = wild;
  if (seaward === undefined) return [];
  const half = plan.size / 2;
  const [s, c] = [Math.sin(seaward), Math.cos(seaward)];
  const out: Point[] = [];
  for (let t = -half * 1.4; t <= half * 1.4; t += COAST) {
    const at = (far: number): Point => [far * s + t * c, far * c - t * s];
    let far = half;
    for (let k = 0; k < 24; k++) far += toSea(...at(far));
    if (Math.abs(toSea(...at(far))) < 2) out.push(at(far));
  }
  return out;
}

const isCrown = ({ kind }: Placed): boolean => kind === "tree";
const isBuilt = ({ kind }: Placed): boolean =>
  kind === "home" ||
  kind === "landmark" ||
  kind === "working" ||
  kind === "civic";

/** Minimum wholeness for built waterworks to carry flowing water (`tired`..`thriving`, matching `age <= 2`; `failing` and `ruined` run dry). */
const FLOWING_WHOLENESS = 0.25;

/** Whether a placed structure carries live, audible water (fountains, aqueducts, arcades, weirs, watermills). */
export function isWaterWork({
  kind,
  chosen,
  entity,
}: Pick<Placed, "kind" | "chosen" | "entity">): boolean {
  if (wholeness(entity.quality) < FLOWING_WHOLENESS) return false;
  switch (kind) {
    case "civic":
      return (
        chosen["kind"] === "fountain" || chosen["kind"] === "aqueduct-arch"
      );
    case "landmark":
      return chosen["form"] === "arcade";
    case "waterfront":
      return chosen["kind"] === "weir";
    case "working":
      return chosen["kind"] === "watermill";
    default:
      return false;
  }
}

/** Sound points for every flowing built water feature in `placed`. */
export function waterWorksOf(
  placed: readonly Pick<Placed, "kind" | "chosen" | "entity" | "x" | "z">[],
): Point[] {
  return placed.filter(isWaterWork).map(({ x, z }): Point => [x, z]);
}

const BUILT_TALL: Readonly<Record<string, (size: number) => number>> = {
  home: (size) => 7 + size,
  landmark: (size) => 8 + 4 * size,
  working: (size) => 8 + 2 * size,
  civic: (size) => 5 + size,
};

/** What a view ends at. A crown begins well over the ground and is about twice as high as it reaches. */
function blockOf(thing: Placed, y: number): Block {
  const { x, z, reach, foot, kind } = thing;
  if (isCrown(thing)) {
    return {
      x,
      z,
      radius: 0.85 * reach,
      low: y + 0.5 * reach,
      high: y + 1.8 * reach,
    };
  }
  const size = Math.round(4 * sizeOf(thing));
  const tall = BUILT_TALL[kind]?.(size) ?? 7 + size;
  return { x, z, radius: 0.8 * foot, low: y - 3, high: y + tall };
}

function crownsOver(
  trees: readonly Placed[],
): (x: number, z: number) => number {
  // No crown reaches farther than a drawer is wide.
  const near = drawersOf(trees, 16);
  return (x, z) => {
    let open = 1;
    for (const tree of near(x, z)) {
      const off = Math.hypot(tree.x - x, tree.z - z);
      open *= 1 - smooth(tree.reach * 1.5, tree.reach * 0.4, off);
    }
    return 1 - open;
  };
}

const flat = (points: readonly Point[]): Float32Array =>
  Float32Array.from(points.flat());

export function listsOf(
  land: MeasuredLand,
  placed: readonly Placed[],
): EarshotLists {
  const { streams, waters } = land.plan.ground;
  return {
    houses: Float32Array.from(
      placed.filter(isBuilt).flatMap((h) => [h.x, h.z, greatness(h)]),
    ),
    trees: Float32Array.from(
      placed
        .filter(isCrown)
        .flatMap((t) => [t.x, t.z, t.reach, wholeness(t.entity.quality)]),
    ),
    brooks: flat([
      ...streams.flatMap(({ points }) => along(points, BROOK)),
      ...waterWorksOf(placed),
    ]),
    shores: flat(
      waters.flatMap(({ shore }) =>
        along([...shore, shore[0] as Point], SHORE),
      ),
    ),
    coast: flat(coastOf(land)),
    gates: flat(gatesOf(land.held.yards)),
  };
}

const TURN = 2 * Math.PI;

function viewSheets(
  land: MeasuredLand,
  placed: readonly Placed[],
  half: number,
): { readonly open: Sheet; readonly toward: Sheet } {
  const standing = placed.filter((p) => isCrown(p) || isBuilt(p));
  const blocks = standing.map((p) => blockOf(p, land.height(p.x, p.z)));
  const viewAt = viewsOver(land.height, blocks, half);
  const toward: number[] = [];
  const open = sheetOf(half, LARGE, (x, z) => {
    const view = viewAt(x, z);
    toward.push(Math.floor((view.toward / TURN) * 256) & 255);
    return byte(view.open);
  });
  const data = new Uint8Array(open.data.length);
  data.set(toward);
  return { open, toward: { ...open, data } };
}

export function makeEarshot(_: EarshotOrder, { land, plan }: Site): LaidRecord {
  const half = plan.size / 2;
  const { placed } = plan;
  const { under, care } = footfallOn(land);
  const crowns = crownsOver(placed.filter(isCrown));
  const health = healthFrom(care);
  const weight = weightFrom(placed.filter(isBuilt));
  return laid({
    type: "earshot",
    half,
    under: patchesOf(half, FOOT, (x, z) => UNDERFOOT.indexOf(under(x, z))),
    crowns: sheetOf(half, CROWNS, (x, z) => byte(crowns(x, z))),
    health: sheetOf(half, LARGE, (x, z) => byte(health(x, z))),
    weight: sheetOf(half, LARGE, (x, z) => byte(weight(x, z))),
    ...viewSheets(land, placed, half),
    lists: listsOf(land, placed),
  });
}
