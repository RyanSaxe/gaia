// The hillside that ends the walk inland: a meadow that rises to a ridge, a dale
// behind it that nobody sees before standing on the ridge, and on its far side a
// bank too steep to climb. All that changes along it changes over many meters,
// because the ground is drawn coarsely far off, and shorter folds would stand in it
// like the pleats of a curtain.

import { TAU, clamp, lerp, noise, smooth } from "@gaia/numbers";
import type { Field } from "../facing.ts";
import { type Cliffs, inlandAt } from "./cliffs.ts";
import type { Outline } from "./coast.ts";
import type { Notes } from "./notes.ts";
import { lastKept } from "./running.ts";

/** Meters from one point of the hillside's line to the next. */
const PACE = 2;
/** How far its line swings in and out, and over how many meters each part of it changes. */
const SWING = 10;
const WAVES = { fold: 70, ridge: 95, long: 230, back: 62 } as const;
/** How steep the bank stands at its steepest, in meters up for each meter along: more than a person can climb and no more than grass can hold. */
const PITCH = 1.6;
/** The least and the most height of its ridge, and how many meters before the line that stands. */
const RIDGE = [2.4, 8.4] as const;
const CREST = [-40, -16] as const;
/** How high the bank stands, how far its top lies under the ridge, over how many meters it bends, and how far the land falls away behind it. */
const BANK = 7;
const UNDER = 0.3;
const EASE = 1;
const FALLS = 9;
/** Meters before the line from where the ground climbs to it, and from where it is another land than that inside. */
export const CLIMBS_FROM = -57;
export const REACH = 58;

/** What the hillside is at every point of its line. It takes long to find, and any thread can make the hillside of it. */
export interface HillLine {
  readonly px: Float64Array;
  readonly pz: Float64Array;
  /** How deep in a hollow of the hillside a point lies, 0 to 1. */
  readonly hollow: Float64Array;
  /** The even height of the land inside. */
  readonly calm: Float64Array;
  readonly pitch: Float64Array;
  readonly ridge: Float64Array;
  readonly crest: Float64Array;
}

type Ring = Float64Array;
/** The value of point `k`, counted on round the land in both directions. */
const near = (of: Ring, k: number): number => {
  const n = of.length;
  return of[((k % n) + n) % n] as number;
};

function ringOf(
  n: number,
  one: (k: number, sx: number, sz: number) => number,
): Ring {
  return Float64Array.from({ length: n }, (_, k) =>
    one(k, Math.sin((k / n) * TAU), Math.cos((k / n) * TAU)),
  );
}

/** Evens out what changes along the line within some `wide` meters, where `much` says so. */
function evened(of: Ring, wide: number, much?: Ring): Ring {
  const m = Math.ceil((2.5 * wide) / PACE);
  const falloff = Float64Array.from({ length: 2 * m + 1 }, (_, j) =>
    Math.exp(-(((j - m) * PACE) ** 2) / (2 * wide * wide)),
  );
  return of.map((v, k) => {
    let sum = 0;
    let all = 0;
    for (let j = -m; j <= m; j++) {
      const weight =
        (falloff[j + m] as number) *
        (much === undefined ? 1 : near(much, k + j) + 1e-6);
      sum += weight * near(of, k + j);
      all += weight;
    }
    return lerp(v, sum / all, much === undefined ? 1 : (much[k] as number));
  });
}

interface Lie {
  readonly outline: Outline;
  readonly toSea: Field;
  readonly cliffs: Cliffs;
  readonly o: number;
  /** What the land inside would do if it went on for ever, and what lies past its edge. */
  readonly own: Field;
  readonly far: (x: number, z: number, past: number) => number;
}

export function hillLineOf({
  outline: { size, edge },
  toSea,
  cliffs,
  o,
  own,
  far,
}: Lie): HillLine {
  const n = Math.round((1.2 * Math.PI * size) / PACE);
  const wave = (long: number, from: number): Ring =>
    ringOf(n, (_, sx, sz) =>
      noise((0.55 * size * sx) / long + o, (0.55 * size * sz) / long + from),
    );
  const first = ringOf(n, (_, sx, sz) => {
    let a = size * 0.3;
    let b = size * 1.3;
    for (let i = 0; i < 40; i++) {
      const r = (a + b) / 2;
      const x = sx * r;
      const z = sz * r;
      const d = toSea(x, z);
      if (edge(x, z) < cliffs.line(x, z, d, 1 - inlandAt(d))) a = r;
      else b = r;
    }
    return a;
  });
  const fromSea = ringOf(n, (k, sx, sz) =>
    toSea(sx * (first[k] as number), sz * (first[k] as number)),
  );
  const inland = fromSea.map(inlandAt);
  const bends = fromSea.map((d) => smooth(90, 200, d));
  const folds = wave(WAVES.fold, 53);
  // Low-frequency organic angular lobes break up the circular boundary ridge into natural spurs and saddles.
  const organic = ringOf(n, (k) => {
    const a = (k / n) * TAU;
    return (
      0.5 * Math.sin(2 * a + o * 0.7) +
      0.35 * Math.sin(3 * a - o * 1.1) +
      0.25 * Math.sin(5 * a + o * 1.9)
    );
  });
  const swung = evened(first, 14, inland).map((r, k) => {
    const shift =
      (bends[k] as number) *
      (SWING * (2 * (folds[k] as number) - 1) + 12 * (organic[k] as number));
    return r + clamp(shift, -18, 18);
  });
  const line = evened(swung, 8, inland);
  const px = ringOf(n, (k, sx) => sx * (line[k] as number));
  const pz = ringOf(n, (k, _, sz) => sz * (line[k] as number));
  // Terraces and steps of the land inside would run on under the hillside and break out of it as ridges, so it stands on their even height.
  const steps = ringOf(n, (k, sx, sz) => {
    let sum = 0;
    for (const back of [44, 56, 68]) {
      const r = (line[k] as number) - back;
      sum += own(sx * r, sz * r) / 3;
    }
    return sum;
  });
  const calm = evened(steps, 22);
  const under = (k: number, x: number, z: number): number => {
    const past = edge(x, z);
    return lerp(calm[k] as number, far(x, z, past), smooth(-14, 88, past));
  };
  // The land under it leans one way or the other already, and the slope stands as steep all the same.
  const leans = ringOf(n, (k) => {
    const x = px[k] as number;
    const z = pz[k] as number;
    const tx = near(px, k + 3) - near(px, k - 3);
    const tz = near(pz, k + 3) - near(pz, k - 3);
    const l = Math.hypot(tx, tz);
    const nx = -tz / l;
    const nz = tx / l;
    const w = Math.sign(nx * x + nz * z) * 5;
    return (
      (under(k, x + nx * w, z + nz * w) - under(k, x - nx * w, z - nz * w)) / 10
    );
  });
  // Saddles and heads, broad backs and narrow ones, or it would look like a rampart that somebody has built.
  const long = wave(WAVES.long, 23);
  const ridge = wave(WAVES.ridge, 11).map((h, k) =>
    lerp(
      RIDGE[0],
      RIDGE[1],
      smooth(
        0.18,
        0.82,
        0.5 * h +
          0.32 * (long[k] as number) +
          0.18 * (0.5 + 0.45 * (organic[k] as number)),
      ),
    ),
  );
  return {
    px,
    pz,
    calm,
    hollow: evened(
      folds.map((f, k) => (bends[k] as number) * smooth(0.52, 0.8, f)),
      8,
    ),
    pitch: evened(leans, 14).map((g) => clamp((PITCH - g - 1) / 0.8) * 0.8 + 1),
    ridge: evened(ridge, 10),
    crest: evened(
      wave(WAVES.back, 31).map((h, k) =>
        lerp(
          CREST[0],
          CREST[1],
          clamp(0.7 * h + 0.3 * (0.5 + 0.45 * (organic[k] as number))),
        ),
      ),
      8,
    ),
  };
}

/** The nearest point of the hillside's line: how many meters above it a place lies, square to it, and where along it that is. */
interface OnHill {
  readonly up: number;
  readonly t: number;
}

export interface Hillside {
  /** Far away the way out from the middle is near enough. */
  at(x: number, z: number): OnHill;
  /** One of the line's own numbers at `t`. */
  along(what: keyof HillLine, t: number): number;
  /** The height of the ground there, over what lies under it. */
  rise(at: OnHill, past: number): number;
  /** How far up the bank a place is, 0 at its foot and 1 at its top. */
  share(at: OnHill): number;
}

/** A bend from level ground into a climb, `EASE` meters to both sides of where it begins. */
const over = (u: number): number => {
  if (u < -EASE) return 0;
  return u > EASE ? u : (u + EASE) ** 2 / (4 * EASE);
};

/** Points of the line that are noted together. */
const STRETCH = 8;
/** All that the line says over one such stretch. */
export const stretchOf = (line: HillLine, number: number): unknown =>
  Object.values(line).map((of: ArrayLike<number>) =>
    Array.from(
      { length: STRETCH },
      (_, k) => of[(number * STRETCH + k) % of.length],
    ),
  );

export function hillsideOf(line: HillLine, o: number, notes: Notes): Hillside {
  const { px, pz } = line;
  const n = px.length;
  const noteAt = (k: number): void =>
    notes.whole("hill", Math.floor(k / STRETCH));
  const nearest = (x: number, z: number): OnHill => {
    const k0 = Math.round((Math.atan2(x, z) / TAU) * n);
    const i0 = ((k0 % n) + n) % n;
    noteAt(i0);
    const off =
      Math.hypot(x, z) - Math.hypot(px[i0] as number, pz[i0] as number);
    if (Math.abs(off) > 64) return { up: off, t: i0 };
    let best = 1e9;
    let out = 1;
    let t = i0;
    const wide = Math.ceil((1.3 * Math.abs(off) + 24) / PACE);
    for (let k = k0 - wide; k < k0 + wide; k++) {
      const a = ((k % n) + n) % n;
      const b = (a + 1) % n;
      if (k === k0 - wide || a % STRETCH === 0) noteAt(a);
      if (b % STRETCH === 0) noteAt(b);
      const ax = px[a] as number;
      const az = pz[a] as number;
      const ux = (px[b] as number) - ax;
      const uz = (pz[b] as number) - az;
      const s = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz));
      const far = (x - ax - s * ux) ** 2 + (z - az - s * uz) ** 2;
      if (far >= best) continue;
      best = far;
      t = a + s;
      out = Math.sign((z - az) * ux - (x - ax) * uz) || 1;
    }
    return { up: out * Math.sqrt(best), t };
  };
  const along = (what: keyof HillLine, t: number): number => {
    const of = line[what];
    const k = Math.floor(t);
    noteAt(k % n);
    noteAt((k + 1) % n);
    return lerp(of[k % n] as number, of[(k + 1) % n] as number, t - k);
  };
  return {
    along,
    at: lastKept(notes, nearest),
    rise: ({ up, t }, past): number => {
      const pitch = along("pitch", t);
      const ridge = along("ridge", t);
      const crest = along("crest", t);
      const floor = ridge - UNDER - BANK;
      const half = BANK / pitch / 2;
      const meadow =
        ridge * smooth(CLIMBS_FROM, crest - 1.5, up) +
        (floor - ridge) * smooth(crest + 1.5, -half - EASE - 1.5, up);
      // Rain has run down the climb and left folds in it, or it would lie there as even as a dyke.
      const s = t * PACE;
      const folds =
        1.5 * (noise(s / 17 + o, 3 + up / 60) - 0.5) +
        0.9 * (noise(s / 8 + up / 26, 41 + o) - 0.5);
      const climb =
        smooth(CLIMBS_FROM + 4, crest - 12, up) *
        smooth(crest + 4, crest - 10, up);
      return (
        smooth(1, 9, past) * (meadow + folds * climb) +
        pitch * (over(up + half) - over(up - half)) -
        FALLS * smooth(4, 60, up)
      );
    },
    share: ({ up, t }) => clamp(0.5 + (up * along("pitch", t)) / BANK),
  };
}
