// Sawn wood, as a yard is made of it.

import {
  type Vec3,
  along,
  cross,
  drawsFrom,
  mix,
  scale,
  sub,
} from "@gaia/numbers";
import { gapOf, squareTo } from "../beds/chance.ts";
import { boxOf } from "../bodies.ts";
import { R } from "../paint/light.ts";
import { normalized, poseOf } from "../paint/turns.ts";
import { Surface } from "../surface.ts";
import { grain } from "./parts.ts";
import type { Site } from "./yard.ts";

/** The same surface with a value of its own at every place. */
export const toned = (
  { positions, normals, index }: Surface,
  tone: readonly number[],
): Surface => new Surface(positions, normals, index, Float32Array.from(tone));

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
