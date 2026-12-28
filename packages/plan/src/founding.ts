// Finds land for a folder that is new and large enough to be a country of its own:
// wide open ground inside, or the new coast where the land has become wider.

import { clamp } from "@gaia/numbers";
import {
  pastTheEdge,
  warpPoint,
  type LandNode,
  divideWithin,
} from "./ground/index.ts";
import {
  type Grounds,
  Layout,
  type Plot,
  type Regions,
  groundIn,
  leastRegion,
  markedBy,
  openId,
  pointOf,
  regionsOf,
} from "./divide.ts";
import { type CodeDir, type CodeModel, dirsOf } from "./model.ts";
import { known } from "./numbers.ts";
import { Least, distances, eachAround } from "./raster.ts";
import type { Seeds } from "./seeds.ts";
import type { Point } from "./world.ts";

/** Meters that a new country keeps from the files, folders, ways and shores there are. */
const APART = 9;
/** Ground this far from the site of every plot is empty. The nearest region only lends it its colors until something new takes it. */
const NOBODYS = 16;
/** Open ground counts only where a country can lie in it that is so many times as long as it is wide, and at least and at most this wide to each side. It is no gap that leads from one clearing to the next. */
const LONG = 8;
const NARROWEST = 10;
const WIDEST = 16;
/** A little more than is needed, since not all of a stretch of land can be used. */
const SPARE = 1.08;

/** A new folder with the regions and the land it asks for. */
export interface Founding {
  readonly dir: CodeDir;
  readonly regions: Regions;
  readonly layout: Layout;
  readonly tree: LandNode;
}

/** The new folders that become countries of their own, and their regions, counted on from `before`. It gives everything in them its region. */
export function foundingsIn(
  model: CodeModel,
  grounds: Grounds,
  regionOf: Map<string, number>,
  before: number,
  regionGrounds: Grounds = grounds,
): Founding[] {
  const total = grounds.ofAll(model.root);
  const regionTotal = regionGrounds.ofAll(model.root);
  const least = leastRegion(regionTotal);
  const isNew = (dir: CodeDir): boolean =>
    dirsOf(dir)
      .flatMap((d) => [d, ...d.files])
      .every((m) => !regionOf.has(m.entity.id));
  const foundings: Founding[] = [];
  let count = before;
  const lookIn = (above: CodeDir): void => {
    for (const dir of above.dirs) {
      if (!isNew(dir) || regionGrounds.ofAll(dir) < least) {
        lookIn(dir);
        continue;
      }
      const part = { ...model, root: dir };
      const regions = regionsOf(part, regionGrounds, regionTotal, count);
      const layout = new Layout(part, grounds, regions, total);
      foundings.push({ dir, regions, layout, tree: layout.tree() });
      count += regions.regions.length;
      for (const [id, region] of regions.regionOf) regionOf.set(id, region);
    }
  };
  lookIn(model.root);
  return foundings;
}

/** The raster of a land, and how far each cell is from the files, folders, ways and shores there are. */
export interface Elbows {
  readonly size: number;
  readonly step: number;
  readonly n: number;
  readonly min: number;
  readonly room: Float64Array;
}

/** The same with all ground that belongs to something. */
interface Open extends Elbows {
  /** The sites of all plots that something stands on. */
  readonly sites: readonly Point[];
  /** How wide the land was before. All that lies outside is new. */
  readonly before: number;
}

/** How deep each free cell lies in ground that is open for `wide` meters to each side. */
function openIn(
  open: Open,
  taken: ReadonlySet<number>,
  wide: number,
): Float64Array {
  const { n, step, room } = open;
  const isFree = (q: number): boolean => {
    if ((room[q] as number) < APART || taken.has(q)) return false;
    const at = pointOf(open, q);
    if (pastTheEdge(open, ...at) > 0) return false;
    if (pastTheEdge({ size: open.before }, ...at) > 0) return true;
    const [x, z] = warpPoint(...at);
    return open.sites.every(([a, b]) => Math.hypot(a - x, b - z) > NOBODYS);
  };
  const deep = distances(n, step, (q) => !isFree(q));
  const toWide = distances(n, step, (q) => (deep[q] as number) >= wide);
  return distances(n, step, (q) => (toWide[q] as number) >= wide);
}

/** So many cells in one piece, as round as open ground allows and close to a point, or nothing where there is no room. */
function stretchOf(
  open: Open,
  taken: ReadonlySet<number>,
  need: number,
  [nx, nz]: Point,
): readonly number[] | undefined {
  const { n, step } = open;
  const wide = clamp(
    Math.sqrt((need * step ** 2) / LONG) / 2,
    NARROWEST,
    WIDEST,
  );
  const deep = openIn(open, taken, wide);
  const worthOf = (q: number): number => {
    const [x, z] = pointOf(open, q);
    return Math.min(deep[q] as number, 60) - Math.hypot(x - nx, z - nz) / 6;
  };
  const starts = Array.from(deep.keys())
    .filter((q) => (deep[q] as number) >= wide)
    .map((q) => ({ q, worth: worthOf(q) }))
    .toSorted((a, b) => b.worth - a.worth || a.q - b.q);
  const seen = new Set<number>();
  for (const { q: start } of starts) {
    if (seen.has(start)) continue;
    const [sx, sz] = pointOf(open, start);
    const queue = new Least();
    const stretch: number[] = [];
    seen.add(start);
    queue.push(0, start);
    while (queue.size > 0 && stretch.length < need) {
      const [, q] = queue.pop();
      stretch.push(q);
      eachAround(n, q, (p) => {
        if (seen.has(p) || (deep[p] as number) < step) return;
        seen.add(p);
        const [x, z] = pointOf(open, p);
        queue.push(Math.hypot(x - sx, z - sz), p);
      });
    }
    if (stretch.length >= need) return stretch;
  }
  return undefined;
}

/** Divides open ground near a point among the code of a new folder, or gives nothing back where there is not enough. It adds the cells to `taken`. */
export function landFor(
  { regions, layout, tree }: Founding,
  open: Open,
  taken: Set<number>,
  near: Point,
  seeds: Seeds,
): Omit<Plot, "cells">[] | undefined {
  const { step, n, min } = open;
  const need = Math.ceil((SPARE * groundIn(tree)) / step ** 2);
  const stretch = stretchOf(open, taken, need, near);
  if (stretch === undefined) return undefined;
  const own = new Set(stretch);
  for (const q of own) taken.add(q);
  const isOwn = (x: number, z: number): boolean =>
    own.has(Math.floor((z - min) / step) * n + Math.floor((x - min) / step));
  const { tree: marked, plain } = markedBy(seeds);
  const openOf = new Map(regions.regions.map((r) => [openId(r.key), r.index]));
  return divideWithin(marked(tree), open, open, isOwn).map((leaf) => {
    const id = plain(leaf.id);
    return {
      id,
      region:
        openOf.get(id) ?? known(regions.regionOf, id.replace(/^lot:/, "dir:")),
      yard: layout.yardOf.get(id) ?? -1,
      sites: leaf.sites.map(({ x, z }): Point => [x, z]),
    };
  });
}
