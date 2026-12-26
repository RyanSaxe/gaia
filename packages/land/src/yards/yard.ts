// The land that belongs to a home or a landmark, as plain numbers and words: a world
// can hand it to any thread, and none has to plan it again.

import { TAU, clamp } from "@gaia/numbers";
import type { Point } from "@gaia/plan";
import type { Signs } from "../signs/places.ts";

/** How a yard ends. Each home keeps one at the front and one at its sides. */
export type Edge = "hedge" | "wall" | "picket" | "rail" | "wattle";
/** What grows by itself: the bush that ties an edge down, and what neglect lets in. */
export type Growth = "bush" | "bramble" | "nettles";

export interface Spot {
  readonly of: Growth;
  readonly x: number;
  readonly z: number;
  readonly size: number;
  readonly seed: number;
}

/** One place in a flower bed. */
export interface Plant {
  readonly x: number;
  readonly z: number;
  /** 0 at the front edge of the bed, 1 at the fence or behind. */
  readonly back: number;
  /** Neighbors of one company share a kind and a color. */
  readonly company: number;
  readonly by: "path" | "edge" | "outside";
  readonly seed: number;
}

/** A stretch of fence, hedge or wall. */
export interface Run {
  readonly of: Edge;
  readonly front: boolean;
  readonly points: readonly Point[];
  readonly seed: number;
}

export interface Gate {
  readonly x: number;
  readonly z: number;
  /** The yaw that looks out of the yard. */
  readonly turn: number;
  readonly half: number;
  readonly of: Edge;
  readonly hasArch: boolean;
}

export interface Yard {
  /** The entity it belongs to. */
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** The region with the largest share of the ground at its middle, by index. Close to a border this may not be the region of its home. */
  readonly region: number;
  /** Whether somebody lives here, or it is a landmark. */
  readonly isHome: boolean;
  /** 0 trivial to 4 vital. */
  readonly rank: number;
  /** 0 ruined to 4 thriving. */
  readonly care: number;
  /** From the door to the way. */
  readonly path?: readonly Point[];
  readonly gate?: Gate;
  readonly runs: readonly Run[];
  readonly plants: readonly Plant[];
  readonly spots: readonly Spot[];
  /** The home's yaw, and how far the yard reaches from its middle in even steps round from the front. */
  readonly turn: number;
  readonly rim: readonly number[];
  readonly seed: number;
  readonly signs?: Signs;
}

/** What a rim says at an angle round from the front. */
export function rimAt(rim: ArrayLike<number>, angle: number): number {
  const n = rim.length;
  const u = ((((angle / TAU) % 1) + 1) % 1) * n;
  const i = Math.floor(u);
  const f = u - i;
  return (rim[i % n] as number) * (1 - f) + (rim[(i + 1) % n] as number) * f;
}

/** Whether a place is inside a yard, `m` meters in from its edge. */
export function isWithin(
  { x: x0, z: z0, turn, rim }: Pick<Yard, "x" | "z" | "turn" | "rim">,
  x: number,
  z: number,
  m: number,
): boolean {
  const dx = x - x0;
  const dz = z - z0;
  const s = Math.sin(turn);
  const c = Math.cos(turn);
  const angle = Math.atan2(dx * c - dz * s, dx * s + dz * c);
  return Math.hypot(dx, dz) < rimAt(rim, angle) - m;
}

/** A straight piece between two places. */
export interface Piece {
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
}

/** Meters from a piece. */
export function toPiece(
  { ax, az, bx, bz }: Piece,
  x: number,
  z: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

/** The straight pieces of a line. */
export const piecesOf = (line: readonly Point[]): Piece[] =>
  line.slice(1).map(([bx, bz], i) => {
    const [ax, az] = line[i] as Point;
    return { ax, az, bx, bz };
  });

/** Meters from the middle of a path, or 99 where there is none. */
export function toPath(
  path: readonly Point[] | undefined,
  x: number,
  z: number,
): number {
  let d = 99;
  if (path === undefined) return d;
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1] as Point;
    const [bx, bz] = path[i] as Point;
    d = Math.min(d, toPiece({ ax, az, bx, bz }, x, z));
  }
  return d;
}
