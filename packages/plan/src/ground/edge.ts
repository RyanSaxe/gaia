// Measures the land's outline, a rectangle with rounded corners that is `size` meters west
// to east and `size / aspect` meters north to south.

/** A land's size. `aspect` is width over depth and defaults to 1. */
export interface LandOutline {
  readonly size: number;
  readonly aspect?: number;
}

/** Half the land's width (`x`) and half its depth (`z`), in meters. */
export const landReach = (
  land: LandOutline,
): { readonly x: number; readonly z: number } => ({
  x: land.size / 2,
  z: land.size / 2 / (land.aspect ?? 1),
});

/**
 * Signed distance in meters from (x, z) to the land's edge, negative inside
 * and zero on it. The edge is straight along the sides, and each corner is a
 * quarter squircle (|x|⁴ + |z|⁴ = r⁴) whose r is half the shorter side.
 */
export function pastTheEdge(land: LandOutline, x: number, z: number): number {
  const h = landReach(land);
  const r = Math.min(h.x, h.z);
  const qx = Math.abs(x) - h.x + r;
  const qz = Math.abs(z) - h.z + r;
  const ox = Math.max(qx, 0);
  const oz = Math.max(qz, 0);
  return (ox ** 4 + oz ** 4) ** 0.25 + Math.min(Math.max(qx, qz), 0) - r;
}
