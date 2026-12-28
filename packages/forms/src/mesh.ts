// Surfaces to paint, as plain arrays, in meters, facing outward. Every maker
// returns a new one.

import {
  type Stream,
  TAU,
  type Vec3,
  add,
  clamp,
  cross,
  distance,
  fbm3,
  lerp,
  sub,
  turnY,
  unit,
} from "@gaia/numbers";

export interface Mesh {
  readonly positions: ArrayLike<number>;
  readonly normals: ArrayLike<number>;
  readonly index: readonly number[];
  /** Per-vertex cloth wind weight in [0, 1]. Omitted on rigid meshes. */
  readonly flex?: ArrayLike<number> | undefined;
}

/** The three numbers of vertex `i` in positions or normals. */
export const vertexOf = (of: ArrayLike<number>, i: number): Vec3 => [
  of[i * 3] as number,
  of[i * 3 + 1] as number,
  of[i * 3 + 2] as number,
];

/** Moves every point and keeps the normals. */
export const reshaped = (m: Mesh, f: (p: Vec3) => Vec3): Mesh => ({
  ...m,
  positions: Array.from({ length: m.positions.length / 3 }, (_, i) =>
    f(vertexOf(m.positions, i)),
  ).flat(),
});

/** Smooth normals from the faces. Vertices at the same place share one. */
function weldedNormals(
  positions: readonly number[],
  index: readonly number[],
): number[] {
  const sums = new Float64Array(positions.length);
  const first = new Map<string, number>();
  const homes = Array.from({ length: positions.length / 3 }, (_, i) => {
    const place = vertexOf(positions, i)
      .map((x) => Math.round(x * 1e4))
      .join(",");
    const home = first.get(place) ?? i;
    first.set(place, home);
    return home;
  });
  for (let t = 0; t < index.length; t += 3) {
    const corners = index.slice(t, t + 3);
    const [a, b, c] = corners.map((v) => vertexOf(positions, v)) as [
      Vec3,
      Vec3,
      Vec3,
    ];
    const n = cross(sub(b, a), sub(c, a));
    for (const v of corners) {
      const home = (homes[v] as number) * 3;
      for (const [k, by] of n.entries()) {
        sums[home + k] = (sums[home + k] as number) + by;
      }
    }
  }
  return homes.flatMap((home) => unit(vertexOf(sums, home)));
}

const SIDES: readonly (readonly [n: Vec3, right: Vec3, up: Vec3])[] = [
  [
    [0, 0, 1],
    [1, 0, 0],
    [0, 1, 0],
  ],
  [
    [0, 0, -1],
    [-1, 0, 0],
    [0, 1, 0],
  ],
  [
    [1, 0, 0],
    [0, 0, -1],
    [0, 1, 0],
  ],
  [
    [-1, 0, 0],
    [0, 0, 1],
    [0, 1, 0],
  ],
  [
    [0, 1, 0],
    [1, 0, 0],
    [0, 0, -1],
  ],
  [
    [0, -1, 0],
    [1, 0, 0],
    [0, 0, 1],
  ],
];

/** A true box, centered on the origin. */
export function box(w: number, h: number, d: number): Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const index: number[] = [];
  for (const [n, u, v] of SIDES) {
    const s = positions.length / 3;
    const corner = (a: number, b: number): Vec3 => [
      ((n[0] + u[0] * a + v[0] * b) * w) / 2,
      ((n[1] + u[1] * a + v[1] * b) * h) / 2,
      ((n[2] + u[2] * a + v[2] * b) * d) / 2,
    ];
    const q = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    const [p, right, , up] = q as [Vec3, Vec3, Vec3, Vec3];
    const facing = unit(cross(sub(right, p), sub(up, p)), n);
    positions.push(...q.flat());
    normals.push(...q.flatMap(() => facing));
    index.push(s, s + 1, s + 2, s, s + 2, s + 3);
  }
  return { positions, normals, index };
}

/** A round thing turned about the upright axis from [radius, height] points, low to high. */
export function lathe(
  profile: readonly (readonly [radius: number, height: number])[],
  r: Stream,
  {
    sides,
    wobble = 0.03,
    step = 0.5,
  }: {
    readonly sides: number;
    /** How far it is from round, as a share of the radius. */
    readonly wobble?: number;
    /** Meters from one ring to the next, at the most. */
    readonly step?: number;
  },
): Mesh {
  const o = r.range(0, 90);
  const line = profile.flatMap(([radius, height], i) => {
    const before = profile[i - 1];
    if (before === undefined) return [[radius, height] as const];
    const long = Math.hypot(radius - before[0], height - before[1]);
    const n = Math.max(1, Math.ceil(long / step));
    return Array.from({ length: n }, (_, k) => {
      const t = (k + 1) / n;
      return [lerp(before[0], radius, t), lerp(before[1], height, t)] as const;
    });
  });
  const positions: number[] = [];
  const index: number[] = [];
  for (const [j, [radius, height]] of line.entries()) {
    for (let i = 0; i <= sides; i++) {
      const a = lerp(0, TAU, i / sides);
      const x = Math.sin(a);
      const z = Math.cos(a);
      const swell = fbm3(x * 1.3 + o, height * 0.2, z * 1.3, 3) - 0.5;
      const q = radius * (1 + wobble * 4 * swell);
      positions.push(x * q, height, z * q);
      if (i === sides || j === line.length - 1) continue;
      const e = j * (sides + 1) + i;
      const g = e + sides + 1;
      index.push(e, e + 1, g, e + 1, g + 1, g);
    }
  }
  return { positions, normals: weldedNormals(positions, index), index };
}

/** Turns a mesh about the upright axis and then moves it. */
export const placed = (m: Mesh, at: Vec3, turn: number): Mesh => ({
  ...reshaped(m, (p) => add(turnY(p, turn), at)),
  normals: Array.from({ length: m.normals.length / 3 }, (_, i) =>
    turnY(vertexOf(m.normals, i), turn),
  ).flat(),
});

export function merged(list: readonly Mesh[]): Mesh {
  let before = 0;
  const index = list.flatMap((m) => {
    const from = before;
    before += m.positions.length / 3;
    return m.index.map((i) => i + from);
  });
  const hasFlex = list.some((m) => m.flex !== undefined);
  return {
    positions: list.flatMap((m) => Array.from(m.positions)),
    normals: list.flatMap((m) => Array.from(m.normals)),
    index,
    ...(hasFlex && {
      flex: list.flatMap((m) =>
        m.flex === undefined
          ? Array.from({ length: m.positions.length / 3 }, () => 0)
          : Array.from(m.flex),
      ),
    }),
  };
}

/** A smooth line through points, evenly walked: `at(t)` and `way(t)` for t from 0 to 1. */
export interface Spline {
  at(t: number): Vec3;
  way(t: number): Vec3;
  readonly length: number;
}

export function spline(points: readonly Vec3[]): Spline {
  const n = points.length - 1;
  const point = (i: number): Vec3 => points[clamp(i, 0, n)] as Vec3;
  const through = (s: number): Vec3 => {
    const i = Math.min(n - 1, Math.floor(s));
    const t = s - i;
    const [a, b, c, d] = [point(i - 1), point(i), point(i + 1), point(i + 2)];
    const along = (k: 0 | 1 | 2): number =>
      0.5 *
      (2 * b[k] +
        (c[k] - a[k]) * t +
        (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
        (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
    return [along(0), along(1), along(2)];
  };
  const steps = n * 12;
  const line = Array.from({ length: steps + 1 }, (_, i) =>
    through((i / steps) * n),
  );
  const walked = [0];
  for (let i = 1; i <= steps; i++) {
    const by = distance(line[i] as Vec3, line[i - 1] as Vec3);
    walked.push((walked[i - 1] as number) + by);
  }
  const length = walked[steps] as number;
  const at = (t: number): Vec3 => {
    const want = clamp(t) * length;
    let low = 0;
    let high = steps;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if ((walked[middle] as number) <= want) low = middle;
      else high = middle;
    }
    const from = walked[low] as number;
    const f = (want - from) / Math.max(1e-9, (walked[high] as number) - from);
    const a = line[low] as Vec3;
    const b = line[high] as Vec3;
    return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
  };
  return {
    at,
    way: (t) => unit(sub(at(Math.min(1, t + 0.01)), at(Math.max(0, t - 0.01)))),
    length,
  };
}
