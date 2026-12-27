// How the land runs into the wild past its edge, which holds no code: a dip, then
// hills behind hills. It begins a little before the edge, so nobody who walks there
// comes to a seam. A world whose lake lies near its rim opens there to the sea.

import type { Notes } from "./notes.ts";
import { TAU, clamp, lerp, noise, smooth, streamOf } from "@gaia/numbers";
import type { Field } from "../facing.ts";
import { DEFAULT_OUTSKIRTS, type OutskirtsChosen } from "../outskirts.ts";
import type { Point, Water } from "../world.ts";
import { type Cliffs, NO_SEA, cliffsOf, inlandAt } from "./cliffs.ts";
import {
  type Coast,
  type Outline,
  coastOf,
  footAt,
  shoreland,
} from "./coast.ts";
import {
  CLIMBS_FROM,
  type HillLine,
  type Hillside,
  REACH,
  hillLineOf,
  hillsideOf,
} from "./hillside.ts";

/** Meters past the land's edge from where it runs into the wild, and to where nothing is left of it. */
const PASSES = { from: -14, to: 88 } as const;

/** Meters past the edge where the squares of near ground stop, and how much farther they go round the spurs, whose rock the coarse ground beyond could not hold. */
export const SKIRT = 84;
export const SPURS = 48;

/** `behind` counts so that the end of the walk lies this many meters out, wherever its line really runs. */
export const ENDS = 19;
/** How much deeper the sea is at the foot of a spur, so that nobody stands there. */
const POOL = 2.2;

/** Points of the rim. */
const RIM = 72;

/** What takes long to find out about the wild. Any thread that is given it has the whole wild at once. */
export interface WildLines {
  readonly rim: ArrayLike<number>;
  readonly ends: ArrayLike<number>;
  readonly hill: HillLine;
}

export interface Wild {
  readonly lines: WildLines;
  /** The way the sea lies from the middle of the land, if there is one. Its surface lies at 0. */
  readonly seaward: number | undefined;
  /** The way in which the land lies open: to the sea, or else over the lowest stretch of the hills around, in radians from +z toward +x. */
  readonly open: number;
  /** The height at a place `past` meters beyond the edge, where the land inside would be `own` high. */
  readonly join: (x: number, z: number, past: number, own: number) => number;
  /** Meters to the sea's edge, below zero in the sea. */
  readonly toSea: (x: number, z: number) => number;
  /** How far a swimmer is adrift, in meters that grow the way the sea carries nobody: away from the shore, and out of the bay round its spurs. Below zero where no sea is. */
  readonly adrift: (x: number, z: number) => number;
  /** The waterline as a walk along the coast, `t` meters along it from the middle. */
  readonly shoreAt: (t: number) => Point;
  /** The same meters past the edge, counted so that the end of the walk always runs at one place. */
  readonly behind: (x: number, z: number, past: number) => number;
  /** The measure the woods grow by, as `behind`. In some places they come down over the hillside's brow. */
  readonly woods: (x: number, z: number, past: number) => number;
  /** Meters past the edge where the fine ground stops. */
  readonly fineTo: (x: number, z: number) => number;
  /** How far the rock beside the coast has given way to a gully of turf, 0 to 1. */
  readonly gap: (x: number, z: number) => number;
  /** How far a place inland lies in a hollow of the hillside, 0 to 1. Bushes gather there. */
  readonly hollow: (x: number, z: number) => number;
  /** How far up the hillside rock reaches, as a share of its height. Below 0 the slope is all turf. By the coast it is 3, more than any height. */
  readonly crag: (x: number, z: number) => number;
  /** How much of a steep place is rock and not turf, 0 to 1. Inside the land every cliff is rock. */
  readonly rocky: (x: number, z: number) => number;
  /** Meters up the hillside from its steepest line, below 0 before it. Undefined where there is none. */
  readonly slope: (x: number, z: number) => number | undefined;
  /** Whether a place by the water belongs to one of the spurs of rock that end the bay. */
  readonly spur: (x: number, z: number) => boolean;
  /** How much a point is beach, 0 to 1: pale sand from under the water up to where the grass stops. */
  readonly beach: (x: number, z: number) => number;
  /** The band of rock along a headland: how much of one there is at a place, 0 to 1, and how many meters from the water it lies. */
  readonly band: (
    x: number,
    z: number,
  ) => { readonly much: number; readonly up: number };
}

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

/** The way out over the lowest stretch of the rim. */
function lowestOf(rim: ArrayLike<number>): number {
  const at = (k: number): number => rim[(k + RIM) % RIM] as number;
  const around = (k: number): number =>
    at(k - 4) + at(k - 2) + at(k) + at(k + 2) + at(k + 4);
  let low = 0;
  for (let k = 1; k < RIM; k++) if (around(k) < around(low)) low = k;
  return (low / RIM) * TAU;
}

/** How far each hill stands from the next. */
const SWELLS = [170, 390, 860] as const;
/** The land's height by meters past the edge, before the swells. */
const CLIMB: readonly Point[] = [
  [0, 0],
  [160, -4],
  [420, 0],
  [900, 12],
  [1700, 32],
  [3000, 50],
  [20000, 50],
];

function climbTo(s: number): number {
  let i = 1;
  while (i < CLIMB.length && s >= (CLIMB[i] as Point)[0]) i++;
  if (i === CLIMB.length) return 50;
  const [a, p] = CLIMB[i - 1] as Point;
  const [b, q] = CLIMB[i] as Point;
  const t = (s - a) / (b - a);
  return lerp(p, q, smooth(0, 1, t) * 0.35 + 0.65 * t);
}

/** One range of hills, turned against the one before it. */
function swell(x: number, z: number, i: number, o: number): number {
  const w = SWELLS[i] as number;
  const a = i % 2 === 1 ? 0.86 : 0.5;
  const b = i % 2 === 1 ? -0.5 : 0.86;
  const n = noise((x * a + z * b) / w + o, (z * a - x * b) / (w * 0.7));
  return Math.sin(clamp((n - 0.2) / 0.62) * 1.5708) ** 1.4 - 0.55;
}

const HORIZON: Readonly<
  Record<
    OutskirtsChosen["horizon"],
    { readonly climb: number; readonly swell: number; readonly crag: number }
  >
> = {
  "low-downs": { climb: 0.68, swell: 0.72, crag: -0.22 },
  ranges: { climb: 1, swell: 1, crag: 0 },
  highlands: { climb: 1.5, swell: 1.4, crag: 0.12 },
  crags: { climb: 1.28, swell: 1.2, crag: 0.32 },
};

const BEACH_SCALE: Readonly<Record<OutskirtsChosen["shore"], number>> = {
  beaches: 1.35,
  mixed: 1,
  cliffs: 0.65,
  estuary: 1.55,
};

/** The hills past the edge. They stand lowest toward `open`. */
function hillsOf(
  rim: ArrayLike<number>,
  open: number,
  hasSea: boolean,
  o: number,
  notes: Notes,
  horizon: OutskirtsChosen["horizon"] = "ranges",
): (x: number, z: number, past: number) => number {
  const { climb: climbScale, swell: swellScale } = HORIZON[horizon];
  const rimAt = (angle: number): number => {
    const t = ((angle / TAU + 1) % 1) * RIM;
    const k = Math.floor(t);
    const next = (k + 1) % RIM;
    notes.whole("rim", k % RIM);
    notes.whole("rim", next);
    return lerp(rim[k % RIM] as number, rim[next] as number, t - k);
  };
  return (x, z, past) => {
    const a = Math.atan2(x, z);
    const away = 0.5 - 0.5 * Math.cos(a - open);
    const s = Math.max(0, past);
    const lift =
      lerp(hasSea ? 0.16 : 0.3, 1.1, smooth(0.05, 0.6, away)) *
      (0.8 + 0.4 * noise(Math.sin(a) * 1.7 + o, Math.cos(a) * 1.7));
    let h =
      rimAt(a) *
        lerp(1, 0.55, smooth(0, 260, s)) *
        lerp(1, 0.2, smooth(500, 2500, s)) +
      climbTo(s) * lift * climbScale;
    for (let i = 0; i < SWELLS.length; i++) {
      const w = SWELLS[i] as number;
      const on = smooth(w * 0.25, w * 1.5, s) * smooth(w * 16, w * 5, s);
      if (on <= 0) continue;
      h +=
        on * w * 0.06 * swellScale * lerp(0.7, 1.1, lift) * swell(x, z, i, o);
    }
    return h + 1.6 * (noise(x / 34 + o, z / 34) - 0.5) * smooth(0, 60, s);
  };
}

/** Meters from the shore where the current out at sea is felt first, and the count it has there, by which a swimmer some 60 meters out can no longer swim against it. */
const CURRENT = { offshore: 35, begins: 42 } as const;

/** The parts of a wild that its questions share. */
interface Parts {
  readonly outline: Outline;
  readonly o: number;
  readonly coast: Coast | undefined;
  readonly toSea: Field;
  readonly cliffs: Cliffs;
  readonly hillside: Hillside;
  readonly outskirts: OutskirtsChosen;
}

/** What ends the walk stands on the ground: a cliff by the coast and a bank inland. */
function endsOf({
  coast,
  cliffs,
  hillside,
}: Parts): (x: number, z: number, past: number, d: number) => number {
  const poolAt = (x: number, z: number, d: number): number =>
    coast !== undefined && d < 0
      ? POOL * smooth(-1, -6, d) * smooth(-12, -4, coast.outside(x, z))
      : 0;
  /** A spur stands in the water. The land behind it, where nobody comes, goes down to its own shore in an easy slope, but only well behind the face. */
  const byTheShore = (
    x: number,
    z: number,
    d: number,
    behind: number,
  ): number => {
    const away =
      coast !== undefined && d < 90
        ? smooth(16, 40, coast.outside(x, z)) * smooth(9, 34, behind)
        : 0;
    return lerp(smooth(-13, -6, d), smooth(-4, 80, d), away);
  };
  return (x, z, past, d) => {
    if (past < 3) return 0;
    const inland = inlandAt(d);
    const { up, t } = inland > 0 ? hillside.at(x, z) : { up: 0, t: 0 };
    // The cliffs and the bank each keep a line of their own. Where one goes over into the other the line does so first and the height after, or two half steps would stand there one behind the other, and each could be climbed.
    const cliff = inland < 0.5 ? cliffs.beyond(x, z, past, d) : 0;
    const behind = lerp(cliff, up, inland > 0 ? smooth(0, 0.5, inland) : 0);
    if (behind < -6 && (inland === 0 || behind < -REACH)) {
      return -poolAt(x, z, d);
    }
    const face = past < 4 ? 0 : cliffs.rise({ x, z, d, behind, inland });
    const bank = inland > 0 ? hillside.rise({ up: behind, t }, past) : 0;
    return (
      lerp(face, bank, inland) *
        byTheShore(x, z, d, behind) *
        (1 - smooth(300, 1200, past)) -
      poolAt(x, z, d)
    );
  };
}

/** What the ends of the walk are made of, and where they run. */
function coversOf({
  outline: { edge },
  o,
  coast,
  toSea,
  cliffs,
  hillside,
  outskirts,
}: Parts): Omit<
  Wild,
  "lines" | "open" | "seaward" | "join" | "toSea" | "shoreAt"
> {
  const cragShift = HORIZON[outskirts.horizon].crag;
  const beachScale = BEACH_SCALE[outskirts.shore];
  const hollowAt = (x: number, z: number, d: number): number => {
    const q = inlandAt(d);
    return q && q * hillside.along("hollow", hillside.at(x, z).t);
  };
  /** Crags lie broad and low in the hillside. Their tops run up and down and out into the turf at both ends, and seldom come up to the brow. Where it goes over into the cliffs of the coast it is still too steep for turf, so there the rock goes on. */
  const cragAt = (x: number, z: number, d: number): number => {
    const q = smooth(85, 128, d);
    if (q === 0) return 3;
    const { t } = hillside.at(x, z);
    const u = hillside.along("px", t);
    const v = hillside.along("pz", t);
    const reach =
      1.25 * smooth(0.42, 0.74, noise(u / 44 + o, v / 44 + 17)) +
      0.55 * (noise(u / 12 + 3, v / 12 + o) - 0.5) +
      0.22 * (noise(u / 4.2 + o, v / 4.2) - 0.5) -
      0.8 * hollowAt(x, z, d) -
      0.05 +
      cragShift;
    return lerp(3, reach, q);
  };
  const isSpur = (x: number, z: number, d: number): boolean =>
    coast !== undefined &&
    d < 22 &&
    d > -18 &&
    cliffs.beyond(x, z, edge(x, z), d) > -6;
  const behind = (x: number, z: number, past: number, d: number): number => {
    const q = inlandAt(d);
    const by = past - cliffs.middle(x, z, d) + ENDS;
    return q > 0 ? lerp(by, hillside.at(x, z).up + ENDS, q) : by;
  };
  return {
    adrift: (x, z): number => {
      const d = toSea(x, z);
      if (coast === undefined || d >= 0) return -1;
      const round = CURRENT.begins + 3 * (coast.outside(x, z) + 8);
      return Math.max(CURRENT.begins - CURRENT.offshore - d, round);
    },
    gap: (x, z): number => {
      if (edge(x, z) <= 2) return 0;
      const d = toSea(x, z);
      return cliffs.gap(x, z, d) * (1 - inlandAt(d));
    },
    hollow: (x, z) => (edge(x, z) > 2 ? hollowAt(x, z, toSea(x, z)) : 0),
    crag: (x, z) => (edge(x, z) > 2 ? cragAt(x, z, toSea(x, z)) : 3),
    rocky: (x, z): number => {
      if (edge(x, z) <= 2) return 1;
      const d = toSea(x, z);
      const q = inlandAt(d);
      const whole = 1 - smooth(0.2, 0.55, cliffs.gap(x, z, d) * (1 - q));
      if (q === 0) return whole;
      const share = hillside.share(hillside.at(x, z));
      const reach = cragAt(x, z, d);
      return (
        whole * smooth(-0.02, 0.12, reach - share) * smooth(0.36, 0.5, reach)
      );
    },
    slope: (x, z): number | undefined => {
      const past = edge(x, z);
      if (past < 2 || past > SKIRT || inlandAt(toSea(x, z)) <= 0.5) {
        return undefined;
      }
      return hillside.at(x, z).up;
    },
    fineTo: (x, z): number => {
      if (coast === undefined) return SKIRT;
      const d = toSea(x, z);
      if (d < -30 || d > 90) return SKIRT;
      const out = coast.outside(x, z);
      return (
        SKIRT +
        SPURS *
          smooth(-24, -10, out) *
          smooth(44, 26, out) *
          smooth(-30, -22, d) *
          smooth(90, 70, d)
      );
    },
    behind: (x, z, past) => behind(x, z, past, toSea(x, z)),
    woods: (x, z, past): number => {
      const d = toSea(x, z);
      const b = behind(x, z, past, d);
      if (b < 15 || b > 60) return b;
      return (
        b +
        26 *
          inlandAt(d) *
          smooth(0.5, 0.68, noise(x / 33 + 12, z / 33 + o)) *
          smooth(17, 21, b) *
          smooth(60, 44, b)
      );
    },
    spur: (x, z) => isSpur(x, z, toSea(x, z)),
    beach: (x, z): number => {
      if (coast === undefined) return 0;
      const d = toSea(x, z);
      if (d > 22 * Math.max(1, beachScale) || isSpur(x, z, d)) return 0;
      const wide =
        lerp(
          2 + 4 * noise(x / 15, z / 15 + o),
          7 + 9 * noise(x / 33 + o, z / 33),
          coast.cove(x, z),
        ) * beachScale;
      const frayed = d + 1.6 * (noise(x / 2.7, z / 2.7 + o) - 0.5);
      return 1 - smooth(wide - 1.2, wide + 1.2, frayed);
    },
    band: (x, z): ReturnType<Wild["band"]> => {
      if (coast === undefined) return { much: 0, up: 0 };
      const cove = coast.cove(x, z);
      return {
        much:
          smooth(0.5, 0.62, noise(x / 33 + 40, z / 33 + o)) *
          smooth(0.35, 0.1, cove),
        up: footAt(x, z, cove, o) + (7 + 7 * noise(x / 27 + o, z / 27 + 9)),
      };
    },
  };
}

const noShore = (): never => {
  throw new Error("This world has no sea");
};

/** The land that goes over into the hills past the edge, and by the sea into its shore. */
function joinedOf(
  { outline: { size }, o, coast, hillside, outskirts }: Parts,
  far: (x: number, z: number, past: number) => number,
): (x: number, z: number, past: number, own: number, d: number) => number {
  const byTheSea = coast && shoreland(coast, size, o, outskirts.shore);
  // The land inside has come to its even height before the hillside's foot begins, however near the edge that is, or its ledges would fold the turf there.
  const evened = (
    x: number,
    z: number,
    past: number,
    h: number,
    d: number,
  ): number => {
    const inland = past > PASSES.from ? inlandAt(d) : 0;
    if (inland === 0) return h;
    const { up, t } = hillside.at(x, z);
    const climbing =
      smooth(CLIMBS_FROM - 12, CLIMBS_FROM, up) * smooth(-14, -4, past);
    const even = inland * Math.max(smooth(-6, 12, past), climbing);
    return even === 0 ? h : lerp(h, hillside.along("calm", t), even);
  };
  return (x, z, past, h, d) => {
    let out = far(x, z, past);
    if (past < PASSES.to) {
      const inside = evened(x, z, past, h, d);
      out = lerp(inside, out, smooth(PASSES.from, PASSES.to, past));
    }
    if (byTheSea === undefined || d > 150) return out;
    // The shore takes over a little at a time, or a wall would stand along the land's edge.
    return lerp(out, byTheSea(x, z, out, d), smooth(PASSES.from, 30, past));
  };
}

function opensToSea(
  outline: Outline,
  lake: Water,
  exposure: OutskirtsChosen["exposure"],
): boolean {
  if (exposure === "sheltered") {
    return outline.size >= 700 || outline.edge(...lake.at) + lake.radius > -30;
  }
  const reach = Math.max(30, 0.24 * outline.size);
  return outline.size >= 480 || outline.edge(...lake.at) + lake.radius > -reach;
}

/** The wild round a land, whose own height would be `own` if it went on for ever. `known` is what another thread has found out already. */
export function wildOf(
  outline: Outline,
  own: Field,
  lake: Water,
  seed: number,
  notes: Notes,
  known?: WildLines,
  outskirts: OutskirtsChosen = DEFAULT_OUTSKIRTS,
): Wild {
  const chances = streamOf(`${seed}/wild`);
  const o = chances.range(0, 900);
  const hasSea = opensToSea(outline, lake, outskirts.exposure);
  const coast = hasSea
    ? coastOf(lake.at, outline, o, chances, known?.ends, outskirts)
    : undefined;
  const rim = known?.rim ?? rimOf(outline, own);
  const { toSea, shoreAt, ends, open } = coast ?? {
    toSea: NO_SEA,
    shoreAt: noShore,
    ends: [],
    open: lowestOf(rim),
  };
  const far = hillsOf(rim, open, hasSea, o, notes, outskirts.horizon);
  const cliffs = cliffsOf(outline, coast, o, outskirts.shore);
  const hill =
    known?.hill ?? hillLineOf({ outline, toSea, cliffs, o, own, far });
  const hillside = hillsideOf(hill, o, notes);
  const parts: Parts = {
    outline,
    o,
    coast,
    toSea,
    cliffs,
    hillside,
    outskirts,
  };
  const joined = joinedOf(parts, far);
  const standing = endsOf(parts);
  return {
    lines: { rim, ends, hill },
    seaward: hasSea ? open : undefined,
    open,
    toSea,
    shoreAt,
    join: (x, z, past, h): number => {
      const d = toSea(x, z);
      return joined(x, z, past, h, d) + standing(x, z, past, d);
    },
    ...coversOf(parts),
  };
}

/** Whether what the land inside would do still counts `past` meters beyond its edge. */
export const isOwn = (past: number): boolean => past < PASSES.to;
/** Whether the wild has a say there. */
export const isWild = (past: number): boolean => past >= PASSES.from;
