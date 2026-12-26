// The rows of one thing, or of one run of a piece, and where the eye was when they
// were chosen. They are kept from picture to picture until the eye has moved so far
// that a block of them could choose otherwise.

import { PER_STAND } from "../../view/stand.ts";
import { type Vec3, distance } from "@gaia/numbers";
import type { Call } from "../chip/calls.ts";
import type { Sizes } from "../sizes.ts";

/** Numbers of a row, eight attributes of four:
 *   0  the stand
 *   8  low corner 3, the height up to which it leans
 *  12  size of the box 3, the pixels at which marks leave
 *  16  its first use, how many, marks of each, row of the picture * 8 + level
 *  20  two palettes or -1, where it hands over, its first head
 *  24  rectangle of the palettes and their shares, or in 25 how much larger the marks of a crown join */
export const ROW = 32;
export const AT = { start: 16, count: 17, slots: 18 } as const;

const BALL = 4;

type Floats = Float32Array<ArrayBuffer>;
type Wholes = Int32Array<ArrayBuffer>;

/** An array with room for so many numbers: the same, or a larger one that begins with them. */
export function roomFor(list: Floats, count: number): Floats;
export function roomFor(list: Wholes, count: number): Wholes;
export function roomFor(list: Floats | Wholes, count: number): Floats | Wholes {
  if (list.length >= count) return list;
  const length = Math.max(count, list.length * 2);
  const more =
    list instanceof Int32Array
      ? new Int32Array(length)
      : new Float32Array(length);
  more.set(list);
  return more;
}

/** Writes the ball round the balls `from` to `to` of a list as ball `at` of another. */
export function joinBalls(
  list: Float32Array,
  [from, to]: readonly [number, number],
  into: Float32Array,
  at: number,
): void {
  let [x0, y0, z0, x1, y1, z1] = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let o = from * BALL; o <= to * BALL; o += BALL) {
    const [x, y] = [list[o] as number, list[o + 1] as number];
    const [z, r] = [list[o + 2] as number, list[o + 3] as number];
    x0 = Math.min(x0, x - r);
    y0 = Math.min(y0, y - r);
    z0 = Math.min(z0, z - r);
    x1 = Math.max(x1, x + r);
    y1 = Math.max(y1, y + r);
    z1 = Math.max(z1, z + r);
  }
  const [x, y, z] = [x1 - x0, y1 - y0, z1 - z0];
  const o = at * BALL;
  into[o] = (x0 + x1) / 2;
  into[o + 1] = (y0 + y1) / 2;
  into[o + 2] = (z0 + z1) / 2;
  into[o + 3] = Math.sqrt(x * x + y * y + z * z) / 2;
}

/** What is the same for all rows of one picture. */
export interface Moment {
  /** Counts how often what holds for all has changed, such as the size of the film. */
  readonly rule: number;
  readonly eye: Vec3;
  /** Meters up to which something may lie in the shadow maps. It drifts with the sun. */
  readonly shaded: number;
  readonly sizes: Sizes;
}

/** What rows were chosen for and from where, and how far the eye may move until they have to be chosen anew. */
export class Since {
  #rule = -1;
  #near: object | undefined;
  #far: object | undefined;
  #how = 0;
  #eye: Vec3 = [0, 0, 0];
  #shaded = 0;
  slack = 0;

  start(
    { rule, eye, shaded }: Moment,
    near: object | undefined,
    far: object | undefined,
    how: number,
  ): void {
    this.#rule = rule;
    this.#near = near;
    this.#far = far;
    this.#how = how;
    this.#eye = eye;
    this.#shaded = shaded;
  }

  /** How far any distance to the eye, or the reach of the shadows, can have changed. */
  moved({ eye, shaded }: Moment): number {
    return distance(eye, this.#eye) + Math.abs(shaded - this.#shaded);
  }

  /** Whether the same would be chosen now. */
  holds(
    now: Moment,
    near: object | undefined,
    far: object | undefined,
    how: number,
  ): boolean {
    return (
      this.#rule === now.rule &&
      this.#near === near &&
      this.#far === far &&
      this.#how === how &&
      this.moved(now) <= this.slack
    );
  }
}

/** The rows of one thing or of one run. Its lists serve again when it chooses anew. */
export class Kept {
  readonly since = new Since();
  readonly stand = new Float32Array(PER_STAND);
  count = 0;
  rows = new Float32Array(0);
  /** The call of each row, and how many rows from each on have the same. */
  readonly calls: Call[] = [];
  alike = new Int32Array(0);
  /** For each row its first use within its run, the first block of its run, and the uses in a block. */
  of = new Int32Array(0);
  /** Balls of the whole, of the rows and of the blocks. */
  readonly ball = new Float32Array(BALL);
  balls = new Float32Array(0);
  blocks = new Float32Array(0);
}
