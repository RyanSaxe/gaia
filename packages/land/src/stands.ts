// Where the things of a plan stand on its land.

import { STEEPEST, type Slope, packSlope, slopeOf } from "@gaia/numbers";
import type { Placed } from "@gaia/plan";
import type { Land } from "./relief/land.ts";

/** How high a thing's foot lies, and how it leans with the land there. */
export interface Footing {
  readonly y: number;
  /** The slope toward x and toward z in one number, as the page's shaders read it. 0 stands upright. */
  readonly lean: number;
}

/** What is asked of the land. */
type Ground = Pick<Land, "height" | "normal">;

/** The gentler of the slopes ahead and behind, over a meter and a half. */
const gentler = (ahead: number, behind: number): number =>
  (Math.abs(ahead) <= Math.abs(behind) ? ahead : behind) / 1.5;

/** A tree at a ledge stays on its terrace: of the slopes ahead and behind it leans with the gentler. */
function treeSlope({ height }: Ground, x: number, z: number): Slope {
  const here = height(x, z);
  const [a, b] = [
    gentler(height(x + 1.5, z) - here, here - height(x - 1.5, z)),
    gentler(height(x, z + 1.5) - here, here - height(x, z - 1.5)),
  ];
  const k = STEEPEST / Math.max(STEEPEST, Math.hypot(a, b));
  return [a * k, b * k];
}

function slopeAt({ normal }: Ground, x: number, z: number): Slope {
  const n = normal(x, z);
  const up = Math.max(0.25, n[1] || 1);
  return [-n[0] / up, -n[2] / up];
}

/** A house stands upright, as high as the lowest ground under it, but no more than so many meters below where it stands. */
const DEEPEST = 1.2;
function underHouse({ height }: Ground, { x, z, scale }: Placed): number {
  const r = Math.min(5, 5.5 * 0.45 * scale);
  const here = height(x, z);
  const lowest = Math.min(
    here,
    height(x + r, z),
    height(x - r, z),
    height(x, z + r),
    height(x, z - r),
  );
  return Math.max(lowest, here - DEEPEST);
}

/** Something stiff that people have set down, `foot` meters from its middle to its end. It leans as the land under the whole of it does, and lies low enough that no end hangs in the air. */
function setDown({ height }: Ground, { x, z, foot }: Placed): Footing {
  const lean = packSlope([
    (height(x + foot, z) - height(x - foot, z)) / (2 * foot),
    (height(x, z + foot) - height(x, z - foot)) / (2 * foot),
  ]);
  const [a, b] = slopeOf(lean);
  let y = height(x, z);
  for (const r of [foot / 2, foot]) {
    for (let k = 0; k < 8; k++) {
      const u = Math.sin((k * Math.PI) / 4) * r;
      const v = Math.cos((k * Math.PI) / 4) * r;
      y = Math.min(y, height(x + u, z + v) - a * u - b * v);
    }
  }
  return { y, lean };
}

export function footingOf(land: Ground, thing: Placed): Footing {
  const { x, z, kind, seat, stature } = thing;
  if (seat === "garden") return setDown(land, thing);
  if (stature === "walls") return { y: underHouse(land, thing), lean: 0 };
  const slope = kind === "tree" ? treeSlope(land, x, z) : slopeAt(land, x, z);
  return { y: land.height(x, z), lean: packSlope(slope) };
}

/** The land as a house sees it from its own middle. */
export function groundUnder(
  { height }: Pick<Land, "height">,
  { x, z, turn, scale }: Placed,
  { y }: Footing,
): { readonly height: (u: number, v: number) => number } {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return {
    height: (u, v): number => {
      const over = height(
        x + (u * c + v * s) * scale,
        z + (-u * s + v * c) * scale,
      );
      return (over - y) / scale;
    },
  };
}
