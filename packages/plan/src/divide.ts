// Divides the land among the code with Gaia's `divideLand`. Each file, each
// directory's own lot, each region's open ground and the lake get their own
// cells. The division depends only on code sizes, rounded to rungs, so most edits
// move nothing.

import {
  nearestSite,
  pastTheEdge,
  warpPoint,
  type LandNode,
  divideLand,
  nearestRung,
  rung,
} from "./ground/index.ts";
import { type Block, IMPORTANCE } from "./blocks.ts";
import {
  type CodeDir,
  type CodeFile,
  type CodeModel,
  type Member,
  guessedQuality,
  isFile,
} from "./model.ts";
import { byText, known, mostOf, sumOf } from "./numbers.ts";
import type { OutskirtsChosen } from "./outskirts.ts";
import { type Seeds, chanceOf } from "./seeds.ts";
import { byImportance } from "./steps.ts";
import type { Point } from "./world.ts";

/**
 * A stretch of land with a character of its own. A directory leads most of them.
 * Where a directory holds too much for one, its members are shared among several
 * by name, and the weightiest member of each further one leads it.
 */
export interface RegionDir {
  readonly index: number;
  /** What stands at its heart and gives it its name. */
  readonly lead: Member;
  /** The directory it lies in, which may be the lead. */
  readonly dir: CodeDir;
  /** The path its seeds come from. It stays when another member comes to lead. */
  readonly key: string;
  /** The members of `dir` whose land it is. */
  readonly files: readonly CodeFile[];
  readonly dirs: readonly CodeDir[];
  readonly quality: number;
}

export interface Plot {
  readonly id: string;
  readonly cells: readonly number[];
  readonly region: number;
  readonly sites: readonly Point[];
  /** The hamlet whose ground this plot is part of, or -1. */
  readonly yard: number;
}

/** Homes that stand together round one green. Their plots are one piece of land. */
export interface Hamlet {
  readonly region: number;
  readonly homes: number;
  /** Whether it holds its region's landmark and open ground. */
  readonly first: boolean;
  readonly cells: readonly number[];
}

export interface Divided {
  readonly size: number;
  /** The width its heights are drawn for. */
  readonly drawn: number;
  readonly step: number;
  readonly n: number;
  readonly min: number;
  /** The region of each raster cell by index, or -1 in the wild. */
  readonly region: Int16Array;
  /** The plot that owns each cell, by index into `plots`, or -1. */
  readonly plot: Int32Array;
  readonly plots: readonly Plot[];
  readonly hamlets: readonly Hamlet[];
  readonly regions: readonly RegionDir[];
  /** The region that a directory or file belongs to, by the id of its entity. */
  readonly regionOf: ReadonlyMap<string, number>;
}

type Raster = Pick<Divided, "n" | "min" | "step">;

/** The middle of a cell. */
export const pointOf = ({ n, min, step }: Raster, q: number): Point => [
  min + ((q % n) + 0.5) * step,
  min + (Math.floor(q / n) + 0.5) * step,
];

/** The cell a point lies in, or -1 outside the raster. */
export function cellAt({ n, min, step }: Raster, x: number, z: number): number {
  const i = Math.floor((x - min) / step);
  const j = Math.floor((z - min) / step);
  return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i;
}

/**
 * The cells of a plot that lie on a lattice tied to the world, or all of them
 * where a plot is too narrow to hold one. Springs, ponds and greens settle on
 * these, so ground that is won or lost at the border of a plot does not shift them
 * by a few meters, and everything round them along with them.
 */
export function fixedIn(
  { n, min, step }: Raster,
  cells: readonly number[],
  wide: number,
): readonly number[] {
  const isOn = (i: number): boolean => {
    const x = min + (i + 0.5) * step;
    return Math.abs(x - Math.round(x / wide) * wide) <= step / 2;
  };
  const fixed = cells.filter((q) => isOn(q % n) && isOn(Math.floor(q / n)));
  return fixed.length > 0 ? fixed : cells;
}

export const LAKE = "lake";
export const lotId = (path: string): string => `lot:${path}`;
export const openId = (key: string): string => `open:${key}`;
export const fileId = (path: string): string => `file:${path}`;

/** Ground in square meters for a definition that only holds a value, or tells something: it mostly stands low. */
const KEPT = 7;
const TOLD = 18;
/** Others often stand as trees, so they get the ground such a tree shades, from trivial to vital, and some light between. */
const CODE_GROUND = [22, 30, 48, 82, 140];
/** File ground comes in coarse steps, so most edits leave every plot as it was. */
const STEP = 1.8;
const REGION_SHARE = 0.028;
const OPEN_SHARE = 0.18;
const LAKE_SHARE = 0.085;
/** A directory with this much ground has a region of its own however large the world is, and one that fills more than the second is shared among several, in square meters. So whoever walks a few hundred meters comes to another country. */
const REGION_LEAST = 25000;
const REGION_MOST = 40000;
/** In a small world nothing narrower than a stone's throw is a country of its own, in square meters. */
const REGION_FEWEST = 2000;
/** The open ground and the lake of a world with next to nothing in it. */
const OPEN_LEAST = 560;
const LAKE_LEAST = 1500;
/** Open ground and the lake stop growing here, in square meters, so a large world keeps real water and clearings without emptying out. */
const MOST_OPEN = 8500;
const MOST_LAKE = 160000;
/** Below this much ground of code, the lake and the open ground shrink with it, down to a pond and a glade, so a small world is a full one. */
const FULL = 12000;
/** The narrowest a world may be, in meters. */
const LEAST_SIZE = 84;
/** Up to this many homes share one green. */
const MOST_HOMES = 7;

/** The nearest step and not the next one up, so coarse steps do not make the land wider. */
const stepped = (ground: number): number =>
  STEP ** Math.round(Math.log(ground) / Math.log(STEP) + 0.12);

function groundOfDefs(f: CodeFile, share: number): number {
  return sumOf(f.defs, ({ entity, facts }) => {
    if (facts.traits.keeps > 0) return share * KEPT;
    if (facts.traits.tells > 0) return share * TOLD;
    return share * byImportance(CODE_GROUND, entity);
  });
}

/** A house needs room for its crown of garden and a lane past its neighbor. */
const groundOfWalls = (
  m: Member,
  reach: readonly number[],
  room: number,
): number => (2 * byImportance(reach, m.entity) + room) ** 2;

/** What stands on the ground of each file and directory, by the id of its entity. */
export type Stands = ReadonlyMap<string, Block>;

/** How much ground each member of the code asks for. */
export class Grounds {
  readonly #stands: Stands;
  /** The widest that anything at the heart of a region reaches, by importance. */
  readonly #heartReach: readonly number[];

  constructor(stands: Stands, blocks: readonly Block[]) {
    this.#stands = stands;
    const hearts = blocks.filter((b) => b.stands.includes("heart"));
    this.#heartReach = IMPORTANCE.map((_, i) =>
      Math.max(...hearts.map((b) => b.body.reach[i] as number)),
    );
  }

  isWalls(m: Member): boolean {
    return known(this.#stands, m.entity.id).body.stature === "walls";
  }

  #ofHouse(m: Member): number {
    return groundOfWalls(m, known(this.#stands, m.entity.id).body.reach, 2);
  }

  ofFile(f: CodeFile): number {
    if (this.isWalls(f)) {
      return stepped(this.#ofHouse(f) + groundOfDefs(f, 0.6));
    }
    return stepped(
      40 +
        0.06 * Math.min(1500, f.entity.lines) +
        30 * f.facts.traits.acts +
        groundOfDefs(f, 0.94),
    );
  }

  /** The ground of a file that leads a region. */
  ofLead(f: CodeFile): number {
    return stepped(
      groundOfWalls(f, this.#heartReach, 4) + groundOfDefs(f, 0.6),
    );
  }

  ofLot(dir: CodeDir): number {
    return this.isWalls(dir) ? this.#ofHouse(dir) : 80;
  }

  ofHeart(dir: CodeDir): number {
    return groundOfWalls(dir, this.#heartReach, 4);
  }

  /** All the ground of a directory. */
  ofAll(d: CodeDir): number {
    return (
      sumOf(d.files, (f) => this.ofFile(f)) +
      this.ofLot(d) +
      sumOf(d.dirs, (c) => this.ofAll(c))
    );
  }
}

/** How many letters two names begin with in common. */
function alike(a: string, b: string): number {
  let k = 0;
  while (k < a.length && a[k] === b[k]) k++;
  return k;
}

/**
 * Shares the members of one directory, in the order of their names, among
 * stretches of at most `most` ground. Each cut falls where two neighbors' names
 * have least in common, so families of names stay together and a new file seldom
 * moves a cut.
 */
function stretches(
  of: readonly Member[],
  groundOf: (m: Member) => number,
  most: number,
  seeds: Seeds,
): Member[][] {
  const total = sumOf(of, groundOf);
  if (total <= most || of.length < 2) return [[...of]];
  let cut = 1;
  let least = Infinity;
  let before = 0;
  for (let i = 1; i < of.length; i++) {
    const last = of[i - 1] as Member;
    const next = of[i] as Member;
    before += groundOf(last);
    const aside = Math.abs(before / total - 0.5);
    const cost =
      alike(last.path, next.path) +
      chanceOf(seeds(`cut:${next.path}`)) +
      (aside > 0.2 ? 1000 * (1 + aside) : 0);
    if (cost < least) {
      least = cost;
      cut = i;
    }
  }
  return [
    ...stretches(of.slice(0, cut), groundOf, most, seeds),
    ...stretches(of.slice(cut), groundOf, most, seeds),
  ];
}

/** Which directories have regions of their own, and which region each member belongs to. */
export interface Regions {
  readonly regions: readonly RegionDir[];
  readonly regionOf: ReadonlyMap<string, number>;
  /** The regions of each directory that has its own, by its path. */
  readonly regionsIn: ReadonlyMap<string, readonly RegionDir[]>;
  readonly groundOf: (m: Member) => number;
}

/** The ground that makes a directory a region of its own, in a world with so much of it. */
export const leastRegion = (total: number): number =>
  nearestRung(
    Math.min(REGION_LEAST, Math.max(REGION_FEWEST, total * REGION_SHARE)),
  );

/** Bottom up, a directory whose kept ground reaches the threshold is a region of its own. */
export function regionsOf(
  model: CodeModel,
  grounds: Grounds,
  total: number,
  before = 0,
): Regions {
  const least = leastRegion(total);
  const most = Math.max(REGION_MOST, 3 * least);
  const kept = new Set<string>();
  const mine = new Map<CodeDir, number>();
  const keep = (d: CodeDir): number => {
    const ground =
      sumOf(d.files, (f) => grounds.ofFile(f)) + sumOf(d.dirs, keep);
    mine.set(d, ground);
    if (d !== model.root && ground < least) return ground;
    kept.add(d.path);
    return 0;
  };
  keep(model.root);

  const groundOf = (m: Member): number =>
    isFile(m) ? grounds.ofFile(m) : known(mine, m);
  const regions: RegionDir[] = [];
  const regionOf = new Map<string, number>();
  const regionsIn = new Map<string, RegionDir[]>();
  const regionFrom = (
    d: CodeDir,
    of: readonly Member[],
    k: number,
  ): RegionDir => {
    const index = before + regions.length + k;
    const files = of.filter(isFile);
    const dirs = of.filter((m): m is CodeDir => !isFile(m));
    if (k === 0) {
      const { quality } = d.entity;
      return { index, dir: d, lead: d, key: d.path, files, dirs, quality };
    }
    return {
      index,
      dir: d,
      lead: mostOf(of, (m) => m.entity.rank),
      key: mostOf(of, (m) => -model.seeds(m.path)).path,
      files,
      dirs,
      quality: guessedQuality(of),
    };
  };
  const settle = (d: CodeDir, index: number): void => {
    regionOf.set(d.entity.id, index);
    for (const f of d.files) regionOf.set(f.entity.id, index);
    for (const c of d.dirs) {
      if (kept.has(c.path)) found(c);
      else settle(c, index);
    }
  };
  /** Makes a directory's regions: one, or as many as its own ground fills. */
  function found(d: CodeDir): void {
    const members = [
      ...d.files,
      ...d.dirs.filter((c) => !kept.has(c.path)),
    ].toSorted((a, b) => byText(a.path, b.path));
    const own = stretches(members, groundOf, most, model.seeds).map((of, k) =>
      regionFrom(d, of, k),
    );
    regions.push(...own);
    regionsIn.set(d.path, own);
    regionOf.set(d.entity.id, (own[0] as RegionDir).index);
    for (const r of own) {
      for (const f of r.files) regionOf.set(f.entity.id, r.index);
      for (const c of r.dirs) settle(c, r.index);
    }
    for (const c of d.dirs) if (kept.has(c.path)) found(c);
  }
  found(model.root);
  return { regions, regionOf, regionsIn, groundOf };
}

const leaf = (id: string, ground: number, center = false): LandNode => ({
  id,
  ground,
  children: [],
  ...(center ? { center } : {}),
});
const branch = (id: string, children: readonly LandNode[]): LandNode => ({
  id,
  ground: 0,
  children,
});

/** The land of a directory, and the homes in it that still look for a hamlet. */
interface Laid {
  readonly land: LandNode | undefined;
  readonly loose: readonly LandNode[];
}

/** Its own ground stays in one piece, so a region is one stretch of land and not scraps between its subdirectories. */
const pieces = (
  name: string,
  own: readonly LandNode[],
  below: readonly Laid[],
): LandNode[] => [
  ...(own.length > 0 ? [branch(`own:${name}`, own)] : []),
  ...below.flatMap(({ land }) => (land === undefined ? [] : [land])),
];

const WATER_SCALE: Readonly<Record<OutskirtsChosen["waters"], number>> = {
  spare: 0.85,
  balanced: 1.05,
  abundant: 1.35,
};

/** Lays the code out as a tree of land, for `divideLand` to give each leaf its cells. */
export class Layout {
  readonly yards: Omit<Hamlet, "cells">[] = [];
  /** The hamlet of each leaf that is part of one, by the leaf's id. */
  readonly yardOf = new Map<string, number>();
  readonly #model: CodeModel;
  readonly #grounds: Grounds;
  readonly #regions: Regions;
  readonly #leads: ReadonlySet<Member>;
  readonly #total: number;
  readonly #waterScale: number;

  constructor(
    model: CodeModel,
    grounds: Grounds,
    regions: Regions,
    total: number,
    waters: OutskirtsChosen["waters"] = "balanced",
  ) {
    this.#model = model;
    this.#grounds = grounds;
    this.#regions = regions;
    this.#leads = new Set(regions.regions.map((r) => r.lead));
    this.#total = total;
    this.#waterScale = WATER_SCALE[waters];
  }

  tree(): LandNode {
    return this.#inside(this.#model.root).land as LandNode;
  }

  /** Homes of one directory share a green. `more` lies in the hamlet and is no home. */
  #hamlet(
    name: string,
    yard: Omit<Hamlet, "cells" | "homes">,
    homes: readonly LandNode[],
    more: readonly LandNode[],
  ): LandNode {
    const index = this.yards.push({ ...yard, homes: homes.length }) - 1;
    const children = [...more, ...homes];
    for (const c of children) this.yardOf.set(c.id, index);
    return branch(name, children);
  }

  #isHome(f: CodeFile): boolean {
    return this.#grounds.isWalls(f) && !this.#leads.has(f);
  }

  #leafOf(f: CodeFile): LandNode {
    return leaf(fileId(f.path), this.#grounds.ofFile(f));
  }

  /** The land of a directory inside a region. A home alone in it joins the hamlet of the directory above, so few stand by themselves. */
  #inside(d: CodeDir): Laid {
    if (this.#regions.regionsIn.has(d.path)) {
      return { land: branch(`dir:${d.path}`, this.#country(d)), loose: [] };
    }
    const below = d.dirs.map((c) => this.#inside(c));
    const isHome = this.#grounds.isWalls(d);
    // The lot of a region's lead lies at the heart of that region.
    const lot = this.#leads.has(d)
      ? []
      : [leaf(lotId(d.path), this.#grounds.ofLot(d), true)];
    const homes = [
      ...d.files.filter((f) => this.#isHome(f)).map((f) => this.#leafOf(f)),
      ...below.flatMap((b) => b.loose),
      ...(isHome ? lot : []),
    ];
    // The wayside tree or stone of a plain directory stands on the green itself.
    const wayside = isHome ? [] : lot;
    const isHamlet = homes.length > 1;
    const region = known(this.#regions.regionOf, d.entity.id);
    const own = [
      ...(isHamlet
        ? [
            this.#hamlet(
              `hamlet:${d.path}`,
              { region, first: false },
              homes,
              wayside,
            ),
          ]
        : wayside),
      ...d.files
        .filter((f) => !this.#isHome(f) && !this.#leads.has(f))
        .map((f) => this.#leafOf(f)),
    ];
    const children = pieces(d.path, own, below);
    return {
      land: children.length > 0 ? branch(`dir:${d.path}`, children) : undefined,
      loose: isHamlet ? [] : homes,
    };
  }

  /** The regions of one directory, and those of the directories in it that have their own. */
  #country(d: CodeDir): LandNode[] {
    const { regionsIn } = this.#regions;
    return [
      ...known(regionsIn, d.path).map((r) => this.#region(r)),
      ...d.dirs
        .filter((c) => regionsIn.has(c.path))
        .map((c) => this.#inside(c).land as LandNode),
    ];
  }

  /** The room that the lake and the open ground take in a small world. */
  get #room(): number {
    return Math.min(1, Math.max(0.45, this.#total / FULL));
  }

  #region(r: RegionDir): LandNode {
    const { lead, key, index } = r;
    const below = r.dirs.map((c) => this.#inside(c));
    const homes = [
      ...r.files.filter((f) => this.#isHome(f)).map((f) => this.#leafOf(f)),
      ...below.flatMap((b) => b.loose),
    ];
    const heart = isFile(lead)
      ? leaf(fileId(lead.path), this.#grounds.ofLead(lead), true)
      : leaf(lotId(lead.path), this.#grounds.ofHeart(lead), true);
    const kept = sumOf([...r.files, ...r.dirs], this.#regions.groundOf);
    const open = leaf(
      openId(key),
      OPEN_LEAST * this.#room + Math.min(MOST_OPEN, OPEN_SHARE * kept),
    );
    const hamlets = this.#shared(homes).flatMap((group, k) => {
      if (k > 0 && group.length === 0) return [];
      const yard = { region: index, first: k === 0 };
      const more = k === 0 ? [heart] : [];
      return [this.#hamlet(`hamlet:${key}:${k}`, yard, group, more)];
    });
    const own = [
      ...(index === 0 ? this.#withShore(hamlets) : hamlets),
      open,
      ...r.files
        .filter((f) => !this.#isHome(f) && f !== lead)
        .map((f) => this.#leafOf(f)),
    ];
    return branch(`region:${key}`, pieces(key, own, below));
  }

  /** The first hamlet of the world shares one piece of land with the lake, so there are always homes on its shore. */
  #withShore([first, ...others]: readonly LandNode[]): LandNode[] {
    const lake = leaf(
      LAKE,
      (LAKE_LEAST * this.#room +
        Math.min(MOST_LAKE, LAKE_SHARE * this.#total)) *
        this.#waterScale,
      true,
    );
    return [branch("shore", [lake, first as LandNode]), ...others];
  }

  /** Shares homes among as many hamlets as they need. Each picks its hamlet by its own name, so a new home never sends the others elsewhere. */
  #shared(homes: readonly LandNode[]): LandNode[][] {
    const count = Math.max(1, Math.ceil(homes.length / MOST_HOMES));
    const groups = Array.from({ length: count }, (): LandNode[] => []);
    for (const home of homes) {
      const drawOf = (k: number): number =>
        chanceOf(this.#model.seeds(`${home.id}|hamlet|${k}`));
      mostOf([...groups.entries()], ([k]) => drawOf(k))[1].push(home);
    }
    return groups;
  }
}

/** A hamlet before its cells are known. */
export type Yard = Omit<Hamlet, "cells">;

/** Draws plots over the raster of a land. Each cell goes to the plot with the nearest site. */
export function drawn(
  { size, step, n }: Pick<Divided, "size" | "step" | "n">,
  of: readonly Omit<Plot, "cells">[],
  yards: readonly Yard[],
): Omit<Divided, "regions" | "regionOf" | "drawn"> {
  const min = (-n * step) / 2;
  const sites = of.flatMap((p) => p.sites.map(([x, z]) => ({ x, z })));
  const plotOf = of.flatMap((p, i) => p.sites.map(() => i));
  const plot = new Int32Array(n * n).fill(-1);
  const region = new Int16Array(n * n).fill(-1);
  const cells = of.map((): number[] => []);
  for (let q = 0; q < n * n; q++) {
    const [x, z] = pointOf({ n, min, step }, q);
    if (pastTheEdge({ size }, x, z) > 0) continue;
    const owner = plotOf[nearestSite(sites, ...warpPoint(x, z))] as number;
    plot[q] = owner;
    region[q] = (of[owner] as Plot).region;
    (cells[owner] as number[]).push(q);
  }
  const plots = of.map((p, i): Plot => ({ ...p, cells: cells[i] as number[] }));
  const hamlets = yards.map((yard, k): Hamlet => ({
    ...yard,
    cells: plots
      .flatMap((p) => (p.yard === k ? p.cells : []))
      .toSorted((a, b) => a - b),
  }));
  return { size, step, n, min, region, plot, plots, hamlets };
}

export const groundIn = (t: LandNode): number =>
  t.children.length === 0 ? t.ground : sumOf(t.children, groundIn);

/** Every id with the project's own seed before it, since `divideLand` seeds each part by its id, and how to take that off again. */
export function markedBy(seeds: Seeds): {
  readonly tree: (t: LandNode) => LandNode;
  readonly plain: (id: string) => string;
} {
  const mark = `${seeds("land")}|`;
  const tree = (t: LandNode): LandNode => ({
    ...t,
    id: mark + t.id,
    children: t.children.map(tree),
  });
  return { tree, plain: (id): string => id.slice(mark.length) };
}

function dividedFor(
  tree: LandNode,
  size: number,
  seeds: Seeds,
): ReturnType<typeof divideLand> {
  const { tree: marked, plain } = markedBy(seeds);
  const land = divideLand(marked(tree), { size });
  return {
    ...land,
    leaves: land.leaves.map((l) => ({ ...l, id: plain(l.id) })),
  };
}

/** `stands` says what stands on the ground of each file and directory, `blocks` what might stand at the heart of a region, and `wider` how many steps wider the land is than its code asks for. */
export function divide(
  model: CodeModel,
  stands: Stands,
  blocks: readonly Block[],
  wider: number,
  waters: OutskirtsChosen["waters"] = "balanced",
  regionStands: Stands = stands,
): Divided {
  const grounds = new Grounds(stands, blocks);
  const regionGrounds =
    regionStands === stands ? grounds : new Grounds(regionStands, blocks);
  const total = grounds.ofAll(model.root);
  const regionTotal = regionGrounds.ofAll(model.root);
  const found = regionsOf(model, regionGrounds, regionTotal);
  const { regions, regionOf } = found;
  const layout = new Layout(model, grounds, found, total, waters);
  const tree = layout.tree();
  // Half rungs, so the coast stays close to where things stand and still moves for few edits.
  const wide = Math.sqrt(Math.sqrt(rung(groundIn(tree) ** 2)) / 0.927);
  const size = Math.max(LEAST_SIZE, Math.ceil(wide / 20) * 20) + wider * 20;
  const { leaves, step } = dividedFor(tree, size, model.seeds);

  const n = Math.ceil(size / step);
  const openOf = new Map(regions.map((r) => [openId(r.key), r.index]));
  const plots = leaves.map(({ id, sites }) => ({
    id,
    sites: sites.map(({ x, z }): Point => [x, z]),
    region:
      id === LAKE
        ? 0
        : (openOf.get(id) ?? known(regionOf, id.replace(/^lot:/, "dir:"))),
    yard: layout.yardOf.get(id) ?? -1,
  }));
  return {
    ...drawn({ size, step, n }, plots, layout.yards),
    drawn: size,
    regions,
    regionOf,
  };
}
