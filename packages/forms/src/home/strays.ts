// Where the wall of a wing stands just inside another part of the house, its eave
// reaches farther than that and would come out through the other part's wall, where
// it shelters nothing. Such a stretch is left out.

import { type Vec3, lerp } from "@gaia/numbers";
import type { Site } from "./site.ts";
import { placeIn, steps } from "./space.ts";
import type { Side, Slope, Span } from "./volumes.ts";

/** How many meters a place lies inside what is left out of a slope. It stays below 0. */
export type LeftOut = (p: Vec3) => number;

const STEPS = 40;
/** The least stretch that counts. A shorter one is the corner where a roof runs up against a wall, and belongs there. */
const LEAST = 1;
/** How far past the stray eave the cut may go to end inside the other part's wall, and not in sight. */
const SLACK = 0.5;

/** Between a place where something holds and one where it doesn't, the last at which it does, to a centimeter. */
function edgeOf(
  holds: (z: number) => boolean,
  inside: number,
  outside: number,
): number {
  let [yes, no] = [inside, outside];
  while (Math.abs(no - yes) > 0.01) {
    const middle = (yes + no) / 2;
    if (holds(middle)) yes = middle;
    else no = middle;
  }
  return yes;
}

/** How high over another roof an eave still belongs to where the two run into each other. Higher up it comes out of a wall. */
const CLOSE = 1.2;

/** Whether a place lies on the roof of another part of the house, or close over it. */
const isOnRoof = ({ plan }: Site, self: Span, p: Vec3): boolean =>
  plan.volumes.some((v) => {
    if (v === self) return false;
    const [x, , z] = placeIn(v.back, ...p);
    const roof = v.roofY(x, z);
    const over = p[1] - roof;
    return roof > 0 && over > -0.05 && over < CLOSE;
  });

export function strayEave(site: Site, v: Span, s: Side): LeftOut | undefined {
  const { reach, eave } = v.slopes[s] as Slope;
  const wide = v.wide[s];
  const isIn = (x: number, y: number, z: number): boolean =>
    site.hides(placeIn(v.frame, s * x, y, z), v);
  const roof = v.onSlope(s, wide / reach);
  // Where two roofs run into each other, the eave is in its place: its wall comes up above the other roof, or it lies on that roof itself.
  const over = roof + 0.55 * v.thick + 0.05;
  const isStray = (z: number): boolean =>
    isIn(wide, over, z) &&
    !isIn(reach, eave, z) &&
    !isOnRoof(site, v, placeIn(v.frame, s * reach, eave, z));
  const isWalledIn = (z: number): boolean => isIn(wide, roof - 0.15, z);
  const along = steps(STEPS, (k) => lerp(-v.l / 2, v.l / 2, k));
  let strays: number[] = [];
  let run: number[] = [];
  for (const z of along) {
    run = isStray(z) ? [...run, z] : [];
    if (run.length > strays.length) strays = run;
  }
  const [first, last] = [strays[0], strays.at(-1)];
  if (first === undefined || last === undefined) return undefined;
  if (last - first < LEAST) return undefined;
  /** Goes on from a stray place to the end of the wall that is walled in, or past the end of the roof. */
  const endOf = (from: number, way: Side): number => {
    const next = along
      .filter((z) => (z - from) * way > 0 && (z - from) * way < SLACK)
      .toSorted((a, b) => (a - b) * way)
      .find((z) => !isWalledIn(z));
    if (next !== undefined) return edgeOf(isWalledIn, from, next);
    const isAtEnd = v.l / 2 - from * way < SLACK;
    return isAtEnd ? way * Infinity : from;
  };
  const [from, to] = [endOf(first, -1), endOf(last, 1)];
  return (p) => {
    const [x, , z] = placeIn(v.back, ...p);
    return Math.min(s * x - wide + 0.1, z - from, to - z);
  };
}
