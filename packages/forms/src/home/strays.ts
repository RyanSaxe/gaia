// Where the wall of a wing stands just inside another part of the house, the edge of
// its roof reaches farther than that, and would come out through the other part's
// wall, where it shelters nothing. Such a stretch of eave or verge is left out.

import { type Vec3, lerp } from "@gaia/numbers";
import type { Site } from "./site.ts";
import { placeIn, steps } from "./space.ts";
import { SIDES, type Side, type Slope, type Span } from "./volumes.ts";

/** How many meters a place lies inside what is left out of a slope. It stays below 0. */
export type LeftOut = (p: Vec3) => number;

const STEPS = 40;
/** The least stretch of an eave that counts. A shorter one is the corner where a roof runs up against a wall, and belongs there. */
const LEAST_EAVE = 1;
/** The same for a verge, measured level. Its own wall is inside the other part, so it never belongs outside, however little shows. */
const LEAST_VERGE = 0.1;
/** How far past the stray edge the cut may go to end inside the other part's wall, and not in sight. */
const SLACK = 0.5;
/** How high over another roof an edge still belongs to where the two run into each other. Higher up it comes out of a wall. */
const CLOSE = 1.2;

/** An edge of a slope that hangs out over a wall. Places along it are meters in the frame of the span. */
interface Overhang {
  readonly from: number;
  readonly to: number;
  /** The least stretch of it that counts. */
  readonly least: number;
  /** A place on the edge itself. */
  readonly edge: (along: number) => Vec3;
  /** A place on the outside of the wall below it, `up` over the roof there. */
  readonly wall: (along: number, up: number) => Vec3;
  /** How far along it a point of the slope lies, and how far out from the wall. */
  readonly find: (p: Vec3) => readonly [along: number, out: number];
}

/** Between a place where something holds and one where it doesn't, the last at which it does, to a centimeter. */
function edgeOf(
  holds: (at: number) => boolean,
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

/** Whether a place lies on the roof of another part of the house, or close over it. */
const isOnRoof = ({ plan }: Site, self: Span, p: Vec3): boolean =>
  plan.volumes.some((v) => {
    if (v === self) return false;
    const [x, , z] = placeIn(v.back, ...p);
    const roof = v.roofY(x, z);
    const over = p[1] - roof;
    return roof > 0 && over > -0.05 && over < CLOSE;
  });

function eaveOf(v: Span, s: Side): Overhang {
  const { reach, eave } = v.slopes[s] as Slope;
  const wide = v.wide[s];
  const roof = v.onSlope(s, wide / reach);
  return {
    from: -v.l / 2,
    to: v.l / 2,
    least: LEAST_EAVE,
    edge: (z) => placeIn(v.frame, s * reach, eave, z),
    wall: (z, up) => placeIn(v.frame, s * wide, roof + up, z),
    find: (p): readonly [number, number] => {
      const [x, , z] = placeIn(v.back, ...p);
      return [z, s * x - wide];
    },
  };
}

function vergeOf(v: Span, s: Side, e: Side): Overhang {
  const { reach } = v.slopes[s] as Slope;
  const roof = (x: number): number => v.onSlope(s, x / reach);
  return {
    from: v.hip[e] * reach,
    to: reach,
    least: LEAST_VERGE,
    edge: (x) => placeIn(v.frame, s * x, roof(x), e * v.end(e, x / reach)),
    wall: (x, up) => placeIn(v.frame, s * x, roof(x) + up, (e * v.l) / 2),
    find: (p): readonly [number, number] => {
      const [x, , z] = placeIn(v.back, ...p);
      return [s * x, e * z - v.l / 2];
    },
  };
}

function strayPart(site: Site, v: Span, hang: Overhang): LeftOut | undefined {
  const { edge, wall, find } = hang;
  const isIn = (p: Vec3): boolean => site.hides(p, v);
  // Where two roofs run into each other, the edge is in its place: its wall comes up above the other roof, or it lies on that roof itself.
  const over = 0.55 * v.thick + 0.05;
  const isStray = (at: number): boolean => {
    const p = edge(at);
    return isIn(wall(at, over)) && !isIn(p) && !isOnRoof(site, v, p);
  };
  const isWalledIn = (at: number): boolean => isIn(wall(at, -0.15));
  const along = steps(STEPS, (k) => lerp(hang.from, hang.to, k));
  let longest: number[] = [];
  let run: number[] = [];
  for (const at of along) {
    run = isStray(at) ? [...run, at] : [];
    if (run.length > longest.length) longest = run;
  }
  const [first, last] = [longest[0], longest.at(-1)];
  if (first === undefined || last === undefined) return undefined;
  if (last - first < hang.least) return undefined;
  /** Goes on from a stray place to the end of the wall that is walled in, or past the end of the edge. */
  const endOf = (from: number, way: Side): number => {
    const next = along
      .filter((at) => (at - from) * way > 0 && (at - from) * way < SLACK)
      .toSorted((a, b) => (a - b) * way)
      .find((at) => !isWalledIn(at));
    if (next !== undefined) return edgeOf(isWalledIn, from, next);
    const isAtEnd = ((way > 0 ? hang.to : hang.from) - from) * way < SLACK;
    return isAtEnd ? way * Infinity : from;
  };
  const [from, to] = [endOf(first, -1), endOf(last, 1)];
  return (p) => {
    const [at, out] = find(p);
    return Math.min(out + 0.1, at - from, to - at);
  };
}

/** What is left out of a slope: stretches of its eave, and of the verges at both its ends. */
export function strays(site: Site, v: Span, s: Side): LeftOut | undefined {
  const verges = SIDES.filter((e) => v.hip[e] < 1).map((e) => vergeOf(v, s, e));
  const parts = [eaveOf(v, s), ...verges].flatMap(
    (hang) => strayPart(site, v, hang) ?? [],
  );
  if (parts.length === 0) return undefined;
  return (p) => Math.max(...parts.map((part) => part(p)));
}
