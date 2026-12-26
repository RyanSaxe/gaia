// The ground past the land's own square that people walk on all the same: that of the
// bay, and of the ridge and the dale that end the land, up to the brow of the bank.

import { SKIRT } from "@gaia/plan";
import type { Land } from "./land.ts";

/** A square cell of ground, by its place counted from the middle of the land, and its own middle. A land that grows wider so leaves its cells where they are. */
export interface BayCell {
  readonly gx: number;
  readonly gz: number;
  readonly x: number;
  readonly z: number;
}

const THIRDS = [-0.4, 0, 0.4] as const;

/** The cells `size` meters wide that lie past the land's square and hold such ground. */
export function bayCells({ plan, past, wild }: Land, size: number): BayCell[] {
  const most = Math.ceil(plan.size / 2 / size);
  const all = most + Math.ceil(SKIRT / size);
  const isWalked = (x: number, z: number): boolean => {
    const out = past(x, z);
    const sea = wild.toSea(x, z);
    if (out <= 0 || sea <= 3) return false;
    if (out > 8 && sea < 150 && wild.behind(x, z, out) < 12) return true;
    return (wild.slope(x, z) ?? Infinity) < 5;
  };
  const isLand = (i: number): boolean => i >= -most && i < most;
  const cells: BayCell[] = [];
  for (let gz = -all; gz < all; gz++) {
    for (let gx = -all; gx < all; gx++) {
      if (isLand(gx) && isLand(gz)) continue;
      const [x, z] = [(gx + 0.5) * size, (gz + 0.5) * size];
      const isNear = THIRDS.some((a) =>
        THIRDS.some((b) => isWalked(x + a * size, z + b * size)),
      );
      if (isNear) cells.push({ gx, gz, x, z });
    }
  }
  return cells;
}
