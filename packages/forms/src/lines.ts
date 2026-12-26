// Lines that wood grows along: points one after another, close enough together
// that a limb round them looks bent and not broken.

import { type Vec3, clamp, mix } from "@gaia/numbers";
import { CatmullRomCurve3, Vector3 } from "./three.ts";

export type Line = readonly Vec3[];

const vector = (p: Vec3): Vector3 => new Vector3(...p);

/** A line of `n` steps that bends through every one of the points. */
export const curve = (points: Line, n: number): Vec3[] =>
  new CatmullRomCurve3(points.map(vector), false, "centripetal")
    .getPoints(n)
    .map((p) => p.toArray());

/** A line that bends through every one of the points in steps of one length. `stepsFor` says how many for a line so many meters long, which is measured in `divisions` pieces. */
export function evenly(
  points: Line,
  stepsFor: (long: number) => number,
  divisions = 200,
): Vec3[] {
  const bent = new CatmullRomCurve3(points.map(vector), false, "centripetal");
  bent.arcLengthDivisions = divisions;
  return bent
    .getSpacedPoints(stepsFor(bent.getLength()))
    .map((p) => p.toArray());
}

/** The point a share `t` of the way along a line, counted in steps. */
export function pointOn(line: Line, t: number): Vec3 {
  const f = clamp(t) * (line.length - 1);
  const i = Math.min(line.length - 2, Math.trunc(f));
  return mix(line[i] as Vec3, line[i + 1] as Vec3, f - i);
}

/** The way a line runs there. */
export const wayOn = (line: Line, t: number): Vec3 =>
  vector(pointOn(line, Math.min(1, t + 0.06)))
    .sub(vector(pointOn(line, Math.max(0, t - 0.06))))
    .normalize()
    .toArray();

/** How long a line is, in meters. */
export const longOf = (line: Line): number =>
  line.reduce(
    (sum, p, i) =>
      sum + (i > 0 ? vector(p).distanceTo(vector(line[i - 1] as Vec3)) : 0),
    0,
  );

export interface Forking {
  /** How far it rises before it reaches its end, against its length. */
  readonly lift?: number;
  /** How far it strays, against its length. */
  readonly sway?: number;
  readonly steps?: number;
}

/** A line that leaves its parent from inside the wood, runs with it for a moment, then bends away toward its end. */
export function fork(
  draw: () => number,
  parent: Line,
  t: number,
  end: Vec3,
  { lift = 0.16, sway = 0.07, steps = 12 }: Forking = {},
): Vec3[] {
  const from = pointOn(parent, t - 0.045);
  const at = vector(pointOn(parent, t));
  const to = vector(end);
  const long = at.distanceTo(to);
  const off = (): number => (draw() - 0.5) * 2 * sway * long;
  const strayed = (share: number, up: number): Vec3 => {
    const by = new Vector3(off(), lift * long * up + off() * 0.6, off());
    return at.clone().lerp(to, share).add(by).toArray();
  };
  const run = at
    .clone()
    .sub(vector(from))
    .setLength(long * 0.12);
  const line = curve(
    [
      from,
      at.clone().add(run).lerp(to, 0.08).toArray(),
      strayed(0.4, 0.8),
      strayed(0.72, 0.6),
      end,
    ],
    steps,
  ).map(vector);
  // Wood never turns a corner.
  for (let pass = 0; pass < 5; pass++) {
    for (let i = 1; i < line.length - 1; i++) {
      (line[i] as Vector3)
        .multiplyScalar(0.4)
        .addScaledVector(line[i - 1] as Vector3, 0.3)
        .addScaledVector(line[i + 1] as Vector3, 0.3);
    }
  }
  return line.map((p) => p.toArray());
}
