// Paths. The strongest links between places become ways, and they share one
// network as real footpaths do: a later way joins an earlier one where it can and
// ends there.

import { type Divided, cellAt, pointOf } from "./divide.ts";
import type { Green } from "./facing.ts";
import type { Focus } from "./focus.ts";
import { type CodeModel, parentOf } from "./model.ts";
import type { Joined } from "./memory.ts";
import { byText, cents, heldIn } from "./numbers.ts";
import {
  Least,
  eachAround,
  distances,
  isIn,
  meander,
  nearestOn,
  smoothLine,
} from "./raster.ts";
import type { Relief } from "./waters.ts";
import {
  type Crossing,
  type Point,
  type Stream,
  type Way,
  wayHalf,
} from "./world.ts";

/** Meters from a foot to the middle of the nearest way. */
const CLEAR = 1.7;
/** The same where a way still passes with its whole width. */
const TIGHT = 1.53;
/** What it counts for that one folder lies in another, against the links of the code: as much as one reference. */
const LIES_IN = 0.25;
/** What a stride costs on a way that is trodden already, against one through the grass. */
const TROD = 0.32;

/** Where a path meets a place: a step outside its front. */
const frontOf = (f: Focus): Point => [
  f.x + Math.sin(f.turn) * (f.foot + CLEAR),
  f.z + Math.cos(f.turn) * (f.foot + CLEAR),
];

const farBetween = (a: Focus, b: Focus): number =>
  Math.hypot(a.x - b.x, a.z - b.z);

interface Want {
  readonly from: Focus;
  readonly to: Focus;
  readonly weight: number;
}

/** The places that ways lead to, by the code they stand for. */
class Stops {
  readonly #byId: ReadonlyMap<string, Focus>;
  readonly size: number;

  constructor(homes: readonly Focus[]) {
    this.#byId = new Map(homes.map((f) => [f.entity.id, f]));
    this.size = homes.length;
  }

  of(id: string): Focus | undefined {
    return this.#byId.get(id);
  }

  /** The nearest place of a directory over a path. */
  above(path: string): Focus | undefined {
    for (let p = path; p !== "";) {
      p = parentOf(p);
      const stop = this.of(`dir:${p}`);
      if (stop !== undefined) return stop;
    }
    return undefined;
  }

  for(path: string): Focus | undefined {
    return this.of(`file:${path}`) ?? this.above(path);
  }
}

/** The links of the code between places, the strongest first. A link counts for less the farther it has to go, so the first ways are the ones people would really walk. */
function linksBetween(model: CodeModel, stops: Stops): Want[] {
  const sum = new Map<string, { from: Focus; to: Focus; weight: number }>();
  for (const l of model.links) {
    const a = stops.for(l.from);
    const b = stops.for(l.to);
    if (a === undefined || b === undefined || a === b) continue;
    const [from, to] = a.entity.id < b.entity.id ? [a, b] : [b, a];
    const key = `${from.entity.id}\n${to.entity.id}`;
    heldIn(sum, key, () => ({ from, to, weight: 0 })).weight += l.weight;
  }
  const pullOf = ({ from, to, weight }: Want): number =>
    weight / (1 + farBetween(from, to) / 45);
  const nameOf = ({ from, to }: Want): string => from.entity.id + to.entity.id;
  return [...sum.values()].toSorted(
    (a, b) => pullOf(b) - pullOf(a) || byText(nameOf(a), nameOf(b)),
  );
}

/** Which places are joined already, by whatever way round. */
class Together {
  readonly #under = new Map<Focus, Focus>();

  #top(f: Focus): Focus {
    let top = f;
    for (;;) {
      const over = this.#under.get(top);
      if (over === undefined) return top;
      top = over;
    }
  }

  are(a: Focus, b: Focus): boolean {
    return this.#top(a) === this.#top(b);
  }

  join(a: Focus, b: Focus): void {
    const [p, q] = [this.#top(a), this.#top(b)];
    if (p !== q) this.#under.set(p, q);
  }
}

/** The links that are to become ways, as they are chosen one after another. */
class Wants {
  readonly all: Want[] = [];
  readonly #stops: Stops;
  readonly #joined = new Together();
  readonly #degree = new Map<Focus, number>();

  constructor(stops: Stops, had: readonly Joined[]) {
    this.#stops = stops;
    for (const [a, b] of had) {
      const [from, to] = [stops.of(a), stops.of(b)];
      if (from !== undefined && to !== undefined) this.#joined.join(from, to);
    }
  }

  #take(want: Want): void {
    this.all.push(want);
    this.#joined.join(want.from, want.to);
    for (const f of [want.from, want.to]) {
      this.#degree.set(f, (this.#degree.get(f) ?? 0) + 1);
    }
  }

  /** Takes the links between what is not joined yet, and returns the others. */
  join(links: readonly Want[]): Want[] {
    return links.filter((link) => {
      const isSpare = this.#joined.are(link.from, link.to);
      if (!isSpare) this.#take(link);
      return isSpare;
    });
  }

  /** The way from each village to the one its folder lies in. */
  upwards({ regions }: Divided): Want[] {
    return regions.slice(1).flatMap(({ lead }): Want[] => {
      const from = this.#stops.of(lead.entity.id);
      const to = this.#stops.above(lead.path);
      return from === undefined || to === undefined
        ? []
        : [{ from, to, weight: LIES_IN }];
    });
  }

  /** Closes at most so many loops with strong links, so a walk need not turn back. */
  close(spare: readonly Want[], most: number): void {
    const isFree = (f: Focus): boolean => (this.#degree.get(f) ?? 0) < 4;
    let loops = most;
    for (const link of spare) {
      if (loops === 0) return;
      const { from, to } = link;
      if (!isFree(from) || !isFree(to) || farBetween(from, to) >= 170) continue;
      this.#take(link);
      loops--;
    }
  }
}

/** Which places to join: the strongest links that connect them, then each village still apart to the one its folder lies in. A home that nothing links to has no way to its door. `had` holds those that are joined already. */
function wanted(
  model: CodeModel,
  d: Divided,
  homes: readonly Focus[],
  had: readonly Joined[],
): readonly Want[] {
  const stops = new Stops(homes);
  const wants = new Wants(stops, had);
  const spare = wants.join(linksBetween(model, stops));
  wants.join(wants.upwards(d));
  // The loops of a world that is laid out again are there already.
  if (had.length === 0) wants.close(spare, Math.ceil(stops.size * 0.16));
  return wants.all;
}

/** Adds stride cost across dry village greens so lanes curve around them instead of cutting through. */
function avoidGreens(
  d: Divided,
  greens: readonly Green[],
  cost: Float64Array,
): void {
  const { n, step, min } = d;
  for (const g of greens) {
    if (g.wet || g.radius < 4) continue;
    const keep = g.radius * 0.82;
    const k = Math.ceil(keep / step);
    const ci = Math.floor((g.x - min) / step);
    const cj = Math.floor((g.z - min) / step);
    for (let j = Math.max(0, cj - k); j <= Math.min(n - 1, cj + k); j++) {
      for (let i = Math.max(0, ci - k); i <= Math.min(n - 1, ci + k); i++) {
        const q = j * n + i;
        if (cost[q] === Infinity) continue;
        const [x, z] = pointOf(d, q);
        const far = Math.hypot(x - g.x, z - g.z);
        if (far < keep) cost[q] = (cost[q] as number) + 4.5 * (1 - far / keep);
      }
    }
  }
}

/** Extra stride cost for steep terrain gradients so lanes wind around limestone cliffs instead of climbing straight up them. */
function slopePenalty(slope: number): number {
  const steep = Math.max(0, slope - 0.35);
  const cliff = Math.max(0, slope - 0.52);
  return 5 * slope + 28 * steep * steep + 160 * cliff * cliff;
}

/** Local terrain steepness at cell `q`, used to keep lanes off cliff shoulders even when traversing along contour. */
function cellSlope(d: Divided, base: Float64Array, q: number): number {
  const { n, step } = d;
  const i = q % n;
  const j = (q - i) / n;
  const l = base[j * n + Math.max(0, i - 1)] as number;
  const r = base[j * n + Math.min(n - 1, i + 1)] as number;
  const u = base[Math.max(0, j - 1) * n + i] as number;
  const b = base[Math.min(n - 1, j + 1) * n + i] as number;
  return Math.hypot((r - l) / (2 * step), (b - u) / (2 * step));
}

/** What a stride costs on each cell: more through a brook, beside water, across cliffs, across a dry village green and close to a house, and Infinity where nobody can go. */
function strideCosts(
  d: Divided,
  relief: Relief,
  homes: readonly Focus[],
  greens: readonly Green[] = [],
): Float64Array {
  const { n, step, min } = d;
  const toStill = distances(n, step, (q) =>
    relief.waters.some((w) => isIn(w, ...pointOf(d, q))),
  );
  const brook = new Set(
    relief.streams.flatMap((s) => s.points.map(([x, z]) => cellAt(d, x, z))),
  );
  const costOf = (q: number): number => {
    if ((d.plot[q] as number) < 0) return Infinity;
    if ((toStill[q] as number) < step * 1.6) return Infinity;
    if (brook.has(q)) return 8;
    const baseCost = (relief.toWater[q] as number) < 5 ? 2.2 : 1;
    const cliff = Math.max(0, cellSlope(d, relief.base, q) - 0.52);
    return baseCost + 45 * cliff * cliff;
  };
  const cost = Float64Array.from({ length: n * n }, (_, q) => costOf(q));
  avoidGreens(d, greens, cost);
  for (const f of homes) {
    const reach = f.foot + 6;
    const k = Math.ceil(reach / step);
    const ci = Math.floor((f.x - min) / step);
    const cj = Math.floor((f.z - min) / step);
    for (let j = Math.max(0, cj - k); j <= Math.min(n - 1, cj + k); j++) {
      for (let i = Math.max(0, ci - k); i <= Math.min(n - 1, ci + k); i++) {
        const q = j * n + i;
        const [x, z] = pointOf(d, q);
        const far = Math.hypot(x - f.x, z - f.z);
        if (far < f.foot + CLEAR) cost[q] = Infinity;
        else if (far < reach) {
          cost[q] =
            (cost[q] as number) + 2.2 * (1 - (far - f.foot) / (reach - f.foot));
        }
      }
    }
  }
  return cost;
}

/** A way while later links may still use it. */
interface Laid {
  readonly from: string;
  readonly to: string;
  weight: number;
  readonly points: readonly Point[];
  /** How many cells it runs over. */
  readonly cells: number;
}

/** The ways of a world while they are laid, each over the ones before it. */
class Network {
  readonly ways: Laid[] = [];
  readonly #d: Divided;
  readonly #relief: Relief;
  readonly #homes: readonly Focus[];
  readonly #model: CodeModel;
  readonly #cost: Float64Array;
  /** How many of the ways were there before. */
  #kept = 0;
  /** The way that runs over each cell, or -1. */
  readonly #owner: Int32Array;

  constructor(
    model: CodeModel,
    d: Divided,
    relief: Relief,
    homes: readonly Focus[],
    greens: readonly Green[] = [],
  ) {
    this.#model = model;
    this.#d = d;
    this.#relief = relief;
    this.#homes = homes;
    this.#cost = strideCosts(d, relief, homes, greens);
    this.#owner = new Int32Array(d.n * d.n).fill(-1);
  }

  /** Takes over the ways there were, as wide as they were. */
  keep(ways: readonly Way[]): void {
    this.#kept = ways.length;
    for (const way of ways) {
      const id = this.ways.length;
      const cells = way.points.map(([x, z]) => cellAt(this.#d, x, z));
      this.ways.push({ ...way, cells: new Set(cells).size });
      for (const q of cells) {
        if (q >= 0 && (this.#owner[q] as number) < 0) this.#owner[q] = id;
      }
    }
  }

  /** Finds the easiest course between two cells, or null where there is none. */
  #course(start: number, goal: number): number[] | null {
    const { n, step } = this.#d;
    const { base } = this.#relief;
    const cost = this.#cost;
    const dist = new Float64Array(n * n).fill(Infinity);
    const back = new Int32Array(n * n).fill(-1);
    const gi = goal % n;
    const gj = Math.floor(goal / n);
    const left = (q: number): number =>
      TROD * step * Math.hypot((q % n) - gi, Math.floor(q / n) - gj);
    const strideTo = (q: number, p: number, len: number): number => {
      if ((this.#owner[p] as number) >= 0) return TROD;
      const slope =
        Math.abs((base[p] as number) - (base[q] as number)) / (len * step);
      const here = cost[p] === Infinity ? 1 : (cost[p] as number);
      return here + slopePenalty(slope);
    };
    const queue = new Least();
    dist[start] = 0;
    queue.push(left(start), start);
    while (queue.size > 0) {
      const [key, q] = queue.pop();
      if (q === goal) break;
      if (key > (dist[q] as number) + left(q) + 1e-9) continue;
      eachAround(n, q, (p, len) => {
        if (cost[p] === Infinity && p !== goal) return;
        const next = (dist[q] as number) + len * step * strideTo(q, p, len);
        if (next >= (dist[p] as number)) return;
        dist[p] = next;
        back[p] = q;
        queue.push(next + left(p), p);
      });
    }
    if (dist[goal] === Infinity) return null;
    const path: number[] = [];
    for (let q = goal; q >= 0; q = back[q] as number) path.push(q);
    return path.toReversed();
  }

  /** Lays a link. Only its new stretches become ways, and where it runs along an earlier way, that way carries it too. */
  lay(want: Want): void {
    const d = this.#d;
    const a = frontOf(want.from);
    const b = frontOf(want.to);
    const start = cellAt(d, ...a);
    const goal = cellAt(d, ...b);
    if (start < 0 || goal < 0) return;
    const path = this.#course(start, goal);
    if (path === null) return;
    const carried = new Map<number, number>();
    let run: number[] = [];
    let from = a;
    for (const q of path) {
      const on = this.#owner[q] as number;
      if (on < 0) {
        run.push(q);
        continue;
      }
      const { points } = this.ways[on] as Laid;
      const meet = points[nearestOn(points, pointOf(d, q))] as Point;
      this.#stretch(want, from, run, meet);
      run = [];
      from = meet;
      carried.set(on, (carried.get(on) ?? 0) + 1);
    }
    this.#stretch(want, from, run, b);
    for (const [id, cells] of carried) {
      const way = this.ways[id] as Laid;
      if (id >= this.#kept && cells >= 0.4 * way.cells) {
        way.weight += want.weight;
      }
    }
  }

  /** Lays one new stretch over the cells of `run`, unless it is too short to see. */
  #stretch(
    { from, to, weight }: Want,
    start: Point,
    run: readonly number[],
    end: Point,
  ): void {
    const isFirst = this.ways.length === 0 && run.length > 0;
    if (run.length < 2 && !isFirst) return;
    const id = this.ways.length;
    const seed = this.#model.seeds(`${from.entity.id}>${to.entity.id}`);
    const between = run.slice(1, -1).map((q) => pointOf(this.#d, q));
    const points = meander(smoothLine([start, ...between, end], 8, 3), 3, {
      sway: 2.6,
      wave: 19,
      seed,
    }).map((p) => clearOf(p, this.#homes));
    this.ways.push({
      from: from.entity.id,
      to: to.entity.id,
      weight,
      points,
      cells: run.length,
    });
    for (const [x, z] of points) {
      const q = cellAt(this.#d, x, z);
      if (q >= 0 && (this.#owner[q] as number) < 0) this.#owner[q] = id;
    }
  }
}

/** Moves a point back out of a foot that smoothing pulled its course over. */
function clearOf(point: Point, homes: readonly Focus[]): Point {
  let [x, z] = point;
  let moved = true;
  // Between close neighbors each pushes the point toward the other, a little less every time.
  for (let pass = 0; moved && pass < 24; pass++) {
    moved = false;
    for (const f of homes) {
      const far = Math.hypot(x - f.x, z - f.z);
      const least = f.foot + CLEAR;
      if (far >= least - 0.01 || far === 0) continue;
      moved = true;
      x = f.x + ((x - f.x) / far) * least;
      z = f.z + ((z - f.z) / far) * least;
    }
  }
  return [cents(x), cents(z)];
}

/** Bends ways aside where a house beside them has grown. */
export function bentRound(
  ways: readonly Way[],
  homes: readonly Focus[],
): readonly Way[] {
  const isTight = ([x, z]: Point): boolean =>
    homes.some((f) => Math.hypot(x - f.x, z - f.z) < f.foot + TIGHT);
  return ways.map((way) => {
    if (!way.points.some(isTight)) return way;
    const points = way.points.map((p) => (isTight(p) ? clearOf(p, homes) : p));
    return { ...way, points };
  });
}

/** Where two short pieces of line cross, as a share of the first, or null. */
function crossingOf(
  [ax, az]: Point,
  [bx, bz]: Point,
  [cx, cz]: Point,
  [ex, ez]: Point,
): number | null {
  if (Math.abs(ax - cx) > 12 || Math.abs(az - cz) > 12) return null;
  const det = (bx - ax) * (ez - cz) - (bz - az) * (ex - cx);
  if (Math.abs(det) < 1e-9) return null;
  const t = ((cx - ax) * (ez - cz) - (cz - az) * (ex - cx)) / det;
  const u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / det;
  return t >= 0 && t < 1 && u >= 0 && u < 1 ? t : null;
}

const piecesOf = (points: readonly Point[]): (readonly [Point, Point])[] =>
  points.slice(1).map((p, i) => [points[i] as Point, p]);

function crossingsOf(
  ways: readonly Laid[],
  streams: readonly Stream[],
): Crossing[] {
  const meets = (w: Laid, way: number, s: Stream, stream: number): Crossing[] =>
    piecesOf(w.points).flatMap(([a, b]) =>
      piecesOf(s.points).flatMap(([c, e]) => {
        const t = crossingOf(a, b, c, e);
        if (t === null) return [];
        const turn = Math.atan2(b[0] - a[0], b[1] - a[1]);
        return {
          way,
          stream,
          x: cents(a[0] + t * (b[0] - a[0])),
          z: cents(a[1] + t * (b[1] - a[1])),
          turn: Math.round(turn * 1000) / 1000,
          width: cents(2 * wayHalf(w.weight)),
        };
      }),
    );
  return ways.flatMap((w, way) =>
    streams.flatMap((s, stream) => meets(w, way, s, stream)),
  );
}

/** Meters from the walls of a house within which a way ends at it. */
const AT_DOOR = 8;

const keyOf = ([x, z]: Point): string => `${x},${z}`;

/** Cuts ways back to where they still meet a house or one another, and takes away those that no longer lead anywhere. So where a house is gone its path ends at the last fork. */
export function waysFor(
  ways: readonly Way[],
  homes: readonly Focus[],
): readonly Way[] {
  const isAtHome = ([x, z]: Point): boolean =>
    homes.some((f) => Math.hypot(x - f.x, z - f.z) < f.foot + AT_DOOR);
  let left = ways;
  for (;;) {
    const met = new Map<string, number>();
    for (const key of left.flatMap((w) => [...new Set(w.points.map(keyOf))])) {
      met.set(key, (met.get(key) ?? 0) + 1);
    }
    const isHeld = (p: Point): boolean =>
      (met.get(keyOf(p)) ?? 0) > 1 || isAtHome(p);
    const cut = left.flatMap((way): Way[] => {
      const first = way.points.findIndex(isHeld);
      const last = way.points.findLastIndex(isHeld);
      if (last <= first) return [];
      const isWhole = first === 0 && last === way.points.length - 1;
      return [
        isWhole ? way : { ...way, points: way.points.slice(first, last + 1) },
      ];
    });
    const isDone =
      cut.length === left.length && cut.every((way, i) => way === left[i]);
    if (isDone) return cut;
    left = cut;
  }
}

/** Nearest lane segment seen from a parcel candidate. */
export interface RoadHit {
  readonly dist: number;
  /** Unit vector from the query point toward the nearest point on the lane. */
  readonly dx: number;
  readonly dz: number;
  readonly px: number;
  readonly pz: number;
  readonly half: number;
}

/** Spatial query over the primary arterial lanes, used before village parcels settle. */
export interface RoadGuide {
  readonly nearest: (x: number, z: number) => RoadHit | undefined;
}

/** Builds a fast lane query from already-laid arterial spine ways. */
export function roadGuideOf(ways: readonly Way[]): RoadGuide {
  const segs: readonly (readonly [
    ax: number,
    az: number,
    bx: number,
    bz: number,
    half: number,
  ])[] = ways.flatMap(({ points, weight }) => {
    const half = wayHalf(weight);
    return points.slice(1).map(([bx, bz], i) => {
      const [ax, az] = points[i] as Point;
      return [ax, az, bx, bz, half] as const;
    });
  });
  return {
    nearest(x: number, z: number): RoadHit | undefined {
      if (segs.length === 0) return undefined;
      let bestDist = Infinity;
      let bestPx = 0;
      let bestPz = 0;
      let bestHalf = 0.5;
      for (const [ax, az, bx, bz, half] of segs) {
        const ex = bx - ax;
        const ez = bz - az;
        const len2 = ex * ex + ez * ez;
        const t =
          len2 > 1e-9
            ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len2))
            : 0;
        const px = ax + ex * t;
        const pz = az + ez * t;
        const dist = Math.hypot(px - x, pz - z);
        if (dist < bestDist) {
          bestDist = dist;
          bestPx = px;
          bestPz = pz;
          bestHalf = half;
        }
      }
      if (!Number.isFinite(bestDist)) return undefined;
      const len = bestDist || 1;
      return {
        dist: bestDist,
        dx: (bestPx - x) / len,
        dz: (bestPz - z) / len,
        px: bestPx,
        pz: bestPz,
        half: bestHalf,
      };
    },
  };
}

/** What there is to walk on. */
export interface Paths {
  readonly ways: readonly Way[];
  readonly crossings: readonly Crossing[];
  readonly joined: readonly Joined[];
}

/** Lays the primary arterial spine ways connecting region landmarks before village homes settle. */
export function spineWaysOf(
  model: CodeModel,
  d: Divided,
  relief: Relief,
  hearts: readonly Focus[],
  greens: readonly Green[] = [],
): Paths {
  if (hearts.length < 2) return { ways: [], crossings: [], joined: [] };
  return waysOf(model, d, relief, hearts, { ways: [], joined: [] }, greens);
}

export function waysOf(
  model: CodeModel,
  d: Divided,
  relief: Relief,
  homes: readonly Focus[],
  /** The ways there are already. They come first in what this returns. */
  had: Pick<Paths, "ways" | "joined">,
  greens: readonly Green[] = [],
): Paths {
  const network = new Network(model, d, relief, homes, greens);
  network.keep(had.ways);
  const wants = wanted(model, d, homes, had.joined);
  for (const want of wants) network.lay(want);
  const { ways } = network;
  return {
    ways: ways.map(({ from, to, weight, points }) => ({
      from,
      to,
      weight: cents(weight),
      points,
    })),
    crossings: crossingsOf(ways, relief.streams),
    joined: [
      ...had.joined,
      ...wants.map((w): Joined => [w.from.entity.id, w.to.entity.id]),
    ],
  };
}
