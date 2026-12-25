// A limb of dead wood: a bent tube of bark with its grain along it and moss on its
// back. A dead one ends in splinters.

import {
  type Vec3,
  add,
  along,
  clamp,
  fbm,
  mix,
  scale,
  sub,
} from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { scatter } from "../scatter.ts";
import { tubeOf } from "../tube.ts";
import { squared } from "./cover.ts";
import { ivy } from "./ivy.ts";
import type { Site } from "./site.ts";

export interface Bough {
  readonly line: readonly Vec3[];
  readonly thick: number;
  /** How much moss lies along it, 0 to 1. */
  readonly moss: number;
  /** How thick it is a share of the way along, where it doesn't simply taper from a swollen foot. */
  readonly girth?: (k: number) => number;
}

/** Lays a limb over a landmark. */
export function limb(
  site: Site,
  { line, thick, moss, girth }: Bough,
  seed: number,
): void {
  const { wood, bags } = site.paint;
  const tapered = (k: number): number =>
    thick * (1 - 0.45 * k) + 0.55 * thick * Math.exp(-k * 8);
  const girthAt = girth ?? tapered;
  const n = line.length - 1;
  const tube = tubeOf(line, girthAt, {
    sides: 18,
    uneven: 0.05,
    seed: seed + Math.round(thick * 99),
  });
  wood.add(tube, R.timber, -0.18);
  /** The number of the stretch of it that a place lies on. */
  const nearest = (p: Vec3): number => {
    let i = 0;
    for (let k = 1; k < n; k++) {
      const isNearer =
        squared(line[k] as Vec3, p) < squared(line[i] as Vec3, p);
      if (isNearer) i = k;
    }
    return i;
  };
  scatter(tube, 100, seed + 5, (p, out, draw) => {
    const i = nearest(p);
    bags.solids.add({
      p,
      n: out,
      dir: normalized(sub(line[i + 1] as Vec3, line[i] as Vec3)),
      w: 0.12 + 0.26 * draw(),
      h: 0.014 + 0.03 * draw(),
      mark: MARK.streak,
      row: out[1] > 0.45 && draw() < moss ? R.moss : R.timber,
      tone: -0.17 + 0.13 * (draw() - 0.45),
      face: 0,
      lift: 0.01,
      seed: draw(),
    });
  });
  ivy(site, tube, {
    per: 420,
    seed: seed + 6,
    bend: thick * 0.6,
    size: 0.07,
    row: R.moss,
    tone: -0.06,
    thick: 0.07,
    cover: (p) => {
      const i = nearest(p);
      const middle = mix(line[i] as Vec3, line[i + 1] as Vec3, 0.5);
      const up = (p[1] - middle[1]) / (girthAt((i + 0.5) / n) + 0.05);
      const drift = fbm(p[0] * 0.9 + seed, p[2] * 0.9 + p[1] * 0.5, 2) - 0.5;
      return 0.12 + 0.55 * moss + 0.8 * clamp(up, -1, 1) * 0.5 + drift * 1.1;
    },
  });
}

/** The splinters that a dead limb ends in. `long` is how much longer they are on a great tree. */
export function splinter(
  site: Site,
  { line, thick }: Pick<Bough, "line" | "thick">,
  long: number,
  draw: Draw,
): void {
  const [last, tip] = line.slice(-2) as [Vec3, Vec3];
  const way = normalized(sub(tip, last));
  const carver = site.carver();
  for (let k = 0; k < 9; k++) {
    const off: Vec3 = [draw() - 0.5, draw() - 0.5, draw() - 0.5];
    const from = add(tip, scale(off, thick * 0.7));
    const end = along(from, way, (0.1 + 0.4 * draw()) * long);
    const tone = 0.04 + wobble(draw, 0.1);
    carver.bar(along(from, way, -0.25), end, thick * 0.16, R.timber, tone);
  }
}
