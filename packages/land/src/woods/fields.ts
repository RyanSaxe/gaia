// The first meadows past the hillside: hedges that lead from behind it toward the
// woods, and wide passages of long grass.

import { R, normalized } from "@gaia/forms";
import { TAU, lerp, noise, smooth } from "@gaia/numbers";
import { FIELDS, placeAt } from "./country.ts";
import type { Planting } from "./planting.ts";
import { TREELINE, eachRound } from "./stands.ts";

/** Meters from one bush of a hedge to the next. */
const PACE = 1.7;

interface Hedge {
  readonly x: number;
  readonly z: number;
  /** The angle it sets out at, and how long it is, in meters. */
  readonly way: number;
  readonly long: number;
  /** Meters along it at which it sends another across the slope, or 0 for none. */
  readonly across: number;
}

function hedgeOn(planting: Planting, hedge: Hedge): void {
  const { country, draw } = planting;
  const { long } = hedge;
  let { x, z, way, across } = hedge;
  let shaded = 0;
  let next = lerp(5, 20, draw());
  /** A bush, now and then its shade, and here and there a tree. */
  const plant = (m: number): void => {
    const isMossy = noise(m / 16 + long, 8.5) > 0.55;
    const size =
      lerp(0.7, 1.35, noise(m / 7 + long, 3.5)) * lerp(0.85, 1.15, draw());
    planting.bush({
      x: x + planting.stray(0.7),
      z: z + planting.stray(0.7),
      size,
      tone: country.sunny(x, z) + planting.stray(0.02),
      row: isMossy ? R.moss : R.oak,
    });
    if (m - shaded > 4) {
      planting.shade(x, z, 1.9);
      shaded = m;
    }
    if (m <= next || country.past(x, z) <= TREELINE) return;
    next = m + lerp(9, 34, draw());
    const high = lerp(4.5, 10, draw());
    planting.tree({ x, z, kind: "broad", high, isWhole: true });
    planting.shade(x, z, high * 0.4);
  };
  for (let m = 0; m < long; m += PACE) {
    way +=
      planting.stray(0.05) + 0.03 * (noise(x / 30, z / 30 + country.o) - 0.5);
    x += Math.cos(way) * PACE;
    z += Math.sin(way) * PACE;
    const e = country.past(x, z);
    if (e < FIELDS || e > 260) return;
    if (country.lie(x, z)[1] < 0.95 || country.wooded(x, z) > 0.8) return;
    if (across > 0 && m > across) {
      const side = draw() < 0.5 ? 1 : -1;
      hedgeOn(planting, {
        x,
        z,
        way: way + side * lerp(1.2, 1.7, draw()),
        long: lerp(50, 120, draw()),
        across: 0,
      });
      across = 0;
    }
    // Here and there is a gap that sheep found.
    if (noise(m / 9 + long, z / 200) <= 0.72) plant(m);
  }
}

/** Hedges, the lines that lead toward the woods. Some send another across the slope, so the meadows lie in fields. */
export function hedgesOn(planting: Planting): void {
  const { country, draw } = planting;
  const { start } = country;
  const every = 85 / start;
  for (let a = draw() * every; a < TAU; a += every * lerp(0.6, 1.4, draw())) {
    let d = start - 5;
    while (country.past(...placeAt(a, d)) < FIELDS + 1) d += 3;
    const long = lerp(60, 190, draw());
    const [x, z] = placeAt(a, d);
    const slant = lerp(0.25, 0.85, draw());
    const way = a + slant * (draw() < 0.5 ? 1 : -1);
    const across = draw() < 0.6 ? long * lerp(0.3, 0.7, draw()) : 0;
    hedgeOn(planting, { x, z, way, long, across });
  }
}

/** Long grass in wide passages: soft pale washes on the lawn. Standing tufts would look dotted from afar and like torn paper from the edge. */
export function passagesOn(planting: Planting): void {
  const { country, draw } = planting;
  const { start, o } = country;
  const step = (): number => lerp(2, 5, draw());
  for (let d = start; d < start + 420; d += 3) {
    eachRound(draw, d, 3, step, (a) => {
      const [x, z] = placeAt(a, d + 3 * (draw() - 0.5));
      const e = country.past(x, z);
      if (e < 2 || e > 210) return;
      const much = smooth(
        0.54,
        0.68,
        noise(x / 52 + 4 * o, z / 34) + 0.12 * (noise(x / 9, z / 9) - 0.5),
      );
      if (draw() > 0.24 * much || country.lie(x, z)[1] < 0.95) return;
      if (country.wooded(x, z) > 0.5) return;
      const w = lerp(3, 5.5, draw());
      const seed = draw();
      if (e <= FIELDS) return;
      const dir = normalized([-z, 0, x]);
      planting.touch({ x, z, dir, w, h: w * 0.5, tone: 0.11, seed });
    });
  }
}
