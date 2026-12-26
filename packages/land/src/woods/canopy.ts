// The woods far out: one connected canopy, lit from above and paler and bluer with
// every row of hills, and the dark mass that lies under all crowns.

import { MARK, R, SUN, type Wash, normalized } from "@gaia/forms";
import {
  TAU,
  type Vec3,
  along,
  dot,
  lerp,
  noise,
  power,
  smooth,
} from "@gaia/numbers";
import { type Country, NEAREST, TREES, inward, placeAt } from "./country.ts";
import type { Planting } from "./planting.ts";
import { eachRound } from "./stands.ts";

/** The way the crowns take the light, which all of the woods share. */
const FACING = normalized(along([0, 1, 0], SUN, 0.6));

/** Directions in which the mass has points, and how much farther out each ring of them lies. */
const TURNS = 420;
const GROW = 1 + TAU / TURNS;

/** The mass itself, dark and without detail, so that no grass shows between crowns. */
export function massOf(country: Country): Wash {
  const { start, to } = country;
  const rings = Math.ceil(Math.log(to / start) / Math.log(GROW));
  const positions: number[] = [];
  const stands: number[] = [];
  const index: number[] = [];
  /** How far the mass stands there. It begins well behind the first row of trees. */
  const standsAt = (some: number, i: number, d: number): number => {
    if (some <= 0.9) return 0;
    const about = [
      [-26, 0],
      [-10, 11 / d],
      [-10, -11 / d],
    ] as const;
    const least = about.map(([out, turn]) =>
      country.wooded(...placeAt((i / TURNS) * TAU + turn, d + out)),
    );
    return smooth(0.9, 1, Math.min(some, ...least));
  };
  const point = (i: number, d: number): void => {
    const [x, z] = placeAt(((i % TURNS) / TURNS) * TAU, d);
    const some = country.cover(x, z);
    const c = standsAt(some, i, d);
    const foot = some > 0 ? country.height(x, z) : country.lie(x, z)[0] - 3;
    // Its uneven top reaches into the lowest leaves of the crowns, or a dark wall with a straight edge would stand between their stems. Bare corners lie under the earth, so the hill itself cuts the edge of the mass in a soft line.
    const top = country.tall(x, z) * 0.47 + 2.4 * (noise(x / 13, z / 13) - 0.5);
    positions.push(x, foot + (c > 0 ? top * c - 1.5 * (1 - c) : -3), z);
    stands.push(c);
  };
  const wide = TURNS + 1;
  for (let j = 0; j <= rings; j++) {
    const far = start * power(GROW, j);
    for (let i = 0; i <= TURNS; i++) {
      point(i, far);
      if (i === 0 || j === 0) continue;
      const k = j * wide + i;
      for (const three of [
        [k - wide - 1, k - wide, k - 1],
        [k - wide, k, k - 1],
      ]) {
        if (three.some((v) => (stands[v] as number) > 0)) index.push(...three);
      }
    }
  }
  return {
    // It takes the light of the crowns over it, so it never shows as a surface of its own.
    mesh: { positions, normals: stands.flatMap(() => FACING), index },
    row: R.deep,
    patch: 40,
    rough: 0.04,
    shift: -0.21,
    cast: false,
  };
}

function rampOf(grove: number): number {
  if (grove > 0.6) return R.deep;
  return grove < 0.4 ? R.oak : R.leaf;
}

/** Lays a dab of canopy `off` meters to the side of its middle and `y` meters over its foot. */
type Dab = (
  off: number,
  y: number,
  size: readonly [w: number, h: number],
  shift: number,
  mark: number,
) => void;

/** A piece of canopy, `k` meters wide to each side and `high` meters tall. */
interface Crown {
  readonly k: number;
  readonly high: number;
  /** Which way along it the sun stands, -1 or 1. */
  readonly sun: number;
  /** How many smaller lights lie on its shoulders. */
  readonly lights: number;
}

/** The shaded foot of a piece at the front of the wood. The earth cuts it off below. */
function footOf(draw: () => number, { k, high }: Crown, dab: Dab): void {
  for (const u of [-0.55, 0, 0.55]) {
    const off = (u + 0.3 * (draw() - 0.5)) * k;
    const y = high * 0.1 * draw();
    const w = k * lerp(0.4, 0.6, draw());
    dab(off, y, [w, high * lerp(0.36, 0.56, draw())], -0.12, MARK.clump);
  }
}

/** Its body, and the lights on its shoulders toward the sun. */
function bodyOf(
  draw: () => number,
  { k, high, sun, lights }: Crown,
  dab: Dab,
): void {
  const body = [k, Math.min(k * 0.75, high * 0.36)] as const;
  dab(0, high * 0.62, body, -0.07, MARK.birch);
  const lean = sun * k;
  for (let i = 0; i < lights; i++) {
    const u = draw();
    const q = k * lerp(0.3, 0.5, draw());
    dab(
      lean * 0.25 + (draw() - 0.5) * 1.5 * k,
      high * lerp(0.62, 1, u) - q * 0.4,
      [q * 1.25, q * 0.72],
      lerp(-0.045, 0.07, u),
      i % 2 === 1 ? MARK.birch : MARK.leaves,
    );
  }
}

/** Lays a piece of canopy where the wood stands and something of it shows. */
function crownsAt(
  planting: Planting,
  [x, z]: readonly [number, number],
  size: number,
): void {
  const { country, draw, paint } = planting;
  const e = country.past(x, z);
  if (e < TREES - 12) return;
  const c = country.cover(x, z);
  if (c < 0.5) return;
  const isFront = country.wooded(...inward(x, z, size * 2)) < 0.6;
  const out = smooth(TREES, 1250, e);
  const side = normalized([-z, 0, x]);
  const inside = normalized([-x, 0, -z]);
  const foot = isFront ? country.height(x, z) : country.lie(x, z)[0];
  const high =
    country.tall(x, z) *
    lerp(0.9, 1.08, draw()) *
    lerp(0.7, 1, smooth(0.5, 1, c));
  const tone = country.sunny(x, z) + planting.stray(0.03) + 0.03 * out;
  const row = rampOf(country.firry(x, z));
  const k = size * lerp(0.6, 0.8, draw());
  const dab: Dab = (off, y, [w, h], shift, mark) => {
    const p: Vec3 = along([x, foot + y, z], side, off);
    paint.bags.far.add({
      p: along(p, inside, y * 0.15),
      n: FACING,
      dir: side,
      w,
      h,
      mark,
      row,
      tone: tone + shift * lerp(1, 0.55, out),
      face: 1,
      seed: draw(),
    });
  };
  if (!isFront && country.isHidden(x, z, e, foot + high)) return;
  const sun = Math.sign(dot(side, SUN));
  const crown = { k, high, sun, lights: e < 600 ? 4 : 3 };
  if (isFront) footOf(draw, crown, dab);
  bodyOf(draw, crown, dab);
}

/** The canopy beyond the single trees. */
export function canopyOn(planting: Planting): void {
  const { country, draw } = planting;
  const { start, to } = country;
  for (let d = start + TREES * 0.5; d < to;) {
    const size = Math.max(8.5, 0.02 * Math.max(TREES, d - start + NEAREST));
    const step = (): number => size * lerp(0.75, 1.1, draw());
    const ring = d;
    eachRound(draw, ring, size, step, (a) => {
      const at = placeAt(a, ring + size * (draw() - 0.5));
      crownsAt(planting, at, size);
    });
    d += size * 0.82;
  }
}
