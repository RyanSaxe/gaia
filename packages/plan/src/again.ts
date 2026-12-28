// Divides land that has been divided before. Every plot keeps the ground it had, and
// ground whose code is gone lies bare. A file that is new settles where there is
// elbow room, and a new folder that is large enough gets land of its own.

import { nearestSite, pastTheEdge, warpPoint } from "./ground/index.ts";
import type { Block } from "./blocks.ts";
import {
  type Divided,
  Grounds,
  LAKE,
  type RegionDir,
  type Stands,
  type Yard,
  drawn,
  fileId,
  lotId,
  openId,
  pointOf,
} from "./divide.ts";
import { NoRoom } from "./focus.ts";
import {
  type Elbows,
  type Founding,
  foundingsIn,
  landFor,
} from "./founding.ts";
import {
  type CodeDir,
  type CodeModel,
  type Member,
  dirsOf,
  guessedQuality,
  isFile,
  parentOf,
} from "./model.ts";
import { byText, cents, heldIn, known, mostOf } from "./numbers.ts";
import { distances } from "./raster.ts";
import type { Remembered } from "./remembered.ts";
import type { Point } from "./world.ts";

/** Meters by which a land becomes wider at a time, half of them on each side, so all that was there stays where it was. */
const GROWS = 32;
/** By this many steps it may do so at once. */
export const WIDEST_AGAIN = 40;
/** A site stands for so much ground in square meters, as those of `divideLand` do. */
const GROUND_OF_SITE = 256;
/** What is new keeps so many meters from the edge of the land, and from the files, folders, ways and shores there are. */
const FROM_EDGE = 8;
const ELBOW = 3;
/** Meters round a new site that count as taken. */
const ROUND_SITE = 6;
const BARE = "bare:";

const plotIdOf = (m: Member): string =>
  isFile(m) ? fileId(m.path) : lotId(m.path);

/** A plot whose cells are not known yet. */
interface OpenPlot {
  id: string;
  readonly region: number;
  yard: number;
  readonly sites: readonly Point[];
}

/** What stands on the land already, and the code that is to stand on it. */
class Land {
  readonly had: Remembered;
  readonly grounds: Grounds;
  readonly dirs: ReadonlyMap<string, CodeDir>;
  readonly members: readonly Member[];
  readonly byId: ReadonlyMap<string, Member>;
  readonly plots: OpenPlot[];
  readonly regionOf = new Map<string, number>();
  readonly #plotAt: Map<string, number>;

  constructor(model: CodeModel, had: Remembered, grounds: Grounds) {
    this.had = had;
    this.grounds = grounds;
    this.dirs = new Map(dirsOf(model.root).map((d) => [d.path, d]));
    this.members = [...this.dirs.values()].flatMap((d) => [d, ...d.files]);
    this.byId = new Map(this.members.map((m) => [m.entity.id, m]));
    this.plots = had.plots.map(({ id, region, hamlet, sites }) => ({
      id,
      region,
      yard: hamlet ?? -1,
      sites,
    }));
    this.#plotAt = new Map(this.plots.map((p, i) => [p.id, i]));
    this.regionOf.set(model.root.entity.id, 0);
    for (const m of this.members) {
      const plot = this.plotOf(m);
      if (plot !== undefined) this.regionOf.set(m.entity.id, plot.region);
    }
  }

  plotOf(m: Member): OpenPlot | undefined {
    const at = this.#plotAt.get(plotIdOf(m));
    return at === undefined ? undefined : this.plots[at];
  }

  add(plot: OpenPlot): void {
    this.#plotAt.set(plot.id, this.plots.push(plot) - 1);
  }

  /** The folder at a path, or the nearest one above it that is still there. */
  dirAt(path: string): CodeDir {
    return this.dirs.get(path) ?? this.dirAt(parentOf(path));
  }

  /** Gives a thing the ground of another whose code is gone. */
  takeOver(m: Member, from: string): void {
    const at = this.#plotAt.get(from);
    if (at === undefined) return;
    const own = this.plotOf(m);
    if (own !== undefined) this.#clear(own);
    (this.plots[at] as OpenPlot).id = plotIdOf(m);
    this.#plotAt.set(plotIdOf(m), at);
  }

  /** Lets the ground of all code that is gone lie bare. */
  clearGone(): void {
    const wanted = new Set(this.members.map(plotIdOf));
    for (const plot of this.plots) {
      const isCode = /^(?:file|lot):/.test(plot.id);
      if (isCode && !wanted.has(plot.id)) this.#clear(plot);
    }
  }

  #clear(plot: OpenPlot): void {
    this.#plotAt.delete(plot.id);
    plot.id = `${BARE}${this.plots.indexOf(plot)}`;
    plot.yard = -1;
  }

  /** The region most of these belong to, as far as it is known. */
  #mostly(of: readonly Member[]): number | undefined {
    const counts = new Map<number, number>();
    for (const m of of) {
      const region = this.regionOf.get(m.entity.id);
      if (region !== undefined) {
        counts.set(region, (counts.get(region) ?? 0) + 1);
      }
    }
    if (counts.size === 0) return undefined;
    return mostOf([...counts], ([, members]) => members)[0];
  }

  /** Gives everything that is new the region of what lies beside it in the code, or of the folder above. */
  joinRegions(): void {
    for (const d of this.dirs.values()) {
      const { id } = d.entity;
      if (!this.regionOf.has(id)) {
        const above = known(this.dirs, parentOf(d.path));
        const all = dirsOf(d).flatMap((c) => [c, ...c.files]);
        const region =
          this.#mostly(all) ?? known(this.regionOf, above.entity.id);
        this.regionOf.set(id, region);
      }
      const beside = this.#mostly(d.files) ?? known(this.regionOf, id);
      for (const f of d.files) {
        if (!this.regionOf.has(f.entity.id)) {
          this.regionOf.set(f.entity.id, beside);
        }
      }
    }
  }
}

/** Regions keep their number, their key and their land. Where the landmark is gone, the weightiest thing that is left leads, or the folder above where nothing is. */
function regionsAgain(land: Land): RegionDir[] {
  const { had, byId, members, regionOf } = land;
  const leads = new Set(
    had.regions.map((r) => r.lead).filter((id) => byId.has(id)),
  );
  const leadOf = (gone: string, index: number, dir: CodeDir): Member => {
    const left = members.filter(
      ({ entity: { id } }) => regionOf.get(id) === index && !leads.has(id),
    );
    if (left.length === 0) return dir;
    const lead = mostOf(left, (m) => m.entity.rank);
    leads.add(lead.entity.id);
    land.takeOver(lead, gone.replace(/^dir:/, "lot:"));
    return lead;
  };
  return had.regions.map((r, index): RegionDir => {
    const dir = land.dirAt(r.directory);
    const lead = byId.get(r.lead) ?? leadOf(r.lead, index, dir);
    const isHere = (m: Member): boolean => regionOf.get(m.entity.id) === index;
    const files = dir.files.filter(isHere);
    const dirs = dir.dirs.filter(isHere);
    const all = [...files, ...dirs].toSorted((a, b) => byText(a.path, b.path));
    const isWhole = lead === dir || all.length === 0;
    const quality = isWhole ? dir.entity.quality : guessedQuality(all);
    return { index, lead, dir, key: r.key, files, dirs, quality };
  });
}

function elbowsOf({ had, byId }: Land, wider: number): Elbows {
  const { step } = had;
  const n = had.n + 2 * wider * Math.ceil(GROWS / 2 / step);
  const min = (-n * step) / 2;
  const cellOf = ([x, z]: Point): number =>
    Math.floor((z - min) / step) * n + Math.floor((x - min) / step);
  const taken = new Set(
    [
      ...had.places.filter((p) => byId.has(p.id)).map((p): Point => [p.x, p.z]),
      ...[...had.ways, ...had.streams].flatMap((line) => line.points),
      ...had.waters.flatMap((water) => water.shore),
    ].map(cellOf),
  );
  return {
    size: had.size + wider * GROWS,
    step,
    n,
    min,
    room: distances(n, step, (q) => taken.has(q)),
  };
}

/** Finds ground for one new file or folder after another. */
class Newcomers {
  readonly #land: Land;
  readonly #regions: readonly RegionDir[];
  readonly #cells: readonly {
    readonly q: number;
    readonly at: Point;
    readonly region: number;
  }[];
  /** How far each cell is from all that has a place already. */
  readonly #room: Float64Array;
  /** Where the first new site of each folder lies. */
  readonly #first = new Map<string, Point>();

  constructor(land: Land, elbows: Elbows, regions: readonly RegionDir[]) {
    this.#land = land;
    this.#room = Float64Array.from(elbows.room);
    this.#regions = regions;
    const { plots } = land;
    const sites = plots.flatMap((p) => p.sites.map(([x, z]) => ({ x, z })));
    const plotOf = plots.flatMap((p) => p.sites.map(() => p));
    this.#cells = Array.from(elbows.room.keys()).flatMap((q) => {
      const at = pointOf(elbows, q);
      if (pastTheEdge(elbows, ...at) > -FROM_EDGE) return [];
      const { id, region } = plotOf[
        nearestSite(sites, ...warpPoint(...at))
      ] as OpenPlot;
      const isKept = id === LAKE || id.startsWith(openId(""));
      return isKept ? [] : [{ q, at, region }];
    });
  }

  settle(m: Member): void {
    const { grounds, regionOf } = this.#land;
    const region = known(regionOf, m.entity.id);
    const ground = isFile(m) ? grounds.ofFile(m) : grounds.ofLot(m);
    const wide = Math.sqrt(ground / Math.PI);
    const folder = isFile(m) ? parentOf(m.path) : m.path;
    const near = heldIn(this.#first, folder, () =>
      this.#besideOf(folder, region),
    );
    const own: Point[] = [];
    const first = this.#spot(wide, region, near, 70);
    if (first === undefined) throw new NoRoom(m.entity.id);
    own.push(first);
    this.#first.set(folder, first);
    while (own.length < Math.round(ground / GROUND_OF_SITE)) {
      const next = this.#spot(wide, region, first, 14);
      if (next === undefined) break;
      own.push(next);
    }
    const yard = grounds.isWalls(m) ? this.#hamletBy(first, region) : -1;
    this.#land.add({
      id: plotIdOf(m),
      region,
      yard,
      sites: own.map((at) => warpPoint(...at).map(cents) as unknown as Point),
    });
  }

  /** The roomiest cell that is not far from a point. */
  #spot(
    wide: number,
    region: number,
    [nx, nz]: Point,
    far: number,
  ): Point | undefined {
    let best: Point | undefined;
    let most = -Infinity;
    for (const { q, at, region: here } of this.#cells) {
      const [x, z] = at;
      const free = this.#room[q] as number;
      if (free < ELBOW) continue;
      const worth =
        (2 * Math.min(free, wide)) / wide -
        Math.hypot(x - nx, z - nz) / far -
        (here === region ? 0 : 3);
      if (worth <= most) continue;
      most = worth;
      best = at;
    }
    if (best !== undefined) this.#take(best);
    return best;
  }

  #take([x, z]: Point): void {
    for (const { q, at } of this.#cells) {
      const far = Math.hypot(x - at[0], z - at[1]) - ROUND_SITE;
      this.#room[q] = Math.min(this.#room[q] as number, far);
    }
  }

  /** The middle of what stands of a folder, or the place of the one above it. */
  #besideOf(folder: string, region: number): Point {
    const { had, dirs } = this.#land;
    const files = known(dirs, folder).files.flatMap(
      (f) => had.at.get(f.entity.id) ?? [],
    );
    if (files.length > 0) {
      return [
        files.reduce((sum, f) => sum + f.x, 0) / files.length,
        files.reduce((sum, f) => sum + f.z, 0) / files.length,
      ];
    }
    const { lead } = this.#regions[region] as RegionDir;
    const by =
      had.at.get(`dir:${parentOf(folder)}`) ?? had.at.get(lead.entity.id);
    return by === undefined ? [0, 0] : [by.x, by.z];
  }

  /** The hamlet of a region whose green lies nearest, or -1 where there is none. */
  #hamletBy([x, z]: Point, region: number): number {
    const near = [...this.#land.had.hamlets.entries()].filter(
      ([, h]) => h.region === region,
    );
    if (near.length === 0) return -1;
    return mostOf(
      near,
      ([, { green }]) => -Math.hypot(green.x - x, green.z - z),
    )[0];
  }
}

/** Lays the land of new folders into open ground. Returns their hamlets. */
function found(
  land: Land,
  elbows: Elbows,
  foundings: readonly Founding[],
  model: CodeModel,
): Yard[] {
  const sites = land.plots
    .filter((plot) => !plot.id.startsWith(BARE))
    .flatMap((plot) => plot.sites);
  const taken = new Set<number>();
  const yards: Yard[] = [];
  for (const founding of foundings) {
    const above = land.dirAt(parentOf(founding.dir.path));
    const near = land.had.at.get(above.entity.id);
    const plots = landFor(
      founding,
      { ...elbows, sites, before: land.had.size },
      taken,
      near === undefined ? [0, 0] : [near.x, near.z],
      model.seeds,
    );
    if (plots === undefined) throw new NoRoom(founding.dir.entity.id);
    const shift = land.had.hamlets.length + yards.length;
    yards.push(...founding.layout.yards);
    for (const { yard, ...plot } of plots) {
      land.add({ ...plot, yard: yard < 0 ? -1 : yard + shift });
    }
  }
  return yards;
}

export function divideAgain(
  model: CodeModel,
  stands: Stands,
  blocks: readonly Block[],
  had: Remembered,
  wider: number,
  regionStands: Stands = stands,
): Divided {
  const grounds = new Grounds(stands, blocks);
  const regionGrounds = new Grounds(regionStands, blocks);
  const land = new Land(model, had, grounds);
  const foundings = foundingsIn(
    model,
    grounds,
    land.regionOf,
    had.regions.length,
    regionGrounds,
  );
  land.joinRegions();
  const regions = [
    ...regionsAgain(land),
    ...foundings.flatMap((f) => f.regions.regions),
  ];
  land.clearGone();
  const elbows = elbowsOf(land, wider);
  const yards = [
    ...had.hamlets.map(({ region, first }): Yard => ({
      region,
      first,
      homes: 0,
    })),
    ...found(land, elbows, foundings, model),
  ];
  const fresh = land.members.filter((m) => land.plotOf(m) === undefined);
  if (fresh.length > 0) {
    const newcomers = new Newcomers(land, elbows, regions);
    const groundOf = (m: Member): number =>
      isFile(m) ? grounds.ofFile(m) : grounds.ofLot(m);
    const inOrder = fresh.toSorted(
      (a, b) => groundOf(b) - groundOf(a) || byText(a.path, b.path),
    );
    for (const m of inOrder) newcomers.settle(m);
  }
  const leads = new Set(regions.map((r) => r.lead));
  const homes = yards.map(() => 0);
  for (const m of land.members) {
    const yard = land.plotOf(m)?.yard ?? -1;
    if (yard < 0 || leads.has(m) || !grounds.isWalls(m)) continue;
    homes[yard] = (homes[yard] as number) + 1;
  }
  return {
    ...drawn(
      elbows,
      land.plots,
      yards.map((yard, i) => ({ ...yard, homes: homes[i] as number })),
    ),
    drawn: had.drawn,
    regions,
    regionOf: land.regionOf,
  };
}
