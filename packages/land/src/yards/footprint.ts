// The shape of a building on the ground, in world meters.

import { type Growth, TRADITIONS, type Weight, planHome } from "@gaia/forms";
import { streamOf } from "@gaia/numbers";
import { type Placed, type Point, importanceStep } from "@gaia/plan";

export interface Footprint {
  /** Whether a place lies under the building or within `margin` meters of it. */
  readonly covers: (x: number, z: number, margin: number) => boolean;
  /** Where one stands who has just come out. */
  readonly door: Point;
}

export function footprintOf(p: Placed): Footprint {
  const { foot, scale } = p;
  const s = Math.sin(p.turn);
  const c = Math.cos(p.turn);
  const out = (x: number, z: number): Point => [
    p.x + (x * c + z * s) * scale,
    p.z + (-x * s + z * c) * scale,
  ];
  if (p.seat === "heart" || p.kind !== "home") {
    return {
      covers: (x, z, margin): boolean =>
        Math.hypot(x - p.x, z - p.z) < foot * 0.86 + margin,
      door: out(0, (foot * 0.86) / scale + 0.5),
    };
  }
  const { door, porch, volumes } = planHome(
    streamOf(p.build).fork("plan"),
    importanceStep(p.entity) as Weight,
    p.chosen["growth"] as Growth,
    TRADITIONS[p.chosen["tradition"] as keyof typeof TRADITIONS],
  );
  const standing = volumes.filter((v) => !v.hangs);
  return {
    door: out(door.x, (porch?.front ?? door.z) + 0.95),
    covers: (x, z, margin): boolean => {
      const dx = (x - p.x) / scale;
      const dz = (z - p.z) / scale;
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      const m = margin / scale;
      const isPorch =
        porch !== undefined &&
        lx > porch.x0 - m &&
        lx < porch.x1 + m &&
        lz > porch.back - m &&
        lz < porch.front + m;
      return isPorch || standing.some((v) => v.covers(lx, lz, m));
    },
  };
}
