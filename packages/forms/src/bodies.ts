// Simple bodies. Their corners come in the order that three.js gives those of its
// own bodies, because which corner comes first decides where paint falls.

import { TAU, type Vec3 } from "@gaia/numbers";
import { Surface } from "./surface.ts";
import { Vector3 } from "./three.ts";

/** Gathers the corners and triangles of a body. */
class Making {
  readonly #positions: number[] = [];
  readonly #normals: number[] = [];
  readonly index: number[] = [];

  get count(): number {
    return this.#positions.length / 3;
  }

  /** Adds a corner, whose normal may have any length. */
  corner(p: Vec3, n: Vec3): number {
    this.#positions.push(...p);
    this.#normals.push(...new Vector3(...n).normalize().toArray());
    return this.count - 1;
  }

  /** The two triangles of a square whose corners go round as a, b, c, d. */
  square(a: number, b: number, c: number, d: number): void {
    this.index.push(a, b, d, b, c, d);
  }

  done(): Surface {
    return new Surface(
      Float32Array.from(this.#positions),
      Float32Array.from(this.#normals),
      this.index,
    );
  }
}

/** A flat sheet of squares into a body. `at` puts a place on it, from its middle, into space. */
function sheet(
  making: Making,
  [w, h]: readonly [w: number, h: number],
  [nu, nv]: readonly [nu: number, nv: number],
  at: (x: number, y: number) => Vec3,
  n: Vec3,
): void {
  const first = making.count;
  for (let j = 0; j <= nv; j++) {
    const y = j * (h / nv) - h / 2;
    for (let i = 0; i <= nu; i++) making.corner(at(i * (w / nu) - w / 2, y), n);
  }
  const id = (i: number, j: number): number => first + i + (nu + 1) * j;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      making.square(id(i, j), id(i, j + 1), id(i + 1, j + 1), id(i + 1, j));
    }
  }
}

/** The way a side of a box faces. Of a box without any height both ends face down, as in three.js. */
const out = (size: number): number => (size > 0 ? 1 : -1);

/** A box about the origin, each side cut into so many squares. */
export function boxOf(
  w: number,
  h: number,
  d: number,
  nw = 1,
  nh = 1,
  nd = 1,
): Surface {
  const making = new Making();
  const put = (
    size: readonly [number, number],
    cuts: readonly [number, number],
    at: (x: number, y: number) => Vec3,
    n: Vec3,
  ): void => sheet(making, size, cuts, at, n);
  put([d, h], [nd, nh], (x, y) => [w / 2, -y, -x], [out(w), 0, 0]);
  put([d, h], [nd, nh], (x, y) => [-w / 2, -y, x], [out(-w), 0, 0]);
  put([w, d], [nw, nd], (x, y) => [x, h / 2, y], [0, out(h), 0]);
  put([w, d], [nw, nd], (x, y) => [x, -h / 2, -y], [0, out(-h), 0]);
  put([w, h], [nw, nh], (x, y) => [x, -y, d / 2], [0, 0, out(d)]);
  put([w, h], [nw, nh], (x, y) => [-x, -y, -d / 2], [0, 0, out(-d)]);
  return making.done();
}

/** An upright sheet that faces +z. */
export function planeOf(w: number, h: number, nu = 1, nv = 1): Surface {
  const making = new Making();
  sheet(making, [w, h], [nu, nv], (x, y) => [x, -y, 0], [0, 0, 1]);
  return making.done();
}

/** An upright disc that faces +z. */
export function discOf(radius: number, sides: number): Surface {
  const making = new Making();
  making.corner([0, 0, 0], [0, 0, 1]);
  for (let i = 0; i <= sides; i++) {
    const a = (i / sides) * TAU;
    making.corner([radius * Math.cos(a), radius * Math.sin(a), 0], [0, 0, 1]);
  }
  for (let i = 1; i <= sides; i++) making.index.push(i, i + 1, 0);
  return making.done();
}

/** One end of a round body, at height `y`, unless it ends in a point. */
function capOn(making: Making, radius: number, y: number, sides: number): void {
  if (radius === 0) return;
  const up = Math.sign(y);
  const middle = making.count;
  for (let i = 0; i < sides; i++) making.corner([0, y, 0], [0, up, 0]);
  const rim = making.count;
  for (let i = 0; i <= sides; i++) {
    const a = (i / sides) * TAU;
    making.corner([radius * Math.sin(a), y, radius * Math.cos(a)], [0, up, 0]);
  }
  for (let i = 0; i < sides; i++) {
    const [a, b] = up > 0 ? [rim + i, rim + i + 1] : [rim + i + 1, rim + i];
    making.index.push(a, b, middle + i);
  }
}

/** An upright round body about the origin, `rings` high. An open one has no ends. */
export function cylinderOf(
  top: number,
  bottom: number,
  height: number,
  sides: number,
  rings = 1,
  isOpen = false,
): Surface {
  const making = new Making();
  const slope = (bottom - top) / height;
  for (let j = 0; j <= rings; j++) {
    const v = j / rings;
    const radius = v * (bottom - top) + top;
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * TAU;
      const [sin, cos] = [Math.sin(a), Math.cos(a)];
      making.corner(
        [radius * sin, -v * height + height / 2, radius * cos],
        [sin, slope, cos],
      );
    }
  }
  // At a point there is only one triangle.
  const [first, last] = [Number(top === 0), rings - Number(bottom === 0)];
  for (let i = 0; i < sides; i++) {
    for (let j = 0; j < rings; j++) {
      const a = i + (sides + 1) * j;
      const b = a + sides + 1;
      if (j >= first) making.index.push(a, b, a + 1);
      if (j < last) making.index.push(b, b + 1, a + 1);
    }
  }
  if (isOpen) return making.done();
  capOn(making, top, height / 2, sides);
  capOn(making, bottom, -height / 2, sides);
  return making.done();
}

export const coneOf = (
  radius: number,
  height: number,
  sides: number,
): Surface => cylinderOf(0, radius, height, sides);

export function sphereOf(
  radius: number,
  sides: number,
  rings: number,
): Surface {
  const making = new Making();
  for (let j = 0; j <= rings; j++) {
    const y = radius * Math.cos((j / rings) * Math.PI);
    const wide = Math.sqrt(radius * radius - y * y);
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * TAU;
      const p: Vec3 = [-wide * Math.cos(a), y, wide * Math.sin(a)];
      making.corner(p, p);
    }
  }
  const id = (i: number, j: number): number => i + (sides + 1) * j;
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < sides; i++) {
      const [a, b] = [id(i + 1, j), id(i, j)];
      const [c, d] = [id(i, j + 1), id(i + 1, j + 1)];
      if (j > 0) making.index.push(a, b, d);
      if (j < rings - 1) making.index.push(b, c, d);
    }
  }
  return making.done();
}

/** A ring about the z axis, or as much of one as `arc` says. */
export function torusOf(
  radius: number,
  thick: number,
  sides: number,
  rings: number,
  arc = TAU,
): Surface {
  const making = new Making();
  for (let j = 0; j <= sides; j++) {
    const v = (j / sides) * TAU;
    for (let i = 0; i <= rings; i++) {
      const u = (i / rings) * arc;
      const far = radius + thick * Math.cos(v);
      const p: Vec3 = [
        far * Math.cos(u),
        far * Math.sin(u),
        thick * Math.sin(v),
      ];
      const middle = [radius * Math.cos(u), radius * Math.sin(u)] as const;
      making.corner(p, [p[0] - middle[0], p[1] - middle[1], p[2]]);
    }
  }
  const id = (i: number, j: number): number => i + (rings + 1) * j;
  for (let j = 1; j <= sides; j++) {
    for (let i = 1; i <= rings; i++) {
      making.square(id(i - 1, j), id(i - 1, j - 1), id(i, j - 1), id(i, j));
    }
  }
  return making.done();
}

/** A round body turned about the upright axis from its outline, low to high. */
export function turnedOf(
  outline: readonly (readonly [radius: number, height: number])[],
  sides: number,
): Surface {
  /** The way each piece of the outline faces, as long as the piece is. */
  const ways = outline.slice(1).map(([radius, height], i): Vec3 => {
    const [r, h] = outline[i] as (typeof outline)[number];
    return [height - h, -(radius - r), 0];
  });
  const last = ways.length - 1;
  const facing = outline.map((_, i): Vec3 => {
    if (i === 0) return unitOf(ways[0] as Vec3);
    if (i > last) return ways[last] as Vec3;
    const [a, b] = [ways[i - 1] as Vec3, ways[i] as Vec3];
    return unitOf([a[0] + b[0], a[1] + b[1], 0]);
  });
  const positions: number[] = [];
  const normals: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= sides; i++) {
    const a = i * (1 / sides) * TAU;
    const [sin, cos] = [Math.sin(a), Math.cos(a)];
    for (const [j, [radius, height]] of outline.entries()) {
      const [x, y] = facing[j] as Vec3;
      positions.push(radius * sin, height, radius * cos);
      normals.push(x * sin, y, x * cos);
    }
  }
  const n = outline.length;
  for (let i = 0; i < sides; i++) {
    for (let j = 0; j < n - 1; j++) {
      const a = j + i * n;
      index.push(a, a + n, a + 1, a + n + 1, a + 1, a + n);
    }
  }
  return new Surface(
    Float32Array.from(positions),
    Float32Array.from(normals),
    index,
  );
}

const unitOf = (a: Vec3): Vec3 => new Vector3(...a).normalize().toArray();
