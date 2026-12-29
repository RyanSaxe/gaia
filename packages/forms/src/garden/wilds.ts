// What moves into a yard when nobody comes: brambles, nettles and tall grass.

import { type Vec3, along, lerp, oneOf } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { FINE, pad } from "../paint/masses.ts";
import type { Paint } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { polar } from "../shrub/growing.ts";
import { cane, hay } from "../shrub/low.ts";
import { ROUND } from "../shrub/strokes.ts";
import { type Site, type Yard, stand } from "./yard.ts";

export type Weed = "bramble" | "nettles" | "hay";

function brambles(site: Site, draw: Draw, k: number): void {
  pad(
    site.paint.bags.leaves,
    [0, 0.2 * k, 0],
    [0.5 * k, 0.34 * k, 0.45 * k],
    90,
    Math.trunc(draw() * 1e5),
    { size: 0.075, low: -0.3, marks: FINE, tone: -0.09 },
  );
  for (let i = 0; i < 4 + 2 * k; i++) {
    const a = draw() * ROUND;
    cane(site, draw, {
      p: [wobble(draw, 0.3), 0, wobble(draw, 0.3)],
      dir: [Math.cos(a), lerp(0.9, 2, draw()), Math.sin(a)],
      long: lerp(1, 1.9, draw()) * k,
      leaves: 0.62,
      flowers: 0.6,
      size: 1.35,
      row: draw() < 0.3 ? R.moss : R.leaf,
    });
  }
}

const PAIRS = 7;

/** The ramp of pair `j`, a share `t` of the way up. */
function pairRow(j: number, t: number): number {
  if (t < 0.35) return R.deep;
  return j % 3 === 0 ? R.moss : R.leaf;
}

/** A stem with leaves in pairs, each pair across the one below it. */
function nettle({ bags: { leaves } }: Paint, draw: Draw, k: number): void {
  const a = draw() * ROUND;
  const root = polar(a, 0.42 * k * Math.sqrt(draw()));
  const high = lerp(0.5, 1, draw()) * (0.75 + 0.3 * k);
  const way: Vec3 = [wobble(draw, 0.24), 1, wobble(draw, 0.24)];
  for (let j = 0; j < PAIRS; j++) {
    const t = (j + 0.6) / PAIRS;
    const w = lerp(0.12, 0.05, t ** 1.6);
    for (const e of [0, 1]) {
      const f = j * 1.571 + e * Math.PI + a;
      const d: Vec3 = [Math.cos(f), -0.35, Math.sin(f)];
      leaves.add({
        p: along(along(root, way, high * t), d, w * 0.7),
        n: normalized([d[0] * 0.4, 0.9, d[2] * 0.4]),
        dir: d,
        w,
        h: w * 0.46,
        mark: MARK.dab,
        row: pairRow(j, t),
        tone: lerp(-0.2, 0.02, t) + wobble(draw, 0.05),
        face: 0.45,
        seed: 0.5,
        flex: 0.012 * t,
      });
    }
  }
  leaves.add({
    p: along(root, way, high * 0.5),
    n: SUNUP,
    dir: way,
    w: high * 0.52,
    h: 0.012,
    mark: MARK.flat,
    row: R.leaf,
    tone: -0.16,
    face: 0.95,
    flex: 0.006,
    seed: 0.5,
  });
}

/** One knot of neglect, `k` times the usual size. */
export function wilds(
  { loose, parts, draw, height, isShut }: Yard,
  x: number,
  z: number,
  k: number,
  of?: Weed,
): void {
  const what =
    of ?? oneOf(["bramble", "bramble", "nettles", "hay"] as const, draw);
  if (isShut?.(x, z) === true) return;
  const at: Vec3 = [x, height(x, z), z];
  stand(loose.paint, parts, at, draw() * ROUND, (site) => {
    if (what === "bramble") brambles(site, draw, k);
    if (what === "nettles") {
      for (let i = 0; i < 11 * k; i++) nettle(site.paint, draw, k);
    }
    hay(site, draw, {
      x: wobble(draw, 0.4),
      z: wobble(draw, 0.4),
      high: 0.7 * k,
      n: what === "hay" ? 16 : 6,
      dry: 0.3,
      spread: 0.3,
    });
  });
}
