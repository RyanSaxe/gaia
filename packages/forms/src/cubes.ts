import type { Vec3 } from "@gaia/numbers";

const HALF = 2 ** 16;
/** The number of a cube in space, by whole steps along each axis, up to 65,536 of them either way. */
export const cubeOf = (x: number, y: number, z: number): number =>
  ((x + HALF) * 2 * HALF + y + HALF) * 2 * HALF + z + HALF;

/** What a map holds for the cube of a place and the twenty-six round it. */
export function about<T>(
  map: ReadonlyMap<number, T>,
  x: number,
  y: number,
  z: number,
): T[] {
  const out: T[] = [];
  for (let i = x - 1; i < x + 2; i++) {
    for (let j = y - 1; j < y + 2; j++) {
      for (let k = z - 1; k < z + 2; k++) {
        const had = map.get(cubeOf(i, j, k));
        if (had !== undefined) out.push(had);
      }
    }
  }
  return out;
}

/** Things filed by the cube they lie in, so that one asks only those about a place. */
export class Cubes<T> {
  readonly #side: number;
  readonly #at = new Map<number, T[]>();

  constructor(side: number) {
    this.#side = side;
  }

  #cube(p: Vec3): Vec3 {
    const side = this.#side;
    return [
      Math.floor(p[0] / side),
      Math.floor(p[1] / side),
      Math.floor(p[2] / side),
    ];
  }

  add(p: Vec3, thing: T): void {
    const key = cubeOf(...this.#cube(p));
    const had = this.#at.get(key);
    if (had === undefined) this.#at.set(key, [thing]);
    else had.push(thing);
  }

  /** All within one side of a place, and some a little farther, cube by cube. */
  about(p: Vec3): readonly (readonly T[])[] {
    return about(this.#at, ...this.#cube(p));
  }
}
