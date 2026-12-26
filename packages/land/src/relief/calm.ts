// Where people are, the land is calm: no crag stands within a stride of a door, a
// path or a trunk.

import { lerp, smooth } from "@gaia/numbers";
import type { Plan } from "@gaia/plan";

/** Meters across one cell. */
const CELL = 2.5;

/** How near each cell is to where people are, 0 to 1. */
export interface CalmMaps {
  readonly near: Float32Array;
  /** The same without the trees. */
  readonly feet: Float32Array;
}

const cellsAcross = (size: number): number => Math.ceil((size + 80) / CELL);

export function calmOf({
  size,
  placed,
  ways,
  ground: { pads },
}: Pick<Plan, "size" | "placed" | "ways"> & {
  readonly ground: Pick<Plan["ground"], "pads">;
}): CalmMaps {
  const n = cellsAcross(size);
  const min = (-n * CELL) / 2;
  const near = new Float32Array(n * n);
  /** The cells that lie within `far` meters of `v`, along one side. */
  const about = (v: number, far: number): readonly [number, number] => [
    Math.max(0, Math.floor((v - far - min) / CELL)),
    Math.min(n - 1, Math.ceil((v + far - min) / CELL)),
  ];
  /** Wholly calm within `full` meters, and no more so from `gone` meters on. */
  const hush = (x: number, z: number, full: number, gone: number): void => {
    const [i0, i1] = about(x, gone);
    const [j0, j1] = about(z, gone);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const d = Math.hypot(
          min + (i + 0.5) * CELL - x,
          min + (j + 0.5) * CELL - z,
        );
        const calm = 1 - smooth(full, gone, d);
        if (calm > (near[j * n + i] as number)) near[j * n + i] = calm;
      }
    }
  };
  for (const { x, z, radius, blend } of pads) {
    hush(x, z, radius + 5, radius + blend + 12);
  }
  for (const { x, z, turn, stature, seat } of placed) {
    if (stature !== "walls" || seat === "heart") continue;
    hush(x + 12 * Math.sin(turn), z + 12 * Math.cos(turn), 8, 18);
  }
  for (const { points } of ways) for (const [x, z] of points) hush(x, z, 4, 12);
  const feet = near.slice();
  for (const { x, z, stature } of placed) {
    if (stature === "crown") hush(x, z, 1.2, 4.5);
  }
  return { near, feet };
}

/** Reads one of the maps between its cells. */
export function calmIn(
  map: Float32Array,
  size: number,
): (x: number, z: number) => number {
  const n = cellsAcross(size);
  const min = (-n * CELL) / 2;
  const at = (q: number): number => map[q] as number;
  return (x, z) => {
    const u = (x - min) / CELL - 0.5;
    const v = (z - min) / CELL - 0.5;
    const i = Math.floor(u);
    const j = Math.floor(v);
    if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return 0;
    const q = j * n + i;
    return lerp(
      lerp(at(q), at(q + 1), u - i),
      lerp(at(q + n), at(q + n + 1), u - i),
      v - j,
    );
  };
}
