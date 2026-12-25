// The ground past the land's own square that people walk on all the same: that of the
// bay, and of the ridge and the dale that end the land, up to the brow of the bank.

import { SKIRT } from "@gaia/plan";
import type { Land } from "./land.ts";

/** A square cell of ground, by its place counted from the corner of the land, and its middle. */
export interface BayCell {
  readonly gx: number;
  readonly gz: number;
  readonly x: number;
  readonly z: number;
}

const THIRDS = [-0.4, 0, 0.4] as const;

/** The cells `size` meters wide that lie past the land's square and hold such ground. */
export function bayCells({ plan, past, wild }: Land, size: number): BayCell[] {
  const n = Math.ceil(plan.size / size);
  const more = Math.ceil(SKIRT / size);
  const isWalked = (x: number, z: number): boolean => {
    const out = past(x, z);
    const sea = wild.toSea(x, z);
    if (out <= 0 || sea <= 3) return false;
    if (out > 8 && sea < 150 && wild.behind(x, z, out) < 12) return true;
    return (wild.slope(x, z) ?? Infinity) < 5;
  };
  const isLand = (i: number): boolean => i >= 0 && i < n;
  const cells: BayCell[] = [];
  for (let gz = -more; gz < n + more; gz++) {
    for (let gx = -more; gx < n + more; gx++) {
      if (isLand(gx) && isLand(gz)) continue;
      const x = -plan.size / 2 + (gx + 0.5) * size;
      const z = -plan.size / 2 + (gz + 0.5) * size;
      const isNear = THIRDS.some((a) =>
        THIRDS.some((b) => isWalked(x + a * size, z + b * size)),
      );
      if (isNear) cells.push({ gx, gz, x, z });
    }
  }
  return cells;
}
