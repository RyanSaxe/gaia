// The line of the hillside that ends the walk inland, and the even height it
// stands on. All that changes along it changes over many meters, because the
// ground is drawn coarsely far off, and shorter folds would stand in it like the
// pleats of a curtain.

import { TAU, clamp, lerp, noise, smooth } from "@gaia/numbers";
import type { Field } from "../facing.ts";
import type { Coast, Outline } from "./coast.ts";

/** Meters from one point of the line to the next. */
const PACE = 2;
/** Meters past the land's edge that its middle runs, inland and by the coast, and how far it swings in and out. */
const RUNS = { inland: 60, coast: 66, swing: 8, wave: 70 } as const;
/** Meters before the line from where the ground climbs to it. */
export const CLIMBS_FROM = -57;

/** 1 where a hillside ends the walk, and 0 by the coast, where a cliff does. `d` is meters from the sea. */
export const inlandAt = (d: number): number => smooth(60, 124, d);

/** Meters to the sea where there is none. */
export const NO_SEA: Field = () => 1e6;

export interface Hillside {
  /** The nearest point of the line: how many meters above it a place lies, square to it, and where along it that is. Far away the way out from the middle is near enough. */
  at(x: number, z: number): { readonly up: number; readonly t: number };
  /** The even height of the land inside, before the line at `t`. */
  calm(t: number): number;
}

/** One number for each point of a line that runs all round the land. */
class Ring {
  constructor(readonly of: Float64Array) {}

  static from(
    n: number,
    one: (k: number, sx: number, sz: number) => number,
  ): Ring {
    return new Ring(
      Float64Array.from({ length: n }, (_, k) =>
        one(k, Math.sin((k / n) * TAU), Math.cos((k / n) * TAU)),
      ),
    );
  }

  /** The value of point `k`, counted on round the land in both directions. */
  at(k: number): number {
    const n = this.of.length;
    return this.of[((k % n) + n) % n] as number;
  }

  /** Evens out what changes within some `wide` meters, where `much` says so. */
  evened(wide: number, much?: Ring): Ring {
    const m = Math.ceil((2.5 * wide) / PACE);
    const isAll = much === undefined;
    return new Ring(
      this.of.map((v, k) => {
        let sum = 0;
        let all = 0;
        for (let j = -m; j <= m; j++) {
          const weight =
            Math.exp(-((j * PACE) ** 2) / (2 * wide * wide)) *
            (isAll ? 1 : much.at(k + j) + 1e-6);
          sum += weight * this.at(k + j);
          all += weight;
        }
        return lerp(v, sum / all, isAll ? 1 : much.at(k));
      }),
    );
  }
}

export function hillsideOf(
  { size, edge }: Outline,
  own: Field,
  coast: Coast | undefined,
  o: number,
): Hillside {
  const toSea = coast?.toSea ?? NO_SEA;
  const n = Math.round((1.2 * Math.PI * size) / PACE);
  /** How many meters past the land's edge the line runs. `short` is how much of its short bends it keeps, which only rock can hold. */
  const lineAt = (x: number, z: number, d: number): number => {
    const short = 1 - inlandAt(d);
    const bay =
      coast !== undefined && d < 150
        ? 80 * smooth(6, -6, coast.outside(x, z)) * smooth(150, 100, d)
        : 0;
    const middle = lerp(RUNS.coast, RUNS.inland, smooth(120, 270, d)) + bay;
    const slack = smooth(30, 80, d);
    return (
      middle +
      9 * short * (noise(x / 37 + o, z / 37 + 70) - 0.5) +
      slack *
        (11 * (noise(x / 96 + 31, z / 96 + o) - 0.5) +
          6 * short * (noise(x / 14 + o, z / 14 + 44) - 0.5))
    );
  };
  const first = Ring.from(n, (_, sx, sz) => {
    let a = size * 0.3;
    let b = size * 1.3;
    for (let i = 0; i < 40; i++) {
      const r = (a + b) / 2;
      const x = sx * r;
      const z = sz * r;
      if (edge(x, z) < lineAt(x, z, toSea(x, z))) a = r;
      else b = r;
    }
    return a;
  });
  const fromSea = Ring.from(n, (k, sx, sz) =>
    toSea(sx * first.at(k), sz * first.at(k)),
  );
  const inland = new Ring(fromSea.of.map(inlandAt));
  const waves = 0.55 * size;
  const folds = Ring.from(n, (_, sx, sz) =>
    noise((waves * sx) / RUNS.wave + o, (waves * sz) / RUNS.wave + 53),
  );
  const line = new Ring(
    first
      .evened(14, inland)
      .of.map(
        (r, k) =>
          r +
          RUNS.swing * smooth(90, 200, fromSea.at(k)) * (2 * folds.at(k) - 1),
      ),
  ).evened(8, inland);
  const px = Ring.from(n, (k, sx) => sx * line.at(k));
  const pz = Ring.from(n, (k, _, sz) => sz * line.at(k));
  // Terraces and steps of the land inside would run on under the hillside and break out of it as ridges, so it stands on their even height.
  const calm = Ring.from(n, (k, sx, sz) => {
    let sum = 0;
    for (const back of [44, 56, 68]) {
      const r = line.at(k) - back;
      sum += own(sx * r, sz * r) / 3;
    }
    return sum;
  }).evened(22);

  return {
    calm: (t): number => {
      const k = Math.floor(t);
      return lerp(calm.at(k), calm.at(k + 1), t - k);
    },
    at: (x, z): ReturnType<Hillside["at"]> => {
      const k0 = Math.round((Math.atan2(x, z) / TAU) * n);
      const i0 = ((k0 % n) + n) % n;
      const off = Math.hypot(x, z) - Math.hypot(px.at(i0), pz.at(i0));
      if (Math.abs(off) > 64) return { up: off, t: i0 };
      let best = 1e9;
      let out = 1;
      let t = i0;
      const wide = Math.ceil((1.3 * Math.abs(off) + 24) / PACE);
      for (let k = k0 - wide; k < k0 + wide; k++) {
        const a = ((k % n) + n) % n;
        const ax = px.at(a);
        const az = pz.at(a);
        const ux = px.at(a + 1) - ax;
        const uz = pz.at(a + 1) - az;
        const s = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz));
        const far = (x - ax - s * ux) ** 2 + (z - az - s * uz) ** 2;
        if (far >= best) continue;
        best = far;
        t = a + s;
        out = Math.sign((z - az) * ux - (x - ax) * uz) || 1;
      }
      return { up: out * Math.sqrt(best), t };
    },
  };
}
