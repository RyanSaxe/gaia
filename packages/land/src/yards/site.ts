// What a yard is planned among: the ways, the things that already stand, the water,
// and the other homes.

import { type Stream, streamOf } from "@gaia/numbers";
import {
  type Box,
  type Placed,
  type Point,
  bornAs,
  boxAbout,
  NO_NOTES,
  drawerOf,
  filed,
  importanceStep,
  wayHalf,
} from "@gaia/plan";
import type { Land } from "../relief/land.ts";
import { type Footprint, footprintOf } from "./footprint.ts";
import { type Piece, piecesOf, toPiece } from "./yard.ts";

/** Things by place, for quick questions about what is near a point. */
function nearOf<T>(
  size: number,
  things: readonly T[],
  boxOf: (thing: T) => Box,
): (x: number, z: number) => readonly T[] {
  const files = filed(size, things.map(boxOf));
  const drawerAt = drawerOf(files, NO_NOTES);
  return (x, z) => {
    const drawer = drawerAt(x, z);
    const about = files.things.subarray(
      files.starts[drawer],
      files.starts[drawer + 1],
    );
    return Array.from(about, (i) => things[i] as T);
  };
}

interface WayPiece extends Piece {
  readonly half: number;
}

/** What all yards of a land are planned among. */
export interface Neighborhood {
  readonly land: Land;
  /** Homes and landmarks. */
  readonly buildings: readonly Placed[];
  /** Everything that stands within some meters of a place. */
  readonly feet: (x: number, z: number) => readonly Placed[];
  /** Meters from the edge of the nearest way. Beyond 3 it may say 9, the most it ever says. */
  readonly toWay: (x: number, z: number) => number;
  /** Places on the ways, about a meter apart, that a path from there may lead to. */
  readonly trodden: (x: number, z: number) => readonly Point[];
}

/** Places along a piece of a way, both its ends among them. */
function pacesOn({ ax, az, bx, bz }: Piece): Point[] {
  const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 1.2));
  return Array.from({ length: n + 1 }, (_, k): Point => [
    ax + ((bx - ax) * k) / n,
    az + ((bz - az) * k) / n,
  ]);
}

export function neighborhoodOf(land: Land): Neighborhood {
  const { placed, ways } = land.plan;
  const pieces = ways.flatMap(({ points, weight }): WayPiece[] =>
    piecesOf(points).map((piece) => ({ ...piece, half: wayHalf(weight) })),
  );
  const waysBy = nearOf(10, pieces, ({ ax, az, bx, bz, half }) => {
    const m = half + 3;
    return [
      Math.min(ax, bx) - m,
      Math.min(az, bz) - m,
      Math.max(ax, bx) + m,
      Math.max(az, bz) + m,
    ];
  });
  return {
    land,
    buildings: placed.filter((p) => p.stature === "walls"),
    feet: nearOf(10, placed, (p) => boxAbout(p.x, p.z, p.foot + 2)),
    toWay: (x, z) =>
      waysBy(x, z).reduce(
        (d, way) => Math.min(d, toPiece(way, x, z) - way.half),
        9,
      ),
    trodden: nearOf(12, pieces.flatMap(pacesOn), ([x, z]) =>
      boxAbout(x, z, 14),
    ),
  };
}

/** One building whose yard is planned. */
export class Site {
  readonly about: Neighborhood;
  readonly p: Placed;
  readonly isHome: boolean;
  /** 0 trivial to 4 vital. */
  readonly rank: number;
  readonly rand: Stream;
  readonly shape: Footprint;
  readonly #sin: number;
  readonly #cos: number;
  readonly #others: readonly Placed[];
  readonly #level: number;
  readonly #wet = new Map<number, boolean>();

  constructor(about: Neighborhood, p: Placed) {
    this.about = about;
    this.p = p;
    this.isHome = p.seat !== "heart";
    this.rank = importanceStep(p.entity);
    this.rand = streamOf(`${about.land.plan.seed}/${bornAs(p.entity)}/yard`);
    this.shape = footprintOf(p);
    this.#sin = Math.sin(p.turn);
    this.#cos = Math.cos(p.turn);
    this.#others = about.buildings.filter(
      (o) => o !== p && Math.hypot(o.x - p.x, o.z - p.z) < p.foot + o.foot + 26,
    );
    this.#level = about.land.rough(p.x, p.z);
  }

  /** The way from its middle at an angle round from the front. */
  wayAt(angle: number): Point {
    const [s, c] = [this.#sin, this.#cos];
    const [a, b] = [Math.sin(angle), Math.cos(angle)];
    return [a * c + b * s, -a * s + b * c];
  }

  /** The angle round from the front at which a place lies. */
  angleTo(x: number, z: number): number {
    const [s, c] = [this.#sin, this.#cos];
    const dx = x - this.p.x;
    const dz = z - this.p.z;
    return Math.atan2(dx * c - dz * s, dx * s + dz * c);
  }

  /** How far a place lies before the front, in meters. */
  before(dx: number, dz: number): number {
    return dx * this.#sin + dz * this.#cos;
  }

  /** The way its front looks. */
  get front(): Point {
    return [this.#sin, this.#cos];
  }

  /** Whether something that is not the building itself stands within `m` meters. Unless `withSmall`, neither small things count nor what belongs to its garden. */
  isBeside(x: number, z: number, m: number, withSmall: boolean): boolean {
    const { id } = this.p.entity;
    return this.about
      .feet(x, z)
      .some(
        (f) =>
          f.entity.id !== id &&
          (withSmall || (f.foot > 1.3 && f.keeper !== id)) &&
          Math.hypot(f.x - x, f.z - z) < f.foot + m,
      );
  }

  /** Whether a place is at the water, on a steep scarp, or far above or below the house. Uses `rough` so yards stay fast and never trigger square baking. */
  isWet(x: number, z: number): boolean {
    const { p } = this;
    const id = Math.round((x - p.x) / 0.9) * 997 + Math.round((z - p.z) / 0.9);
    const had = this.#wet.get(id);
    if (had !== undefined) return had;
    const { shore, rough } = this.about.land;
    const drop = Math.abs(rough(x, z) - this.#level);
    const e = 1.5;
    const gx = (rough(x + e, z) - rough(x - e, z)) / (2 * e);
    const gz = (rough(x, z + e) - rough(x, z - e)) / (2 * e);
    const grade = Math.hypot(gx, gz);
    const own = shore(x, z) < 1.1 || drop > 2.4 || grade > 0.5;
    this.#wet.set(id, own);
    return own;
  }

  /** Whether a yard may not reach there: a way, a thing, water, or land that is hardly nearer to it than to another building. */
  isClosed(x: number, z: number): boolean {
    if (this.about.toWay(x, z) < 0.55) return true;
    if (this.isBeside(x, z, 0.4, false)) return true;
    const { p } = this;
    const own = Math.hypot(x - p.x, z - p.z) - p.foot + 1.3;
    const isTheirs = this.#others.some(
      (o) => Math.hypot(x - o.x, z - o.z) - o.foot < own,
    );
    return isTheirs || this.isWet(x, z);
  }
}
