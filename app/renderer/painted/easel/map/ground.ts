// What a map has where, in squares of a few pixels: how light it is, where lakes,
// roofs and crowns are. Any box of it can be asked at once.

import { type Plan, shoresOf } from "@gaia/plan";
import type { Eye, HeightAt } from "./eye.ts";
import { groundUnder, projection } from "./eye.ts";
import type { Pixels } from "./pixels.ts";

/** Pixels to a side of a square. */
const SQUARE = 4;
/** Squares to a side of a block that is asked once whether it is water. */
const BLOCK = 4;
/** Meters that a building takes upward and to each side, with some air. */
export const BUILDINGS: Readonly<
  Record<string, { readonly tall: number; readonly wide: number }>
> = {
  home: { tall: 11, wide: 8.5 },
  landmark: { tall: 31, wide: 11.5 },
  working: { tall: 14, wide: 9.5 },
  civic: { tall: 7, wide: 7 },
};

/** A box in squares, whose right and bottom lie outside it. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Numbers over a picture whose mean over any box is known at once. */
export class Sums {
  readonly #sums: Float64Array;
  readonly #width: number;

  constructor(values: Float32Array, width: number) {
    const height = values.length / width;
    this.#width = width + 1;
    this.#sums = new Float64Array((width + 1) * (height + 1));
    for (let j = 0; j < height; j++) {
      let row = 0;
      for (let i = 0; i < width; i++) {
        row += values[j * width + i] as number;
        this.#sums[(j + 1) * this.#width + i + 1] =
          row + (this.#sums[j * this.#width + i + 1] as number);
      }
    }
  }

  mean({ left, top, right, bottom }: Box): number {
    const at = (x: number, y: number): number =>
      this.#sums[y * this.#width + x] as number;
    return (
      (at(right, bottom) - at(right, top) - at(left, bottom) + at(left, top)) /
      ((right - left) * (bottom - top))
    );
  }
}

/** Something that was placed in a world. */
type Placed = Plan["placed"][number];
/** What of a world the names depend on. */
export interface Named extends Pick<Plan, "placed" | "regions"> {
  readonly ground: Pick<Plan["ground"], "waters">;
}

/** Something that stands in the picture: its foot, and how many squares a meter takes there. */
export interface Standing {
  readonly thing: Placed;
  readonly x: number;
  readonly y: number;
  readonly meter: number;
}

export interface MapGround {
  readonly width: number;
  readonly height: number;
  /** From 0 to 1. */
  readonly light: Sums;
  /** How much each square differs from those before and above it. */
  readonly unrest: Sums;
  /** The shares of a box that are lakes, ponds and sea, buildings, and crowns. A name stays readable over a brook. */
  readonly water: Sums;
  readonly roofs: Sums;
  readonly crowns: Sums;
  /** The homes and landmarks before the eye. */
  readonly buildings: readonly Standing[];
}

/** Marks a box of squares with 1. */
function mark(on: Float32Array, width: number, box: Box): void {
  const right = Math.min(width, box.right);
  const bottom = Math.min(on.length / width, box.bottom);
  for (let j = Math.max(0, Math.trunc(box.top)); j < bottom; j++) {
    for (let i = Math.max(0, Math.trunc(box.left)); i < right; i++) {
      on[j * width + i] = 1;
    }
  }
}

/** How light each square is. */
function lightOf(
  { data, width: across }: Pixels,
  width: number,
  height: number,
): Float32Array {
  const light = new Float32Array(width * height);
  /** Four pixels of a square, two apart. */
  const sum = (first: number, c: number): number =>
    (data[first + c] as number) +
    (data[first + 8 + c] as number) +
    (data[first + 8 * across + c] as number) +
    (data[first + 8 * across + 8 + c] as number);
  for (let k = 0; k < light.length; k++) {
    const row = Math.floor(k / width) * SQUARE;
    const first = (row * across + (k % width) * SQUARE) * 4;
    const [r, g, b] = [sum(first, 0), sum(first, 1), sum(first, 2)];
    light[k] = (0.3 * r + 0.59 * g + 0.11 * b) / 1020;
  }
  return light;
}

/** Marks the squares that are lakes, ponds or sea. The land says so, since water may have any color. */
function waterIn(
  { waters }: Named["ground"],
  heightAt: HeightAt,
  eye: Eye,
  width: number,
  height: number,
): Float32Array {
  const water = new Float32Array(width * height);
  const shoreAt = shoresOf(waters);
  for (let top = 0; top < height; top += BLOCK) {
    for (let left = 0; left < width; left += BLOCK) {
      const [right, bottom] = [left + BLOCK, top + BLOCK];
      const u = (left + right) / 2 / width;
      const v = (top + bottom) / 2 / height;
      const spot = groundUnder(eye, width / height, [u, v], heightAt);
      if (spot === undefined) continue;
      const { x, z } = spot;
      if (shoreAt(x, z).d < 0 || heightAt(x, z) < 0) {
        mark(water, width, { left, top, right, bottom });
      }
    }
  }
  return water;
}

const unrestOf = (light: Float32Array, width: number): Float32Array =>
  light.map((own, k) => {
    const before = k % width === 0 ? own : (light[k - 1] as number);
    const above = light[k - width] ?? own;
    return Math.abs(own - before) + Math.abs(own - above);
  });

/** Reads what lies where in the picture that an eye has of a world. */
export function mapGround(
  { placed, ground: land }: Named,
  heightAt: HeightAt,
  eye: Eye,
  picture: Pixels,
): MapGround {
  const width = Math.floor(picture.width / SQUARE);
  const height = Math.floor(picture.height / SQUARE);
  const see = projection(eye, picture.width / picture.height);
  const roofs = new Float32Array(width * height);
  const crowns = new Float32Array(width * height);
  const buildings: Standing[] = [];
  for (const thing of placed) {
    const ground = heightAt(thing.x, thing.z);
    const foot = see(thing.x, ground, thing.z);
    if (foot.deep < 1) continue;
    const [x, y] = [foot.u * width, foot.v * height];
    const meter = foot.meter * height;
    if (thing.kind === "tree") {
      const own = meter * thing.scale;
      mark(crowns, width, {
        left: x - 4 * own,
        top: y - 9 * own,
        right: x + 4 * own,
        bottom: y - own,
      });
    }
    const size = BUILDINGS[thing.kind];
    if (size === undefined) continue;
    const head = see(thing.x, ground + size.tall * thing.scale, thing.z);
    const aside = size.wide * thing.scale * meter;
    mark(roofs, width, {
      left: x - aside,
      top: head.v * height - 1,
      right: x + aside,
      bottom: y + 3 * meter,
    });
    buildings.push({ thing, x, y, meter });
  }
  const light = lightOf(picture, width, height);
  const water = waterIn(land, heightAt, eye, width, height);
  return {
    width,
    height,
    light: new Sums(light, width),
    unrest: new Sums(unrestOf(light, width), width),
    water: new Sums(water, width),
    roofs: new Sums(roofs, width),
    crowns: new Sums(crowns, width),
    buildings,
  };
}
