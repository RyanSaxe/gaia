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

interface LandmarkExtent {
  readonly base: number;
  readonly stepReach: number;
  readonly stepHalfW: number;
}

/** Step flight reach and width for a landmark terrace of radius `r`, height `raised`, and stair gate `gate`. */
function terraceSteps(r: number, raised: number, gate: number): LandmarkExtent {
  const n = Math.max(1, Math.round(raised / 0.18));
  return {
    base: r + 0.25,
    stepReach: r - 0.35 + 0.6 + (n + 1.5) * 0.36 + 0.35,
    stepHalfW: gate / 2 + (n + 1) * 0.05 + 0.45,
  };
}

type TerraceCalc = (
  rank: number,
  slender: boolean,
) => LandmarkExtent | undefined;

const LANDMARK_TERRACES: Readonly<Record<string, TerraceCalc>> = {
  hall: (rank, slender) => {
    const r =
      ([1.9, 2.7, 4, 5.6, 7.6][rank] as number) * (slender ? 0.9 : 1.08) * 1.05;
    const arm = rank >= 2 ? Math.max(r * 0.42, 1.7 + rank * 0.25) : 0;
    const tr = r + arm + ([0.9, 1.2, 2.4, 3.2, 4.2][rank] as number);
    return terraceSteps(
      tr,
      [0.3, 0.45, 0.8, 1.1, 1.5][rank] as number,
      2.2 + 0.5 * rank,
    );
  },
  keep: (rank, slender) => {
    if (rank < 2) return undefined;
    const r =
      ([2.1, 2.9, 4.3, 5.9, 7.8][rank] as number) *
      (slender ? 0.9 : 1.08) *
      1.05;
    const tr = r * 1.2 + ([0, 0, 2.4, 3.4, 4.8][rank] as number);
    return terraceSteps(
      tr,
      [0, 0, 0.6, 0.8, 1.2][rank] as number,
      2 + 0.4 * rank,
    );
  },
  tower: (rank, slender) => {
    if (rank < 2) return undefined;
    const k = rank - 2;
    const r = ([2.4, 3.05, 3.5][k] as number) * (slender ? 0.88 : 1.1) * 1.06;
    const tr = r + ([3.5, 4.8, 7.4][k] as number);
    return terraceSteps(tr, [0.75, 0.95, 1.3][k] as number, 1.8 + 0.3 * rank);
  },
  mill: (rank, slender) => {
    if (rank < 2) return undefined;
    const r =
      ([1.6, 2.1, 2.7, 3.4, 4.3][rank] as number) *
      (slender ? 0.9 : 1.1) *
      1.05;
    const tr = r + ([0, 0, 3.4, 4.6, 5.8][rank] as number);
    return terraceSteps(
      tr,
      [0, 0, 0.6, 0.8, 1.1][rank] as number,
      2 + 0.3 * rank,
    );
  },
};

/** Upper-bound terrace and entry staircase reach for a landmark so fences, gates, and signs never clip steps. */
function landmarkExtent(p: Placed): LandmarkExtent | undefined {
  if (p.kind !== "landmark") return undefined;
  const calc = LANDMARK_TERRACES[p.chosen["form"] ?? ""];
  return calc?.(importanceStep(p.entity), p.chosen["build"] === "slender");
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
    const extent = landmarkExtent(p);
    const base = Math.max(foot * 0.86, (extent?.base ?? 0) * scale);
    const frontReach = Math.max(base, (extent?.stepReach ?? 0) * scale);
    return {
      covers: (x, z, margin): boolean => {
        const dx = x - p.x;
        const dz = z - p.z;
        if (Math.hypot(dx, dz) < base + margin) return true;
        if (extent === undefined) return false;
        const lx = (dx * c - dz * s) / scale;
        const lz = (dx * s + dz * c) / scale;
        const m = margin / scale;
        return (
          lz >= 0 &&
          lz < extent.stepReach + m &&
          Math.abs(lx) < extent.stepHalfW + m
        );
      },
      door: out(0, frontReach / scale + 0.55),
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
