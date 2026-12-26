// What a body bumps into: the walls, trunks and furniture of everything that stands
// in the world, as boxes and posts.

import type { Block, Post } from "@gaia/forms";
import { clamp } from "@gaia/numbers";
import type { Stand } from "@gaia/pieces";

/** Something that stands closer than it may. */
export interface Bump {
  /** The way that leads clear of it, in meters. */
  readonly x: number;
  readonly z: number;
  /** How long that way is. */
  readonly deep: number;
}

/** How a body stands at a place. */
export interface Stance {
  /** The height of its feet. */
  readonly feet: number;
  /** How far it reaches to all sides. */
  readonly reach: number;
  /** What ends no higher than this over its feet is stepped over. */
  readonly step: number;
}

interface Met {
  readonly bumps: readonly Bump[];
  /** The top of the highest thing that is stepped on, or -Infinity. */
  readonly top: number;
}

/** What hangs higher than this over the feet is walked under. */
const HEAD = 1.75;
/** Two places closer than this are the same. */
const SAME = 1e-4;
/** How near one has to be to a box to stand on it. */
const RIM = 0.05;
/** Meters more than a body reaches, within which a solid is looked at closely. */
const SPARE = 0.1;
/** Solids are kept by squares of land this wide, in meters. */
const SQUARE = 8;

/** A box or post with the stand of its thing. */
interface Solid {
  readonly shape: Post | Block;
  readonly stand: Stand;
  readonly cos: number;
  readonly sin: number;
  /** Its middle in the world, and how far it reaches from there. */
  readonly x: number;
  readonly z: number;
  readonly wide: number;
  /** How far it lies below and above the ground of the world, and what may be stood on. */
  readonly base: number;
  readonly top: number;
}

/** A place as a thing sees it, in its own meters. */
type Flat = readonly [x: number, z: number];

const turned = ([x, z]: Flat, cos: number, sin: number): Flat => [
  x * cos + z * sin,
  -x * sin + z * cos,
];

function solidOf(shape: Post | Block, stand: Stand): Solid {
  const [cos, sin] = [Math.cos(stand.yaw), Math.sin(stand.yaw)];
  const { at, scale, lean } = stand;
  // Low things lean with the ground, as they are drawn.
  const [x, z] = turned([shape.at[0], shape.at[2]], cos, sin);
  const foot = at[1] + scale * (lean[0] * x + lean[1] * z);
  const [low, high] =
    "half" in shape
      ? [shape.at[1] - shape.half[1], shape.at[1] + shape.half[1]]
      : [shape.at[1], shape.at[1] + shape.height];
  return {
    shape,
    stand,
    cos,
    sin,
    x: at[0] + x * scale,
    z: at[2] + z * scale,
    wide: wideOf(shape) * scale,
    base: foot + low * scale,
    top: foot + high * scale,
  };
}

/** How far a place is from a shape, and the way clear of it for a body that reaches so far. All in the thing's meters. */
interface Near {
  readonly off: number;
  /** Closer than this one stands on it. */
  readonly on: number;
  /** How close it comes. */
  readonly within: number;
  readonly out: Flat;
}

function nearPost(post: Post, [x, z]: Flat, reach: number): Near {
  const [dx, dz] = [x - post.at[0], z - post.at[2]];
  const off = Math.hypot(dx, dz);
  const within = post.radius + reach;
  const by = (within - off) / off;
  const out: Flat = off > SAME ? [dx * by, dz * by] : [within, 0];
  return { off, on: post.radius, within, out };
}

/** The shortest way out of a box, for somebody who stands in it. */
function outOf({ half }: Block, [x, z]: Flat, reach: number): Flat {
  const byX = half[0] - Math.abs(x) + reach;
  const byZ = half[2] - Math.abs(z) + reach;
  return byX < byZ ? [x >= 0 ? byX : -byX, 0] : [0, z >= 0 ? byZ : -byZ];
}

function nearBlock(
  block: Block,
  [x, z]: Flat,
  reach: number,
  rim: number,
): Near {
  const { at, half, turn } = block;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const [dx, dz] = [x - at[0], z - at[2]];
  const inside: Flat = [dx * cos - dz * sin, dx * sin + dz * cos];
  const rx = inside[0] - clamp(inside[0], -half[0], half[0]);
  const rz = inside[1] - clamp(inside[1], -half[2], half[2]);
  const off = Math.hypot(rx, rz);
  const by = (reach - off) / off;
  const out: Flat =
    off > SAME ? [rx * by, rz * by] : outOf(block, inside, reach);
  return { off, on: rim, within: reach, out: turned(out, cos, sin) };
}

/** How far a shape reaches from its own middle, in its thing's meters. */
const wideOf = (shape: Post | Block): number =>
  "half" in shape ? Math.hypot(shape.half[0], shape.half[2]) : shape.radius;

const squareOf = (v: number): number => Math.floor(v / SQUARE);
const keyOf = (i: number, j: number): number => i * 65_536 + j;

/** Whether a solid is so far off that nobody need ask more of it, as nearly all are. */
function isApart(solid: Solid, x: number, z: number, reach: number): boolean {
  const dx = x - solid.x;
  const dz = z - solid.z;
  const near = solid.wide + reach + SPARE;
  return dx * dx + dz * dz > near * near;
}

/** The way clear of one solid, or whether it is stepped on. */
function meet(
  { shape, stand, cos, sin, base, top }: Solid,
  x: number,
  z: number,
  { feet, reach, step }: Stance,
): Bump | "on" | undefined {
  if (base > feet + HEAD) return undefined;
  const { at, scale } = stand;
  const [dx, dz] = [(x - at[0]) / scale, (z - at[2]) / scale];
  const here: Flat = [dx * cos - dz * sin, dx * sin + dz * cos];
  const own = reach / scale;
  const near =
    "half" in shape
      ? nearBlock(shape, here, own, RIM / scale)
      : nearPost(shape, here, own);
  if (near.off >= near.within) return undefined;
  if (top <= feet + step) return near.off < near.on ? "on" : undefined;
  const [bx, bz] = turned(near.out, cos, sin);
  const deep = Math.hypot(near.out[0], near.out[1]) * scale;
  return { x: bx * scale, z: bz * scale, deep };
}

/** All that stands in the world and stops a body. */
export class Solids {
  readonly #squares = new Map<number, Solid[]>();
  /** How far the widest solid reaches from its middle. */
  #widest = 0;

  /** Puts the solids of a thing where it stands. */
  add(shapes: readonly (Post | Block)[], stand: Stand): void {
    for (const shape of shapes) {
      const solid = solidOf(shape, stand);
      const { x, z, wide } = solid;
      const key = keyOf(squareOf(x), squareOf(z));
      const square = this.#squares.get(key) ?? [];
      this.#squares.set(key, square);
      square.push(solid);
      this.#widest = Math.max(this.#widest, wide);
    }
  }

  /** What a body bumps into at a place, and what it stands on there. */
  met(x: number, z: number, stance: Stance): Met {
    const bumps: Bump[] = [];
    let top = -Infinity;
    const far = this.#widest + stance.reach;
    for (let j = squareOf(z - far); j <= squareOf(z + far); j++) {
      for (let i = squareOf(x - far); i <= squareOf(x + far); i++) {
        for (const solid of this.#squares.get(keyOf(i, j)) ?? []) {
          if (isApart(solid, x, z, stance.reach)) continue;
          const found = meet(solid, x, z, stance);
          if (found === "on") top = Math.max(top, solid.top);
          else if (found) bumps.push(found);
        }
      }
    }
    return { bumps, top };
  }

  /** The nearest free place, and the top of what is stood on there. */
  clear(
    x: number,
    z: number,
    stance: Stance,
  ): { readonly x: number; readonly z: number; readonly top: number } {
    let [px, pz, top] = [x, z, -Infinity];
    // In a corner one wall pushes against the other, so this takes a few turns and then has to do.
    for (let turn = 0; turn < 6; turn++) {
      const met = this.met(px, pz, stance);
      ({ top } = met);
      const [first, ...others] = met.bumps;
      if (first === undefined) break;
      const { x: dx, z: dz } = others.reduce(
        (deepest, bump) => (bump.deep > deepest.deep ? bump : deepest),
        first,
      );
      px += dx * 1.005;
      pz += dz * 1.005;
    }
    return { x: px, z: pz, top };
  }
}
