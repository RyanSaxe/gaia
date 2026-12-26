// Measures the land's outline, a rectangle with rounded corners that is
// `size` meters west to east and `size / aspect` meters north to south. A
// world laid out from code uses `LAND_ASPECT`, so its map fills the journal's
// first spread. A world without an aspect, such as the proving ground, is
// square.

import { type LandOutline, landReach } from "@gaia/plan/ground";

export { type LandOutline, landReach, pastTheEdge } from "@gaia/plan/ground";

/** Minimum distance in meters from a building site to the land's edge, which keeps buildings off the rim. */
export const BUILDING_MARGIN = 34;

/** The width over height of the journal's spread of two 520 by 660 pages. Every world laid out from code uses it. */
export const LAND_ASPECT = 1040 / 660;
/** The area of the squircle |x|⁴ + |z|⁴ ≤ r⁴ divided by r², which is 4Γ(5/4)² / Γ(3/2). */
const SQUIRCLE = 3.7081;

/** The land's area in square meters: its rectangle less the area its squircle corners cut off. */
export function landArea(land: LandOutline): number {
  const h = landReach(land);
  const r = Math.min(h.x, h.z);
  return 4 * h.x * h.z - (4 - SQUIRCLE) * r * r;
}

/** Whether (x, z) lies inside the land's rectangle, at least `margin` meters in from its sides. It ignores the rounded corners. */
export function withinLand(
  land: LandOutline,
  x: number,
  z: number,
  margin = 0,
): boolean {
  const h = landReach(land);
  return Math.abs(x) <= h.x - margin && Math.abs(z) <= h.z - margin;
}
