// Where signs stand: a board that names a home or a landmark, and at a landmark a post
// that points to its neighbors. They stand beside the way and the path, are kept off both
// and out of the way of a gate, and stand where little hides them.

import { TAU } from "@gaia/numbers";
import type { Placed, Point } from "@gaia/plan";
import { type Footprint, footprintOf } from "../yards/footprint.ts";
import type { Neighborhood } from "../yards/site.ts";
import { type Yard, toPath } from "../yards/yard.ts";
import { boardLong } from "./board.ts";
import { unscoped, villageNames } from "./names.ts";

/** Meters kept free: to the edge of a way, to the middle of a path, and to either post of a gate. */
const ROOM = { way: 0.5, path: 0.95, gate: 0.3 } as const;

export interface Arm {
  readonly text: string;
  /** The yaw that brings the arm's x toward it. */
  readonly turn: number;
}

export interface Signs {
  /** Its middle, the way it faces, and half the room kept for its plank. The small roof over a landmark's board reaches a little further. */
  readonly board: {
    readonly x: number;
    readonly z: number;
    readonly turn: number;
    readonly half: number;
    readonly text: string;
    /** 0 for a home, and up to 0.95 for the greatest landmark. */
    readonly big: number;
  };
  readonly post?: {
    readonly x: number;
    readonly z: number;
    readonly arms: readonly Arm[];
  };
}

type Plot = Omit<Yard, "signs">;

/** What all signs of a land have in common. */
interface World {
  readonly about: Neighborhood;
  readonly plots: readonly Plot[];
  /** The landmarks of all villages but the one at the root. */
  readonly marks: readonly Placed[];
  readonly titleOf: (p: Placed) => string;
}

/** How wide the foot of a thing is. The corners of a building are rounded off. */
const footOf = ({ foot, stature }: Placed): number =>
  foot * (stature === "walls" ? 0.9 : 1);

interface Best {
  readonly cost: number;
  readonly x: number;
  readonly z: number;
}

/** A place, and the yaw that looks out of the yard there, which its board faces. */
interface Entrance {
  readonly x: number;
  readonly z: number;
  readonly turn: number;
}

/** A path or an edge that a sign keeps `room` meters away from, and the box round it. */
interface Kept {
  readonly points: readonly Point[];
  readonly room: number;
  readonly low: Point;
  readonly high: Point;
}

function keptOff(points: readonly Point[], room: number): Kept {
  const xs = points.map((p) => p[0]);
  const zs = points.map((p) => p[1]);
  return {
    points,
    room,
    low: [Math.min(...xs), Math.min(...zs)],
    high: [Math.max(...xs), Math.max(...zs)],
  };
}

/** How far something `r` meters wide to each side is from clearing a line. */
function tooNear(
  { points, room, low, high }: Kept,
  x: number,
  z: number,
  r: number,
): number {
  const m = room + r;
  const isOff =
    x < low[0] - m || x > high[0] + m || z < low[1] - m || z > high[1] + m;
  return isOff ? 0 : Math.max(0, m - toPath(points, x, z));
}

/** What of a yard its own signs and those of its neighbors keep clear of. */
interface Around {
  readonly gate: Yard["gate"] | undefined;
  readonly spots: Yard["spots"];
  readonly path: readonly Kept[];
  readonly runs: readonly Kept[];
}

const aroundOf = ({ path, gate, runs, spots }: Plot): Around => ({
  path: path ? [keptOff(path, ROOM.path)] : [],
  gate,
  runs: runs.map(({ of, points }) =>
    keptOff(points, of === "hedge" ? 0.4 : 0.2),
  ),
  spots,
});

/** Looks for the places of the signs of one yard. */
class Seeker {
  readonly #world: World;
  readonly #y: Plot;
  readonly #around: readonly Around[];
  /** Footprints of nearby buildings (including terraces and entry staircases). */
  readonly #footprints: readonly Footprint[];
  /** Front doorway sightline origins for nearby buildings. */
  readonly #doors: readonly Entrance[];
  /** What is tall enough to hide a sign. */
  readonly #tall: readonly Placed[];

  constructor(world: World, y: Plot) {
    this.#world = world;
    this.#y = y;
    this.#around = world.plots
      .filter((o) => Math.hypot(o.x - y.x, o.z - y.z) < y.radius + o.radius + 8)
      .map(aroundOf);
    const nearBuildings = world.about.buildings.filter((p) => this.#isNear(p));
    this.#footprints = nearBuildings.map(footprintOf);
    this.#doors = nearBuildings.map((p, i) => {
      const [dx, dz] = (this.#footprints[i] as Footprint).door;
      return { x: dx, z: dz, turn: p.turn };
    });
    this.#tall = world.about.land.plan.placed.filter(
      (p) => p.stature !== "low" && this.#isNear(p),
    );
  }

  #isNear({ x, z }: Pick<Placed, "x" | "z">): boolean {
    const { x: x0, z: z0, radius } = this.#y;
    return Math.hypot(x - x0, z - z0) < radius + 14;
  }

  /** How far a spot is from being free for something `r` meters wide to each side, in meters. 0 is free. It only grows while it is added up, so once `isLost` says it is too much the rest is left out. */
  #wrong(
    x: number,
    z: number,
    r: number,
    isLost: (by: number) => boolean,
  ): number {
    const { land, feet, toWay } = this.#world.about;
    const crowded = feet(x, z)
      .filter((p) => this.#isNear(p))
      .reduce(
        (sum, p) =>
          sum +
          Math.max(0, footOf(p) + 0.15 + r - Math.hypot(p.x - x, p.z - z)),
        0,
      );
    if (isLost(crowded)) return crowded;
    const onFootprint = this.#footprints.some((fp) => fp.covers(x, z, 0.35 + r))
      ? 2.5 + r
      : 0;
    let by =
      Math.max(0, ROOM.way + r - toWay(x, z)) +
      Math.max(0, 0.8 - land.shore(x, z)) +
      crowded +
      onFootprint;
    for (const o of this.#around) {
      if (isLost(by)) return by;
      for (const line of o.path) by += tooNear(line, x, z, r);
      if (o.gate) {
        const off = Math.hypot(o.gate.x - x, o.gate.z - z);
        by += Math.max(0, o.gate.half + ROOM.gate + r - off);
      }
      for (const line of o.runs) by += tooNear(line, x, z, r);
      for (const s of o.spots) {
        by += Math.max(0, 0.6 + r - Math.hypot(s.x - x, s.z - z));
      }
    }
    return by;
  }

  /** Where one comes in: by the gate, or where the path leaves the way. */
  entrance(): Entrance {
    const { gate, path, turn, radius, x, z } = this.#y;
    if (gate) return { x: gate.x, z: gate.z, turn: gate.turn };
    const end = path?.at(-1);
    const before = path?.at(-2);
    const front: Point = [
      x + Math.sin(turn) * radius * 0.8,
      z + Math.cos(turn) * radius * 0.8,
    ];
    if (end === undefined || before === undefined) {
      const [ex, ez] = end ?? front;
      return { x: ex, z: ez, turn };
    }
    const edge =
      path?.findLast((p) => this.#world.about.toWay(...p) > 0) ?? end;
    return {
      x: edge[0],
      z: edge[1],
      turn: Math.atan2(end[0] - before[0], end[1] - before[1]),
    };
  }

  /** How much of a sign one sees who stands before it, in meters of free sight, 3 at the most. */
  #seen(x: number, z: number, [s, c]: Point): number {
    const u = x + s * 1.8;
    const w = z + c * 1.8;
    return Math.min(
      3,
      ...this.#tall.map((p) => Math.hypot(p.x - u, p.z - w) - footOf(p)),
      ...this.#y.spots.map((q) => Math.hypot(q.x - u, q.z - w) - 0.6),
    );
  }

  /** The best place for a board that is `half` a length wide to each side, beside the entrance and facing whoever comes. */
  board({ x: x0, z: z0, turn }: Entrance, half: number): Best {
    const s = Math.sin(turn);
    const c = Math.cos(turn);
    const hand = this.#y.seed % 2 === 1 ? 1 : -1;
    let best: Best = { cost: Infinity, x: x0, z: z0 };
    const consider = (off: number, front: number, side: number): void => {
      const x = x0 + c * side * off + s * front;
      const z = z0 - s * side * off + c * front;
      const cost =
        0.6 * off +
        0.5 * Math.abs(front - 0.4) +
        0.35 * (3 - Math.max(-1, this.#seen(x, z, [s, c]))) +
        (side === hand ? 0 : 0.05);
      if (cost >= best.cost) return;
      let by = 0;
      const isLost = (more: number): boolean =>
        cost + 6 * (by + more) >= best.cost;
      for (const k of [-1, -0.5, 0, 0.5, 1]) {
        by += this.#wrong(x + c * k * half, z - s * k * half, 0.06, isLost);
        if (isLost(0)) return;
      }
      best = { cost: cost + 6 * by, x, z };
    };
    for (let off = half; off < half + 5; off += 0.25) {
      for (
        let front = 0.4;
        front > -2.6 && front < 2.8;
        front = front > 0 ? -front : 0.4 - front
      ) {
        consider(off, front, hand);
        consider(off, front, -hand);
      }
    }
    return best;
  }

  /** Whether a spot sits inside the front doorway sightline wedge of a nearby building. */
  #inDoorWedge(x: number, z: number): boolean {
    return this.#doors.some(({ x: dx, z: dz, turn }) => {
      const s = Math.sin(turn);
      const c = Math.cos(turn);
      const lateral = (x - dx) * c - (z - dz) * s;
      const ahead = (x - dx) * s + (z - dz) * c;
      if (ahead <= -1.5 || ahead >= 14) return false;
      const halfWedge = 2.0 + 0.25 * Math.max(0, ahead);
      return Math.abs(lateral) < halfWedge;
    });
  }

  /** The best place for a post at the corner where the path meets the way, neither before the board nor before the gate or doorway, where one looks in. */
  post([ex, ez]: Point, entrance: Entrance, board: Best, half: number): Best {
    const s = Math.sin(entrance.turn);
    const c = Math.cos(entrance.turn);
    /** How far a place lies to the side of another and before it, as one looks who comes. */
    const against = (
      x: number,
      z: number,
      from: { readonly x: number; readonly z: number },
    ): Point => [
      (x - from.x) * c - (z - from.z) * s,
      (x - from.x) * s + (z - from.z) * c,
    ];
    const gateHalf = this.#y.gate?.half ?? 0.6;
    const costAt = (x: number, z: number, r: number): number => {
      const [u, w] = against(x, z, board);
      const [gu, gw] = against(x, z, entrance);
      const hidesBoard = Math.abs(u) < half + 0.5 && w > -1.6 && w < 9;
      const hidesGate = Math.abs(gu) < gateHalf + 0.9 && gw > -0.6 && gw < 9;
      const hidesDoor = this.#inDoorWedge(x, z);
      return (
        r +
        (hidesBoard ? 5 : 0) +
        (hidesGate ? 5 : 0) +
        (hidesDoor ? 12 : 0) +
        0.8 * Math.max(0, gw - 1)
      );
    };
    let best: Best = { cost: Infinity, x: ex, z: ez };
    for (let r = 1; r < 7.5; r += 0.25) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * TAU;
        const x = ex + Math.cos(a) * r;
        const z = ez + Math.sin(a) * r;
        const cost = costAt(x, z, r);
        if (cost >= best.cost) continue;
        const isLost = (by: number): boolean => cost + 6 * by >= best.cost;
        const by = this.#wrong(x, z, 0.1, isLost);
        if (!isLost(by)) best = { cost: cost + 6 * by, x, z };
      }
    }
    return best;
  }
}

/** The angle between two yaws. */
const between = (a: number, b: number): number =>
  Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Up to three arms that point from a place to the nearest landmarks, no two of them the same way. */
function armsFrom(
  [x, z]: Point,
  own: string,
  { marks, titleOf }: World,
): Arm[] {
  const near = marks
    .filter((p) => p.entity.id !== own)
    .map((p) => ({ p, d: Math.hypot(p.x - x, p.z - z) }))
    .toSorted((a, b) => a.d - b.d);
  const arms: Arm[] = [];
  for (const { p } of near) {
    const turn = Math.atan2(-(p.z - z), p.x - x);
    if (arms.length === 3) break;
    if (arms.some((arm) => between(arm.turn, turn) <= 0.7)) continue;
    arms.push({ text: titleOf(p), turn });
  }
  return arms;
}

function signsOf(world: World, y: Plot, p: Placed): Signs {
  const seeker = new Seeker(world, y);
  const entrance = seeker.entrance();
  const text = world.titleOf(p);
  const big = y.isHome ? 0 : 0.35 + 0.15 * y.rank;
  const half = boardLong(text, big) / 2 + 0.1;
  const best = seeker.board(entrance, half);
  const { turn } = entrance;
  const board = { x: best.x, z: best.z, turn, half, text, big };
  const end = y.path?.at(-1);
  if (y.isHome || end === undefined) return { board };
  const arms = armsFrom(end, y.id, world);
  if (arms.length === 0) return { board };
  const { x, z } = seeker.post(end, entrance, best, half);
  return { board, post: { x, z, arms } };
}

/** These yards, each with its signs. */
export function signsFor(about: Neighborhood, plots: readonly Plot[]): Yard[] {
  const { placed, regions } = about.land.plan;
  const names = villageNames(regions);
  const named = new Map(placed.map((p) => [p.entity.id, p]));
  const world: World = {
    about,
    plots,
    marks: placed.filter((p) => p.seat === "heart" && p.entity.id !== "dir:"),
    titleOf: ({ entity: { id, name } }) => names.get(id) ?? unscoped(name),
  };
  return plots.map((y) => {
    const p = named.get(y.id);
    return p === undefined ? y : { ...y, signs: signsOf(world, y, p) };
  });
}
