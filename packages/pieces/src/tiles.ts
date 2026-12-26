// Surfaces of neighboring cells joined into tiles, so that the page draws all that
// look alike in one go.

import { Box } from "./box.ts";
import type { Vec3 } from "@gaia/numbers";
import type { Blend } from "./countries.ts";
import { toHalf, toSigned, wayFrom } from "./codes.ts";
import { listIn } from "./lists.ts";
import type { Pool, Shape, Shapes } from "./shapes/index.ts";
import { CUT } from "./shapes/strips.ts";
import { type Ball, type Index, ballOf } from "./skins.ts";

/** One surface of a tile. Its corners are laid out as those of a `Skin` are. */
export interface TileSurface {
  readonly corners: Uint8Array;
  readonly stride: 20 | 24;
  readonly count: number;
  readonly index: Index;
  readonly isStrip: boolean;
  readonly error: number;
  readonly style: Shape["style"];
  readonly ball: Ball;
  /** The palettes of all of it, or of every corner. */
  readonly palette?: Blend;
  readonly mixes?: Float32Array;
}

/** A shape with corners of its own, in the order in which its index first names them. */
interface Taken {
  readonly corners: Uint8Array;
  readonly count: number;
  /** `CUT` parts two strips. */
  readonly index: Uint32Array;
  readonly box: Box;
  readonly mixes?: Float32Array;
  readonly palette: Blend;
}

const NO_COLORS: Blend = [0, 0, 0];

/** Counts the corners of a shape anew, in the order in which its index first names them. */
function recounted({ index: from, isStrip, corners }: Shape): {
  readonly index: Uint32Array;
  readonly used: readonly number[];
} {
  const end = from instanceof Uint16Array ? 0xffff : CUT;
  const became = new Int32Array(corners).fill(-1);
  const index = new Uint32Array(from.length);
  const used: number[] = [];
  for (const [i, corner] of from.entries()) {
    if (isStrip && corner === end) {
      index[i] = CUT;
      continue;
    }
    if (became[corner] === -1) became[corner] = used.push(corner) - 1;
    index[i] = became[corner] as number;
  }
  return { index, used };
}

/** Reads the corners of a list. */
class Reading {
  readonly #pool: Pool;
  readonly #view: DataView;

  constructor(pool: Pool) {
    this.#pool = pool;
    const { buffer, byteOffset } = pool.corners;
    this.#view = new DataView(buffer, byteOffset);
  }

  /** Writes a corner as a `Skin` has it, and gives its place. */
  write(corner: number, into: DataView, to: number, hasShares: boolean): Vec3 {
    const { low, step, up, tone, hasShare, stride } = this.#pool;
    const from = this.#view;
    const o = corner * stride;
    const byte = (k: number): number => from.getUint8(o + k);
    const place: Vec3 = [
      low[0] + from.getUint16(o, true) * step,
      low[1] + from.getUint16(o + 2, true) * up,
      low[2] + from.getUint16(o + 4, true) * step,
    ];
    const way = wayFrom(from.getInt8(o + 6), from.getInt8(o + 7));
    for (const a of [0, 1, 2] as const) {
      into.setFloat32(to + a * 4, place[a], true);
      into.setInt8(to + 12 + a, toSigned(way[a]));
    }
    into.setUint8(to + 15, byte(8));
    const value = tone.low + (byte(9) / 255) * tone.span;
    into.setUint16(to + 16, toHalf(value), true);
    into.setUint8(to + 18, byte(10));
    into.setUint8(to + 19, byte(11));
    if (!hasShares || !hasShare) return place;
    for (let k = 0; k < 4; k++) into.setUint8(to + 20 + k, byte(12 + k));
    return place;
  }

  /** The palettes of a corner, where the list has them. */
  colors(corner: number): Blend {
    const { hasShare, stride } = this.#pool;
    const o = corner * stride + (hasShare ? 16 : 12);
    const byte = (k: number): number => this.#view.getUint8(o + k);
    return [byte(0), byte(1), byte(2) / 255];
  }
}

function taken(shape: Shape, pool: Pool, stride: 20 | 24): Taken {
  const { index, used } = recounted(shape);
  const corners = new Uint8Array(used.length * stride);
  const view = new DataView(corners.buffer);
  const reading = new Reading(pool);
  const box = new Box();
  for (const [i, corner] of used.entries()) {
    box.hold(...reading.write(corner, view, i * stride, stride === 24));
  }
  return {
    corners,
    count: used.length,
    index,
    box,
    palette: shape.palette ?? NO_COLORS,
    ...(pool.hasPalettes && {
      mixes: Float32Array.from(
        used.flatMap((corner) => [...reading.colors(corner)]),
      ),
    }),
  };
}

/** The palette that all have, if they do. */
function onePalette(all: readonly Taken[]): Blend | undefined {
  const [first] = all;
  if (first === undefined) return undefined;
  const { palette } = first;
  const isSame = all.every(
    ({ mixes, palette: own }) =>
      mixes === undefined &&
      own[0] === palette[0] &&
      own[1] === palette[1] &&
      Math.abs(own[2] - palette[2]) <= 1e-4,
  );
  return isSame ? palette : undefined;
}

function mixesOf(all: readonly Taken[], count: number): Float32Array {
  const mixes = new Float32Array(count * 3);
  let first = 0;
  for (const own of all) {
    if (own.mixes === undefined) {
      for (let i = 0; i < own.count; i++) {
        mixes.set(own.palette, (first + i) * 3);
      }
    } else mixes.set(own.mixes, first * 3);
    first += own.count;
  }
  return mixes;
}

/** Lays the lists one after another, with a cut between strips. */
function indexOf(
  all: readonly Taken[],
  count: number,
  isStrip: boolean,
): Index {
  // The largest number of two bytes is the cut between strips.
  const isSmall = isStrip ? count < 65_535 : count <= 65_535;
  const cuts = isStrip ? all.length - 1 : 0;
  const length = all.reduce((sum, own) => sum + own.index.length, cuts);
  const index = isSmall ? new Uint16Array(length) : new Uint32Array(length);
  const end = isSmall ? 0xffff : CUT;
  let [first, at] = [0, 0];
  for (const own of all) {
    if (isStrip && first > 0) index[at++] = end;
    for (const corner of own.index) {
      index[at++] = corner === CUT ? end : corner + first;
    }
    first += own.count;
  }
  return index;
}

function asOne(shapes: readonly (readonly [Shape, Pool])[]): TileSurface {
  const [{ style, isStrip, error = 0 }] = shapes[0] as readonly [Shape, Pool];
  const stride = style.rows === undefined ? 20 : 24;
  const all = shapes.map(([shape, pool]) => taken(shape, pool, stride));
  const count = all.reduce((sum, own) => sum + own.count, 0);
  const corners = new Uint8Array(count * stride);
  const box = new Box();
  let first = 0;
  for (const own of all) {
    corners.set(own.corners, first * stride);
    box.hold(...own.box.low);
    box.hold(...own.box.high);
    first += own.count;
  }
  const palette = onePalette(all);
  return {
    corners,
    stride,
    count,
    isStrip,
    error,
    style,
    index: indexOf(all, count, isStrip),
    ball: ballOf(box, 1),
    ...(palette ? { palette } : { mixes: mixesOf(all, count) }),
  };
}

/** A shape of several styles tells them apart by the place of a corner in its list, so it can't be joined. */
const isJoinable = ({ styles }: Shape): boolean => styles === undefined;

/** Shapes and the lists they still read. */
function without({ shapes, pools }: Shapes): Shapes {
  const left = shapes.filter((shape) => !isJoinable(shape));
  const used = [...new Set(left.map(({ pool }) => pool))];
  return {
    shapes: left.map((shape) => ({ ...shape, pool: used.indexOf(shape.pool) })),
    pools: used.map((pool) => pools[pool] as Pool),
  };
}

/** Joins the surfaces of some cells. What can't be joined stays with its cell. */
export function tiled(cells: readonly Shapes[]): {
  readonly surfaces: readonly TileSurface[];
  readonly rest: readonly Shapes[];
} {
  const alike = new Map<string, (readonly [Shape, Pool])[]>();
  /** The last place that a shape of each look has in any cell. What lies on something else has to be drawn after it. */
  const places = new Map<string, number>();
  for (const { shapes, pools } of cells) {
    for (const [i, shape] of shapes.entries()) {
      if (!isJoinable(shape)) continue;
      const { style, isStrip, error = 0 } = shape;
      const { patch, rough, shift, second, rows } = style;
      const look = [isStrip, error, patch, rough, shift, rows ?? second];
      const key = look.join("|");
      listIn(alike, key).push([shape, pools[shape.pool] as Pool]);
      places.set(key, Math.max(i, places.get(key) ?? 0));
    }
  }
  const place = ([key]: readonly [string, unknown]): number =>
    places.get(key) as number;
  return {
    surfaces: [...alike]
      .toSorted((a, b) => place(a) - place(b))
      .map(([, shapes]) => asOne(shapes)),
    rest: cells.map(without),
  };
}
