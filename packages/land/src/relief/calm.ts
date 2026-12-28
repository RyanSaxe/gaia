// Where people are, the land is calm: no crag stands within a stride of a door, a
// path or a trunk.

import { lerp, smooth } from "@gaia/numbers";
import type { Notes, Plan } from "@gaia/plan";

/** Placed fixture kinds whose ground must stay clear of cliff scarps. */
const HUSHED_KINDS: ReadonlySet<string> = new Set([
  "yardcraft",
  "wayfinding",
  "waterfront",
  "wilding",
]);

const isHushed = (p: Plan["placed"][number]): boolean =>
  p.seat === "garden" || HUSHED_KINDS.has(p.kind);

/** Meters across one cell. */
const CELL = 2.5;

/** How near each cell is to where people are, 0 to 1. */
export interface CalmMaps {
  readonly near: Float32Array;
  /** The same without the trees. */
  readonly feet: Float32Array;
}

/** The widths of a land, now and at first. */
type Widths = Pick<Plan, "size" | "drawn">;

/** The cells over a land and what lies about it. */
function cellsOver({ size, drawn = size }: Widths): Cells {
  const first = Math.ceil((drawn + 80) / CELL);
  const won = Math.max(0, Math.ceil(((size + 80) / CELL - first) / 2));
  return { n: first + 2 * won, won, min: (-first * CELL) / 2 };
}

/** `min` is where they began at first, and `won` how many have come on each side since. */
interface Cells {
  readonly n: number;
  readonly won: number;
  readonly min: number;
}

export function calmOf({
  size,
  drawn,
  placed,
  ways,
  ground: { pads },
}: Widths &
  Pick<Plan, "placed" | "ways"> & {
    readonly ground: Pick<Plan["ground"], "pads">;
  }): CalmMaps {
  const { n, won, min } = cellsOver({ size, ...(drawn && { drawn }) });
  const near = new Float32Array(n * n);
  /** The cells that lie within `far` meters of `v`, along one side. */
  const about = (v: number, far: number): readonly [number, number] => [
    Math.max(-won, Math.floor((v - far - min) / CELL)),
    Math.min(n - won - 1, Math.ceil((v + far - min) / CELL)),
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
        const q = (j + won) * n + i + won;
        if (calm > (near[q] as number)) near[q] = calm;
      }
    }
  };
  for (const { x, z, radius, blend } of pads) {
    hush(x, z, radius + 5, radius + blend + 12);
  }
  for (const p of placed) {
    if (p.stature === "walls") {
      hush(p.x + 12 * Math.sin(p.turn), p.z + 12 * Math.cos(p.turn), 8, 18);
    } else if (isHushed(p)) {
      hush(p.x, p.z, p.foot + 3.5, p.foot + 9);
    }
  }
  for (const { points } of ways) for (const [x, z] of points) hush(x, z, 5, 18);
  const feet = near.slice();
  for (const { x, z, stature } of placed) {
    if (stature === "crown") hush(x, z, 1.2, 4.5);
  }
  return { near, feet };
}

/** How the cells of both maps lie, the first of all at `min`. */
export function calmCells(widths: Widths): {
  readonly n: number;
  readonly step: number;
  readonly min: number;
} {
  const { n, won, min } = cellsOver(widths);
  return { n, step: CELL, min: min - won * CELL };
}

/** Reads one of the maps between its cells. */
export function calmIn(
  map: Float32Array,
  widths: Widths,
  notes: Notes,
): (x: number, z: number) => number {
  const { n, won, min } = cellsOver(widths);
  const at = (q: number): number => map[q] as number;
  return (x, z) => {
    notes.at(x, z);
    const u = (x - min) / CELL - 0.5;
    const v = (z - min) / CELL - 0.5;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const a = i + won;
    const b = j + won;
    if (a < 0 || b < 0 || a >= n - 1 || b >= n - 1) return 0;
    const q = b * n + a;
    return lerp(
      lerp(at(q), at(q + 1), u - i),
      lerp(at(q + n), at(q + n + 1), u - i),
      v - j,
    );
  };
}
