/** The normal of a triangle, as long as twice its area. Writes it into `out` and gives its length. */
export function crossOf(
  places: ArrayLike<number>,
  a: number,
  b: number,
  c: number,
  out: number[],
): number {
  const at = places as readonly number[];
  const a3 = a * 3;
  const b3 = b * 3;
  const c3 = c * 3;
  const ax = at[a3] as number;
  const ay = at[a3 + 1] as number;
  const az = at[a3 + 2] as number;
  const ux = (at[b3] as number) - ax;
  const uy = (at[b3 + 1] as number) - ay;
  const uz = (at[b3 + 2] as number) - az;
  const vx = (at[c3] as number) - ax;
  const vy = (at[c3 + 1] as number) - ay;
  const vz = (at[c3 + 2] as number) - az;
  const x = uy * vz - uz * vy;
  const y = uz * vx - ux * vz;
  const z = ux * vy - uy * vx;
  out[0] = x;
  out[1] = y;
  out[2] = z;
  return Math.hypot(x, y, z);
}

/** The way a triangle faces, at unit length. Writes it into `out` and gives twice the triangle's area. */
export function facingOf(
  places: ArrayLike<number>,
  a: number,
  b: number,
  c: number,
  out: number[],
): number {
  crossOf(places, a, b, c, out);
  const x = out[0] as number;
  const y = out[1] as number;
  const z = out[2] as number;
  const long = Math.sqrt(x * x + y * y + z * z);
  for (let k = 0; k < 3; k++) {
    out[k] = long > 0 ? (out[k] as number) / long : 0;
  }
  return long;
}

export type Three = readonly [a: number, b: number, c: number];

/** More corners than any list has, so that two of them make one number. */
export const EDGE = 67_108_864;
/** The same edge from both sides. */
export const edgeOf = (a: number, b: number): number =>
  a < b ? a * EDGE + b : b * EDGE + a;
/** The two ends of an edge, the lower first. */
export const endsOf = (edge: number): readonly [number, number] => [
  Math.floor(edge / EDGE),
  edge % EDGE,
];

/** Sets of points that are joined to one another. */
export class Joined {
  readonly #up: Int32Array;

  constructor(count: number) {
    this.#up = Int32Array.from({ length: count }, (_, i) => i);
  }

  find(point: number): number {
    const up = this.#up;
    let a = point;
    while (up[a] !== a) {
      const next = up[up[a] as number] as number;
      up[a] = next;
      a = next;
    }
    return a;
  }

  /** Puts all that is joined to `a` under what `b` belongs to. */
  join(a: number, b: number): void {
    this.#up[this.find(a)] = this.find(b);
  }
}
