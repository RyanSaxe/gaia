// The first woods past the edge, up to where the canopy takes over: whole trees along
// the front with bushes between their stems, and only tops behind them. Trees and
// bushes stand out in the meadows before them in loose groups.

import { R } from "@gaia/forms";
import { TAU, lerp, noise, smooth } from "@gaia/numbers";
import { NEAREST, TREES, inward, placeAt } from "./country.ts";
import type { Planting } from "./planting.ts";

/** The same as `NEAREST` for trees, which are painted for an eye some thirty meters away. */
export const TREELINE = 26;
/** Meters from one tree to the next. */
const GAP = 10.5;

/** Visits angles round the middle of the land, `d` meters from it. `step` gives the meters from one place to the next. */
export function eachRound(
  draw: () => number,
  d: number,
  first: number,
  step: () => number,
  visit: (a: number) => void,
): void {
  for (let a = (draw() * first) / d; a < TAU; a += step() / d) visit(a);
}

/** Trees in the meadow in loose groups, more of them near a wood, and bushes that gather in the hollows. */
function meadow(planting: Planting, x: number, z: number, e: number): void {
  const { country, draw } = planting;
  const near = country.woody(x, z, e);
  const [h, dry] = country.lie(x, z);
  if (dry <= 0.95) return;
  const group =
    smooth(0.62, 0.74, noise(x / 41 + 7 * country.o, z / 41)) *
    lerp(0.35, 0.6, smooth(NEAREST, 90, e)) *
    smooth(TREES, 260, e);
  if (e > TREELINE && draw() < 0.05 * smooth(0.4, 0.5, near) + 0.006 + group) {
    const high = lerp(5.5, 12, draw() ** 0.8);
    const own = planting.kindAt(x, z);
    const kind = own === "fir" && draw() < 0.6 ? "broad" : own;
    planting.tree({ x, z, kind, high, isWhole: true });
    planting.shade(x, z, high * 0.42);
  }
  const round = (dx: number, dz: number): number =>
    country.lie(x + dx, z + dz)[0];
  const hollow =
    (round(16, 0) + round(-16, 0) + round(0, 16) + round(0, -16)) / 4 - h;
  const company = 0.5 * smooth(0.25, 0.9, hollow) + 0.7 * group + 0.02;
  if (e < 280 && draw() < company) thicket(planting, x, z);
}

/** A few bushes that stand close together. */
function thicket(planting: Planting, x: number, z: number): void {
  const { country, draw } = planting;
  const many = 2 + Math.trunc(draw() * 4);
  const row = draw() < 0.6 ? R.oak : R.moss;
  for (let i = 0; i < many; i++) {
    planting.bush({
      x: x + planting.stray(7),
      z: z + planting.stray(7),
      size: lerp(0.55, 1.5, draw() ** 1.6),
      tone: country.sunny(x, z) + planting.stray(0.03),
      row,
    });
  }
  planting.shade(x, z, planting.isSteep(x, z) ? 0 : 2.6);
}

/** What stands between the stems along the front of a wood, and its dim inside behind them. */
function front(planting: Planting, x: number, z: number, e: number): void {
  const { country, draw } = planting;
  planting.shade(x, z, 5.5);
  const [ix, iz] = inward(x, z, -5);
  if (country.wooded(...inward(x, z, -14)) > 0.9) {
    for (let i = e < 160 ? 4 : 2; i > 0; i--) {
      const bx = ix + planting.stray(6);
      const bz = iz + planting.stray(6);
      const at = inward(bx, bz, -8 * draw());
      planting.under(e < 160 ? "near" : "far", at, 0.2, () => ({
        size: lerp(2, 3.4, draw()),
        tone: lerp(-0.13, -0.05, draw()),
        row: R.deep,
      }));
    }
  }
  for (let i = 0; i < 2; i++) {
    const bx = x + planting.stray(7);
    const bz = z + planting.stray(7);
    const at = inward(bx, bz, 2.5 + 3 * draw());
    planting.under(e < 180 ? "near" : "far", at, 0.3, () => ({
      size: lerp(0.8, 1.9, draw() * draw()),
      tone: country.sunny(x, z) - 0.03,
      row: draw() < 0.6 ? R.oak : R.moss,
    }));
  }
}

/** Trees near the wood edge, within 80m of the outskirts boundary, or on slopes > 0.35 must carry full trunks. */
const needsWholeTree = (
  planting: Planting,
  x: number,
  z: number,
  e: number,
  isFront: boolean,
): boolean =>
  isFront || e < 80 || Math.hypot(...planting.country.rise(x, z)) > 0.35;

const treeHeight = (
  planting: Planting,
  x: number,
  z: number,
  kind: ReturnType<Planting["kindAt"]>,
): number => {
  const uneven = lerp(0.66, 1.22, planting.draw());
  const spire = kind === "fir" && planting.draw() < 0.2 ? 1.45 : uneven;
  return planting.country.tall(x, z) * (kind === "fir" ? spire : 0.94 * uneven);
};

function stand(planting: Planting, x: number, z: number, e: number): void {
  const { country } = planting;
  if (country.cover(x, z) < 0.6) return meadow(planting, x, z, e);
  const isFront = country.wooded(...inward(x, z, 17)) < 0.6;
  const isWhole = needsWholeTree(planting, x, z, e, isFront);
  const kind = planting.kindAt(x, z);
  const high = treeHeight(planting, x, z, kind);
  const top = (): number => country.lie(x, z)[0] + high;
  if (!isFront && e >= 80 && country.isHidden(x, z, e, top())) return;
  planting.tree({
    x,
    z,
    kind,
    high: isFront ? high * 0.92 : high,
    isWhole,
  });
  if (isFront) front(planting, x, z, e);
  else if (isWhole && e < 120) planting.shade(x, z, high * 0.36);
}

/** Plants the trees on an uneven grid. */
export function standsOn(planting: Planting): void {
  const { country, draw } = planting;
  const { start, to } = country;
  const step = (): number => GAP * lerp(0.75, 1.35, draw());
  for (let d = start; d < to; d += GAP) {
    let hasAny = false;
    eachRound(draw, d, GAP, step, (a) => {
      const [x, z] = placeAt(a, d + GAP * 0.8 * (draw() - 0.5));
      const e = country.past(x, z);
      if (e > TREES) return;
      hasAny = true;
      if (e >= NEAREST) stand(planting, x, z, e);
    });
    if (!hasAny && d > start + 200) break;
  }
}
