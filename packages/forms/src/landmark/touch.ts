// The last pass over every cut stone: broad tones that run on from one block to the
// next, and moss on what lies level. The tones are in the stone itself and never in
// small marks on it, which from any distance turn to chips.

import {
  type Vec3,
  along,
  cross,
  drawsFrom,
  fbm,
  noise,
  oneOf,
  sub,
} from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { lengthOf } from "../home/space.ts";
import { vertexOf } from "../mesh.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import type { Site } from "./site.ts";

/** A triangle of cut stone that lies level, by its first corner. */
interface Level {
  readonly i: number;
  readonly area: number;
}

/** `most` is how many strokes of moss it may use. */
export function touch(site: Site, most: number): void {
  const { positions, normals, rows, tone } = site.paint.built;
  const { main, alt, trim } = site.hue;
  const stoneRows = new Set([main, alt, trim, R.earth]);
  const place = (i: number): Vec3 => vertexOf(positions, i);
  const level: Level[] = [];
  let whole = 0;
  for (const [i, row] of rows.entries()) {
    if (!stoneRows.has(row)) continue;
    const a = place(i);
    const u = a[0] * 0.8 + a[2] * 0.6;
    tone[i] =
      (tone[i] as number) +
      ((fbm(u / 1.9 + 3, a[1] / 1.6, 2) - 0.5) * 0.2 +
        (noise(u * 1.9, a[1] * 2.1) - 0.5) * 0.045);
    if (i % 3 !== 0 || (normals[i * 3 + 1] as number) < 0.6) continue;
    const by = cross(sub(place(i + 1), a), sub(place(i + 2), a));
    const area = lengthOf(by) / 2;
    if (area < 0.01) continue;
    level.push({ i, area });
    whole += area;
  }
  const per = Math.min(34 * site.wild, most / Math.max(1, whole));
  const draw = drawsFrom(41);
  let left = 0;
  for (const { i, area } of level) {
    left += area * per;
    const corners = [place(i), place(i + 1), place(i + 2)] as const;
    while (left > draw()) {
      left--;
      const at = {
        corners,
        area,
        n: vertexOf(normals, i),
        tone: tone[i] as number,
      };
      cushion(site, at, draw);
    }
  }
}

/** A stroke of moss somewhere on a level triangle, where moss would settle. */
function cushion(
  { wild, paint }: Site,
  {
    corners: [a, b, c],
    area,
    n,
    tone,
  }: {
    readonly corners: readonly [Vec3, Vec3, Vec3];
    readonly area: number;
    readonly n: Vec3;
    readonly tone: number;
  },
  draw: Draw,
): void {
  let [u, v] = [draw(), draw()];
  if (u + v > 1) [u, v] = [1 - u, 1 - v];
  const p = along(along(a, sub(b, a), u), sub(c, a), v);
  const here = fbm(p[0] * 0.9 + 5, p[2] * 0.9 + p[1] * 0.5, 2);
  const w = Math.min(0.15, 0.4 * Math.sqrt(area)) * (0.5 + 0.6 * draw());
  if (here < 0.56 - 0.2 * wild) return;
  paint.bags.solids.add({
    p,
    n,
    dir: [draw() - 0.5, 0, draw() - 0.5],
    w,
    h: w * 0.7,
    mark: oneOf([MARK.ragged, MARK.leaves, MARK.blot3], draw),
    row: R.moss,
    tone: tone - 0.05 + (here - 0.5) * 0.3 + wobble(draw, 0.05),
    face: 0,
    lift: 0.008,
    seed: draw(),
  });
}
