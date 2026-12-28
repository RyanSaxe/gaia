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

/** A house stands upright, anchored down to the lowest ground under its footprint so no corner floats. */
const DEEPEST = 1.6;
function underHouse({ height }: Ground, { x, z, foot, scale }: Placed): number {
  const outer = Math.min(6.5, Math.max(foot * 0.85, 5.5 * 0.45 * scale));
  const here = height(x, z);
  let lowest = here;
  for (const r of [outer * 0.5, outer]) {
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      lowest = Math.min(
        lowest,
        height(x + Math.sin(a) * r, z + Math.cos(a) * r),
      );
    }
  }
  return Math.max(lowest, here - DEEPEST);
}

/** Placed kinds backed by deep stone or masonry retaining plinths that sit level (`lean = 0`) rather than shearing along a slope. */
const TERRACED_KINDS: ReadonlySet<string> = new Set([
  "yardcraft",
  "vegetables",
  "well",
]);

function isTerraced(thing: Placed): boolean {
  if (TERRACED_KINDS.has(thing.kind)) return true;
  return (
    thing.kind === "wilding" && thing.chosen["kind"] === "sunflower-scarecrow"
  );
}

/** A level terrace with a retaining plinth skirt: upright (`lean = 0`), cut gently into the uphill bank while its sub-grade skirt anchors into the downhill slope. */
function terraced({ height }: Ground, { x, z, foot }: Placed): Footing {
  const r = Math.max(0.8, foot * 0.72);
  const center = height(x, z);
  let low = center;
  for (const rad of [r * 0.5, r]) {
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      low = Math.min(low, height(x + Math.sin(a) * rad, z + Math.cos(a) * rad));
    }
  }
  // Keep at least 0.08 m above the downhill lip while staying well within the 1.0–1.2 m retaining plinth depth.
  const y = Math.min(center, low + 0.82);
  return { y: Math.max(low, y), lean: 0 };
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
  if (stature === "walls") return { y: underHouse(land, thing), lean: 0 };
  if (isTerraced(thing)) return terraced(land, thing);
  if (seat === "garden") return setDown(land, thing);
  if (kind === "tree") {
    return { y: land.height(x, z), lean: packSlope(treeSlope(land, x, z)) };
  }
  if (kind === "wilding" || kind === "rock") return setDown(land, thing);
  return { y: land.height(x, z), lean: packSlope(slopeAt(land, x, z)) };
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
