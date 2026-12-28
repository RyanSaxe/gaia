// Brings life out to where people walk. A file keeps most of what it holds round
// its focus, and lends the rest to the bare ground near it: a few things of mixed
// height at a bend of a way, on a shore, beside the approach to a great house or
// out on an open slope. Each such company stands close together and leaves the
// ground round it quiet.

import type { Stature } from "./blocks.ts";
import type { RegionChosen } from "./character.ts";
import { type Divided, cellAt, pointOf } from "./divide.ts";
import type { Green, Field } from "./facing.ts";
import { type Focus, isHouse, statureOf } from "./focus.ts";
import { byText, cents, heldIn, sumOf } from "./numbers.ts";
import {
  type Disc,
  type Hold,
  type Occupied,
  holdOf,
  maxSlopeOf,
} from "./occupied.ts";
import { distances } from "./raster.ts";
import { type Rand, type Seeds, chanceOf, rand } from "./seeds.ts";
import type { Standing } from "./thing.ts";
import { type Relief, WATERFRONT_REACH, shoreProximity } from "./waters.ts";
import type { Point } from "./world.ts";

/** What a file has gathered. */
export interface Gathered {
  focus: Focus;
  readonly around: Standing[];
  /** The things that left for a company, by the ids of their entities, so the file's own place can still be measured. */
  readonly lent: Set<string>;
  /** What stands where it stood before, and is not lent out any more. */
  readonly stayed: ReadonlySet<string>;
}

type Sort = "approach" | "green" | "way" | "shore" | "home" | "open";

/** A spot for a company. */
interface Site {
  readonly x: number;
  readonly z: number;
  readonly sort: Sort;
  /** How far away the next thing may be here, in meters. */
  readonly want: number;
  /** Where the company faces. */
  readonly face: number;
  readonly seed: number;
}

/** Sites lie on a loose lattice this wide, tied to the world and not to what stands on it, so an edit does not shift them. */
const LATTICE = 6.5;
/** The share of a file's low things that may leave, that of a wood's trees, and how many trees make a wood. */
const LEND_LOW = 0.4;
const LEND_TREES = 0.2;
const LEND_OPEN_TREES = 0.1;
const FROM_TREES = 5;
/** How often a file or a folder with nothing round it joins a company itself. */
const LEND_ALONE = 0.55;
/** How far a thing may stand from its file. */
const FARTHEST = 45;
const FARTHEST_TO_SHORE = 70;
const LOW: readonly Stature[] = ["full", "low", "hard"];

/** What companies of each sort ask for, tallest first. A company takes the next best when its neighbors have none. */
const WISHES: Readonly<Record<Sort, readonly (readonly Stature[])[]>> = {
  approach: [
    ["full", "low", "low", "hard", "low"],
    ["crown", "full", "low", "low"],
    ["full", "full", "low", "low", "low"],
  ],
  green: [["crown", "low", "low"]],
  way: [
    ["full", "low", "hard", "low"],
    ["crown", "full", "low", "low", "hard"],
    ["hard", "full", "low", "low"],
    ["crown", "crown", "crown", "full", "low", "low"],
  ],
  shore: [
    ["crown", "crown", "crown", "full", "hard", "low", "low"],
    ["crown", "crown", "full", "low", "hard"],
    ["full", "hard", "low", "low"],
    ["crown", "crown", "crown", "crown", "crown", "full", "low"],
  ],
  home: [
    ["crown", "full", "low", "low"],
    ["full", "full", "hard", "low", "low"],
    ["full", "low", "low", "hard", "low"],
  ],
  open: [
    ["crown", "full", "full", "low", "low", "low"],
    ["crown", "crown", "crown", "full", "full", "hard", "low"],
    ["crown", "crown", "crown", "crown", "crown", "full", "full", "low", "low"],
    ["hard", "hard", "full", "low", "low", "low"],
  ],
};
/** Lighter companies for open and lone-tree countries, so wide meadows and heaths stay sunlit instead of turning into woods. */
const LIGHT_WISHES: readonly (readonly Stature[])[] = [
  ["full", "low", "low", "hard"],
  ["hard", "full", "low", "low", "low"],
  ["crown", "full", "low", "low"],
  ["full", "full", "low", "low", "low"],
];
/** How far apart open-country companies stay by woodland type: [base, swell]. */
const OPEN_WANT: Readonly<
  Record<RegionChosen["woodland"], readonly [number, number]>
> = {
  "old-wood": [15, 8],
  "pine-stand": [16, 8],
  orchard: [22, 10],
  copses: [26, 12],
  "lone-trees": [34, 15],
  open: [40, 18],
};
/** The sorts that matter most to a walker are served first. */
const FIRST: Readonly<Record<Sort, number>> = {
  approach: 9,
  green: 8,
  shore: 1.6,
  way: 1.35,
  home: 1.2,
  open: 1,
};

/** Companies respect quiet front lawns and breathing meadows; only a lone specimen tree on a large green may enter `green`. */
const OPEN: ReadonlySet<Hold> = new Set<Hold>();
const OPEN_GREEN: ReadonlySet<Hold> = new Set<Hold>(["green"]);
const openAt = (site: Site): ReadonlySet<Hold> =>
  site.sort === "green" ? OPEN_GREEN : OPEN;

/** From 0 to 1 over some 70 m, so that open land is busy here and quiet there. */
const swell = (x: number, z: number, o: number): number =>
  0.5 +
  0.25 *
    (Math.sin(x / 23 + o + 1.3 * Math.sin(z / 31)) +
      Math.sin(z / 19 + o + 1.7 * Math.sin(x / 37)));

const discOf = (s: Standing): Disc => ({
  x: s.x,
  z: s.z,
  foot: s.foot,
  reach: s.reach,
  as: holdOf(s.block),
});

/** Things by square, to ask how far the nearest one is. */
class Nearby {
  static readonly #CELL = 9;
  readonly #at = new Map<number, Standing[]>();

  #here(x: number, z: number): Standing[] {
    const i = Math.floor(x / Nearby.#CELL) + 4096;
    const j = Math.floor(z / Nearby.#CELL) + 4096;
    return heldIn(this.#at, i * 8192 + j, () => []);
  }

  add(s: Standing): void {
    this.#here(s.x, s.z).push(s);
  }

  drop(s: Standing): void {
    const here = this.#here(s.x, s.z);
    here.splice(here.indexOf(s), 1);
  }

  /** Meters to the edge of the nearest thing, up to `most`. A lone bed, a small stone or a sapling fills less of a view than a bush or a tree, so it seems farther. */
  far(x: number, z: number, most: number): number {
    const seems = (s: Standing): number => {
      const isSmall = s.reach < 2.4 && statureOf(s) !== "full";
      const extra = s.foot < 1 ? 4.5 : 2;
      return Math.hypot(s.x - x, s.z - z) - s.foot + (isSmall ? extra : 0);
    };
    let near = most;
    for (let k = 0; k < 49; k++) {
      const i = Math.floor(k / 7) - 3;
      const j = (k % 7) - 3;
      const here = this.#here(x + i * Nearby.#CELL, z + j * Nearby.#CELL);
      for (const s of here) near = Math.min(near, seems(s));
    }
    return near;
  }
}

/** A file, and what it can still lend. */
interface Lender {
  readonly from: Gathered;
  readonly x: number;
  readonly z: number;
  readonly region: number;
  readonly spare: Standing[];
}

const isOpenWood = (w: RegionChosen["woodland"] | undefined): boolean =>
  w === "open" || w === "lone-trees";

const wishesFor = (
  sort: Sort,
  woodland: RegionChosen["woodland"] | undefined,
): readonly (readonly Stature[])[] =>
  (sort === "open" || sort === "way" || sort === "shore") &&
  isOpenWood(woodland)
    ? LIGHT_WISHES
    : WISHES[sort];

const canLend = (s: Standing, stayed: ReadonlySet<string>): boolean =>
  !stayed.has(s.entity.id) &&
  s.block.id !== "yardcraft" &&
  s.block.requires?.includes("water") !== true;

/** What each file can lend, in an order of its own. */
function lendersOf(
  gathered: readonly Gathered[],
  chosen: readonly RegionChosen[],
  seeds: Seeds,
): Lender[] {
  const orderOf = (s: Standing): number =>
    chanceOf(seeds(`lend:${s.entity.id}`));
  return gathered.flatMap((g) => {
    const { focus, around, stayed } = g;
    const inOrder = (statures: readonly Stature[]): Standing[] =>
      around
        .filter(
          (s) =>
            s.seat === "company" &&
            canLend(s, stayed) &&
            statures.includes(statureOf(s)),
        )
        .toSorted((a, b) => orderOf(a) - orderOf(b));
    const low = inOrder(LOW);
    const trees = inOrder(["crown"]);
    const share = isOpenWood(chosen[focus.region]?.woodland)
      ? LEND_OPEN_TREES
      : LEND_TREES;
    const lent = trees.length >= FROM_TREES ? trees.length * share : 0;
    const spare = [
      ...low.slice(0, Math.round(low.length * LEND_LOW)),
      ...trees.slice(0, Math.round(lent)),
    ];
    const isAlone =
      around.length === 0 &&
      focus.seat === "plot" &&
      !isHouse(focus) &&
      canLend(focus, stayed);
    if (isAlone && orderOf(focus) < LEND_ALONE) spare.push(focus);
    const { x, z, region } = focus;
    return spare.length === 0 ? [] : [{ from: g, x, z, region, spare }];
  });
}

/** A great house is met between two companies, one on each side of the walk to its door. */
function approachesTo(homes: readonly Focus[], seeds: Seeds): Site[] {
  return homes.flatMap((f) => {
    if (f.seat !== "heart" && f.foot < 8) return [];
    const seed = seeds(`approach:${f.entity.id}`);
    const r = rand(seed);
    const sx = Math.sin(f.turn);
    const sz = Math.cos(f.turn);
    return [-1, 1].map((side): Site => {
      const out = f.foot + r.range(8, 15);
      const off = side * r.range(5, 7.5);
      return {
        x: f.x + sx * out + sz * off,
        z: f.z + sz * out - sx * off,
        sort: "approach",
        want: 4,
        face: Math.atan2(-sz * side, sx * side),
        seed: seed + side,
      };
    });
  });
}

function onGreens(greens: readonly Green[], seeds: Seeds): Site[] {
  return greens.flatMap((g): Site[] => {
    if (g.wet || g.radius < 8) return [];
    const seed = seeds(`green:${Math.round(g.x)},${Math.round(g.z)}`);
    const face = chanceOf(seed) * Math.PI * 2;
    return [
      {
        x: g.x + Math.sin(face) * 0.3 * g.radius,
        z: g.z + Math.cos(face) * 0.3 * g.radius,
        sort: "green",
        want: 0.55 * g.radius,
        face,
        seed,
      },
    ];
  });
}

/** What a site on the lattice is, by the distances to a way, to water and to a home. */
function acrossLand(
  d: Divided,
  chosen: readonly RegionChosen[],
  relief: Relief,
  homes: readonly Focus[],
  toWay: Field,
  seeds: Seeds,
): Site[] {
  const homeCells = new Set(homes.map((f) => cellAt(d, f.x, f.z)));
  const toHome = distances(d.n, d.step, (q) => homeCells.has(q));
  const swing = 6.28 * chanceOf(seeds("companies"));
  const slopeOf = (values: (q: number) => number, q: number): number =>
    Math.atan2(
      values(q - 1) - values(q + 1),
      values(q - d.n) - values(q + d.n),
    );
  const siteAt = (i: number, j: number): Site | undefined => {
    const seed = seeds(`company:${i},${j}`);
    const r = rand(seed);
    const x = (i + r.range(-0.42, 0.42)) * LATTICE;
    const z = (j + r.range(-0.42, 0.42)) * LATTICE;
    const q = cellAt(d, x, z);
    if (q < 0 || (d.plot[q] as number) < 0) return undefined;
    const way = toWay(x, z);
    const water = relief.toWater[q] as number;
    if (way < 2.2 || water < 2.5) return undefined;
    const site = { x, z, seed };
    if (way < 9) {
      const face = slopeOf((p) => toWay(...pointOf(d, p)), q);
      return { ...site, sort: "way", want: 17, face };
    }
    if (water < 12) {
      const face = slopeOf((p) => relief.toWater[p] ?? 0, q);
      return { ...site, sort: "shore", want: 14, face };
    }
    if ((toHome[q] as number) < 40) {
      const face = slopeOf((p) => toHome[p] ?? 0, q);
      return { ...site, sort: "home", want: 22, face };
    }
    const woodland = chosen[d.region[q] as number]?.woodland ?? "copses";
    const [base, wide] = OPEN_WANT[woodland];
    const face = r.next() * Math.PI * 2;
    return {
      ...site,
      sort: "open",
      want: base + wide * swell(x, z, swing),
      face,
    };
  };
  const half = Math.ceil(d.size / 2 / LATTICE);
  const sites: Site[] = [];
  for (let i = -half; i <= half; i++) {
    for (let j = -half; j <= half; j++) {
      const site = siteAt(i, j);
      if (site !== undefined) sites.push(site);
    }
  }
  return sites;
}

/** One thing that leaves its file for a company. */
interface Joining {
  readonly lender: Lender;
  readonly thing: Standing;
}
function giveBack({ lender, thing }: Joining): void {
  lender.spare.push(thing);
}

/** What a company takes when nobody can lend what it asks for. */
function nextBest(stature: Stature): readonly Stature[] {
  if (stature === "hard") return ["full", "low"];
  return stature === "full" ? ["low"] : ["full"];
}

class Companies {
  readonly #d: Divided;
  readonly #chosen: readonly RegionChosen[];
  readonly #relief: Relief;
  readonly #occupied: Occupied;
  readonly #slope: Field;
  readonly #near = new Nearby();
  readonly #lenders: readonly Lender[];

  constructor(
    d: Divided,
    chosen: readonly RegionChosen[],
    relief: Relief,
    occupied: Occupied,
    slope: Field,
    gathered: readonly Gathered[],
    seeds: Seeds,
  ) {
    this.#d = d;
    this.#chosen = chosen;
    this.#relief = relief;
    this.#occupied = occupied;
    this.#slope = slope;
    for (const { focus, around } of gathered) {
      this.#near.add(focus);
      for (const s of around) this.#near.add(s);
    }
    this.#lenders = lendersOf(gathered, chosen, seeds);
  }

  raise(sites: readonly Site[]): void {
    const onLand = sites.filter(({ x, z }) => {
      const q = cellAt(this.#d, x, z);
      return q >= 0 && (this.#d.plot[q] as number) >= 0;
    });
    // Each spot has its turn by its sort and a draw of its own, and not by how bare it is just now, so that one new flower does not change whose turn it is everywhere.
    const queue = onLand
      .filter((site) => this.#isBare(site))
      .toSorted((a, b) => FIRST[b.sort] - FIRST[a.sort] || a.seed - b.seed);
    for (const site of queue) this.#raiseAt(site);
  }

  /** Whether the nearest thing is farther than a site wants. */
  #isBare({ x, z, want }: Site): boolean {
    return this.#near.far(x, z, 24) > want;
  }

  #raiseAt(site: Site): void {
    const { x, z, seed, sort } = site;
    // Companies already raised may have filled this ground.
    const isFree =
      this.#isBare(site) &&
      this.#occupied.fits(
        { x, z, foot: 0.9, reach: 1, as: "full" },
        openAt(site),
      );
    if (!isFree) return;
    const r = rand(seed).fork("company");
    const region = this.#d.region[cellAt(this.#d, x, z)] as number;
    const wishes = wishesFor(sort, this.#chosen[region]?.woodland);
    const wish = wishes[
      Math.floor(r.next() * wishes.length)
    ] as readonly Stature[];
    const crew = this.#crewFor(site, wish);
    if (crew.length < (sort === "green" ? 1 : 3)) {
      crew.forEach(giveBack);
      return;
    }
    const stood: Standing[] = [];
    for (const joining of crew.toSorted(
      (a, b) =>
        b.thing.reach - a.thing.reach ||
        byText(a.thing.entity.id, b.thing.entity.id),
    )) {
      const spot = this.#spotIn(joining.thing, site, stood, r);
      if (spot === undefined) giveBack(joining);
      else stood.push(this.#move(joining, spot));
    }
  }

  /** Chooses who comes to a site. Each spot has a liking of its own for each thing, besides wanting what is near, so one thing more to lend takes one place and does not shift who goes where. */
  #crewFor(site: Site, wish: readonly Stature[]): Joining[] {
    const region = this.#d.region[cellAt(this.#d, site.x, site.z)] as number;
    const reach = site.sort === "shore" ? FARTHEST_TO_SHORE : FARTHEST;
    // Same-region lending only: prevents forest props from migrating across a border into sunlit village meadows.
    const near = this.#lenders
      .filter((lender) => lender.spare.length > 0 && lender.region === region)
      .map((lender) => ({
        lender,
        far: Math.hypot(lender.x - site.x, lender.z - site.z),
      }))
      .filter(({ far }) => far < reach);
    const suits = (s: Standing): boolean => {
      const req = s.block.requires;
      if (req !== undefined) {
        if (req.includes("water") && site.sort !== "shore") return false;
        if (
          req.includes("path") &&
          site.sort !== "way" &&
          site.sort !== "approach"
        ) {
          return false;
        }
        if (req.includes("garden")) return false;
      }
      if (site.sort === "approach") return s.reach < 5;
      return site.sort !== "green" || s.reach > 3.5;
    };
    const crew: Joining[] = [];
    const take = (statures: readonly Stature[]): boolean => {
      let best: Joining | undefined;
      let least = Infinity;
      for (const { lender, far } of near) {
        for (const thing of lender.spare) {
          if (!statures.includes(statureOf(thing)) || !suits(thing)) continue;
          const liking = rand(site.seed).fork(thing.entity.id).next();
          const cost = far / FARTHEST + liking;
          if (cost >= least) continue;
          least = cost;
          best = { lender, thing };
        }
      }
      if (best === undefined) return false;
      const { spare } = best.lender;
      spare.splice(spare.indexOf(best.thing), 1);
      crew.push(best);
      return true;
    };
    // Where little can be lent, companies are small, so there are enough of them.
    const store = sumOf(near, ({ lender }) => lender.spare.length);
    const most = mostIn(store);
    for (const stature of wish) {
      if (crew.length >= most || take([stature])) continue;
      if (site.sort === "green" || take(nextBest(stature))) continue;
      const stones = crew.filter((c) => statureOf(c.thing) === "hard").length;
      if (stature !== "hard" && stones < 2) take(["hard"]);
    }
    return crew;
  }

  #fitsGround(s: Standing, x: number, z: number): boolean {
    const q = cellAt(this.#d, x, z);
    if (q < 0 || (this.#d.plot[q] as number) < 0) return false;
    if (this.#slope(x, z) > maxSlopeOf(s.block)) return false;
    if (s.block.requires?.includes("water") !== true) return true;
    const hit = shoreProximity(this.#relief, x, z);
    return (
      !hit.inWater && hit.distance >= 0.35 && hit.distance <= WATERFRONT_REACH
    );
  }

  /** Finds a place in the company: the leader at its site, and each other close by on the side people see, where it almost touches the rest. */
  #spotIn(
    s: Standing,
    site: Site,
    stood: readonly Standing[],
    r: Rand,
  ): Point | undefined {
    const [lead] = stood;
    const isTree = statureOf(s) === "crown";
    const turnOf = (): number =>
      lead === undefined
        ? r.next() * Math.PI * 2
        : site.face + (r.next() + r.next() - 1) * (isTree ? 3.1 : 2);
    const farAt = (ring: number): number =>
      lead === undefined ? 5 * ring : besideLead(lead, s, isTree, ring);
    const from = lead ?? site;
    let best: Point | undefined;
    let least = Infinity;
    for (let k = 0; k < 44; k++) {
      const turn = turnOf();
      const far = farAt(k / 44);
      const x = cents(from.x + Math.sin(turn) * far);
      const z = cents(from.z + Math.cos(turn) * far);
      if (!this.#fitsGround(s, x, z)) continue;
      // A sum over the company draws each newcomer into the middle of it.
      const cost =
        lead === undefined
          ? far
          : sumOf(stood, (o) => Math.hypot(o.x - x, o.z - z) - o.foot) /
            stood.length;
      if (cost >= least) continue;
      if (!this.#occupied.fits({ ...discOf(s), x, z }, openAt(site))) continue;
      least = cost;
      best = [x, z];
    }
    return best;
  }

  #move({ lender, thing }: Joining, [x, z]: Point): Standing {
    const { from } = lender;
    const moved = { ...thing, x, z };
    this.#occupied.remove(discOf(thing));
    this.#near.drop(thing);
    const i = from.around.indexOf(thing);
    if (i < 0) from.focus = { ...from.focus, x, z };
    else from.around[i] = moved;
    this.#occupied.add(discOf(moved));
    this.#near.add(moved);
    from.lent.add(moved.entity.id);
    return moved;
  }
}

function mostIn(store: number): number {
  if (store < 45) return 3;
  return store < 110 ? 4 : 9;
}

/** How far from its leader something stands, the farther out the later it is tried. */
function besideLead(
  lead: Standing,
  s: Standing,
  isTree: boolean,
  ring: number,
): number {
  if (statureOf(lead) !== "crown") return lead.foot + s.foot + 0.15 + 4 * ring;
  const close = isTree
    ? 0.55 * (lead.reach + s.reach)
    : lead.foot + s.foot + 0.32 * lead.reach;
  return close + 5 * ring;
}

/** Moves things out of their files' places into companies. It changes `gathered`. */
export function gatherCompanies(
  gathered: readonly Gathered[],
  greens: readonly Green[],
  d: Divided,
  chosen: readonly RegionChosen[],
  relief: Relief,
  occupied: Occupied,
  toWay: Field,
  slope: Field,
  seeds: Seeds,
): void {
  const homes = gathered.map((g) => g.focus).filter(isHouse);
  new Companies(d, chosen, relief, occupied, slope, gathered, seeds).raise([
    ...approachesTo(homes, seeds),
    ...onGreens(greens, seeds),
    ...acrossLand(d, chosen, relief, homes, toWay, seeds),
  ]);
}
