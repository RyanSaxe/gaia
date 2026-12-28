// Chooses where each place has its focus: landmarks and homes on their lots, and
// each file somewhere on its own ground. Homes are drawn to water, a green or a
// view, as their region settles, and groves are drawn together into woods.

import type { Block, Seat } from "./blocks.ts";
import type { RegionChosen } from "./character.ts";
import type { Choosing } from "./choosing.ts";
import {
  type Divided,
  type Hamlet,
  type Plot,
  type Stands,
  cellAt,
  fileId,
  fixedIn,
  lotId,
  pointOf,
} from "./divide.ts";
import {
  type Facing,
  type Green,
  type Field,
  type Outlook,
  facingOf,
} from "./facing.ts";
import { type Focus, NoRoom, isHouse, scaleOf, statureOf } from "./focus.ts";
import { evidenceOf, scoresOf } from "./ideas.ts";
import { ASKED_IN, decide } from "./judge.ts";
import {
  type CodeDir,
  type CodeFile,
  type CodeModel,
  type Member,
  dirsOf,
  parentOf,
} from "./model.ts";
import { cents, heldIn, known, mostOf } from "./numbers.ts";
import { type Disc, type Occupied, holdOf, maxSlopeOf } from "./occupied.ts";
import { distances } from "./raster.ts";
import type { Stood } from "./remembered.ts";
import { type Seeds, chanceIn, chanceOf, rand } from "./seeds.ts";
import { standAgain } from "./stay.ts";
import { byImportance, sizeOf } from "./steps.ts";
import { gatheringLean } from "./thing.ts";
import type { Relief } from "./waters.ts";
import { GATHERINGS, type Gathering, type Point, type Water } from "./world.ts";

/** The radius of a green by how many homes stand round it. */
const GREENS = [7, 7, 8, 10, 12, 13, 14, 15];
/** What it counts against a spot for a house that something small stands there already. */
const IN_WAY = 0.35;
/** An eighth of a turn. */
const EIGHTH = 0.7854;
/** The most small files a home takes into its garden. */
const MOST_KEPT = 5;

/** Meters to the nearest way while none is laid. */
const NO_WAY: Field = () => 1e6;

/** Everything the settling of places goes by. */
export interface Land {
  readonly model: CodeModel;
  readonly d: Divided;
  readonly chosen: readonly RegionChosen[];
  readonly relief: Relief;
  readonly height: Field;
  readonly slope: Field;
  readonly choosing: Choosing;
  /** What stands on the ground of each file and directory. */
  readonly stands: Stands;
  readonly occupied: Occupied;
  /** Where things stood before, and the greens of the hamlets there were. */
  readonly had: ReadonlyMap<string, Stood>;
  readonly greens: readonly Green[];
  /** What small things stand where they stood, so that a new house looks for open ground among them. */
  readonly small: Occupied;
}

/** The middle of some cells. */
function middleOf(d: Divided, cells: readonly number[]): Point {
  let x = 0;
  let z = 0;
  for (const q of cells) {
    const [px, pz] = pointOf(d, q);
    x += px / cells.length;
    z += pz / cells.length;
  }
  return [x, z];
}

/** Finds a level spot for a hamlet's green near the middle of its ground, or takes the region's pond. */
function greenOf(
  { d, relief, height }: Pick<Land, "d" | "relief" | "height">,
  h: Hamlet,
): Green {
  const pond = h.first
    ? relief.waters.slice(1).find((w) => w.region === h.region)
    : undefined;
  if (pond !== undefined) {
    const [x, z] = pond.at;
    return { x, z, radius: pond.radius + 3, wet: true };
  }
  const firstRadius = d.drawn >= 600 ? 16 : 13;
  const extra = d.drawn >= 600 ? 2 : 0;
  const radius = h.first
    ? firstRadius
    : (GREENS[Math.min(7, h.homes)] as number) + extra;
  const [x, z] = middleOf(d, h.cells);
  const unevenAt = (px: number, pz: number): number => {
    let low = Infinity;
    let high = -Infinity;
    for (let k = 0; k < 8; k++) {
      const y = height(
        px + Math.sin(k * EIGHTH) * radius,
        pz + Math.cos(k * EIGHTH) * radius,
      );
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
    return Number.isNaN(high) ? 6 : 0.6 * (high - low);
  };
  let best: Point = [x, z];
  let least = Infinity;
  for (const q of fixedIn(d, h.cells, 8)) {
    const [px, pz] = pointOf(d, q);
    const far = Math.hypot(px - x, pz - z) / 12;
    if (far >= least) continue;
    const wet = (relief.toWater[q] as number) < 6 ? 2 : 0;
    const cost = far + unevenAt(px, pz) + wet;
    if (cost < least) {
      least = cost;
      best = [px, pz];
    }
  }
  return { x: best[0], z: best[1], radius, wet: false };
}

/** What is to be settled: a member of the code as a block, and how its place will gather. */
interface Wanted {
  readonly member: Member;
  readonly block: Block;
  readonly seat: Seat;
  readonly plot: number;
  readonly region: number;
  readonly gathering: Gathering;
  readonly file?: CodeFile;
  /** The home that keeps it in its garden. */
  readonly by?: Focus;
}

/** A wanted focus with its size, and what draws it to one spot or another. */
interface Seeking extends Wanted {
  readonly foot: number;
  readonly reach: number;
  readonly scale: number;
  readonly green: Green | undefined;
  /** Whether it is a house of the hamlet by the lake, which gathers on the shore. */
  readonly lakeside: boolean;
  /** The middle of its own plot, on a coarse lattice. Each home leans toward it, so an edit nearby does not turn the whole hamlet. */
  readonly home: Point;
}

interface Spot {
  readonly q: number;
  readonly x: number;
  readonly z: number;
  readonly worth: number;
}

/** A file whose block and gathering are chosen. */
interface AskedFile {
  readonly file: CodeFile;
  readonly plot: number;
  readonly region: number;
  /** Whether it leads its region. */
  readonly lead: boolean;
  readonly block: Block;
  readonly gathering: Gathering;
}

const dirOf = (m: Pick<Member, "entity">): string =>
  m.entity.file === undefined ? m.entity.directory : parentOf(m.entity.file);

/**
 * Settles every focus in two steps. `raise` stands the landmarks and homes. Ways
 * are then laid between them, and `rest` stands the smaller things clear of those.
 */
export class Settler {
  readonly greens: readonly Green[];
  readonly #land: Land;
  readonly #seeds: Seeds;
  readonly #plotOf: ReadonlyMap<string, number>;
  /** Meters from each cell to the border of its plot. */
  readonly #rim: Float64Array;
  /** The middle of the small places of each directory. They draw together round it, so there is a wood or a glade here and open meadow there. */
  readonly #hearts: ReadonlyMap<string, Point>;
  readonly #lakeYard: number;
  readonly #leads: ReadonlySet<Member>;
  readonly #files: readonly AskedFile[];
  /** What stands where it stood before, by the ids of the entities. */
  readonly stayed = new Set<string>();
  /** How many small files each home has taken into its garden. */
  readonly #kept = new Map<Focus, number>();

  constructor(land: Land) {
    const { d, relief, model } = land;
    this.#land = land;
    this.#seeds = model.seeds;
    this.#plotOf = new Map(d.plots.map((p, i) => [p.id, i]));
    this.greens = d.hamlets.map((h, i) => land.greens[i] ?? greenOf(land, h));
    this.#rim = distances(d.n, d.step, (q) => isBorder(d, q));
    this.#hearts = heartsOf(d);
    const lake = relief.waters[0] as Water;
    this.#lakeYard = d.hamlets.findIndex(
      (h) => h.first && h.region === lake.region,
    );
    this.#leads = new Set(d.regions.map((r) => r.lead));
    this.#files = this.#askFiles();
  }

  #askFiles(): AskedFile[] {
    const { d, model, choosing, stands, chosen } = this.#land;
    const fileOf = new Map(
      dirsOf(model.root).flatMap((dir) =>
        dir.files.map((f) => [fileId(f.path), f] as const),
      ),
    );
    return d.plots.flatMap(({ id, region }, plot) => {
      const file = fileOf.get(id);
      if (file === undefined) return [];
      const lead = this.#leads.has(file);
      const block = lead
        ? choosing.block(file, "heart")
        : known(stands, file.entity.id);
      const ask = {
        ask: "How does this file's place gather what belongs to it?",
        options: GATHERINGS,
      };
      const gathering = decide(
        choosing.judge,
        {
          about: file.entity.id,
          name: "place.gathering",
          round: ASKED_IN.places,
          ...ask,
          told: {
            name: file.entity.name,
            path: file.path,
            "in its middle": block.says,
          },
          rests: { name: file.entity.name, middle: block.id },
          guess: scoresOf(ask, {
            says: evidenceOf([file.path]),
            sway: [[this.#seeds(file.entity.id), 0.8]],
          }),
        },
        gatheringLean(
          block.body.stature,
          file.facts,
          (chosen[region] as RegionChosen).woodland,
        ),
      ) as Gathering;
      return [{ file, plot, region, lead, block, gathering }];
    });
  }

  /** Stands the landmarks of the regions, then the homes. */
  raise(between: (stood: readonly Focus[]) => void): Focus[] {
    const { model, stands, choosing } = this.#land;
    const dirs = dirsOf(model.root);
    const homes = dirs.filter(
      (dir) => !this.#leads.has(dir) && isHouse(this.#standing(dir)),
    );
    const wanted: Wanted[] = [
      ...this.#files.filter((f) => f.lead).map((f) => wantedFile(f, "heart")),
      ...dirs
        .filter((dir) => this.#leads.has(dir))
        .map((dir) =>
          this.#wantedDir(dir, choosing.block(dir, "heart"), "heart", "garden"),
        ),
      ...homes.map((dir) =>
        this.#wantedDir(dir, known(stands, dir.entity.id), "plot", "garden"),
      ),
      ...this.#files
        .filter((f) => !f.lead && isHouse(f))
        .map((f) => wantedFile(f, "plot")),
    ];
    return this.#inTurn(wanted, NO_WAY, between);
  }

  /** Settles what stood here before first, where it stood, and then what is new. */
  #inTurn(
    wanted: readonly Wanted[],
    wayAt: Field,
    between: (stood: readonly Focus[]) => void,
  ): Focus[] {
    const stood = new Map<Wanted, Focus>();
    for (const w of wanted) {
      const again = this.#again(w);
      if (again !== undefined) stood.set(w, again);
    }
    between([...stood.values()]);
    return wanted.map((w) => stood.get(w) ?? this.#settle(w, wayAt));
  }

  /** Stands something where it stood before, if it still fits there. */
  #again(wanted: Wanted): Focus | undefined {
    const { had, occupied, height } = this.#land;
    const { member, block, seat, by, region, plot, gathering, file } = wanted;
    const was = had.get(member.entity.id);
    if (was?.seat !== seat || was.keeper !== by?.entity.id) return undefined;
    const { x, z, from } = was;
    if (Number.isNaN(height(x, z))) return undefined;
    const stood = standAgain(member, block, was, occupied, this.#seeds);
    if (stood === undefined) return undefined;
    this.stayed.add(member.entity.id);
    if (isHouse(wanted)) this.#openDoor(x, z, stood.turn, stood.foot);
    const [cx, cz] = from ?? [x, z];
    return {
      ...stood,
      gathering,
      region,
      plot,
      x: cx,
      z: cz,
      ...(file === undefined ? {} : { file }),
    };
  }

  /** Stands everything smaller. `built` holds what `raise` stood, and `toWay` tells the meters to the nearest way. */
  rest(built: readonly Focus[], toWay: Field, between: () => void): Focus[] {
    const { model, choosing, had } = this.#land;
    const held = new Map<Focus, Map<string, number>>();
    const homeOf = new Map(built.map((h) => [h.entity.id, h]));
    // Who keeps what already is known before anybody new is taken in.
    const keptBy = new Map<AskedFile, Focus>();
    const small = this.#files.filter((f) => !f.lead && !isHouse(f));
    for (const f of small) {
      const was = had.get(f.file.entity.id);
      const by = was?.keeper === undefined ? undefined : homeOf.get(was.keeper);
      if (by === undefined || was?.seat !== "garden") continue;
      keptBy.set(f, by);
      this.#kept.set(by, (this.#kept.get(by) ?? 0) + 1);
    }
    const files = small.map((f): Wanted => {
      const stood = had.get(f.file.entity.id);
      const by =
        keptBy.get(f) ??
        (stood?.seat === "plot" ? undefined : this.#keeperOf(f, built));
      if (by === undefined) return wantedFile(f, "plot");
      // What a house keeps for a small file stands among its other things, so it is chosen from those.
      const beside = heldIn(held, by, () => new Map<string, number>());
      const block = choosing.block(f.file, "garden", { beside });
      beside.set(block.id, (beside.get(block.id) ?? 0) + 1);
      return { ...wantedFile(f, "garden"), block, by, plot: by.plot };
    });
    // A directory that stands for nothing larger keeps something by the wayside at its heart.
    const dirs = dirsOf(model.root)
      .filter((dir) => !this.#leads.has(dir) && !isHouse(this.#standing(dir)))
      .map((dir) =>
        this.#wantedDir(dir, this.#standing(dir).block, "plot", "grove"),
      );
    return this.#inTurn([...files, ...dirs], toWay, between);
  }

  #standing(m: Member): { readonly block: Block } {
    return { block: known(this.#land.stands, m.entity.id) };
  }

  #wantedDir(
    dir: CodeDir,
    block: Block,
    seat: Seat,
    gathering: Gathering,
  ): Wanted {
    return {
      member: dir,
      block,
      seat,
      plot: known(this.#plotOf, lotId(dir.path)),
      region: known(this.#land.d.regionOf, dir.entity.id),
      gathering,
    };
  }

  /** Whether a home's garden can hold one more small file. */
  #hasRoom(home: Focus): boolean {
    const { garden } = home.block;
    if (garden === undefined) return false;
    const room = Math.min(MOST_KEPT, byImportance(garden, home.entity));
    return (this.#kept.get(home) ?? 0) < room;
  }

  /**
   * The home that a small file of shrubs, stones or flowers belongs to: one of its
   * own directory, or else of one above it, and among those always the same by a
   * draw of its own. If it went to whichever is nearest, it would change hands
   * whenever two homes trade places, and push the things of both out of their
   * gardens.
   */
  #keeperOf(f: AskedFile, built: readonly Focus[]): Focus | undefined {
    const { d } = this.#land;
    if (statureOf(f) === "crown" || f.file.defs.length > 6) return undefined;
    const { cells } = d.plots[f.plot] as Plot;
    const [px, pz] = pointOf(d, cells[Math.floor(cells.length / 2)] ?? 0);
    const dir = dirOf(f.file);
    const near = built.filter(
      (h) =>
        h.region === f.region &&
        Math.hypot(h.x - px, h.z - pz) <= 75 &&
        this.#hasRoom(h),
    );
    const offers = near.flatMap((home) => {
      const above = stepsAbove(dir, dirOf(home));
      const draw = `${f.file.entity.id}|keeper|${home.entity.id}`;
      return above === undefined
        ? []
        : [{ home, cost: above + chanceOf(this.#seeds(draw)) }];
    });
    if (offers.length === 0) return undefined;
    const { home } = mostOf(offers, (offer) => -offer.cost);
    this.#kept.set(home, (this.#kept.get(home) ?? 0) + 1);
    return home;
  }

  #settle(wanted: Wanted, wayAt: Field): Focus {
    const { d, occupied, chosen, relief, height, small } = this.#land;
    const { member, block, seat, by, region, plot } = wanted;
    const { entity, facts } = member;
    const own = d.plots[plot] as Plot;
    const green = this.greens[own.yard];
    const house = isHouse(wanted);
    const scale = scaleOf(entity, block, this.#seeds);
    const size = sizeOf(block, entity, scale);
    const [mx, mz] = middleOf(d, own.cells);
    const seeking: Seeking = {
      ...wanted,
      ...size,
      scale,
      green,
      lakeside: house && own.yard >= 0 && own.yard === this.#lakeYard,
      home: [Math.round(mx / 8) * 8, Math.round(mz / 8) * 8],
    };
    const spots = this.#spotsFor(seeking, wayAt);
    const seed = this.#seeds(`stand:${entity.id}`);
    const { settling } = chosen[region] as RegionChosen;
    const outlook: Outlook = { d, relief, height, occupied };
    const facingAt = ({ x, z }: Spot): readonly [number, number] => {
      if (!house) {
        return [Math.round(chanceIn(seed, "turn") * 628) / 100, 0];
      }
      const facing: Facing = {
        x,
        z,
        foot: size.foot,
        seed,
        green: seeking.lakeside ? undefined : green,
        settling: seeking.lakeside ? "waterside" : settling,
      };
      const [turn, view] = facingOf(outlook, facing);
      return [turn, view - IN_WAY * small.crowd(x, z, size.foot + 1)];
    };
    // The best few spots for a house are then judged by how a front would really look out from them.
    let best = { x: 0, z: 0, turn: 0 };
    let most = -Infinity;
    for (const spot of spots.slice(0, house ? 40 : 1)) {
      const [turn, view] = facingAt(spot);
      if (spot.worth + view <= most) continue;
      most = spot.worth + view;
      best = { x: spot.x, z: spot.z, turn };
    }
    const { turn } = best;
    const [x, z] = this.#nudged(seeking, best, seed);
    occupied.add({ ...discOf(seeking), x, z });
    if (house) this.#openDoor(x, z, turn, size.foot);
    return {
      entity,
      facts,
      block,
      seat,
      ...(by === undefined ? {} : { keeper: by.entity.id }),
      gathering: wanted.gathering,
      region,
      plot,
      x,
      z,
      scale,
      ...size,
      ...(wanted.file === undefined ? {} : { file: wanted.file }),
      turn,
    };
  }

  /** Moves a focus a little off the raster, where that fits. */
  #nudged(
    seeking: Seeking,
    { x, z }: { readonly x: number; readonly z: number },
    seed: number,
  ): Point {
    const { d, occupied } = this.#land;
    const r = rand(seed).fork("nudge");
    const nx = x + r.range(-0.4, 0.4) * d.step;
    const nz = z + r.range(-0.4, 0.4) * d.step;
    const fits = occupied.fits({ ...discOf(seeking), x: nx, z: nz });
    return fits ? [cents(nx), cents(nz)] : [cents(x), cents(z)];
  }

  /** The wedge before a front stays open to the way: a clear step, then a few strides more. */
  #openDoor(x: number, z: number, turn: number, wall: number): void {
    for (const [far, foot] of [
      [2.5, 2.5],
      [6.5, 2.6],
      [10.5, 2.6],
    ] as const) {
      this.#land.occupied.add({
        x: x + Math.sin(turn) * (wall + far),
        z: z + Math.cos(turn) * (wall + far),
        foot,
        reach: 0,
        as: "door",
      });
    }
  }

  /** Orders spots by their worth. Those about as good as each other are told apart by a draw of their own, so a neighbor that moves a little moves nobody else. */
  #ranked(id: string, spots: readonly Spot[]): Spot[] {
    return spots
      .map((s) => {
        const draw = `${id}|${Math.round(s.x)},${Math.round(s.z)}`;
        const chance = chanceOf(this.#seeds(draw));
        return {
          ...s,
          worth: Math.round(s.worth * 5) / 5 + 0.19 * chance,
        };
      })
      .toSorted((a, b) => b.worth - a.worth || a.q - b.q);
  }

  /** Whether something fits here, clears steep grades, and, for a house, whether the ground reaches past it on every side. */
  #fits(seeking: Seeking, x: number, z: number, strictSlope = true): boolean {
    const { occupied, height, slope } = this.#land;
    if (!occupied.fits({ ...discOf(seeking), x, z })) return false;
    if (strictSlope && slope(x, z) > maxSlopeOf(seeking.block)) return false;
    if (!isHouse(seeking)) return true;
    const far = seeking.foot + 3;
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = 0; k < 8; k++) {
      const y = height(
        x + Math.sin(k * EIGHTH) * far,
        z + Math.cos(k * EIGHTH) * far,
      );
      if (Number.isNaN(y)) return false;
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    return !strictSlope || hi - lo <= Math.max(3.2, seeking.foot * 0.62);
  }

  /** The spots for something, the best first. */
  #spotsFor(seeking: Seeking, wayAt: Field): Spot[] {
    const { d, had } = this.#land;
    const { by, green, plot, member } = seeking;
    const { id } = member.entity;
    const was = had.get(id);
    // What stood here before and has to give way goes no farther than it must.
    if (was !== undefined && by === undefined) {
      return [this.#nearestSpot(seeking, [was.x, was.z])];
    }
    const own = d.plots[plot] as Plot;
    let { cells } = own;
    if (by !== undefined) cells = cellsRound(d, by);
    else if (isHouse(seeking) && green !== undefined) {
      cells = (d.hamlets[own.yard] as Hamlet).cells;
    }
    const spots = cells.flatMap((q) => {
      const [x, z] = pointOf(d, q);
      return this.#fits(seeking, x, z)
        ? [{ q, x, z, worth: this.#worthOf(seeking, q, x, z, wayAt) }]
        : [];
    });
    if (spots.length > 0) return this.#ranked(id, spots);
    const rootLot = d.plots[known(this.#plotOf, lotId(""))] as Plot;
    const middle = cells[Math.floor(cells.length / 2)] ?? rootLot.cells[0];
    return [
      this.#nearestSpot(
        seeking,
        green === undefined ? pointOf(d, middle as number) : [green.x, green.z],
      ),
    ];
  }

  /** The spot nearest to a point where something fits, for what finds none on its own ground: that may be full of water or too small. */
  #nearestSpot(seeking: Seeking, [cx, cz]: Point): Spot {
    const { d, relief } = this.#land;
    const { region, foot, member } = seeking;
    const canHold = (q: number): boolean =>
      (d.plot[q] as number) >= 0 && (relief.toWater[q] as number) >= foot;
    const search = (strictSlope: boolean): Spot | undefined => {
      let best: Spot | undefined;
      for (let q = 0; q < d.n * d.n; q++) {
        if (!canHold(q)) continue;
        const [x, z] = pointOf(d, q);
        const far =
          Math.hypot(x - cx, z - cz) + (d.region[q] === region ? 0 : 60);
        if (best !== undefined && far >= -best.worth) continue;
        if (this.#fits(seeking, x, z, strictSlope)) {
          best = { q, x, z, worth: -far };
        }
      }
      return best;
    };
    const best = search(true) ?? search(false);
    if (best === undefined) throw new NoRoom(member.entity.id);
    return best;
  }

  #worthOf(
    seeking: Seeking,
    q: number,
    x: number,
    z: number,
    wayAt: Field,
  ): number {
    if (isHouse(seeking)) return this.#worthOfHouse(seeking, q, x, z);
    const { by, green, foot, member } = seeking;
    const way = wayAt(x, z);
    const grade = this.#land.slope(x, z);
    // What keeps a home company stands at its walls or along its path, and never in a ring round it.
    if (by !== undefined) {
      const side = Math.round(Math.atan2(x - by.x, z - by.z) * 1.6);
      const far = Math.hypot(x - by.x, z - by.z);
      return (
        -Math.abs(far - by.foot - foot - 1.2) / 5 -
        0.5 * Math.min(1, Math.abs(way - 3) / 14) -
        2.5 * grade +
        0.9 * chanceOf(this.#seeds(`${member.entity.id}|${side}`))
      );
    }
    // A plain directory's own tree or stone stands on its green.
    if (green !== undefined) {
      return -Math.hypot(x - green.x, z - green.z) / 6 - 2 * grade;
    }
    const water = this.#land.relief.toWater[q] as number;
    const room = Math.min(14, foot + 5);
    const heart = this.#hearts.get(dirOf(member));
    let worth =
      0.7 * Math.min(1, (this.#rim[q] as number) / room) -
      0.9 * Math.min(1, Math.abs(way - 6) / 34) -
      2 * grade;
    if (heart !== undefined) {
      worth -= Math.hypot(x - heart[0], z - heart[1]) / 20;
    }
    return water < 30 ? worth + 0.4 * (1 - water / 30) : worth;
  }

  /** Homes stand round their green. By water they stand along it, and on a hillside along one level, as a street does. */
  #worthOfHouse(
    { foot, seat, region, green, lakeside, home }: Seeking,
    q: number,
    x: number,
    z: number,
  ): number {
    const { chosen, occupied, relief, height, slope } = this.#land;
    const flat = -3 * slope(x, z);
    const own = Math.hypot(x - home[0], z - home[1]);
    const middle =
      green === undefined ? 0 : Math.hypot(x - green.x, z - green.z);
    const ring =
      (green === undefined
        ? 0
        : -Math.abs(middle - green.radius - foot - 1) / 9) -
      own / 13 +
      flat;
    const company = (): number => {
      const e = occupied.toward("walls", x, z, 48) - foot;
      return e > 40 ? 0 : -Math.abs(e - 7) / 26;
    };
    // The first hamlet by the lake gathers on its shore, so every world has a house to see across the water.
    if (lakeside) {
      const toLake = (relief.waters[0] as Water).shore.reduce(
        (n, [a, b]) => Math.min(n, Math.hypot(a - x, b - z)),
        1e6,
      );
      return company() - Math.abs(toLake - foot - 9) / 7 - own / 24;
    }
    if (seat === "heart") return ring + 0.06 * height(x, z);
    const { settling } = chosen[region] as RegionChosen;
    const water = relief.toWater[q] as number;
    if (settling === "waterside" && water < 60) {
      return (
        company() - Math.abs(water - foot - 8) / 9 - middle / 26 - own / 24
      );
    }
    if (settling === "hillside" && green !== undefined) {
      return (
        company() -
        0.8 * Math.abs(height(x, z) - height(green.x, green.z)) -
        Math.max(0, middle - green.radius) / 18 -
        (middle < green.radius + foot ? 2 : 0) -
        own / 24
      );
    }
    return company() + ring;
  }
}

const wantedFile = (f: AskedFile, seat: Seat): Wanted => ({
  member: f.file,
  block: f.block,
  seat,
  plot: f.plot,
  region: f.region,
  gathering: f.gathering,
  file: f.file,
});

const discOf = (s: Seeking): Omit<Disc, "x" | "z"> => ({
  foot: s.foot,
  reach: s.reach,
  as: holdOf(s.block),
});

/** How far a directory lies above another, by the letters of the path between them, or undefined when it does not. */
function stepsAbove(dir: string, above: string): number | undefined {
  if (dir === above) return 0;
  const isAbove = above === "" || dir.startsWith(`${above}/`);
  return isAbove ? dir.length - above.length : undefined;
}

/** Whether a cell lies at the border of its plot. */
function isBorder({ n, plot }: Divided, q: number): boolean {
  const own = plot[q] as number;
  const i = q % n;
  if (own < 0 || i === 0 || i === n - 1) return true;
  if (q < n || q >= n * (n - 1)) return true;
  return [q - 1, q + 1, q - n, q + n].some((p) => plot[p] !== own);
}

function heartsOf(d: Divided): ReadonlyMap<string, Point> {
  const cellsOf = new Map<string, number[]>();
  for (const { id, yard, cells } of d.plots) {
    if (yard >= 0 || !id.startsWith(fileId(""))) continue;
    const dir = parentOf(id.slice(fileId("").length));
    heldIn(cellsOf, dir, () => []).push(...cells);
  }
  const hearts = new Map<string, Point>();
  for (const [dir, cells] of cellsOf) {
    if (cells.length === 0) continue;
    let x = 0;
    let z = 0;
    for (const [px, pz] of cells.map((q) => pointOf(d, q))) {
      x += px;
      z += pz;
    }
    hearts.set(dir, [x / cells.length, z / cells.length]);
  }
  return hearts;
}

/** The cells of its region within ten meters of a house's walls. */
function cellsRound(d: Divided, f: Focus): number[] {
  const far = f.foot + 10;
  const k = Math.ceil(far / d.step);
  const middle = cellAt(d, f.x, f.z);
  const cells: number[] = [];
  for (let j = -k; j <= k; j++) {
    for (let i = -k; i <= k; i++) {
      const q = middle + j * d.n + i;
      if (d.region[q] === f.region && Math.hypot(i, j) * d.step < far) {
        cells.push(q);
      }
    }
  }
  return cells;
}
