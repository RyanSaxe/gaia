// What stands in the grass: rank growth where nobody has mown for years, ferns,
// rushes and heather.

import { MARK, Planter, R, fern } from "@gaia/forms";
import { clamp, fbm, lerp, noise, oneOf, smooth } from "@gaia/numbers";
import type { Draw } from "../../relief/stones.ts";
import { COVERS, type Row } from "../covers.ts";
import { levelOf } from "../even.ts";
import type { Spot } from "../field.ts";
import {
  bramble,
  dock,
  heather,
  mace,
  nettle,
  rush,
  spike,
  twigs,
} from "../plants/weeds.ts";
import { rowOf } from "../skin.ts";
import { seedy } from "./long.ts";
import { type Plot, type Stand, comb, lookOf, spin } from "./plot.ts";

const HEATH = COVERS.indexOf("heath");

const forWeeds = ({ s, low }: Stand): number =>
  2.6 *
  smooth(0.5, 0.56, fbm(s.x / 5.5 + 71, s.z / 4.5 + 23, 2)) *
  (1 - 0.8 * low) *
  (1 - 0.7 * s.dry) *
  (1 - 0.6 * s.dead);

/** Beds of nettles, arching brambles and dock gone to seed, each in its own drift. */
export function weedsOn(plot: Plot): void {
  const { planter } = plot;
  const bed = { gap: 0.7, salt: 42, bare: 0.4, most: 2.6 } as const;
  plot.sow({ of: "weeds", ...bed, favor: forWeeds }, ({ s, e }, draw) => {
    const kind = noise(s.x / 6 + 3, s.z / 6 + 44);
    const look = lookOf(s, 0.7, 30, draw);
    const at = {
      ...plot.lying(s, 0.4, spin(draw), e.tone),
      size: lerp(0.85, 1.15, draw()),
    };
    if (kind < 0.42) return nettle(planter, look, at);
    // Canes reach a long way, so a bramble needs open ground on every side.
    const isOpen = (x: number, z: number): boolean =>
      plot.stand(s.x + x, s.z + z, 0.75) !== undefined;
    if (kind < 0.62 && [-1, 1].every((a) => isOpen(a, 0) && isOpen(0, a))) {
      return bramble(planter, look, at);
    }
    if (draw() < 0.55) {
      spike(planter, look % 16, {
        ...plot.lying(s, 0.4, comb(draw), e.tone, "bark"),
        size: 0.6 + 0.4 * draw(),
      });
    }
    const row = rowOf(e, s, draw());
    dock(planter, look, {
      ...plot.lying(s, 0.2, spin(draw), e.tone, row),
      size: 0.05 + 0.09 * draw() * draw(),
    });
  });
}

/** How deep in a drift of ferns a spot lies. */
const drifted = ({ x, z, trunk }: Spot): number =>
  smooth(
    0.56,
    0.74,
    0.72 * fbm(x / 4.6 + 9, z / 4.6 + 80, 2) +
      0.12 * noise(x / 0.8 + 6, z / 0.8) +
      0.2 * trunk,
  );

/** Ferns belong to shade, damp and the foot of things. Open ground is left to grass, flowers and light, unless nobody has kept it for a long time. */
const ferny = ({ shade, wet, trunk, quality }: Spot): number =>
  clamp(
    Math.max(
      smooth(0.1, 0.4, shade),
      smooth(0.3, 0.7, wet),
      0.9 * trunk,
      0.3 * smooth(0.25, 0, quality),
    ),
  );

/** One fern over a little of its own shade. */
function fernOn(plot: Plot, { s, e }: Stand, draw: Draw, size: number): void {
  const { paint } = plot;
  const { height } = plot.field.ground;
  for (let i = 0; i < 2; i++) {
    const a = spin(draw);
    const d = size * 0.6 * Math.sqrt(draw());
    const x = s.x + Math.cos(a) * d;
    const z = s.z + Math.sin(a) * d;
    const w = size * (0.24 + 0.14 * draw()) * 1.5;
    const row = rowOf(e, s, 0.3);
    paint.bags.grass.add({
      p: [x, height(x, z) + 0.03 + 0.04 * draw(), z],
      n: s.n,
      dir: [Math.cos(a), 0, Math.sin(a)],
      w: w * 1.4,
      h: w,
      mark: oneOf([MARK.birch, MARK.ragged], draw),
      row: R[row],
      tone: e.tone + levelOf(s, row) - 0.07,
      face: 0.1,
      lift: 0.006,
      seed: draw(),
    });
  }
  const isMossy = s.quality < 0.4 || noise(s.x / 9 + 2, s.z / 9 + 7) < 0.55;
  // A planter keeps two fronds of one plant from being the same. A fern has one of its own, so what it looks like never depends on which ferns were laid before it.
  fern(new Planter(paint), draw, {
    p: [s.x, s.y, s.z],
    size: size * 1.35,
    n: Math.round(75 * lerp(0.6, 1, clamp(size / 0.6))),
    fronds: 3,
    dry: 0.7 * smooth(0.55, 0.1, s.quality),
    light: e.tone + 0.07,
    row: isMossy ? R.moss : R.leaf,
  });
}

const forFerns = ({ s }: Stand): number =>
  6 * smooth(0.12, 0.4, drifted(s)) * ferny(s) * (1 - 0.6 * s.dry);

/** Ferns gather in a few deep drifts, most at the feet of trees: tall and crowded in the heart, small at the rim, with free ground between. */
export function fernsOn(plot: Plot): void {
  const bed = { gap: 0.62, salt: 43, bare: 0.05, most: 6 } as const;
  plot.sow({ of: "ferns", ...bed, favor: forFerns }, (g, draw) => {
    const size = lerp(0.2, 0.62, drifted(g.s)) * (0.8 + 0.4 * draw());
    fernOn(plot, g, draw, size);
  });
}

function rushRow(draw: Draw, s: Spot): Row {
  if (draw() < 0.6 * (1 - s.quality)) return seedy(draw, s);
  return draw() < 0.7 ? "lawn" : "moss";
}

const forRushes = ({ s }: Stand): number =>
  2.4 *
  smooth(0.46, 0.58, fbm(s.x / 4 + 19, s.z / 4 + 50, 2)) *
  smooth(0, 0.25, s.wet) *
  (1 - s.mown);

export function rushesOn(plot: Plot): void {
  const { planter } = plot;
  const bed = { gap: 0.85, salt: 45, bare: 0.02, most: 2.4 } as const;
  plot.sow({ of: "rushes", ...bed, favor: forRushes }, ({ s, e }, draw) => {
    const row = rushRow(draw, s);
    const at = {
      ...plot.lying(s, 0.3, comb(draw), e.tone, row),
      size: 0.62 + 0.5 * draw(),
    };
    rush(planter, lookOf(s, 0.85, 30, draw), at);
    if (draw() >= 0.35 || s.wet <= 0.25) return;
    mace(planter, lookOf(s, 0.85, 15, draw), { ...at, tone: e.tone });
  });
}

const forHeather = ({ s, low }: Stand): number =>
  0.55 *
  smooth(0.47, 0.56, fbm(s.x / 7 + 29, s.z / 4.5 + 33, 2)) *
  (1 - 0.85 * s.dead) *
  (1 - low) *
  smooth(0.35, 0.65, s.covers[HEATH] as number);

/** A whole slope of heather blooms in one color, and its blossom gathers in patches some strides across. Its shaded side is painted, so it is turned by a little only. */
export function heatherOn(plot: Plot): void {
  const { planter } = plot;
  const bed = { gap: 0.7, salt: 44, bare: 0.02, most: 0.55 } as const;
  plot.sow({ of: "heather", ...bed, favor: forHeather }, ({ s, e }, draw) => {
    const { x, z } = s;
    const w = 0.54 + 0.5 * draw();
    const hue = 0.8 * fbm(x / 9 + 12, z / 8 + 44, 2) + 0.2 * draw();
    const row = rowOf(e, s, 0.3);
    const isDead = draw() < 0.65 * smooth(0.62, 0.1, s.quality);
    const isViolet = hue < 0.66;
    const patch = smooth(0.38, 0.62, fbm(x / 2.6 + 51, z / 2.1 + 17, 2));
    const rich = 0.5 * s.quality - 0.2 + patch;
    const tone = e.tone - (isDead ? 0.03 : 0);
    const at = {
      ...plot.lying(s, w * 0.6, comb(draw), tone, row),
      size: w / 0.8,
    };
    heather(planter, lookOf(s, 0.7, 30, draw), at, {
      row: isViolet ? R.violet : R.blossom,
      near: isViolet ? R.blossom : R.violet,
      full: isDead ? 0.05 : lerp(0.32, 1, smooth(0.1, 0.7, rich)),
      tone: e.tone * 0.6,
    });
    if (!isDead) return;
    const wood = { tone: e.tone + levelOf(s, "bark"), row: R.bark };
    twigs(planter, lookOf(s, 0.7, 15, draw), { ...at, ...wood });
  });
}
