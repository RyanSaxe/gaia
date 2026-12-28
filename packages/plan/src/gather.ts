// Gathers a file's definitions around its focus, so the file reads as one place: a
// garden, a grove, a hedge, a rock group, an orchard or a drift of flowers, in odd
// groups of mixed size, with one side left open.

import type { Block, Near, Seat, Stature } from "./blocks.ts";
import type { RegionChosen } from "./character.ts";
import type { Choosing } from "./choosing.ts";
import { type Divided, type Plot, cellAt } from "./divide.ts";
import type { Field } from "./facing.ts";
import { type Focus, NoRoom, isHouse, scaleOf, statureOf } from "./focus.ts";
import type { CodeFile, Coded } from "./model.ts";
import { byText, cents, sumOf } from "./numbers.ts";
import { type Hold, type Occupied, holdOf, maxSlopeOf } from "./occupied.ts";
import { type Rand, type Seeds, chanceIn, rand, seedOf } from "./seeds.ts";
import { SMALLER } from "./stay.ts";
import { byImportance, sizeOf } from "./steps.ts";
import { type Standing, tallIn } from "./thing.ts";
import { type ShoreHit, WATERFRONT_REACH } from "./waters.ts";
import type { Gathering, Point, Quiet } from "./world.ts";

/** A definition as a block, before it has a spot. */
interface Member extends Coded {
  readonly block: Block;
  readonly seat: Seat;
  readonly scale: number;
  readonly foot: number;
  readonly reach: number;
}

/** What a spot is worth to whatever looks for one. */
type Worth = (x: number, z: number) => number;

/** A group that already stands: its middle and how far it spreads. */
interface Group {
  readonly at: Point;
  readonly radius: number;
}

/** The things of a household stand within this many meters of its walls. */
const HOUSEHOLD = 16;
/** What is new on a land that is laid out again looks this far for room, in meters, before it makes do with less. */
const CLOSE = 45;
const NOWHERE: ReadonlySet<Hold> = new Set();
/** What gives way where a thing finds no room on its own ground. */
const GIVES_WAY: ReadonlySet<Hold> = new Set<Hold>(["quiet", "meadow"]);
/** Waterfront structures perch directly on the shoreline edge, so they check water proximity explicitly rather than dry-land water clearance discs. */
const WATER_OK: ReadonlySet<Hold> = new Set<Hold>(["quiet", "meadow", "water"]);

/** Splits a count into odd groups of mixed size: 9 gives 5, 3 and 1. A person sees odd groups as natural and pairs as planted. */
function oddGroups(count: number, most: number, seed: number): number[] {
  const r = rand(seed);
  const sizeOut = (left: number): number => {
    if (left <= 3) return left === 2 ? 1 : left;
    const top = Math.min(left, most);
    const odd = top % 2 === 1 ? top : top - 1;
    return Math.max(
      1,
      odd - 2 * Math.floor(r.next() * Math.min(3, (odd + 1) / 2)),
    );
  };
  const sizes: number[] = [];
  let left = count;
  while (left > 0) {
    const size = sizeOut(left);
    sizes.push(size);
    left -= size;
  }
  return sizes.toSorted((a, b) => b - a);
}

/** Returns a file's open ground, which lies in front of its focus. It shrinks until no other focus stands in it. */
export function quietOf(
  f: Focus,
  ground: number,
  foci: readonly Focus[],
): Quiet {
  let radius = Math.min(13, Math.max(4.2, 0.38 * Math.sqrt(ground / Math.PI)));
  const at = (r: number): Point => [
    f.x + Math.sin(f.turn) * (f.foot + r + 0.5),
    f.z + Math.cos(f.turn) * (f.foot + r + 0.5),
  ];
  const isFree = (r: number): boolean => {
    const [x, z] = at(r);
    return foci.every(
      (o) => o === f || Math.hypot(o.x - x, o.z - z) > r + o.foot,
    );
  };
  while (radius > 2 && !isFree(radius)) radius *= 0.85;
  const [x, z] = at(radius);
  return { x: cents(x), z: cents(z), radius: cents(radius) };
}

/** Maximum distance in meters from a focus to qualifying water or a lane for spatial-gated pieces to be offered there. */
const WATER_REACH = 20;
const PATH_REACH = 10;

export interface Gathers {
  readonly focus: Focus & { readonly file: CodeFile };
  readonly quiet: Quiet;
  readonly woodland: RegionChosen["woodland"];
  /** Nearest qualifying shoreline (lake/pond shore or wide brook) and facing point. */
  readonly shoreAt: (x: number, z: number) => ShoreHit;
  /** Local terrain grade (rise/run). */
  readonly slope: Field;
  /** How many of each block the focus keeps for other files already. */
  readonly kept: ReadonlyMap<string, number>;
  /** What of the file stands already, where it stood before. */
  readonly stood: readonly Standing[];
  /** Whether the ground may be full of what stood there before. */
  readonly isCrowded: boolean;
}

const bySize = (a: Member, b: Member): number =>
  b.reach - a.reach || byText(a.entity.id, b.entity.id);

const spreadOf = (of: readonly Member[]): number =>
  1.15 *
  Math.sqrt(
    sumOf(of, (m) =>
      statureOf(m) === "crown" ? (0.62 * m.reach) ** 2 : (m.foot + 0.1) ** 2,
    ),
  );

/** Goes `far` meters from a point along a turn. */
const toward = (turn: number, far: number, [x, z]: Point): Point => [
  x + Math.sin(turn) * far,
  z + Math.cos(turn) * far,
];

class Gatherer {
  readonly #d: Divided;
  readonly #occupied: Occupied;
  readonly #toWay: Field;
  readonly #choosing: Choosing;
  readonly #seeds: Seeds;
  readonly #f: Focus & { readonly file: CodeFile };
  readonly #gathers: Gathers;
  readonly #seed: number;
  readonly #rand: Rand;
  readonly #own: Plot;
  /** Within this many meters a thing keeps to its own ground. */
  readonly #limit: number;
  readonly #stood: Standing[] = [];

  constructor(
    d: Divided,
    occupied: Occupied,
    toWay: Field,
    choosing: Choosing,
    gathers: Gathers,
  ) {
    this.#d = d;
    this.#occupied = occupied;
    this.#toWay = toWay;
    this.#choosing = choosing;
    this.#seeds = choosing.seeds;
    this.#gathers = gathers;
    this.#f = gathers.focus;
    this.#seed = this.#seeds(`gather:${this.#f.entity.id}`);
    this.#rand = rand(this.#seed);
    this.#own = d.plots[this.#f.plot] as Plot;
    this.#limit =
      1.5 * Math.sqrt((this.#own.cells.length * d.step * d.step) / Math.PI);
  }

  gather(): Standing[] {
    const { file, gathering } = this.#f;
    const { stood } = this.#gathers;
    this.#stood.push(...stood);
    const there = new Set(stood.map((s) => s.entity.id));
    const byRank = file.defs
      .filter((def) => !there.has(def.entity.id))
      .toSorted((a, b) => b.entity.rank - a.entity.rank);
    const inGarden = stood.filter((s) => s.seat === "garden").length;
    const shown = byRank.slice(0, Math.max(0, this.#room() - inGarden));
    const lean = tallIn(gathering, this.#gathers.woodland);
    const nearDrySet = new Set<Near>();
    if (this.#toWay(this.#f.x, this.#f.z) - this.#f.foot <= PATH_REACH) {
      nearDrySet.add("path");
    }
    const nearSet = new Set<Near>(nearDrySet);
    if (
      this.#gathers.shoreAt(this.#f.x, this.#f.z).distance - this.#f.foot <=
      WATER_REACH
    ) {
      nearSet.add("water");
    }
    const near = nearSet.size > 0 ? nearSet : undefined;
    const nearDry = nearDrySet.size > 0 ? nearDrySet : undefined;
    // Also chosen for what the garden may have no room for. Whoever judges over a network can then answer all of it at once.
    const company = byRank.map((def) =>
      this.#member(
        def,
        "company",
        this.#choosing.block(def, "company", {
          lean,
          ...(near !== undefined && { near }),
        }),
      ),
    );
    const crowded = this.#keepHouse(shown);
    const others = company.filter(
      (m, i) => i >= shown.length || crowded.has(m.entity.id),
    );
    const waterfront = others
      .filter((m) => m.block.requires?.includes("water") === true)
      .toSorted(bySize);
    const fallback: Member[] = [];
    for (const m of waterfront) {
      if (!this.#standWaterfront(m)) {
        const dryBlock = this.#choosing.block(m, "company", {
          lean,
          ...(nearDry !== undefined && { near: nearDry }),
        });
        fallback.push(this.#member(m, "company", dryBlock));
      }
    }
    const dryOthers = [
      ...others.filter((m) => m.block.requires?.includes("water") !== true),
      ...fallback,
    ];
    const of = (...statures: readonly Stature[]): Member[] =>
      dryOthers.filter((m) => statures.includes(statureOf(m))).toSorted(bySize);
    this.#lay(gathering, of("crown"), of("full", "hard"), of("low"));
    return this.#stood;
  }

  /** How many things the garden still has room for. */
  #room(): number {
    const { block, entity } = this.#f;
    const all =
      block.garden === undefined ? 0 : byImportance(block.garden, entity);
    return all - sumOf([...this.#gathers.kept.values()], (n) => n);
  }

  #member(def: Coded, seat: Seat, block: Block): Member {
    const scale = scaleOf(def.entity, block, this.#seeds);
    return {
      entity: def.entity,
      facts: def.facts,
      block,
      seat,
      scale,
      ...sizeOf(block, def.entity, scale),
    };
  }

  /**
   * Shows the weightiest of what a house holds in its garden, each on its own side
   * of the walls. Returns the ids of those that find no room there, which stand in
   * company with everything else round about.
   */
  #keepHouse(shown: readonly Coded[]): Set<string> {
    const beside = new Map(this.#gathers.kept);
    const near =
      this.#toWay(this.#f.x, this.#f.z) - this.#f.foot <= PATH_REACH
        ? new Set<Near>(["path"])
        : undefined;
    const household = shown.map((def) => {
      const block = this.#choosing.block(def, "garden", {
        beside,
        ...(near !== undefined && { near }),
      });
      beside.set(block.id, (beside.get(block.id) ?? 0) + 1);
      return this.#member(def, "garden", block);
    });
    const crowded = new Set<string>();
    for (const [i, m] of household.toSorted(bySize).entries()) {
      const hand = i % 2 === 0 ? 1 : -1;
      const turn =
        this.#f.turn + hand * (0.75 + 0.42 * i + this.#rand.range(-0.1, 0.1));
      const at = this.#from(turn, this.#f.foot + 0.7 + m.foot);
      if (!this.#stand(m, at, { within: HOUSEHOLD })) {
        crowded.add(m.entity.id);
      }
    }
    return crowded;
  }

  /** Goes `far` meters from the focus along a turn. */
  #from(turn: number, far: number): Point {
    return toward(turn, far, [this.#f.x, this.#f.z]);
  }

  /** Whether a cell is the file's own ground, or that of the hamlet it stands in. */
  #isOwn(q: number): boolean {
    const { plot, plots } = this.#d;
    const { yard } = this.#own;
    return (
      plot[q] === this.#f.plot ||
      (yard >= 0 && plots[plot[q] as number]?.yard === yard)
    );
  }

  #isOnShore(x: number, z: number): boolean {
    const hit = this.#gathers.shoreAt(x, z);
    return (
      !hit.inWater && hit.distance >= 0.35 && hit.distance <= WATERFRONT_REACH
    );
  }

  /** Stands a waterfront member strictly within `WATERFRONT_REACH` of a lake/pond shore or wide brook, oriented to the bank normal. */
  #standWaterfront(m: Member): boolean {
    const anchor = this.#gathers.shoreAt(this.#f.x, this.#f.z);
    if (!Number.isFinite(anchor.distance)) return false;
    const origin: Point = [anchor.wx, anchor.wz];
    const r = rand(this.#seeds(m.entity.id)).fork("shore");
    const maxRing = Math.min(this.#d.size, Math.max(this.#limit, 28));
    const maxGrade = maxSlopeOf(m.block);
    const search = (gradeLimit: number): boolean => {
      for (
        let ring = 0.5;
        ring < maxRing;
        ring += 0.5 + 0.3 * m.foot + 0.02 * ring
      ) {
        const tries = Math.min(48, 8 + Math.ceil(ring * 2.2));
        const base = r.next() * Math.PI * 2;
        let best:
          | { readonly x: number; readonly z: number; readonly turn: number }
          | undefined;
        let most = -Infinity;
        for (let k = 0; k < tries; k++) {
          const a = base + ((k + 0.5 * r.next()) / tries) * Math.PI * 2;
          const far = ring + 0.3 * r.next();
          const x = cents(origin[0] + Math.sin(a) * far);
          const z = cents(origin[1] + Math.cos(a) * far);
          const q = cellAt(this.#d, x, z);
          if (q < 0 || (this.#d.plot[q] as number) < 0) continue;
          if (!this.#isOnShore(x, z)) continue;
          const grade = this.#gathers.slope(x, z);
          if (grade > gradeLimit) continue;
          const hit = this.#gathers.shoreAt(x, z);
          const w =
            -Math.abs(hit.distance - 1.4) -
            0.08 * Math.hypot(x - this.#f.x, z - this.#f.z) -
            1.5 * grade +
            0.2 * r.next();
          if (w <= most || !this.#occupied.fits(discOf(m, x, z), WATER_OK)) {
            continue;
          }
          most = w;
          best = { x, z, turn: cents(Math.atan2(hit.wx - x, hit.wz - z)) };
        }
        if (best === undefined) continue;
        this.#occupied.add(discOf(m, best.x, best.z));
        this.#stood.push({ ...m, ...best });
        return true;
      }
      return false;
    };
    return search(maxGrade) || search(Math.max(maxGrade, 0.44));
  }

  #canStandAt(
    m: Member,
    x: number,
    z: number,
    keepsToOwn: boolean,
    strictSlope: boolean,
  ): number | undefined {
    const q = cellAt(this.#d, x, z);
    if (q < 0 || (this.#d.plot[q] as number) < 0) return undefined;
    if (keepsToOwn && !this.#isOwn(q)) return undefined;
    const grade = this.#gathers.slope(x, z);
    return strictSlope && grade > maxSlopeOf(m.block) ? undefined : grade;
  }

  /** The best spot for a member on one ring round a point, if it fits anywhere on it. */
  #onRing(
    m: Member,
    [ax, az]: Point,
    ring: number,
    keepsToOwn: boolean,
    worth: Worth,
    r: Rand,
    strictSlope: boolean,
  ): Point | undefined {
    const tries = Math.min(40, 5 + Math.ceil(ring * 1.7));
    const turn = r.next() * Math.PI * 2;
    const but = keepsToOwn ? NOWHERE : GIVES_WAY;
    const slopeWeight = m.block.body.grounding === "terrace" ? 2.5 : 0;
    let best: Point | undefined;
    let most = -Infinity;
    for (let k = 0; k < tries; k++) {
      const a = turn + ((k + 0.6 * r.next()) / tries) * Math.PI * 2;
      const far = ring + 0.3 * r.next();
      const x = cents(ax + Math.sin(a) * far);
      const z = cents(az + Math.cos(a) * far);
      const grade = this.#canStandAt(m, x, z, keepsToOwn, strictSlope);
      if (grade === undefined) continue;
      const w = worth(x, z) - slopeWeight * grade + 0.4 * r.next();
      if (w <= most || !this.#occupied.fits(discOf(m, x, z), but)) continue;
      most = w;
      best = [x, z];
    }
    return best;
  }

  #worthFor(_m: Member, worth: Worth): Worth {
    return worth;
  }

  /**
   * Stands a member as near to a point as it fits, from `start` meters out, at the
   * best spot of the first ring with room. Returns whether there was one `within`
   * so many meters. Without that limit it finds one or the land is too narrow.
   */
  #stand(
    m: Member,
    at: Point,
    {
      start = 0,
      worth = (): number => 0,
      within = Infinity,
    }: {
      readonly start?: number;
      readonly worth?: Worth;
      readonly within?: number;
    } = {},
  ): boolean {
    const score = this.#worthFor(m, worth);
    if (within > CLOSE && this.#standClose(m, at, { start, worth: score })) {
      return true;
    }
    const r = rand(this.#seeds(m.entity.id)).fork("stand");
    const most = Math.min(within, this.#d.size);
    const search = (strictSlope: boolean): boolean => {
      for (
        let ring = start;
        ring < most;
        ring += 0.35 + 0.35 * m.foot + 0.02 * ring
      ) {
        const keepsToOwn = ring < start + this.#limit;
        const spot = this.#onRing(
          m,
          at,
          ring,
          keepsToOwn,
          score,
          r,
          strictSlope,
        );
        if (spot === undefined) continue;
        const [x, z] = spot;
        this.#occupied.add(discOf(m, x, z));
        this.#stood.push({ ...m, ...this.#turned(m, x, z, r), x, z });
        return true;
      }
      return false;
    };
    if (search(true)) return true;
    if (within < this.#d.size) return false;
    if (search(false)) return true;
    throw new NoRoom(m.entity.id);
  }

  /** On ground that filled up over time a thing rather stays small than goes far. Returns whether it found room close by. */
  #standClose(
    m: Member,
    at: Point,
    where: { readonly start: number; readonly worth: Worth },
  ): boolean {
    if (!this.#gathers.isCrowded) return false;
    return SMALLER.some((share) => {
      const scale = share === 1 ? m.scale : cents(m.scale * share);
      const size = sizeOf(m.block, m.entity, scale);
      return this.#stand({ ...m, scale, ...size }, at, {
        ...where,
        within: CLOSE,
      });
    });
  }

  /** What stands in a garden faces away from the house that keeps it. */
  #turned(
    m: Member,
    x: number,
    z: number,
    r: Rand,
  ): Pick<Standing, "turn" | "keeper"> {
    if (m.seat !== "garden") {
      return { turn: Math.round(r.next() * 628) / 100 };
    }
    const away = Math.atan2(x - this.#f.x, z - this.#f.z);
    return {
      turn: cents(away + r.range(-0.3, 0.3)),
      keeper: this.#f.entity.id,
    };
  }

  /** Deals members among odd groups, the largest out first and one to each, so every group has a leader and smaller company. */
  #split(of: readonly Member[], most: number, name: string): Member[][] {
    const sizes = oddGroups(of.length, most, seedOf(`${this.#seed}:${name}`));
    const groups = sizes.map((): Member[] => []);
    const waiting = [...of];
    while (waiting.length > 0) {
      for (const [g, group] of groups.entries()) {
        if (group.length < (sizes[g] as number)) {
          group.push(...waiting.splice(0, 1));
        }
      }
    }
    return groups;
  }

  readonly #nearWay: Worth = (x, z) => {
    const way = this.#toWay(x, z);
    return way > 1.5 && way < 6 ? 0.7 : 0;
  };

  readonly #sunny: Worth = (x, z) => {
    const { quiet } = this.#gathers;
    return 1 - Math.hypot(x - quiet.x, z - quiet.z) / 20;
  };

  /** Stands trees in close groups, the first group at a point and the rest beside it on the far side from the open ground. */
  #woods(
    of: readonly Member[],
    first: Point,
    most: number,
    gap: number,
  ): Group[] {
    const r = this.#rand;
    const groups = this.#split(of, most, "trees");
    const whole = spreadOf(of);
    // A large wood has glades in it, so a walker comes from shade into light.
    for (let k = 0; k < Math.floor(of.length / 12); k++) {
      const [x, z] = toward(
        r.next() * Math.PI * 2,
        whole * r.range(0.45, 0.95),
        first,
      );
      this.#occupied.add({
        x,
        z,
        foot: r.range(7, 13),
        reach: 0,
        as: "quiet",
      });
    }
    const stood: Group[] = [];
    for (const [i, g] of groups.entries()) {
      const radius = Math.max(1.5, spreadOf(g));
      const [lead] = stood;
      const side =
        (i % 2 === 0 ? 1 : -1) * (0.5 + 0.55 * Math.floor((i + 1) / 2)) +
        r.range(-0.25, 0.25);
      const at =
        lead === undefined
          ? first
          : toward(
              this.#f.turn + Math.PI + side,
              lead.radius +
                radius +
                gap * r.range(0.6, 1.5) +
                2.5 * Math.floor(i / 5),
              lead.at,
            );
      stood.push({ at, radius });
      for (const m of g) this.#stand(m, at, { worth: this.#nearWay });
    }
    return stood;
  }

  /** Stands low things at the sunny edge of groups: shrubs and rocks against them, facing the open ground. */
  #skirt(of: readonly Member[], groups: readonly Group[]): void {
    const { quiet } = this.#gathers;
    for (const [i, g] of this.#split(of, 5, "skirt").entries()) {
      const by = groups[i % groups.length] as Group;
      const toQuiet = Math.atan2(quiet.x - by.at[0], quiet.z - by.at[1]);
      const at = toward(
        toQuiet + this.#rand.range(-1.3, 1.3),
        by.radius + 0.8,
        by.at,
      );
      for (const m of g) this.#stand(m, at, { worth: this.#sunny });
    }
  }

  /** Stands flowers in clusters around the rim of the open ground, thinning into it, and nearest to a way where one passes. */
  #scatter(of: readonly Member[]): void {
    const { quiet } = this.#gathers;
    for (const [i, g] of this.#split(of, 9, "flowers").entries()) {
      const turn =
        this.#f.turn + Math.PI + (i * 2.4 + this.#rand.range(-0.4, 0.4));
      const far = quiet.radius * this.#rand.range(0.55, 1.05);
      const at = toward(turn, far, [quiet.x, quiet.z]);
      for (const m of g) this.#stand(m, at, { worth: this.#nearWay });
    }
  }

  get #itself(): Group {
    return { at: [this.#f.x, this.#f.z], radius: this.#f.foot };
  }

  #lay(
    gathering: Gathering,
    trees: readonly Member[],
    middles: readonly Member[],
    flowers: readonly Member[],
  ): void {
    switch (gathering) {
      case "garden":
        this.#garden(trees, middles, flowers);
        break;
      case "grove":
        this.#grove(trees, middles, flowers);
        break;
      case "hedge":
        this.#hedge([...middles, ...trees], flowers);
        break;
      case "stones":
        this.#stones(trees, middles, flowers);
        break;
      case "orchard":
        this.#orchard(trees, middles, flowers);
        break;
      case "drift":
        this.#drift(trees, middles, flowers);
        break;
    }
  }

  #garden(
    trees: readonly Member[],
    middles: readonly Member[],
    flowers: readonly Member[],
  ): void {
    const r = this.#rand;
    const { turn: front, foot } = this.#f;
    // The first tree frames the front. The rest stand behind as shelter and backdrop.
    const side = r.next() < 0.5 ? 1 : -1;
    const [frame, ...others] = trees;
    const [largest] = others;
    if (frame !== undefined) {
      const at = this.#from(
        front + side * 0.95,
        foot + 0.8 * frame.reach + 1.5,
      );
      this.#stand(frame, at, { worth: this.#nearWay });
    }
    if (largest !== undefined) {
      const turn = front + Math.PI - side * r.range(0.2, 0.9);
      const far =
        foot + 3.5 + spreadOf(others.slice(0, 5)) + 0.75 * largest.reach;
      this.#woods(others, this.#from(turn, far), 5, 3);
    }
    for (const [i, g] of this.#split(middles, 3, "flank").entries()) {
      const hand = i % 2 === 0 ? side : -side;
      const turn =
        front + hand * (0.85 + 0.5 * Math.floor(i / 2) + r.range(-0.12, 0.12));
      const at = this.#from(turn, foot + 0.9 + 1.6 * Math.floor(i / 5));
      for (const m of g) this.#stand(m, at);
    }
    for (const [i, g] of this.#split(flowers, 7, "beds").entries()) {
      const at = this.#bedAt(i, i % 2 === 0 ? -side : side);
      for (const m of g) this.#stand(m, at);
    }
  }

  /** Flowers lie at the foot of the walls, and every third group runs along the path to the door. */
  #bedAt(i: number, hand: number): Point {
    const r = this.#rand;
    const { turn: front, foot } = this.#f;
    const lane = Math.floor(i / 6);
    if (i % 3 === 2) {
      const from = this.#from(front, foot + 2.4 + 2.6 * lane + r.range(0, 1));
      return toward(front + (hand * Math.PI) / 2, 1.9, from);
    }
    const turn =
      front +
      hand * (0.5 + 0.45 * Math.floor((i % 6) / 2) + r.range(-0.1, 0.1));
    return this.#from(turn, foot + 0.7 + 3 * lane);
  }

  #grove(
    trees: readonly Member[],
    middles: readonly Member[],
    flowers: readonly Member[],
  ): void {
    const { turn, foot, reach } = this.#f;
    const far =
      statureOf(this.#f) === "crown"
        ? 0.6 * reach
        : foot + 2 + spreadOf(trees.slice(0, 7));
    const lead = this.#from(turn + Math.PI, far);
    const groups = this.#woods(trees, lead, 9, trees.length > 24 ? 6 : 4);
    this.#skirt(middles, groups.length > 0 ? groups : [this.#itself]);
    this.#scatter(flowers);
  }

  /** One line curves around the back of the open ground, broken into odd lengths. A small tree stands in it here and there. */
  #hedge(of: readonly Member[], flowers: readonly Member[]): void {
    const r = this.#rand;
    const { quiet } = this.#gathers;
    const orderOf = (m: Member): number =>
      chanceIn(this.#seeds(m.entity.id), "order");
    const line = of.toSorted((a, b) => orderOf(a) - orderOf(b));
    const breaks = oddGroups(line.length, 9, this.#seed);
    const base = quiet.radius + 1.5;
    const side = r.next() < 0.5 ? 1 : -1;
    let along = -0.35 * sumOf(breaks, (n) => n);
    let lane = 0;
    let group = 0;
    let left = breaks[0] ?? 0;
    for (const m of line) {
      const width =
        statureOf(m) === "crown" ? 1.1 * m.reach : 2 * m.foot + 0.25;
      const radius = base + 3.4 * lane;
      const bow = 1 + 0.16 * Math.sin(along / 5 + this.#seed);
      const turn =
        this.#f.turn + Math.PI + side * ((along + width / 2) / radius + 0.9);
      along += width;
      this.#stand(m, toward(turn, radius * bow, [quiet.x, quiet.z]));
      left--;
      if (left === 0) {
        group++;
        left = breaks[group] ?? 0;
        along += r.range(1.6, 3.4);
      }
      if (along / radius > 2.5) {
        lane++;
        along = -1.6 * radius;
      }
    }
    this.#scatter(flowers);
  }

  #stones(
    trees: readonly Member[],
    middles: readonly Member[],
    flowers: readonly Member[],
  ): void {
    const r = this.#rand;
    const { turn: front, foot } = this.#f;
    const isRock = (m: Member): boolean => m.block.id === "rock";
    const groups: Group[] = [this.#itself];
    const rocks = this.#split(middles.filter(isRock), 5, "rocks");
    for (const [i, g] of rocks.entries()) {
      if (i === 0) {
        const { at } = this.#itself;
        for (const m of g) this.#stand(m, at, { start: foot * 0.9 });
        continue;
      }
      const at = this.#from(
        front + Math.PI + r.range(-1.5, 1.5),
        foot + 4 + 2.6 * i + r.range(0, 2),
      );
      groups.push({ at, radius: spreadOf(g) });
      for (const m of g) this.#stand(m, at);
    }
    if (trees.length > 0) {
      const turn = front + Math.PI + r.range(-0.7, 0.7);
      const far = foot + 3 + spreadOf(trees.slice(0, 3));
      this.#woods(trees, this.#from(turn, far), 3, 3);
    }
    this.#skirt(
      middles.filter((m) => !isRock(m)),
      groups,
    );
    for (const [i, g] of this.#split(flowers, 5, "cracks").entries()) {
      const by = groups[i % groups.length] as Group;
      const at = toward(front + r.range(-1.6, 1.6), by.radius + 0.6, by.at);
      for (const m of g) this.#stand(m, at);
    }
  }

  /** Old orchards are never rows of equals: close clumps of odd number, each round one leader, with mown grass between them. */
  #orchard(
    trees: readonly Member[],
    middles: readonly Member[],
    flowers: readonly Member[],
  ): void {
    const { turn, foot } = this.#f;
    const far =
      foot + (isHouse(this.#f) ? 4 : 1.5) + spreadOf(trees.slice(0, 5));
    const lead = this.#from(turn + Math.PI, far);
    const groups =
      trees.length > 0 ? this.#woods(trees, lead, 5, 5) : [this.#itself];
    this.#skirt(middles, groups);
    this.#scatter(flowers);
  }

  /** Long ribbons bend through the open ground, widest in the middle, with gaps where the grass shows. */
  #drift(
    trees: readonly Member[],
    middles: readonly Member[],
    flowers: readonly Member[],
  ): void {
    const r = this.#rand;
    const { quiet } = this.#gathers;
    const { turn: front, foot } = this.#f;
    const total = sumOf(flowers, (m) => (2 * m.foot + 0.12) ** 2);
    const length = Math.max(6, Math.sqrt(total * 8));
    const wide = Math.max(0.8, length / 7);
    const lie = front + Math.PI / 2 + r.range(-0.5, 0.5);
    const across = lie + Math.PI / 2;
    const bend = r.range(0.12, 0.3) * (r.next() < 0.5 ? 1 : -1);
    const ribbonAt = (t: number): Point =>
      toward(
        across,
        bend * length * Math.sin(t * Math.PI * 1.6),
        toward(lie, t * length * 0.5, [quiet.x, quiet.z]),
      );
    for (const g of this.#split(flowers, 11, "ribbon")) {
      const t = r.next() + r.next() - 1;
      const off = wide * (1 - t * t) * r.range(-1, 1);
      const at = toward(across, off, ribbonAt(t));
      for (const m of g) this.#stand(m, at);
    }
    for (const g of this.#split(middles, 3, "marks")) {
      const t = r.range(-1, 1);
      const off = (r.next() < 0.5 ? 1 : -1) * (wide + 2);
      const at = toward(across, off, ribbonAt(t));
      for (const m of g) this.#stand(m, at);
    }
    const [largest] = trees;
    if (largest === undefined) return;
    const at =
      statureOf(this.#f) === "crown"
        ? this.#itself.at
        : this.#from(front + Math.PI, foot + 3 + largest.reach);
    this.#woods(trees, at, 3, 5);
  }
}

const discOf = (
  m: Member,
  x: number,
  z: number,
): Parameters<Occupied["add"]>[0] => ({
  x,
  z,
  foot: m.foot,
  reach: m.reach,
  as: holdOf(m.block),
});

/** Stands what a file holds round its focus, and returns it. */
export const gather = (
  d: Divided,
  occupied: Occupied,
  toWay: Field,
  choosing: Choosing,
  gathers: Gathers,
): Standing[] => new Gatherer(d, occupied, toWay, choosing, gathers).gather();
