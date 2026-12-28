// What already stands on the land, as discs, and whether another thing fits
// beside them.

import type { Block, Stature } from "./blocks.ts";
import { heldIn } from "./numbers.ts";

/** What takes up ground. `quiet` and `meadow` ground give way only when a place runs out of room. A hamlet's `green` and the ground before a `door` never do. */
export type Hold =
  | Stature
  | "rock"
  | "cliff"
  | "way"
  | "water"
  | "quiet"
  | "meadow"
  | "green"
  | "door";

/** How a block occupies ground: rocks keep a dedicated clearance band around buildings and garden fixtures. */
export const holdOf = (block: Pick<Block, "id" | "body">): Hold =>
  block.id === "rock" ? "rock" : block.body.stature;

/** Steepest grade (rise/run) where a block may settle when none is explicitly set. */
export const maxSlopeOf = (block: Pick<Block, "body">): number => {
  if (block.body.maxSlope !== undefined) return block.body.maxSlope;
  if (block.body.stature === "walls") return 0.34;
  return block.body.stature === "hard" ? 0.32 : 0.55;
};

export interface Disc {
  readonly x: number;
  readonly z: number;
  readonly foot: number;
  readonly reach: number;
  readonly as: Hold;
}

const isOpen = (d: Disc): boolean =>
  d.as === "quiet" || d.as === "meadow" || d.as === "green" || d.as === "door";

/** The least distance between a tall crown's center and another thing's. */
function besideCrown(tree: Disc, other: Disc): number {
  const feet = tree.foot + other.foot;
  if (other.as === "crown") {
    return Math.max(feet + 0.8, 0.54 * (tree.reach + other.reach));
  }
  // Something under a crown stands clear of the trunk, and anything tall stands clear of the thick of the crown.
  return feet + (other.as === "low" ? 0.3 : 0.28 * tree.reach);
}

/** The least distance between the center of a house and another thing's. */
function besideWalls(home: Disc, other: Disc): number {
  if (other.as === "walls") return home.reach + other.reach + 2;
  // A crown may lean over a roof's edge but not grow through it.
  return other.as === "crown"
    ? home.foot + 0.75 * other.reach
    : home.foot + other.foot + 0.25;
}

/** The same where one of two things is a house or a tall crown. */
function besideTall(a: Disc, b: Disc): number | undefined {
  if (a.as === "walls") return besideWalls(a, b);
  if (b.as === "walls") return besideWalls(b, a);
  if (a.as === "crown") return besideCrown(a, b);
  return b.as === "crown" ? besideCrown(b, a) : undefined;
}

/** Clearance between a rock outcrop and another thing: wide enough that buildings and terraced beds never clip rock faces. */
function besideRock(rock: Disc, other: Disc): number {
  if (other.as === "rock") return rock.foot + other.foot + 0.12;
  const rockOuter = Math.max(rock.foot, rock.reach);
  if (other.as === "walls") return other.foot + rockOuter + 2.5;
  if (other.as === "hard" || other.as === "full") {
    return other.foot + rockOuter + 1.6;
  }
  return rock.foot + other.foot + 0.25;
}

/** Clearance between a cliff/scarp cell and another thing: keeps buildings and props outside rock extrusion. */
function besideCliff(cliff: Disc, other: Disc): number {
  if (other.as === "cliff" || other.as === "rock") return 0;
  const feet = cliff.foot + other.foot;
  if (other.as === "walls") return feet + 3.5;
  if (other.as === "crown" || other.as === "low") return feet + 0.6;
  return feet + 1.6;
}

/** Distance rules for terrain features (cliffs and rock outcrops) and tall structures. */
function besideSpecial(a: Disc, b: Disc): number | undefined {
  if (a.as === "cliff") return besideCliff(a, b);
  if (b.as === "cliff") return besideCliff(b, a);
  if (a.as === "rock") return besideRock(a, b);
  if (b.as === "rock") return besideRock(b, a);
  return besideTall(a, b);
}

/** The least distance allowed between the centers of two discs. */
function apart(a: Disc, b: Disc): number {
  const feet = a.foot + b.foot;
  const either = (as: Hold): boolean => a.as === as || b.as === as;
  if (isOpen(a) || isOpen(b)) {
    return either("low") || (isOpen(a) && isOpen(b)) ? 0 : feet;
  }
  if (either("way")) return feet + (either("crown") ? 0.9 : 0.25);
  if (either("water")) return feet + 0.4;
  return besideSpecial(a, b) ?? feet + 0.12;
}

/** Discs of about one size, by square. Wide discs live on a coarser level, so a search among small things stays short. */
interface Level {
  readonly cell: number;
  readonly most: number;
  widest: number;
  readonly kinds: Set<Hold>;
  readonly at: Map<number, Disc[]>;
}

const levelOf = (cell: number, most: number): Level => ({
  cell,
  most,
  widest: 0,
  kinds: new Set(),
  at: new Map(),
});

const keyOf = (i: number, j: number): number => (i + 4096) * 8192 + j + 4096;
const widthOf = (d: Disc): number => Math.max(d.foot, d.reach);

/** The discs in the squares of a level within `far` of a point. */
function* near(
  level: Level,
  x: number,
  z: number,
  far: number,
): Generator<Disc> {
  const ci = x / level.cell;
  const cj = z / level.cell;
  const reach = far / level.cell;
  for (let i = Math.floor(ci - reach); i <= ci + reach; i++) {
    for (let j = Math.floor(cj - reach); j <= cj + reach; j++) {
      const here = level.at.get(keyOf(i, j));
      if (here !== undefined) yield* here;
    }
  }
}

const NOTHING: ReadonlySet<Hold> = new Set();

/** What is let pass between two discs: an overlap of so many meters, and houses that keep only so many between their walls. */
interface Allowance {
  readonly slack: number;
  readonly walls?: number;
}
const NONE: Allowance = { slack: 0 };

function apartAllowed(a: Disc, b: Disc, { slack, walls }: Allowance): number {
  const areHouses = a.as === "walls" && b.as === "walls";
  return walls !== undefined && areHouses
    ? a.foot + b.foot + walls
    : apart(a, b) - slack;
}

export class Occupied {
  /** The widest first. Wide things turn most places down, so they are asked first. */
  readonly #levels: readonly Level[] = [
    levelOf(40, Infinity),
    levelOf(16, 8),
    levelOf(6, 3),
  ];

  #levelFor(d: Disc): Level {
    const wide = widthOf(d);
    return this.#levels.findLast((l) => wide <= l.most) as Level;
  }

  add(d: Disc): void {
    const level = this.#levelFor(d);
    const key = keyOf(
      Math.floor(d.x / level.cell),
      Math.floor(d.z / level.cell),
    );
    heldIn(level.at, key, () => []).push(d);
    level.widest = Math.max(level.widest, widthOf(d));
    level.kinds.add(d.as);
  }

  /** Takes away the disc of one kind that stands exactly here. */
  remove(d: Disc): void {
    const { at, cell } = this.#levelFor(d);
    const here =
      at.get(keyOf(Math.floor(d.x / cell), Math.floor(d.z / cell))) ?? [];
    const i = here.findIndex(
      (o) => o.as === d.as && o.x === d.x && o.z === d.z,
    );
    if (i < 0) throw new Error(`No ${d.as} stands at ${d.x}, ${d.z}`);
    here.splice(i, 1);
  }

  /** Whether the disc stands clear of everything here. `but` leaves some kinds of thing out. */
  fits(
    d: Disc,
    but: ReadonlySet<Hold> = NOTHING,
    allowance: Allowance = NONE,
  ): boolean {
    const wide = widthOf(d);
    // Buildings, cliffs and rocks ask for up to 3.5 m beyond their own reach.
    const beyond = wide + 4;
    for (const level of this.#levels) {
      for (const o of near(level, d.x, d.z, beyond + level.widest)) {
        const away = (d.x - o.x) ** 2 + (d.z - o.z) ** 2;
        const most = wide + widthOf(o) + 4;
        if (away >= most * most || but.has(o.as)) continue;
        const need = apartAllowed(d, o, allowance);
        if (need > 0 && away < need * need) return false;
      }
    }
    return true;
  }

  /** How many things stand within `far` meters. */
  crowd(x: number, z: number, far: number): number {
    let sum = 0;
    for (const level of this.#levels) {
      for (const o of near(level, x, z, far + level.widest)) {
        if (Math.hypot(o.x - x, o.z - z) < far + o.foot) sum++;
      }
    }
    return sum;
  }

  /** Meters to the nearest edge of a thing of one kind, up to `most`. */
  toward(as: Hold, x: number, z: number, most: number): number {
    let least = most;
    for (const level of this.#levels) {
      if (!level.kinds.has(as)) continue;
      for (const o of near(level, x, z, least + level.widest)) {
        if (o.as !== as) continue;
        least = Math.min(least, Math.hypot(x - o.x, z - o.z) - o.foot);
      }
    }
    return least;
  }
}
