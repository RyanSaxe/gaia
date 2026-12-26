// Fields over walls and roofs, and meshes cut along them.

import { type Vec3, add, clamp, cross, lerp, scale, sub } from "@gaia/numbers";
import { Surface } from "../surface.ts";

export type Field = (x: number, y: number) => number;

/** The grid a field is asked on. */
class Lattice {
  readonly nx: number;
  readonly ny: number;
  readonly #x0: number;
  readonly #y0: number;
  readonly #step: number;

  constructor(
    [x0, x1]: readonly [number, number],
    [y0, y1]: readonly [number, number],
    step: number,
  ) {
    this.nx = Math.max(1, Math.ceil((x1 - x0) / step));
    this.ny = Math.max(1, Math.ceil((y1 - y0) / step));
    this.#x0 = x0;
    this.#y0 = y0;
    this.#step = step;
  }

  get count(): number {
    return (this.nx + 1) * (this.ny + 1);
  }

  /** Visits every place, row by row. */
  each(visit: (x: number, y: number, k: number) => void): void {
    let k = 0;
    for (let j = 0; j <= this.ny; j++) {
      for (let i = 0; i <= this.nx; i++) {
        visit(this.#x0 + i * this.#step, this.#y0 + j * this.#step, k++);
      }
    }
  }

  /** The places beside a place: left, right, below and above. */
  beside(k: number): number[] {
    const wide = this.nx + 1;
    const i = k % wide;
    const out: number[] = [];
    if (i > 0) out.push(k - 1);
    if (i < this.nx) out.push(k + 1);
    if (k > this.nx) out.push(k - wide);
    if (k < this.count - wide) out.push(k + wide);
    return out;
  }

  /** Reads values between the places. */
  smooth(at: (k: number) => number): Field {
    const wide = this.nx + 1;
    return (x, y) => {
      const a = clamp((x - this.#x0) / this.#step, 0, this.nx - 0.001);
      const b = clamp((y - this.#y0) / this.#step, 0, this.ny - 0.001);
      const [i, j] = [Math.trunc(a), Math.trunc(b)];
      const k = j * wide + i;
      const low = lerp(at(k), at(k + 1), a - i);
      const high = lerp(at(k + wide), at(k + wide + 1), a - i);
      return lerp(low, high, b - j);
    };
  }
}

/** Every place one step wider. It runs on from the end of a row to the next, and no loose leaf there is ever missed. */
function widened(on: Uint8Array, wide: number): Uint8Array {
  const next = on.slice();
  for (let k = 0; k < on.length; k++) {
    if (on[k] === 0) continue;
    for (const by of [-1, 1, -wide, wide]) {
      if (k + by >= 0 && k + by < on.length) next[k + by] = 1;
    }
  }
  return next;
}

/** A field over a rectangle, kept only where it is joined to a root: a creeper never hangs in the air on its own. */
export function rooted(
  field: Field,
  across: readonly [number, number],
  up: readonly [number, number],
  step: number,
  isRoot: (x: number, y: number) => boolean,
): Field {
  const lattice = new Lattice(across, up, step);
  const values = new Float32Array(lattice.count);
  const on = new Uint8Array(lattice.count);
  const todo: number[] = [];
  const valueAt = (k: number): number => values[k] as number;
  lattice.each((x, y, k) => {
    values[k] = field(x, y);
    if (valueAt(k) > 0.5 && isRoot(x, y)) {
      on[k] = 1;
      todo.push(k);
    }
  });
  for (let k = todo.pop(); k !== undefined; k = todo.pop()) {
    for (const o of lattice.beside(k)) {
      if (on[o] === 1 || valueAt(o) <= 0.52) continue;
      on[o] = 1;
      todo.push(o);
    }
  }
  // Three steps out from the growth a few loose leaves may still lie. Farther off there are none.
  const wide = lattice.nx + 1;
  const near = widened(widened(widened(on, wide), wide), wide);
  return lattice.smooth((k) => {
    if (on[k] === 1) return valueAt(k);
    return Math.min(valueAt(k), near[k] === 1 ? 0.4 : 0.1);
  });
}

/** The same surface without the triangles whose middle fails. */
export function carved(surface: Surface, stays: (p: Vec3) => boolean): Surface {
  const { index } = surface;
  const kept: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const corners = index.slice(i, i + 3);
    const sum = corners.reduce<Vec3>(
      (all, v) => add(all, surface.place(v)),
      [0, 0, 0],
    );
    if (stays(scale(sum, 1 / 3))) kept.push(...corners);
  }
  return new Surface(surface.positions, surface.normals, kept, surface.tone);
}

/** Values that a surface has at each place, `wide` numbers each. */
export interface Values {
  readonly of: Float32Array;
  readonly wide: number;
}

export interface Clipped {
  readonly surface: Surface;
  readonly values: readonly Float32Array[];
  /** The new edge, in short lengths. Seen from above, what is kept lies to the left of each. */
  readonly rim: readonly (readonly [Vec3, Vec3])[];
}

/** Numbers that belong to the places of a surface, and grow with new places between them. */
class Growing {
  readonly numbers: number[];
  readonly #wide: number;

  constructor({ of, wide }: Values) {
    this.numbers = Array.from(of);
    this.#wide = wide;
  }

  add(a: number, b: number, k: number): void {
    const wide = this.#wide;
    for (let c = 0; c < wide; c++) {
      const [x, y] = [this.numbers[a * wide + c], this.numbers[b * wide + c]];
      this.numbers.push(lerp(x as number, y as number, k));
    }
  }

  at(i: number): Vec3 {
    return this.numbers.slice(i * 3, i * 3 + 3) as unknown as Vec3;
  }
}

/** The same surface cut along the line where `above` passes from below 0, which is kept, to above it. So a hole has a drawn edge and not a sawn one. */
export function clipped(
  surface: Surface,
  values: readonly Values[],
  above: (p: Vec3) => number,
): Clipped {
  const { index, count } = surface;
  const heights = Array.from({ length: count }, (_, i) =>
    above(surface.place(i)),
  );
  const heightOf = (i: number): number => heights[i] as number;
  const places = new Growing({ of: surface.positions, wide: 3 });
  const normals = new Growing({ of: surface.normals, wide: 3 });
  const others = values.map((v) => new Growing(v));
  const made = new Map<number, number>();
  const between = (a: number, b: number): number => {
    const key = Math.min(a, b) * count + Math.max(a, b);
    const had = made.get(key);
    if (had !== undefined) return had;
    const id = places.numbers.length / 3;
    const k = heightOf(a) / (heightOf(a) - heightOf(b));
    for (const growing of [places, normals, ...others]) growing.add(a, b, k);
    made.set(key, id);
    return id;
  };
  const out: number[] = [];
  const rim: [Vec3, Vec3][] = [];
  for (let i = 0; i < index.length; i += 3) {
    const corners = index.slice(i, i + 3);
    const shape: number[] = [];
    const seam: number[] = [];
    const [p, q, r] = corners.map((v) => surface.place(v)) as [
      Vec3,
      Vec3,
      Vec3,
    ];
    const isUp = cross(sub(q, p), sub(r, p))[1] > 0;
    for (const [k, a] of corners.entries()) {
      const b = corners[(k + 1) % 3] as number;
      const isIn = heightOf(a) <= 0;
      if (isIn) shape.push(a);
      if (isIn === heightOf(b) <= 0) continue;
      const id = between(a, b);
      shape.push(id);
      if (isIn === isUp) seam.unshift(id);
      else seam.push(id);
    }
    for (let k = 1; k + 1 < shape.length; k++) {
      out.push(...[shape[0], shape[k], shape[k + 1]].map((v) => v as number));
    }
    const [a, b] = seam;
    if (a !== undefined && b !== undefined) {
      rim.push([places.at(a), places.at(b)]);
    }
  }
  return {
    surface: new Surface(
      Float32Array.from(places.numbers),
      Float32Array.from(normals.numbers),
      out,
    ),
    values: others.map(({ numbers }) => Float32Array.from(numbers)),
    rim,
  };
}
