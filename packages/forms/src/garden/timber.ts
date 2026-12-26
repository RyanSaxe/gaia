// Boards, poles and rods, as a yard is made of them.

import {
  type Vec3,
  add,
  along,
  cross,
  drawsFrom,
  lerp,
  mix,
  scale,
  sub,
} from "@gaia/numbers";
import { type Draw, gapOf, squareTo, strayed, wobble } from "../beds/chance.ts";
import { boxOf } from "../bodies.ts";
import type { Line } from "../lines.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import type { Paint } from "../paint/paint.ts";
import { normalized, poseOf } from "../paint/turns.ts";
import type { Surface } from "../surface.ts";
import { tubeOf } from "../tube.ts";
import { grain } from "./parts.ts";
import { facets, toned } from "./surfaces.ts";
import type { Site } from "./yard.ts";

export interface Board {
  readonly from: Vec3;
  readonly to: Vec3;
  readonly wide: number;
  readonly thick: number;
  /** The way its broad side runs. */
  readonly across: Vec3;
  readonly row: number;
  readonly tone: number;
  /** Whether it is too far off to show its grain. */
  readonly isPlain?: boolean;
}

/** A sawn board or a square post from one place to another. */
export function board(site: Site, asked: Board): void {
  const { from: a, to: b, wide, thick, across, row, tone } = asked;
  const long = gapOf(b, a);
  const d = normalized(sub(b, a));
  const u = normalized(squareTo(across, d));
  const n = cross(u, d);
  const body = boxOf(wide, long, thick).under(poseOf(u, d, n, mix(a, b, 0.5)));
  // An upright board is dark at the end it is laid from, which is its foot, where the wet stays, if it is laid upward. The other end is bleached.
  const isUpright = Math.abs(d[1]) > 0.7;
  const middle = (a[1] + b[1]) / 2;
  const weather = Array.from({ length: body.count }, (_, i) =>
    (body.place(i)[1] - middle) * d[1] > 0 ? 0.02 : -0.11,
  );
  site.paint.wood.add(isUpright ? toned(body, weather) : body, row, tone);
  if (wide < 0.075 || asked.isPlain === true || row === R.slate) return;
  const place = a[0] * 971 + a[1] * 577 + a[2] * 313 + b[1] * 91;
  const draw = drawsFrom(Math.abs(Math.round(place)) + 1);
  const many = Math.round(long * wide * (wide < 0.1 ? 55 : 95));
  for (const e of [-1, 1]) {
    grain(site.canvas, draw, {
      from: along(mix(a, b, 0.12), n, e * thick * 0.5),
      to: along(mix(a, b, 0.88), n, e * thick * 0.5),
      n: scale(n, e),
      wide,
      many,
      row,
      tone,
    });
  }
}

interface Pole {
  readonly line: Line;
  /** Half its thickness at its foot and at its tip. */
  readonly thick: readonly [foot: number, tip: number];
  readonly row: number;
  readonly tone: number;
  readonly seed: number;
  readonly sides: number;
}

export const pole = (
  { wood }: Paint,
  { line, thick: [foot, tip], row, tone, seed, sides }: Pole,
): void =>
  wood.add(
    tubeOf(line, (t) => lerp(foot, tip, t), { sides, uneven: 0.12, seed }),
    row,
    tone,
  );

/** Any way square to the unit vector `d`. */
function beside(draw: Draw, d: Vec3): Vec3 {
  const any = strayed(draw, 1, 1, 1);
  return normalized(squareTo(any, d));
}

interface Rough {
  readonly from: Vec3;
  readonly to: Vec3;
  /** Half its thickness. */
  readonly thick: number;
  readonly tone: number;
  /** Strokes of grain to the meter, and how far it strays from a straight line. */
  readonly n?: number;
  readonly bow?: number;
}

/** How much lighter wood is where it is cut. */
const CUT = 0.07;

/** The cut faces at both ends of a tube with so many sides, which is open by itself. */
function endsOf(body: Surface, sides: number): Surface {
  const fan = (first: number, isTurned: boolean): Vec3[] =>
    Array.from({ length: sides - 2 }, (_, i) => {
      const [a, b, c] = [0, i + 1, i + 2].map((k) => body.place(first + k)) as [
        Vec3,
        Vec3,
        Vec3,
      ];
      return isTurned ? [a, c, b] : [a, b, c];
    }).flat();
  return facets([...fan(0, true), ...fan(body.count - sides, false)]);
}

const POINTS = 6;
/** A cleft pole: never quite straight or round, dark on its underside, with the grain drawn along it. */
export function rough(
  { wood, bags: { solids } }: Paint,
  draw: Draw,
  { from: a, to: b, thick: k, tone, n: many = 8, bow = 0.04 }: Rough,
): void {
  const d = sub(b, a);
  const long = gapOf(b, a);
  const u = normalized(d);
  const o = draw() * 9;
  const last = POINTS - 1;
  const line = Array.from({ length: POINTS }, (_, i) => {
    const [x, y, z] = strayed(draw, bow, bow, bow);
    const low = bow * Math.sin((i / last) * Math.PI);
    return add(along(a, d, i / last), [x, y - low, z]);
  });
  const sides = 7;
  const body = tubeOf(
    line,
    (t) => k * (1.06 - 0.22 * t + 0.16 * Math.sin(t * 9 + o)),
    { sides, uneven: 0.1, seed: Math.trunc(o * 77) },
  );
  const lit = Array.from(
    { length: body.count },
    (_, i) => 0.07 * body.normal(i)[1] + 0.05 * Math.sin((i % sides) * 2.1 + o),
  );
  wood.add(toned(body, lit), R.bark, tone);
  wood.add(endsOf(body, sides), R.bark, tone + CUT);
  for (let i = 0; i < many * long; i++) {
    const t = draw();
    const c = line[Math.min(last, Math.round(t * last))] as Vec3;
    const n = beside(draw, u);
    solids.add({
      p: along(mix(along(a, d, t), c, 0.2), n, k * 0.98),
      n,
      dir: u,
      w: lerp(0.07, 0.2, draw()),
      h: k * lerp(0.12, 0.26, draw()),
      mark: MARK.streak,
      row: draw() < 0.12 ? R.moss : R.bark,
      tone: tone + wobble(draw, 0.2) - 0.05,
      face: 0.1,
      lift: 0.006,
      seed: draw(),
    });
  }
}

export interface Rod {
  readonly line: Line;
  readonly thick: number;
  readonly row: number;
  readonly tone: number;
  readonly sides?: number;
  /** How many dry strokes lie along it. */
  readonly grain?: number;
}

/** A thin bent rod, light above and cool below. */
export function rod(
  { wood, bags: { solids } }: Paint,
  draw: Draw,
  { line, thick: k, row, tone, sides = 3, grain: many = 0 }: Rod,
): void {
  const o = draw() * 9;
  const body = tubeOf(
    line,
    (t) => k * (1.08 - 0.3 * t + 0.14 * Math.sin(t * 17 + o)),
    { sides, uneven: 0.12, seed: Math.trunc(o * 77) },
  );
  const lit = Array.from(
    { length: body.count },
    (_, i) => 0.1 * body.normal(i)[1] + 0.03 * Math.sin(i * 0.37 + o),
  );
  wood.add(toned(body, lit), row, tone);
  wood.add(endsOf(body, sides), row, tone + CUT);
  for (let i = 0; i < many; i++) {
    const u = draw() * (line.length - 1);
    const j = Math.floor(u);
    const [a, b] = [line[j] as Vec3, line[j + 1] as Vec3];
    const dir = normalized(sub(b, a));
    const n = beside(draw, dir);
    solids.add({
      p: along(mix(a, b, u - j), n, k),
      n,
      dir,
      w: lerp(0.06, 0.15, draw()),
      h: k * lerp(0.24, 0.5, draw()),
      mark: MARK.streak,
      row: draw() < 0.14 ? R.moss : row,
      tone: tone + lerp(-0.24, 0.1, draw()),
      face: 0.1,
      lift: 0.006,
      seed: draw(),
    });
  }
}
