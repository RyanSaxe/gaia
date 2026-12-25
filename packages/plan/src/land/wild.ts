// How the land runs into the wild past its edge, which holds no code. It begins a
// little before the edge, so nobody who walks there comes to a seam.

import { TAU, lerp, smooth, streamOf } from "@gaia/numbers";
import type { Field } from "../facing.ts";
import type { Water } from "../world.ts";
import { type Outline, coastOf, shoreland } from "./coast.ts";
import { CLIMBS_FROM, NO_SEA, hillsideOf, inlandAt } from "./hillside.ts";

/** Meters past the land's edge from where it runs into the wild, and to where nothing is left of it. */
const PASSES = { from: -14, to: 88 } as const;

/** Points of the rim. */
const RIM = 72;

/** The land's own height at even angles round its rim, evened out. The hills of the wild begin at it. */
function rimOf({ size, edge }: Outline, own: Field): number[] {
  let rim = Array.from({ length: RIM }, (_, k) => {
    const sx = Math.sin((k / RIM) * TAU);
    const sz = Math.cos((k / RIM) * TAU);
    let r = size * 0.5;
    for (let t = 0; t < 40 && edge(sx * r, sz * r) < -4; t++) r += size * 0.012;
    return own(sx * r, sz * r);
  });
  for (let t = 0; t < 3; t++) {
    const was = rim;
    rim = was.map(
      (h, k) =>
        ((was[(k + RIM - 1) % RIM] as number) +
          2 * h +
          (was[(k + 1) % RIM] as number)) /
        4,
    );
  }
  return rim;
}

/** The height of the land up to its edge. `own` is what it would do if it went on for ever. */
export function wildOf(
  outline: Outline,
  own: Field,
  lake: Water,
  seed: number,
): Field {
  const { size, edge } = outline;
  const chances = streamOf(`${seed}/wild`);
  const o = chances.range(0, 900);
  const coast =
    edge(...lake.at) + lake.radius > -30
      ? coastOf(lake.at, outline, o, chances)
      : undefined;
  const toSea = coast?.toSea ?? NO_SEA;
  const byTheSea = coast && shoreland(coast, size, o);
  const rim = rimOf(outline, own);
  const rimAt = (x: number, z: number): number => {
    const t = ((Math.atan2(x, z) / TAU + 1) % 1) * RIM;
    const k = Math.floor(t);
    return lerp(rim[k % RIM] as number, rim[(k + 1) % RIM] as number, t - k);
  };
  const hillside = hillsideOf(outline, own, coast, o);
  // The land inside has come to its even height before the hillside's foot begins, however near the edge that is, or its ledges would fold the turf there.
  const evened = (x: number, z: number, past: number, h: number): number => {
    const inland = inlandAt(toSea(x, z));
    if (inland === 0) return h;
    const { up, t } = hillside.at(x, z);
    const climbing =
      smooth(CLIMBS_FROM - 12, CLIMBS_FROM, up) * smooth(-14, -4, past);
    const even = inland * Math.max(smooth(-6, 12, past), climbing);
    return even === 0 ? h : lerp(h, hillside.calm(t), even);
  };

  return (x, z) => {
    const past = edge(x, z);
    const h = own(x, z);
    if (past < PASSES.from) return h;
    const out = lerp(
      evened(x, z, past, h),
      rimAt(x, z),
      smooth(PASSES.from, PASSES.to, past),
    );
    if (byTheSea === undefined || toSea(x, z) > 150) return out;
    // The shore takes over a little at a time, or a wall would stand along the land's edge.
    return lerp(out, byTheSea(x, z, out), smooth(PASSES.from, 30, past));
  };
}
