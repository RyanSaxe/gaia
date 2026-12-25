// A crack: a thin dark line that opens at an edge high on the stone, wanders down
// its face and is lost before it reaches the foot.

import {
  type Stream,
  type Vec3,
  add,
  along,
  cross,
  distance,
  dot,
  length,
  mix,
  noise,
  onto,
  scale,
  smooth,
  sub,
  unit,
} from "@gaia/numbers";
import { SUN } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { anyWay } from "./chances.ts";
import type { Skin } from "./skin.ts";
import { depth, facets, highest } from "./stone.ts";
import { type Canvas, dab } from "../paint/touches.ts";
import { type Face, valued, worn } from "./worn.ts";

/** Whether a point lies in or against another stone. */
export const isHidden = ({ near }: Skin, p: Vec3, least: number): boolean =>
  near.some((k) => distance(k.at, p) < k.r && depth(k.s, p) > least);

/** An edge that a crack may open at. */
interface Rim {
  readonly p: Vec3;
  /** From there to the middle of the face below it. */
  readonly down: Vec3;
  readonly face: Vec3;
}

function rimsOn({ of: { s, r } }: Skin): Rim[] {
  const top = highest(s);
  return facets(s).flatMap(({ n, points, middle }) => {
    if (n[1] >= 0.6 || n[1] <= -0.2) return [];
    return points.flatMap((p, i): Rim[] => {
      const q = mix(p, points[(i + 1) % points.length] as Vec3, 0.5);
      const isHigh = q[1] > 0.5 * top && middle[1] < q[1] - 0.12 * r;
      return isHigh ? [{ p: q, down: sub(middle, q), face: n }] : [];
    });
  });
}

interface Cracking {
  readonly rand: Stream;
  readonly count: number;
  readonly row: number;
  /** How much wider than new ones they are. */
  readonly wide: number;
}

/** One piece of a crack between two places, `t` of the way along it. */
function piece(
  { paint }: Canvas,
  [last, q]: readonly [Face, Face],
  t: number,
  f: Stream,
  { r, row, wide }: { readonly r: number } & Pick<Cracking, "row" | "wide">,
): void {
  const by = sub(q.p, last.p);
  const l = length(by);
  const m = unit(add(last.n, q.n));
  const p = mix(last.p, q.p, 0.5);
  const dir = onto(by, m);
  const deep =
    Math.min(0.014, 0.006 + 0.006 * r) *
    wide *
    smooth(0, 0.35, t) *
    (1 - t) ** 0.6 *
    f.range(0.75, 1.2);
  dab(paint.bags.solids, {
    p,
    n: m,
    dir,
    w: l * 0.62,
    h: Math.max(0.0025, deep),
    mark: MARK.dab,
    row,
    ...valued(m, q.sun - 0.24 * (1 - 0.4 * t), q.shade - 0.12),
    face: 0,
    lift: 0.035 + 0.035 * r,
    seed: 0.5,
  });
  if (t >= 0.85) return;
  // The lip that looks to the sun is light.
  const thin = Math.min(0.012, 0.005 + 0.005 * r);
  const lip = cross(m, unit(dir));
  const side = dot(lip, SUN) > 0 ? -1 : 1;
  dab(paint.bags.solids, {
    p: along(p, lip, side * thin * 1.3),
    n: m,
    dir,
    w: l * 0.6,
    h: thin * 0.75 * (1 - t) ** 0.5,
    mark: MARK.streak,
    row,
    ...valued(m, q.sun + 0.17, q.shade + 0.1),
    face: 0,
    lift: 0.045 + 0.035 * r,
    seed: 0.5,
  });
}

export function cracks(canvas: Canvas, sk: Skin, how: Cracking): void {
  const at = worn(sk.of);
  const { r, at: heart } = sk.of;
  const rims = rimsOn(sk);
  const had: Vec3[] = [];
  for (let i = 0; i < how.count; i++) {
    const f = how.rand.fork(`crack ${i}`);
    const free = rims.filter((x) => !had.includes(x.face));
    if (free.length === 0) return;
    const { p: start, down, face } = f.pick(free);
    had.push(face);
    const o = f.range(0, 90);
    const long = length(down) * f.range(1, 1.5);
    const steps = Math.max(
      6,
      Math.round(long / Math.min(0.09, 0.05 + 0.03 * r)),
    );
    const way = unit(add(unit(down), anyWay(f, 0.3)));
    const side = unit(cross(way, sub(start, heart)));
    const placeAt = (t: number): Face => {
      const x = t * long;
      const bends =
        (noise((x * 2.4) / r + o, 1) - 0.5) * 0.36 +
        (noise((x * 9) / r + o, 5) - 0.5) * 0.1;
      const off = scale(side, bends * r * Math.min(1, t * 4));
      const p = add(start, add(scale(way, x), off));
      return at(unit(sub(p, heart)));
    };
    let last = placeAt(0);
    for (let j = 1; j <= steps; j++) {
      const t = j / steps;
      const q = placeAt(t);
      const isSeen =
        t > (r > 0.6 ? 0.2 : 0.1) &&
        q.p[1] > 0.04 &&
        distance(q.p, last.p) > 0.01;
      if (isSeen && !isHidden(sk, q.p, -0.01)) {
        piece(canvas, [last, q], t, f, { ...how, r });
      }
      last = q;
    }
  }
}
